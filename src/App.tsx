import {
  AudioLines,
  ChevronRight,
  Cpu,
  Film,
  Folder,
  FolderOpen,
  Globe,
  HardDrive,
  LayoutGrid,
  List,
  ListMusic,
  Play,
  Plus,
  RefreshCw,
  Search,
  Server,
  Trash2,
  Upload,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AddServerSheet } from './components/AddServerSheet';
import { CodecMatrixView } from './components/CodecMatrixView';
import { MediaPlayerStage } from './components/MediaPlayerStage';
import { OfflineBanner } from './components/OfflineBanner';
import { PWAInstallButton } from './components/PWAInstallButton';
import type { FileServerConfig, MediaItem } from './types/media';
import { classifyMediaFile, formatBytes, formatDuration } from './utils/codecs';

type ActiveTab = 'library' | 'servers' | 'queue' | 'codecs';
type MediaFilter = 'all' | 'video' | 'audio';
type ViewMode = 'grid' | 'list';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('library');
  const [servers, setServers] = useState<FileServerConfig[]>([]);
  const [activeServerId, setActiveServerId] = useState<string>('builtin-vault');
  const [currentPath, setCurrentPath] = useState<string>('');
  const [items, setItems] = useState<MediaItem[]>([]);
  const [localDeviceItems, setLocalDeviceItems] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [browseError, setBrowseError] = useState<string | null>(null);

  const [mediaFilter, setMediaFilter] = useState<MediaFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');

  const [currentItem, setCurrentItem] = useState<MediaItem | null>(null);
  const [isPlayerExpanded, setIsPlayerExpanded] = useState<boolean>(true);
  const [queue, setQueue] = useState<MediaItem[]>([]);
  const [addServerOpen, setAddServerOpen] = useState<boolean>(false);

  const quickFileInputRef = useRef<HTMLInputElement | null>(null);

  const fetchServers = useCallback(async () => {
    try {
      const res = await fetch('/api/servers');
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.servers)) {
        setServers(data.servers);
      }
    } catch {
      // handled on browse
    }
  }, []);

  const browseDirectory = useCallback(async (serverId: string, dirPath: string) => {
    if (serverId === 'local-device') {
      setLoading(false);
      setBrowseError(null);
      return;
    }
    setLoading(true);
    setBrowseError(null);
    try {
      const res = await fetch(
        `/api/browse?serverId=${encodeURIComponent(serverId)}&path=${encodeURIComponent(dirPath)}`,
      );
      const data = await res.json();
      if (!res.ok) {
        setBrowseError(data.error || 'Failed to read directory from file server');
        setItems([]);
      } else {
        setItems(Array.isArray(data.items) ? data.items : []);
      }
    } catch {
      setBrowseError('Unable to reach file server API');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchServers();
  }, [fetchServers]);

  useEffect(() => {
    browseDirectory(activeServerId, currentPath);
  }, [activeServerId, currentPath, browseDirectory]);

  const handleSelectServer = (serverId: string) => {
    setActiveServerId(serverId);
    setCurrentPath('');
    setActiveTab('library');
  };

  const handleLocalFilesSelected = (fileList: FileList) => {
    const created: MediaItem[] = [];
    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i];
      const { mediaKind, extension } = classifyMediaFile(file.name);
      if (mediaKind === 'other') continue;
      const url = URL.createObjectURL(file);
      created.push({
        id: `local-${Date.now()}-${i}`,
        serverId: 'local-device',
        name: file.name,
        title: file.name.replace(/\.[^.]+$/, '').replace(/[._-]+/g, ' '),
        path: file.name,
        isDirectory: false,
        size: file.size,
        mediaKind,
        extension,
        container: extension,
        playbackMode: 'direct',
        isLocalFile: true,
        localObjectUrl: url,
      });
    }
    if (created.length > 0) {
      setLocalDeviceItems((prev) => [...created, ...prev]);
      setActiveServerId('local-device');
      setCurrentPath('');
      setActiveTab('library');
      handlePlayItem(created[0], created);
    }
  };

  const sourceItems = useMemo(() => {
    return activeServerId === 'local-device' ? localDeviceItems : items;
  }, [activeServerId, localDeviceItems, items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sourceItems.filter((item) => {
      if (item.isDirectory) {
        return !q || item.name.toLowerCase().includes(q);
      }
      if (mediaFilter !== 'all' && item.mediaKind !== mediaFilter) {
        return false;
      }
      if (q) {
        return (
          item.title.toLowerCase().includes(q) ||
          item.name.toLowerCase().includes(q) ||
          (item.videoCodec || '').toLowerCase().includes(q) ||
          (item.audioCodec || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [sourceItems, mediaFilter, searchQuery]);

  const handlePlayItem = (item: MediaItem, customPool?: MediaItem[]) => {
    if (item.isDirectory) {
      setCurrentPath(item.path);
      return;
    }
    setCurrentItem(item);
    setIsPlayerExpanded(true);
    const pool = (customPool || filteredItems).filter((x) => !x.isDirectory);
    if (pool.length > 0) {
      setQueue(pool);
    } else {
      setQueue((prev) => (prev.some((q) => q.id === item.id) ? prev : [...prev, item]));
    }
  };

  const handleAddToQueue = (e: React.MouseEvent, item: MediaItem) => {
    e.stopPropagation();
    setQueue((prev) => (prev.some((q) => q.id === item.id) ? prev : [...prev, item]));
  };

  const handleDeleteServer = async (id: string) => {
    const res = await fetch(`/api/servers/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) {
      setServers((prev) => prev.filter((s) => s.id !== id));
      if (activeServerId === id) {
        setActiveServerId('builtin-vault');
        setCurrentPath('');
      }
    }
  };

  const activeServer = useMemo(() => {
    if (activeServerId === 'local-device') {
      return {
        id: 'local-device',
        name: 'Device Storage',
        protocol: 'local-path' as const,
        url: 'Browser / Android Local Files',
      };
    }
    return servers.find((s) => s.id === activeServerId) || servers[0];
  }, [servers, activeServerId]);

  const pathSegments = useMemo(() => {
    return currentPath.split('/').filter(Boolean);
  }, [currentPath]);

  const renderServerIcon = (protocol: string) => {
    if (protocol === 'webdav') return <Server className="w-4 h-4 shrink-0" />;
    if (protocol === 'http-index') return <Globe className="w-4 h-4 shrink-0" />;
    return <HardDrive className="w-4 h-4 shrink-0" />;
  };

  return (
    <div className="min-h-screen bg-[#0B0C0E] text-zinc-100 pb-20 md:pb-8">
      <input
        ref={quickFileInputRef}
        type="file"
        multiple
        accept="video/*,audio/*,.mkv,.avi,.flv,.wmv,.ts,.flac,.alac,.ac3,.dts,.opus,.ogg"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleLocalFilesSelected(e.target.files);
          }
        }}
        className="hidden"
      />

      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 h-[54px] border-b border-white/[0.08] bg-[#0B0C0E]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line brand mark */}
          <button
            type="button"
            onClick={() => setActiveTab('library')}
            className="text-lg font-display font-bold tracking-tight text-zinc-100 whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2.5"
          >
            <img
              src="/icon.svg"
              alt=""
              className="w-6 h-6 rounded-md shrink-0"
            />
            <span>KinoStream</span>
          </button>

          {/* Zone 2: Clean single-line navigation links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {([
              ['library', 'Library'],
              ['servers', 'Servers'],
              ['queue', `Queue${queue.length ? ` (${queue.length})` : ''}`],
              ['codecs', 'Codecs'],
            ] as const).map(([tabId, label]) => (
              <button
                key={tabId}
                type="button"
                onClick={() => setActiveTab(tabId)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === tabId
                    ? 'text-amber-400 border-b border-amber-400'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Primary Action + Conditional PWA Install */}
          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => setAddServerOpen(true)}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Connect Server</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Layout */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 lg:py-6 grid grid-cols-1 lg:grid-cols-[248px_1fr] gap-6 items-start">
        {/* Desktop Sidebar Rail */}
        <aside className="hidden lg:flex flex-col gap-6 sticky top-[76px]">
          <div className="rounded-2xl border border-white/[0.08] bg-[#13151A] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">
                File Servers
              </h2>
              <button
                type="button"
                onClick={() => setAddServerOpen(true)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-amber-400 hover:bg-white/[0.06] cursor-pointer"
                aria-label="Add file server"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1">
              {servers.map((srv) => {
                const active = activeServerId === srv.id && activeTab === 'library';
                return (
                  <button
                    key={srv.id}
                    type="button"
                    onClick={() => handleSelectServer(srv.id)}
                    className={`w-full min-h-[42px] px-3 rounded-xl flex items-center justify-between gap-2 text-left text-sm transition-colors cursor-pointer ${
                      active
                        ? 'bg-amber-500/15 text-amber-300'
                        : 'text-zinc-300 hover:bg-white/[0.05]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      {renderServerIcon(srv.protocol)}
                      <span className="truncate font-medium">{srv.name}</span>
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  if (localDeviceItems.length > 0) {
                    handleSelectServer('local-device');
                  } else {
                    quickFileInputRef.current?.click();
                  }
                }}
                className={`w-full min-h-[42px] px-3 rounded-xl flex items-center justify-between gap-2 text-left text-sm transition-colors cursor-pointer ${
                  activeServerId === 'local-device' && activeTab === 'library'
                    ? 'bg-amber-500/15 text-amber-300'
                    : 'text-zinc-300 hover:bg-white/[0.05]'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <FolderOpen className="w-4 h-4 shrink-0" />
                  <span className="truncate font-medium">
                    Device Storage{localDeviceItems.length ? ` (${localDeviceItems.length})` : ''}
                  </span>
                </span>
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#13151A] p-4 space-y-2">
            <h2 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-2">
              Media Type
            </h2>
            {([
              ['all', 'All Media', LayoutGrid],
              ['video', 'Cinema & Video', Film],
              ['audio', 'Lossless & Audio', AudioLines],
            ] as const).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setMediaFilter(key);
                  setActiveTab('library');
                }}
                className={`w-full min-h-[40px] px-3 rounded-xl flex items-center gap-2.5 text-sm transition-colors cursor-pointer ${
                  mediaFilter === key
                    ? 'bg-white/[0.08] text-zinc-100 font-medium'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </aside>

        {/* Main Content Column */}
        <main className="min-w-0 space-y-6">
          {/* Active Player Stage */}
          {currentItem && (
            <MediaPlayerStage
              item={currentItem}
              queue={queue}
              onSelectTrack={(track) => handlePlayItem(track)}
              onClose={() => setCurrentItem(null)}
              isExpanded={isPlayerExpanded}
              onToggleExpand={() => setIsPlayerExpanded((v) => !v)}
            />
          )}

          {activeTab === 'library' && (
            <section className="space-y-4">
              {/* Mobile/Tablet Server Switcher & Filter Toolbar */}
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  {/* Breadcrumb */}
                  <div className="flex items-center gap-1.5 text-sm min-w-0 overflow-x-auto">
                    <button
                      type="button"
                      onClick={() => setCurrentPath('')}
                      className="font-semibold text-zinc-100 hover:text-amber-400 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {activeServer?.name || 'Library'}
                    </button>
                    {pathSegments.map((seg, idx) => {
                      const target = pathSegments.slice(0, idx + 1).join('/');
                      return (
                        <React.Fragment key={target}>
                          <ChevronRight className="w-4 h-4 text-zinc-500 shrink-0" />
                          <button
                            type="button"
                            onClick={() => setCurrentPath(target)}
                            className="text-zinc-300 hover:text-amber-400 transition-colors whitespace-nowrap cursor-pointer"
                          >
                            {seg}
                          </button>
                        </React.Fragment>
                      );
                    })}
                  </div>

                  {/* Quick Actions */}
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => quickFileInputRef.current?.click()}
                      className="min-h-[40px] px-3 rounded-xl border border-white/10 bg-[#13151A] hover:bg-white/[0.06] text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5 text-amber-400" />
                      <span>Open Device File</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => browseDirectory(activeServerId, currentPath)}
                      className="min-h-[40px] min-w-[40px] rounded-xl border border-white/10 bg-[#13151A] hover:bg-white/[0.06] text-zinc-300 flex items-center justify-center cursor-pointer"
                      aria-label="Refresh directory"
                    >
                      <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                    </button>

                    <div className="flex items-center p-1 rounded-xl border border-white/10 bg-[#13151A]">
                      <button
                        type="button"
                        onClick={() => setViewMode('grid')}
                        className={`min-h-[32px] min-w-[34px] rounded-lg flex items-center justify-center cursor-pointer ${
                          viewMode === 'grid' ? 'bg-white/10 text-amber-400' : 'text-zinc-400'
                        }`}
                        aria-label="Grid view"
                      >
                        <LayoutGrid className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode('list')}
                        className={`min-h-[32px] min-w-[34px] rounded-lg flex items-center justify-center cursor-pointer ${
                          viewMode === 'list' ? 'bg-white/10 text-amber-400' : 'text-zinc-400'
                        }`}
                        aria-label="List view"
                      >
                        <List className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Search + Filter Bar */}
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter by title, codec (HEVC, FLAC, AC-3, Opus)..."
                      className="w-full min-h-[44px] rounded-xl border border-white/[0.08] bg-[#13151A] pl-10 pr-4 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  {/* Mobile Server & Filter Selector */}
                  <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                    <div className="lg:hidden flex items-center gap-1 p-1 rounded-xl border border-white/[0.08] bg-[#13151A]">
                      {servers.map((srv) => (
                        <button
                          key={srv.id}
                          type="button"
                          onClick={() => handleSelectServer(srv.id)}
                          className={`min-h-[34px] px-3 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                            activeServerId === srv.id
                              ? 'bg-amber-500 text-zinc-950'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {srv.name}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1 p-1 rounded-xl border border-white/[0.08] bg-[#13151A] shrink-0">
                      {(['all', 'video', 'audio'] as const).map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setMediaFilter(f)}
                          className={`min-h-[34px] px-3 rounded-lg text-xs font-medium capitalize whitespace-nowrap cursor-pointer ${
                            mediaFilter === f
                              ? 'bg-white/10 text-amber-400'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Browse Error */}
              {browseError && (
                <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 flex items-center justify-between gap-4">
                  <p className="text-sm text-rose-200">{browseError}</p>
                  <button
                    type="button"
                    onClick={() => browseDirectory(activeServerId, currentPath)}
                    className="min-h-[40px] px-4 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-xs font-medium text-rose-100 cursor-pointer shrink-0"
                  >
                    Retry
                  </button>
                </div>
              )}

              {/* Loading Skeleton */}
              {loading && (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                  {[1, 2, 3].map((n) => (
                    <div
                      key={n}
                      className="rounded-2xl border border-white/[0.06] bg-[#13151A] h-52 animate-pulse"
                    />
                  ))}
                </div>
              )}

              {/* Empty State */}
              {!loading && !browseError && filteredItems.length === 0 && (
                <div className="rounded-2xl border border-white/[0.08] bg-[#13151A] p-10 text-center space-y-3">
                  <FolderOpen className="w-10 h-10 text-zinc-500 mx-auto" />
                  <h3 className="text-base font-semibold text-zinc-200">
                    No playable media in this location
                  </h3>
                  <p className="text-sm text-zinc-400 max-w-md mx-auto">
                    Connect a WebDAV or HTTP directory server, navigate to another folder, or open video and audio files directly from your device.
                  </p>
                </div>
              )}

              {/* Media Grid / List */}
              {!loading && filteredItems.length > 0 && viewMode === 'grid' && (
                <div className="space-y-5">
                  {/* Directories */}
                  {filteredItems.some((i) => i.isDirectory) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                      {filteredItems
                        .filter((i) => i.isDirectory)
                        .map((dir) => (
                          <button
                            key={dir.id}
                            type="button"
                            onClick={() => handlePlayItem(dir)}
                            className="min-h-[60px] px-4 py-3 rounded-2xl border border-white/[0.08] bg-[#13151A] hover:bg-[#191C23] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-xl bg-amber-500/12 flex items-center justify-center text-amber-400 shrink-0">
                                <Folder className="w-5 h-5" />
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-zinc-100 truncate">
                                  {dir.name}
                                </p>
                                <p className="text-xs text-zinc-500">Folder</p>
                              </div>
                            </div>
                            <ChevronRight className="w-4 h-4 text-zinc-500 shrink-0" />
                          </button>
                        ))}
                    </div>
                  )}

                  {/* Playable Media Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                    {filteredItems
                      .filter((i) => !i.isDirectory)
                      .map((item) => {
                        const isCurrent = currentItem?.id === item.id;
                        const specs = [
                          (item.container || item.extension).toUpperCase(),
                          item.videoCodec?.toUpperCase(),
                          item.audioCodec?.toUpperCase(),
                          item.resolution,
                          item.duration ? formatDuration(item.duration) : null,
                          item.size ? formatBytes(item.size) : null,
                        ]
                          .filter(Boolean)
                          .join(' · ');

                        return (
                          <article
                            key={item.id}
                            onClick={() => handlePlayItem(item)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handlePlayItem(item);
                              }
                            }}
                            className={`group rounded-2xl border overflow-hidden transition-colors cursor-pointer flex flex-col ${
                              isCurrent
                                ? 'border-amber-500/60 bg-[#191B22]'
                                : 'border-white/[0.08] bg-[#13151A] hover:bg-[#181B22]'
                            }`}
                          >
                            <div className="relative aspect-video bg-[#0C0D10] overflow-hidden flex items-center justify-center">
                              {item.posterUrl ? (
                                <img
                                  src={item.posterUrl}
                                  alt={item.title}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                                />
                              ) : (
                                <div className="w-full h-full bg-gradient-to-br from-[#171A21] to-[#0B0C0E] flex items-center justify-center">
                                  {item.mediaKind === 'audio' ? (
                                    <AudioLines className="w-10 h-10 text-amber-400/70" />
                                  ) : (
                                    <Film className="w-10 h-10 text-zinc-500" />
                                  )}
                                </div>
                              )}
                              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                              <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
                                <span className="text-[11px] font-mono text-zinc-200 tabular-nums">
                                  {item.playbackMode === 'transcode'
                                    ? 'FFmpeg Transcode'
                                    : item.playbackMode === 'remux'
                                      ? 'FFmpeg Remux'
                                      : 'Direct Play'}
                                </span>
                                <span className="w-9 h-9 rounded-full bg-amber-500 text-zinc-950 flex items-center justify-center shadow-md">
                                  <Play className="w-4 h-4 fill-current ml-0.5" />
                                </span>
                              </div>
                            </div>

                            <div className="p-4 flex-1 flex flex-col justify-between gap-2.5">
                              <div>
                                <h3 className="text-sm font-semibold text-zinc-100 truncate">
                                  {item.title}
                                </h3>
                                <p className="mt-1 text-xs font-mono text-zinc-400 truncate tabular-nums">
                                  {specs}
                                </p>
                              </div>
                              <div className="flex items-center justify-between pt-1">
                                <span className="text-[11px] font-mono text-zinc-500 truncate">
                                  {item.name}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => handleAddToQueue(e, item)}
                                  className="min-h-[32px] px-2.5 rounded-lg text-xs text-zinc-300 hover:text-amber-400 hover:bg-white/[0.06] shrink-0 cursor-pointer"
                                >
                                  + Queue
                                </button>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                  </div>
                </div>
              )}

              {!loading && filteredItems.length > 0 && viewMode === 'list' && (
                <div className="rounded-2xl border border-white/[0.08] bg-[#13151A] divide-y divide-white/[0.06] overflow-hidden">
                  {filteredItems.map((item) => {
                    const isCurrent = currentItem?.id === item.id;
                    const specs = item.isDirectory
                      ? 'Directory'
                      : [
                          (item.container || item.extension).toUpperCase(),
                          item.videoCodec?.toUpperCase(),
                          item.audioCodec?.toUpperCase(),
                          item.resolution,
                          item.duration ? formatDuration(item.duration) : null,
                          item.size ? formatBytes(item.size) : null,
                        ]
                          .filter(Boolean)
                          .join(' · ');

                    return (
                      <div
                        key={item.id}
                        onClick={() => handlePlayItem(item)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handlePlayItem(item);
                          }
                        }}
                        className={`min-h-[64px] px-4 py-3 flex items-center justify-between gap-4 cursor-pointer transition-colors ${
                          isCurrent ? 'bg-amber-500/10' : 'hover:bg-white/[0.04]'
                        }`}
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-white/[0.05] flex items-center justify-center shrink-0 text-amber-400">
                            {item.isDirectory ? (
                              <Folder className="w-5 h-5" />
                            ) : item.mediaKind === 'audio' ? (
                              <AudioLines className="w-5 h-5" />
                            ) : (
                              <Film className="w-5 h-5" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-zinc-100 truncate">
                              {item.isDirectory ? item.name : item.title}
                            </p>
                            <p className="text-xs font-mono text-zinc-400 truncate tabular-nums">
                              {specs}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {!item.isDirectory && (
                            <button
                              type="button"
                              onClick={(e) => handleAddToQueue(e, item)}
                              className="min-h-[36px] px-3 rounded-lg text-xs text-zinc-300 hover:bg-white/[0.08] cursor-pointer"
                            >
                              + Queue
                            </button>
                          )}
                          <ChevronRight className="w-4 h-4 text-zinc-500" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {activeTab === 'servers' && (
            <section className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-white/[0.07]">
                <div>
                  <h2 className="text-xl font-semibold text-zinc-100">
                    Connected File Servers
                  </h2>
                  <p className="text-sm text-zinc-400 mt-1">
                    Stream media seamlessly from WebDAV shares, HTTP directory indexes, host folders, or local Android storage.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAddServerOpen(true)}
                  className="min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-sm inline-flex items-center gap-2 self-start cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Server</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {servers.map((srv) => (
                  <div
                    key={srv.id}
                    className="rounded-2xl border border-white/[0.08] bg-[#13151A] p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-11 h-11 rounded-xl bg-amber-500/12 text-amber-400 flex items-center justify-center shrink-0">
                          {renderServerIcon(srv.protocol)}
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-base font-semibold text-zinc-100 truncate">
                            {srv.name}
                          </h3>
                          <p className="text-xs font-mono text-zinc-400 truncate mt-0.5">
                            {srv.protocol.toUpperCase()} · {srv.url === 'builtin' ? 'Built-in Multi-Codec Sample Vault' : srv.url}
                          </p>
                        </div>
                      </div>

                      {srv.id !== 'builtin-vault' && (
                        <button
                          type="button"
                          onClick={() => handleDeleteServer(srv.id)}
                          className="min-h-[40px] min-w-[40px] rounded-xl text-zinc-400 hover:text-rose-400 hover:bg-white/[0.06] flex items-center justify-center cursor-pointer"
                          aria-label={`Remove ${srv.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-white/[0.06]">
                      <span className="text-xs text-emerald-400 font-medium">
                        Ready to stream
                      </span>
                      <button
                        type="button"
                        onClick={() => handleSelectServer(srv.id)}
                        className="min-h-[40px] px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-xs font-medium text-zinc-100 cursor-pointer"
                      >
                        Browse Library
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {activeTab === 'queue' && (
            <section className="space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-white/[0.07]">
                <div>
                  <h2 className="text-xl font-semibold text-zinc-100">Playback Queue</h2>
                  <p className="text-sm text-zinc-400 mt-1 tabular-nums">
                    {queue.length} queued {queue.length === 1 ? 'item' : 'items'}
                  </p>
                </div>
                {queue.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setQueue([])}
                    className="min-h-[40px] px-3.5 rounded-xl border border-white/10 bg-[#13151A] hover:bg-white/[0.06] text-xs font-medium text-zinc-300 cursor-pointer"
                  >
                    Clear Queue
                  </button>
                )}
              </div>

              {queue.length === 0 ? (
                <div className="rounded-2xl border border-white/[0.08] bg-[#13151A] p-10 text-center space-y-2">
                  <ListMusic className="w-9 h-9 text-zinc-500 mx-auto" />
                  <p className="text-sm font-medium text-zinc-300">Queue is empty</p>
                  <p className="text-xs text-zinc-500">
                    Play any video or audio track from your connected servers to build a continuous playback queue.
                  </p>
                </div>
              ) : (
                <div className="rounded-2xl border border-white/[0.08] bg-[#13151A] divide-y divide-white/[0.06] overflow-hidden">
                  {queue.map((item, idx) => {
                    const isCurrent = currentItem?.id === item.id;
                    return (
                      <div
                        key={item.id}
                        onClick={() => handlePlayItem(item)}
                        className={`min-h-[60px] px-4 py-3 flex items-center justify-between gap-4 cursor-pointer transition-colors ${
                          isCurrent ? 'bg-amber-500/12' : 'hover:bg-white/[0.04]'
                        }`}
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <span className="w-6 text-xs font-mono text-zinc-500 tabular-nums text-center shrink-0">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p className={`text-sm font-medium truncate ${isCurrent ? 'text-amber-400' : 'text-zinc-100'}`}>
                              {item.title}
                            </p>
                            <p className="text-xs font-mono text-zinc-400 truncate tabular-nums">
                              {(item.container || item.extension).toUpperCase()}
                              {item.videoCodec ? ` · ${item.videoCodec.toUpperCase()}` : ''}
                              {item.audioCodec ? ` · ${item.audioCodec.toUpperCase()}` : ''}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setQueue((prev) => prev.filter((q) => q.id !== item.id));
                          }}
                          className="min-h-[40px] min-w-[40px] rounded-xl text-zinc-500 hover:text-rose-400 flex items-center justify-center cursor-pointer"
                          aria-label={`Remove ${item.title} from queue`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {activeTab === 'codecs' && <CodecMatrixView />}
        </main>
      </div>

      {/* Android / Mobile Bottom Thumb Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-[56px] pb-safe border-t border-white/[0.08] bg-[#0B0C0E]/95 backdrop-blur-md grid grid-cols-4 items-center"
      >
        {([
          ['library', 'Library', Film],
          ['servers', 'Servers', Server],
          ['queue', 'Queue', ListMusic],
          ['codecs', 'Codecs', Cpu],
        ] as const).map(([tabId, label, Icon]) => {
          const active = activeTab === tabId;
          return (
            <button
              key={tabId}
              type="button"
              onClick={() => setActiveTab(tabId)}
              className={`h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                active ? 'text-amber-400' : 'text-zinc-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-medium tracking-tight">{label}</span>
            </button>
          );
        })}
      </nav>

      <AddServerSheet
        open={addServerOpen}
        onClose={() => setAddServerOpen(false)}
        onServerAdded={(srv) => {
          setServers((prev) => [...prev, srv]);
          handleSelectServer(srv.id);
        }}
        onLocalFilesSelected={handleLocalFilesSelected}
      />

      <OfflineBanner />
    </div>
  );
}
