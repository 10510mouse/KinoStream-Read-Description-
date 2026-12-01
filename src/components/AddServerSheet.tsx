import { FolderOpen, Globe, HardDrive, Server, Upload, X } from 'lucide-react';
import React, { useRef, useState } from 'react';
import type { FileServerConfig, ServerProtocol } from '../types/media';

interface AddServerSheetProps {
  open: boolean;
  onClose: () => void;
  onServerAdded: (server: FileServerConfig) => void;
  onLocalFilesSelected: (files: FileList) => void;
}

export const AddServerSheet: React.FC<AddServerSheetProps> = ({
  open,
  onClose,
  onServerAdded,
  onLocalFilesSelected,
}) => {
  const [protocol, setProtocol] = useState<Exclude<ServerProtocol, 'vault'>>('webdav');
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch('/api/servers/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ protocol, url, username, password }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setTestResult({ ok: true, text: data.message || 'Connection verified' });
      } else {
        setTestResult({ ok: false, text: data.error || 'Could not reach file server' });
      }
    } catch {
      setTestResult({ ok: false, text: 'Network error while reaching server' });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setTestResult(null);
    try {
      const res = await fetch('/api/servers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, protocol, url, username, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTestResult({ ok: false, text: data.error || 'Failed to save server' });
        return;
      }
      onServerAdded(data.server);
      setName('');
      setUrl('');
      setUsername('');
      setPassword('');
      setTestResult(null);
      onClose();
    } catch {
      setTestResult({ ok: false, text: 'Failed to connect to local API' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/70 backdrop-blur-sm p-0 md:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-server-title"
    >
      <div className="w-full max-w-lg rounded-t-3xl md:rounded-2xl border border-white/10 bg-[#13151A] p-5 sm:p-6 max-h-[90vh] overflow-y-auto">
        <div className="w-10 h-1.5 rounded-full bg-zinc-700 mx-auto mb-4 md:hidden" />

        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 id="add-server-title" className="text-lg font-semibold text-zinc-100">
              Connect File Server
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Hook up WebDAV, HTTP index servers, host directories, or local device media.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-xl text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] flex items-center justify-center cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Protocol Tabs */}
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#0B0C0E] border border-white/[0.06] mb-5">
          <button
            type="button"
            onClick={() => {
              setProtocol('webdav');
              setTestResult(null);
            }}
            className={`min-h-[40px] rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              protocol === 'webdav' ? 'bg-[#1D2028] text-amber-400' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Server className="w-3.5 h-3.5" />
            <span>WebDAV</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setProtocol('http-index');
              setTestResult(null);
            }}
            className={`min-h-[40px] rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              protocol === 'http-index' ? 'bg-[#1D2028] text-amber-400' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>HTTP Index</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setProtocol('local-path');
              setTestResult(null);
            }}
            className={`min-h-[40px] rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              protocol === 'local-path' ? 'bg-[#1D2028] text-amber-400' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <HardDrive className="w-3.5 h-3.5" />
            <span>Local Folder</span>
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">
              Server Label
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                protocol === 'webdav'
                  ? 'Home Synology NAS'
                  : protocol === 'http-index'
                    ? 'Nginx Media Share'
                    : 'External SSD Library'
              }
              className="w-full min-h-[44px] rounded-xl border border-white/10 bg-[#0B0C0E] px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">
              {protocol === 'local-path' ? 'Host Directory Path' : 'Server URL'}
            </label>
            <input
              type={protocol === 'local-path' ? 'text' : 'url'}
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder={
                protocol === 'webdav'
                  ? 'https://nas.example.com/remote.php/dav/files/media'
                  : protocol === 'http-index'
                    ? 'http://192.168.1.50:8080/movies/'
                    : '/mnt/media/movies'
              }
              className="w-full min-h-[44px] rounded-xl border border-white/10 bg-[#0B0C0E] px-3.5 text-sm font-mono text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500"
            />
          </div>

          {protocol !== 'local-path' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Username (optional)
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="media_user"
                  className="w-full min-h-[44px] rounded-xl border border-white/10 bg-[#0B0C0E] px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Password (optional)
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full min-h-[44px] rounded-xl border border-white/10 bg-[#0B0C0E] px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>
          )}

          {testResult && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs border ${
                testResult.ok
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
              }`}
            >
              {testResult.text}
            </div>
          )}

          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              disabled={!url.trim() || testing}
              onClick={handleTest}
              className="min-h-[44px] px-4 rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-xs font-medium text-zinc-200 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              {testing ? 'Testing...' : 'Test Connection'}
            </button>
            <button
              type="submit"
              disabled={!name.trim() || !url.trim() || saving}
              className="flex-1 min-h-[44px] px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-sm disabled:opacity-40 transition-colors cursor-pointer"
            >
              {saving ? 'Connecting...' : 'Save Server'}
            </button>
          </div>
        </form>

        {/* Direct Android / Local Device File Picker */}
        <div className="mt-6 pt-5 border-t border-white/[0.08]">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="video/*,audio/*,.mkv,.avi,.flv,.wmv,.ts,.flac,.alac,.ac3,.dts,.opus,.ogg"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onLocalFilesSelected(e.target.files);
                onClose();
              }
            }}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full min-h-[48px] px-4 rounded-xl border border-white/10 bg-[#0B0C0E] hover:bg-white/[0.05] flex items-center justify-between text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <FolderOpen className="w-5 h-5 text-amber-400 shrink-0" />
              <div>
                <p className="text-sm font-medium text-zinc-100">Open Local Device Files</p>
                <p className="text-xs text-zinc-400">
                  Play MKV, MP4, WebM, FLAC, Opus, or WAV directly from Android storage
                </p>
              </div>
            </div>
            <Upload className="w-4 h-4 text-zinc-400 shrink-0" />
          </button>
        </div>
      </div>
    </div>
  );
};
