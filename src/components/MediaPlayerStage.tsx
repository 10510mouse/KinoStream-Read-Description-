import {
  AudioLines,
  Captions,
  ChevronDown,
  FastForward,
  Film,
  Maximize2,
  Minimize2,
  Pause,
  PictureInPicture2,
  Play,
  Rewind,
  SlidersHorizontal,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { EqBand, MediaItem, MediaStreamTrack } from '../types/media';
import { formatBitrate, formatDuration } from '../utils/codecs';

interface MediaPlayerStageProps {
  item: MediaItem | null;
  queue: MediaItem[];
  onSelectTrack: (item: MediaItem) => void;
  onClose?: () => void;
  isExpanded: boolean;
  onToggleExpand: () => void;
}

const DEFAULT_EQ_BANDS: EqBand[] = [
  { frequency: 60, label: '60 Hz', gain: 0 },
  { frequency: 230, label: '230 Hz', gain: 0 },
  { frequency: 910, label: '910 Hz', gain: 0 },
  { frequency: 3600, label: '3.6 kHz', gain: 0 },
  { frequency: 14000, label: '14 kHz', gain: 0 },
];

export const MediaPlayerStage: React.FC<MediaPlayerStageProps> = ({
  item,
  queue,
  onSelectTrack,
  onClose,
  isExpanded,
  onToggleExpand,
}) => {
  const mediaRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Web Audio graph refs (reused across track changes for the same <video> element)
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);
  const filtersRef = useRef<BiquadFilterNode[]>([]);
  const analyserRef = useRef<AnalyserNode | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [rawTime, setRawTime] = useState(0);
  const [seekOffset, setSeekOffset] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.9);
  const [muted, setMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [modeOverride, setModeOverride] = useState<'auto' | 'direct' | 'remux' | 'transcode'>('auto');
  const [selectedAudioIdx, setSelectedAudioIdx] = useState(0);
  const [subtitlesEnabled, setSubtitlesEnabled] = useState(true);
  const [selectedSubIdx, setSelectedSubIdx] = useState(0);
  const [probedTracks, setProbedTracks] = useState<MediaStreamTrack[]>([]);
  const [probedContainer, setProbedContainer] = useState<string>('');
  const [probedBitrate, setProbedBitrate] = useState<number>(0);
  const [activeModeLabel, setActiveModeLabel] = useState<string>('Direct');
  const [isBuffering, setIsBuffering] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showEq, setShowEq] = useState(false);
  const [showTracks, setShowTracks] = useState(false);
  const [eqBands, setEqBands] = useState<EqBand[]>(DEFAULT_EQ_BANDS);
  const [seekFeedback, setSeekFeedback] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const lastTapRef = useRef<{ time: number; side: 'left' | 'right' }>({ time: 0, side: 'left' });

  // Probe stream details whenever item changes
  useEffect(() => {
    if (!item) return;
    setSeekOffset(0);
    setRawTime(0);
    setSelectedAudioIdx(0);
    setSelectedSubIdx(0);
    setModeOverride('auto');
    setErrorMsg(null);
    setDuration(item.duration || 0);
    setProbedTracks(item.tracks || []);
    setProbedContainer(item.container || item.extension);
    setProbedBitrate(item.bitrate || 0);

    if (item.isLocalFile) {
      setActiveModeLabel('Local Direct');
      return;
    }

    let cancelled = false;
    fetch(`/api/probe?serverId=${encodeURIComponent(item.serverId)}&path=${encodeURIComponent(item.path)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        if (data.tracks) setProbedTracks(data.tracks);
        if (data.duration) setDuration(data.duration);
        if (data.container) setProbedContainer(data.container);
        if (data.bitrate) setProbedBitrate(data.bitrate);
        if (data.playbackMode) {
          setActiveModeLabel(
            data.playbackMode === 'direct'
              ? 'Direct Play'
              : data.playbackMode === 'remux'
                ? 'FFmpeg Remux'
                : 'FFmpeg Transcode',
          );
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [item]);

  const effectiveMode = useMemo(() => {
    if (!item) return 'direct';
    if (item.isLocalFile) return 'direct';
    if (modeOverride !== 'auto') return modeOverride;
    if (selectedAudioIdx > 0 && (item.playbackMode || 'direct') === 'direct') {
      return 'remux';
    }
    return item.playbackMode || 'direct';
  }, [item, modeOverride, selectedAudioIdx]);

  const streamUrl = useMemo(() => {
    if (!item) return '';
    if (item.isLocalFile && item.localObjectUrl) {
      return item.localObjectUrl;
    }
    const params = new URLSearchParams({
      serverId: item.serverId,
      path: item.path,
      mode: modeOverride,
      audioIdx: String(selectedAudioIdx),
      kind: item.mediaKind === 'audio' ? 'audio' : 'video',
    });
    if (effectiveMode !== 'direct' && seekOffset > 0) {
      params.set('t', String(Math.floor(seekOffset)));
    }
    return `/api/stream?${params.toString()}`;
  }, [item, modeOverride, selectedAudioIdx, effectiveMode, seekOffset]);

  const audioTracks = useMemo(
    () => probedTracks.filter((t) => t.type === 'audio'),
    [probedTracks],
  );
  const subtitleTracks = useMemo(
    () => probedTracks.filter((t) => t.type === 'subtitle'),
    [probedTracks],
  );
  const videoTrack = useMemo(
    () => probedTracks.find((t) => t.type === 'video'),
    [probedTracks],
  );

  const subtitleUrl = useMemo(() => {
    if (!item || item.isLocalFile || subtitleTracks.length === 0 || !subtitlesEnabled) return '';
    return `/api/subtitles?serverId=${encodeURIComponent(item.serverId)}&path=${encodeURIComponent(item.path)}&subIdx=${selectedSubIdx}`;
  }, [item, subtitleTracks.length, subtitlesEnabled, selectedSubIdx]);

  const currentTime = effectiveMode === 'direct' ? rawTime : seekOffset + rawTime;

  const initAudioGraph = useCallback(() => {
    const el = mediaRef.current;
    if (!el || audioCtxRef.current) return;
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const source = ctx.createMediaElementSource(el);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;

      const filters = eqBands.map((band, idx) => {
        const biquad = ctx.createBiquadFilter();
        biquad.type =
          idx === 0 ? 'lowshelf' : idx === eqBands.length - 1 ? 'highshelf' : 'peaking';
        biquad.frequency.value = band.frequency;
        biquad.Q.value = 1.1;
        biquad.gain.value = band.gain;
        return biquad;
      });

      let prev: AudioNode = source;
      for (const f of filters) {
        prev.connect(f);
        prev = f;
      }
      prev.connect(analyser);
      analyser.connect(ctx.destination);

      audioCtxRef.current = ctx;
      sourceNodeRef.current = source;
      filtersRef.current = filters;
      analyserRef.current = analyser;
    } catch {
      // Safe fallback if browser blocks Web Audio capture on media element
    }
  }, [eqBands]);

  // Sync EQ band gains
  useEffect(() => {
    filtersRef.current.forEach((filter, idx) => {
      if (eqBands[idx]) {
        filter.gain.value = eqBands[idx].gain;
      }
    });
  }, [eqBands]);

  // Live audio spectrum canvas loop when playing audio
  useEffect(() => {
    if (!item || item.mediaKind !== 'audio' || !isExpanded) return;
    let rafId = 0;

    const draw = () => {
      const canvas = canvasRef.current;
      const analyser = analyserRef.current;
      if (canvas) {
        const ctx2d = canvas.getContext('2d');
        if (ctx2d) {
          const w = canvas.width;
          const h = canvas.height;
          ctx2d.clearRect(0, 0, w, h);
          const barCount = 28;
          const data = new Uint8Array(analyser ? analyser.frequencyBinCount : barCount);
          if (analyser && isPlaying) {
            analyser.getByteFrequencyData(data);
          }

          const gap = 4;
          const barW = Math.max(3, (w - gap * (barCount - 1)) / barCount);
          for (let i = 0; i < barCount; i++) {
            const val = analyser && isPlaying ? data[i % data.length] / 255 : 0.08;
            const barH = Math.max(4, val * (h - 8));
            const x = i * (barW + gap);
            const y = h - barH;
            ctx2d.fillStyle = val > 0.55 ? '#F59E0B' : 'rgba(245, 158, 11, 0.45)';
            ctx2d.beginPath();
            ctx2d.roundRect(x, y, barW, barH, 2);
            ctx2d.fill();
          }
        }
      }
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [item, isPlaying, isExpanded]);

  // Autoplay when item or streamUrl updates
  useEffect(() => {
    const el = mediaRef.current;
    if (!el || !streamUrl) return;
    setIsBuffering(true);
    setErrorMsg(null);
    el.playbackRate = playbackRate;
    el.volume = volume;
    el.muted = muted;

    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Browser autoplay policy may pause until user taps Play
        setIsPlaying(false);
        setIsBuffering(false);
      });
    }
  }, [streamUrl]);

  const togglePlay = useCallback(async () => {
    const el = mediaRef.current;
    if (!el) return;
    initAudioGraph();
    if (audioCtxRef.current?.state === 'suspended') {
      await audioCtxRef.current.resume().catch(() => {});
    }
    if (el.paused) {
      await el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, [initAudioGraph]);

  const handleSeek = useCallback(
    (targetSec: number) => {
      const clamped = Math.max(0, Math.min(targetSec, duration || targetSec));
      const el = mediaRef.current;
      if (!el) return;

      if (effectiveMode === 'direct') {
        el.currentTime = clamped;
        setRawTime(clamped);
      } else {
        setRawTime(0);
        setSeekOffset(clamped);
      }
    },
    [duration, effectiveMode],
  );

  const jumpBy = useCallback(
    (delta: number) => {
      handleSeek(currentTime + delta);
      setSeekFeedback(delta > 0 ? `+${delta}s` : `${delta}s`);
      setTimeout(() => setSeekFeedback(null), 650);
    },
    [currentTime, handleSeek],
  );

  const currentIndex = useMemo(() => {
    if (!item) return -1;
    return queue.findIndex((q) => q.id === item.id);
  }, [item, queue]);

  const playNext = useCallback(() => {
    if (currentIndex >= 0 && currentIndex + 1 < queue.length) {
      onSelectTrack(queue[currentIndex + 1]);
    }
  }, [currentIndex, queue, onSelectTrack]);

  const playPrev = useCallback(() => {
    if (currentIndex > 0) {
      onSelectTrack(queue[currentIndex - 1]);
    } else {
      handleSeek(0);
    }
  }, [currentIndex, queue, onSelectTrack, handleSeek]);

  // Android Lockscreen & Notification Media Session integration
  useEffect(() => {
    if (!item || !('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: item.title,
      artist: `${item.container?.toUpperCase() || item.extension.toUpperCase()} · ${item.audioCodec?.toUpperCase() || 'Media'}`,
      album: 'KinoStream Library',
      artwork: item.posterUrl
        ? [{ src: item.posterUrl, sizes: '512x512', type: 'image/jpeg' }]
        : [{ src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' }],
    });
    navigator.mediaSession.setActionHandler('play', () => togglePlay());
    navigator.mediaSession.setActionHandler('pause', () => togglePlay());
    navigator.mediaSession.setActionHandler('previoustrack', () => playPrev());
    navigator.mediaSession.setActionHandler('nexttrack', () => playNext());
    navigator.mediaSession.setActionHandler('seekbackward', () => jumpBy(-10));
    navigator.mediaSession.setActionHandler('seekforward', () => jumpBy(10));
  }, [item, togglePlay, playPrev, playNext, jumpBy]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = () => {
    const el = stageRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const togglePiP = async () => {
    const el = mediaRef.current;
    if (!el) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (document.pictureInPictureEnabled && item?.mediaKind === 'video') {
        await el.requestPictureInPicture();
      }
    } catch {
      // Ignore if unsupported
    }
  };

  const handleStageTap = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const side: 'left' | 'right' = e.clientX - rect.left < rect.width / 2 ? 'left' : 'right';
    const now = Date.now();
    if (now - lastTapRef.current.time < 280 && lastTapRef.current.side === side) {
      jumpBy(side === 'left' ? -10 : 10);
      lastTapRef.current = { time: 0, side };
    } else {
      lastTapRef.current = { time: now, side };
    }
  };

  if (!item) return null;

  const isAudio = item.mediaKind === 'audio';
  const streamSummary = [
    (probedContainer || item.extension).toUpperCase(),
    videoTrack?.codec?.toUpperCase(),
    audioTracks[selectedAudioIdx]?.codec?.toUpperCase() || item.audioCodec?.toUpperCase(),
    videoTrack?.width && videoTrack?.height ? `${videoTrack.width}×${videoTrack.height}` : item.resolution,
    probedBitrate ? formatBitrate(probedBitrate) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <section
      aria-label="Media Player"
      className="rounded-2xl border border-white/[0.08] bg-[#13151A] overflow-hidden"
    >
      {/* Hidden or Visible Media Element */}
      <div
        ref={stageRef}
        className={`relative bg-[#07080A] ${isExpanded ? 'block' : 'hidden'}`}
      >
        <div
          onClick={handleStageTap}
          className="relative w-full aspect-video max-h-[540px] flex items-center justify-center overflow-hidden select-none"
        >
          <video
            ref={mediaRef}
            src={streamUrl}
            poster={item.posterUrl}
            playsInline
            crossOrigin="anonymous"
            onPlay={() => {
              setIsPlaying(true);
              setIsBuffering(false);
              initAudioGraph();
            }}
            onPause={() => setIsPlaying(false)}
            onWaiting={() => setIsBuffering(true)}
            onCanPlay={() => setIsBuffering(false)}
            onTimeUpdate={(e) => {
              const t = e.currentTarget.currentTime;
              if (Number.isFinite(t)) setRawTime(t);
            }}
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration;
              if (Number.isFinite(d) && d > 0 && effectiveMode === 'direct') {
                setDuration(d);
              }
            }}
            onEnded={playNext}
            onError={() => {
              setIsBuffering(false);
              if (modeOverride !== 'transcode' && !item.isLocalFile) {
                setModeOverride('transcode');
                setActiveModeLabel('FFmpeg Transcode');
              } else {
                setErrorMsg('Unable to decode stream. Verify server reachability or try Transcode mode.');
              }
            }}
            className={`w-full h-full object-contain ${isAudio ? 'opacity-0 absolute inset-0 pointer-events-none' : 'relative z-0'}`}
          >
            {subtitleUrl && (
              <track
                key={subtitleUrl}
                kind="subtitles"
                src={subtitleUrl}
                srcLang="en"
                label={subtitleTracks[selectedSubIdx]?.title || 'Subtitles'}
                default
              />
            )}
          </video>

          {/* Audio Player Stage Visual */}
          {isAudio && (
            <div className="relative z-10 w-full h-full flex flex-col sm:flex-row items-center justify-center gap-6 p-6 bg-gradient-to-br from-[#13151A] via-[#0D0E12] to-[#08090B]">
              <div className="w-36 h-36 sm:w-44 sm:h-44 rounded-2xl overflow-hidden border border-white/10 shrink-0 bg-[#1B1E26] flex items-center justify-center">
                {item.posterUrl ? (
                  <img
                    src={item.posterUrl}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <AudioLines className="w-14 h-14 text-amber-400/80" />
                )}
              </div>
              <div className="flex-1 max-w-md w-full text-center sm:text-left">
                <p className="text-xs font-mono text-amber-400 tracking-wide">
                  {(probedContainer || item.extension).toUpperCase()} Lossless / Audio
                </p>
                <h3 className="mt-1 text-xl sm:text-2xl font-semibold text-zinc-100 truncate">
                  {item.title}
                </h3>
                <p className="mt-1 text-xs font-mono text-zinc-400 tabular-nums">
                  {audioTracks[0]?.sampleRate ? `${(audioTracks[0].sampleRate / 1000).toFixed(1)} kHz` : '48.0 kHz'}
                  {' · '}
                  {audioTracks[0]?.channels ? `${audioTracks[0].channels}ch` : 'Stereo'}
                  {' · '}
                  {activeModeLabel}
                </p>
                <canvas
                  ref={canvasRef}
                  width={360}
                  height={56}
                  className="mt-5 w-full h-14"
                />
              </div>
            </div>
          )}

          {/* Seek Feedback Overlay */}
          {seekFeedback && (
            <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
              <span className="px-4 py-2 rounded-xl bg-black/75 text-amber-400 font-mono text-lg font-semibold tabular-nums">
                {seekFeedback}
              </span>
            </div>
          )}

          {/* Buffering Overlay */}
          {isBuffering && (
            <div className="pointer-events-none absolute top-4 right-4 z-20 rounded-lg bg-black/70 px-3 py-1.5 text-xs font-mono text-zinc-200">
              Buffering stream...
            </div>
          )}

          {/* Error Overlay */}
          {errorMsg && (
            <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/85 p-6 text-center">
              <p className="text-sm text-rose-300 max-w-md">{errorMsg}</p>
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setModeOverride('transcode');
                }}
                className="mt-4 min-h-[44px] px-5 rounded-xl bg-amber-500 text-zinc-950 font-semibold text-sm cursor-pointer"
              >
                Retry via FFmpeg Transcode
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Controls & Stream Telemetry Bar */}
      <div className="p-4 sm:p-5 space-y-3">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex items-center gap-3">
            <button
              type="button"
              onClick={onToggleExpand}
              className="min-h-[44px] min-w-[44px] rounded-xl bg-white/[0.05] hover:bg-white/[0.09] flex items-center justify-center text-zinc-300 shrink-0 cursor-pointer"
              aria-label={isExpanded ? 'Collapse player stage' : 'Expand player stage'}
            >
              {isExpanded ? <ChevronDown className="w-5 h-5" /> : isAudio ? <AudioLines className="w-5 h-5 text-amber-400" /> : <Film className="w-5 h-5 text-amber-400" />}
            </button>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-semibold text-zinc-100 truncate">
                {item.title}
              </h2>
              <p className="text-xs font-mono text-zinc-400 truncate tabular-nums">
                {streamSummary || item.name} · {activeModeLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setShowTracks((v) => !v)}
              className={`min-h-[44px] px-3 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                showTracks ? 'bg-amber-500 text-zinc-950' : 'bg-white/[0.05] text-zinc-300 hover:bg-white/[0.09]'
              }`}
              title="Audio tracks, subtitles & codec mode"
            >
              <Captions className="w-4 h-4" />
              <span className="hidden sm:inline">Streams</span>
            </button>

            <button
              type="button"
              onClick={() => setShowEq((v) => !v)}
              className={`min-h-[44px] px-3 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                showEq ? 'bg-amber-500 text-zinc-950' : 'bg-white/[0.05] text-zinc-300 hover:bg-white/[0.09]'
              }`}
              title="5-Band Equalizer"
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span className="hidden sm:inline">EQ</span>
            </button>

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] min-w-[44px] rounded-xl text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05] flex items-center justify-center cursor-pointer"
                aria-label="Close player"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Timeline Scrubber */}
        <div className="flex items-center gap-3">
          <span className="text-xs font-mono text-zinc-400 tabular-nums w-11 text-right shrink-0">
            {formatDuration(currentTime)}
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(duration || 100, 1)}
            step={0.5}
            value={Math.min(currentTime, duration || 100)}
            onChange={(e) => handleSeek(Number(e.target.value))}
            aria-label="Seek timeline"
            className="media-slider flex-1"
          />
          <span className="text-xs font-mono text-zinc-400 tabular-nums w-11 shrink-0">
            {formatDuration(duration)}
          </span>
        </div>

        {/* Transport & Utility Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={playPrev}
              className="min-h-[44px] min-w-[44px] rounded-xl text-zinc-300 hover:bg-white/[0.06] flex items-center justify-center cursor-pointer"
              aria-label="Previous track"
            >
              <SkipBack className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => jumpBy(-10)}
              className="min-h-[44px] min-w-[44px] rounded-xl text-zinc-300 hover:bg-white/[0.06] flex items-center justify-center cursor-pointer"
              aria-label="Rewind 10 seconds"
            >
              <Rewind className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={togglePlay}
              className="min-h-[44px] min-w-[48px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 flex items-center justify-center transition-colors cursor-pointer"
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current" />}
            </button>
            <button
              type="button"
              onClick={() => jumpBy(10)}
              className="min-h-[44px] min-w-[44px] rounded-xl text-zinc-300 hover:bg-white/[0.06] flex items-center justify-center cursor-pointer"
              aria-label="Forward 10 seconds"
            >
              <FastForward className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={playNext}
              disabled={currentIndex < 0 || currentIndex + 1 >= queue.length}
              className="min-h-[44px] min-w-[44px] rounded-xl text-zinc-300 hover:bg-white/[0.06] disabled:opacity-30 flex items-center justify-center cursor-pointer"
              aria-label="Next track"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            {/* Speed Control */}
            <button
              type="button"
              onClick={() => {
                const speeds = [1, 1.25, 1.5, 2, 0.5];
                const next = speeds[(speeds.indexOf(playbackRate) + 1) % speeds.length];
                setPlaybackRate(next);
                if (mediaRef.current) mediaRef.current.playbackRate = next;
              }}
              className="min-h-[44px] px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs font-mono text-zinc-300 tabular-nums cursor-pointer"
              title="Playback speed"
            >
              {playbackRate}x
            </button>

            {/* Volume */}
            <div className="hidden sm:flex items-center gap-2 px-2">
              <button
                type="button"
                onClick={() => {
                  const next = !muted;
                  setMuted(next);
                  if (mediaRef.current) mediaRef.current.muted = next;
                }}
                className="min-h-[44px] min-w-[44px] rounded-xl text-zinc-300 hover:bg-white/[0.06] flex items-center justify-center cursor-pointer"
                aria-label={muted ? 'Unmute' : 'Mute'}
              >
                {muted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setVolume(v);
                  setMuted(v === 0);
                  if (mediaRef.current) {
                    mediaRef.current.volume = v;
                    mediaRef.current.muted = v === 0;
                  }
                }}
                aria-label="Volume"
                className="media-slider w-20"
              />
            </div>

            {!isAudio && (
              <>
                <button
                  type="button"
                  onClick={togglePiP}
                  className="min-h-[44px] min-w-[44px] rounded-xl text-zinc-300 hover:bg-white/[0.06] flex items-center justify-center cursor-pointer"
                  aria-label="Picture in Picture"
                >
                  <PictureInPicture2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  className="min-h-[44px] min-w-[44px] rounded-xl text-zinc-300 hover:bg-white/[0.06] flex items-center justify-center cursor-pointer"
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                >
                  {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Stream Track & Transcode Mode Drawer */}
        {showTracks && (
          <div className="pt-3 border-t border-white/[0.07] grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <p className="text-zinc-400 font-medium mb-2">Decode Pipeline</p>
              <div className="flex flex-wrap gap-1.5">
                {(['auto', 'direct', 'remux', 'transcode'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setModeOverride(m);
                      setActiveModeLabel(
                        m === 'auto'
                          ? 'Auto Planner'
                          : m === 'direct'
                            ? 'Direct Play'
                            : m === 'remux'
                              ? 'FFmpeg Remux'
                              : 'FFmpeg Transcode',
                      );
                    }}
                    className={`min-h-[36px] px-3 rounded-lg font-medium capitalize transition-colors cursor-pointer ${
                      modeOverride === m
                        ? 'bg-amber-500 text-zinc-950'
                        : 'bg-white/[0.05] text-zinc-300 hover:bg-white/[0.1]'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="text-zinc-400 font-medium mb-2">
                Audio Tracks ({audioTracks.length || 1})
              </p>
              <div className="space-y-1.5">
                {audioTracks.length > 0 ? (
                  audioTracks.map((trk, idx) => (
                    <button
                      key={trk.index}
                      type="button"
                      onClick={() => {
                        setSeekOffset(Math.floor(currentTime));
                        setRawTime(0);
                        setSelectedAudioIdx(idx);
                      }}
                      className={`w-full text-left px-3 py-2 rounded-lg font-mono transition-colors cursor-pointer ${
                        selectedAudioIdx === idx
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                          : 'bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]'
                      }`}
                    >
                      {trk.title || `Track ${idx + 1}`} · {trk.codec.toUpperCase()}
                      {trk.language ? ` · ${trk.language.toUpperCase()}` : ''}
                    </button>
                  ))
                ) : (
                  <p className="text-zinc-500 font-mono">Default stream audio</p>
                )}
              </div>
            </div>

            <div>
              <p className="text-zinc-400 font-medium mb-2">
                Subtitles ({subtitleTracks.length})
              </p>
              {subtitleTracks.length > 0 ? (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setSubtitlesEnabled(false)}
                    className={`w-full text-left px-3 py-2 rounded-lg font-mono transition-colors cursor-pointer ${
                      !subtitlesEnabled
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                        : 'bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]'
                    }`}
                  >
                    Off
                  </button>
                  {subtitleTracks.map((sub, idx) => (
                    <button
                      key={sub.index}
                      type="button"
                      onClick={() => {
                        setSelectedSubIdx(idx);
                        setSubtitlesEnabled(true);
                      }}
                      className={`w-full text-left px-3 py-2 rounded-lg font-mono transition-colors cursor-pointer ${
                        subtitlesEnabled && selectedSubIdx === idx
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                          : 'bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]'
                      }`}
                    >
                      {sub.title || `Subtitle ${idx + 1}`} · {sub.codec.toUpperCase()}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-zinc-500 font-mono">No embedded subtitle streams</p>
              )}
            </div>
          </div>
        )}

        {/* 5-Band Graphic Equalizer Drawer */}
        {showEq && (
          <div className="pt-3 border-t border-white/[0.07]">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-medium text-zinc-300">5-Band Parametric Equalizer</p>
              <button
                type="button"
                onClick={() => setEqBands(DEFAULT_EQ_BANDS)}
                className="text-xs text-amber-400 hover:text-amber-300 cursor-pointer"
              >
                Reset Flat
              </button>
            </div>
            <div className="grid grid-cols-5 gap-3">
              {eqBands.map((band, idx) => (
                <div key={band.frequency} className="flex flex-col items-center gap-1.5">
                  <span className="text-[11px] font-mono text-amber-400 tabular-nums">
                    {band.gain > 0 ? `+${band.gain}` : band.gain} dB
                  </span>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={1}
                    value={band.gain}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setEqBands((prev) =>
                        prev.map((b, i) => (i === idx ? { ...b, gain: val } : b)),
                      );
                    }}
                    aria-label={`${band.label} equalizer band`}
                    className="media-slider w-full"
                  />
                  <span className="text-[11px] font-mono text-zinc-400">{band.label}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
