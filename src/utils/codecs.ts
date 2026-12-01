export interface ClientCodecCheck {
  id: string;
  label: string;
  category: 'video' | 'audio' | 'container';
  mime: string;
  nativeSupported: boolean;
  bridgeMode: 'Direct Play' | 'FFmpeg Remux' | 'FFmpeg Transcode';
}

export function detectClientCodecs(): ClientCodecCheck[] {
  if (typeof document === 'undefined') return [];
  const video = document.createElement('video');
  const audio = document.createElement('audio');

  const checkVideo = (mime: string): boolean => {
    const can = video.canPlayType(mime);
    const mse = typeof MediaSource !== 'undefined' && MediaSource.isTypeSupported(mime);
    return can === 'probably' || can === 'maybe' || mse;
  };

  const checkAudio = (mime: string): boolean => {
    const can = audio.canPlayType(mime);
    const mse = typeof MediaSource !== 'undefined' && MediaSource.isTypeSupported(mime);
    return can === 'probably' || can === 'maybe' || mse;
  };

  const specs: Array<{
    id: string;
    label: string;
    category: 'video' | 'audio' | 'container';
    mime: string;
    fallback: 'FFmpeg Remux' | 'FFmpeg Transcode';
  }> = [
    { id: 'h264', label: 'H.264 / AVC', category: 'video', mime: 'video/mp4; codecs="avc1.42E01E"', fallback: 'FFmpeg Transcode' },
    { id: 'hevc', label: 'H.265 / HEVC', category: 'video', mime: 'video/mp4; codecs="hvc1.1.6.L93.B0"', fallback: 'FFmpeg Transcode' },
    { id: 'vp9', label: 'VP9', category: 'video', mime: 'video/webm; codecs="vp9"', fallback: 'FFmpeg Transcode' },
    { id: 'av1', label: 'AV1', category: 'video', mime: 'video/mp4; codecs="av01.0.04M.08"', fallback: 'FFmpeg Transcode' },
    { id: 'aac', label: 'AAC-LC', category: 'audio', mime: 'audio/mp4; codecs="mp4a.40.2"', fallback: 'FFmpeg Transcode' },
    { id: 'flac', label: 'FLAC Lossless', category: 'audio', mime: 'audio/flac', fallback: 'FFmpeg Transcode' },
    { id: 'opus', label: 'Opus', category: 'audio', mime: 'audio/ogg; codecs="opus"', fallback: 'FFmpeg Transcode' },
    { id: 'vorbis', label: 'Ogg Vorbis', category: 'audio', mime: 'audio/ogg; codecs="vorbis"', fallback: 'FFmpeg Transcode' },
    { id: 'mp3', label: 'MP3 (MPEG-1 L3)', category: 'audio', mime: 'audio/mpeg', fallback: 'FFmpeg Transcode' },
    { id: 'ac3', label: 'Dolby AC-3', category: 'audio', mime: 'audio/mp4; codecs="ac-3"', fallback: 'FFmpeg Transcode' },
    { id: 'eac3', label: 'Dolby E-AC-3', category: 'audio', mime: 'audio/mp4; codecs="ec-3"', fallback: 'FFmpeg Transcode' },
    { id: 'wav', label: 'PCM / WAV', category: 'audio', mime: 'audio/wav', fallback: 'FFmpeg Transcode' },
    { id: 'mp4', label: 'MP4 / M4V', category: 'container', mime: 'video/mp4', fallback: 'FFmpeg Remux' },
    { id: 'webm', label: 'WebM', category: 'container', mime: 'video/webm', fallback: 'FFmpeg Remux' },
    { id: 'mkv', label: 'Matroska (MKV)', category: 'container', mime: 'video/x-matroska', fallback: 'FFmpeg Remux' },
  ];

  return specs.map((spec) => {
    const supported =
      spec.category === 'audio' ? checkAudio(spec.mime) : checkVideo(spec.mime);
    return {
      id: spec.id,
      label: spec.label,
      category: spec.category,
      mime: spec.mime,
      nativeSupported: supported,
      bridgeMode: supported ? 'Direct Play' : spec.fallback,
    };
  });
}

const CLIENT_VIDEO_EXTS = new Set([
  'mp4', 'm4v', 'mkv', 'webm', 'avi', 'mov', 'ts', 'm2ts', 'flv', 'wmv', 'mpg', 'mpeg', '3gp', 'ogv',
]);

const CLIENT_AUDIO_EXTS = new Set([
  'flac', 'mp3', 'aac', 'm4a', 'ogg', 'opus', 'wav', 'alac', 'aiff', 'wma', 'ac3', 'dts', 'ape', 'wv',
]);

export function classifyMediaFile(filename: string): {
  mediaKind: 'video' | 'audio' | 'other';
  extension: string;
} {
  const dotIdx = filename.lastIndexOf('.');
  const ext = dotIdx >= 0 ? filename.slice(dotIdx + 1).toLowerCase() : '';
  if (CLIENT_VIDEO_EXTS.has(ext)) return { mediaKind: 'video', extension: ext };
  if (CLIENT_AUDIO_EXTS.has(ext)) return { mediaKind: 'audio', extension: ext };
  return { mediaKind: 'other', extension: ext };
}

export function formatDuration(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export function formatBitrate(bps?: number): string {
  if (!bps || bps <= 0) return '—';
  if (bps >= 1_000_000) return `${(bps / 1_000_000).toFixed(1)} Mbps`;
  return `${Math.round(bps / 1000)} kbps`;
}
