import { CheckCircle2, Download, Layers, Smartphone } from 'lucide-react';
import React, { useMemo } from 'react';
import { detectClientCodecs } from '../utils/codecs';

export const CodecMatrixView: React.FC = () => {
  const codecs = useMemo(() => detectClientCodecs(), []);
  const videoCodecs = codecs.filter((c) => c.category === 'video');
  const audioCodecs = codecs.filter((c) => c.category === 'audio');
  const containers = codecs.filter((c) => c.category === 'container');

  const renderGroup = (title: string, items: typeof codecs) => (
    <div className="rounded-2xl border border-white/[0.08] bg-[#13151A] overflow-hidden">
      <div className="px-5 py-3.5 border-b border-white/[0.07]">
        <h3 className="text-sm font-semibold text-zinc-100">{title}</h3>
      </div>
      <div className="divide-y divide-white/[0.06]">
        {items.map((item) => (
          <div
            key={item.id}
            className="px-5 py-3 flex items-center justify-between gap-4 text-xs sm:text-sm"
          >
            <div className="min-w-0">
              <p className="font-medium text-zinc-200 truncate">{item.label}</p>
              <p className="text-[11px] font-mono text-zinc-500 truncate">{item.mime}</p>
            </div>
            <div className="text-right shrink-0 flex items-center gap-2">
              <CheckCircle2
                className={`w-4 h-4 shrink-0 ${
                  item.nativeSupported ? 'text-emerald-400' : 'text-amber-400'
                }`}
              />
              <span
                className={`font-mono text-xs ${
                  item.nativeSupported ? 'text-emerald-300' : 'text-amber-300'
                }`}
              >
                {item.bridgeMode}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-white/[0.07]">
        <div>
          <h2 className="text-xl font-semibold text-zinc-100">
            Universal Codec Pipeline
          </h2>
          <p className="text-sm text-zinc-400 mt-1 max-w-2xl">
            Media files unsupported by your device browser are remuxed or transcoded on the fly via the server FFmpeg bridge for uninterrupted playback.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {renderGroup('Video Codecs', videoCodecs)}
        {renderGroup('Audio Codecs', audioCodecs)}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {renderGroup('Media Containers', containers)}

        {/* Native Android Studio Export Card */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#13151A] p-5 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5 text-amber-400">
              <Smartphone className="w-5 h-5" />
              <span className="text-xs font-mono uppercase tracking-wider">
                Native Android Companion
              </span>
            </div>
            <h3 className="text-lg font-semibold text-zinc-100">
              Android Media3 + FFmpeg Kotlin Source
            </h3>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Need direct SMB2/3 LAN share streaming and offline hardware decoding on Android without a proxy? Export a ready-to-build Android Studio Jetpack Compose project powered by AndroidX Media3 ExoPlayer, NextLib FFmpeg extensions, and jcifs-ng.
            </p>
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-zinc-400 pt-1">
              <Layers className="w-3.5 h-3.5 text-zinc-500" />
              <span>Media3 1.5.1 · NextLib FFmpeg · jcifs-ng SMB3 · WebDAV</span>
            </div>
          </div>

          <a
            href="/api/android-project"
            download="KinoStream-Android-Media3.zip"
            className="min-h-[44px] px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors self-start"
          >
            <Download className="w-4 h-4" />
            <span>Download Android Studio Project (.zip)</span>
          </a>
        </div>
      </div>
    </div>
  );
};
