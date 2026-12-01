export type ServerProtocol = 'vault' | 'webdav' | 'http-index' | 'local-path';

export interface FileServerConfig {
  id: string;
  name: string;
  protocol: ServerProtocol;
  url: string; // URL for webdav/http-index, filesystem path for local-path, 'builtin' for vault
  username?: string;
  password?: string;
  status?: 'connected' | 'unreachable' | 'checking';
  lastScannedAt?: number;
}

export interface MediaStreamTrack {
  index: number;
  type: 'video' | 'audio' | 'subtitle';
  codec: string;
  codecLongName?: string;
  language?: string;
  title?: string;
  width?: number;
  height?: number;
  fps?: string;
  bitrate?: number;
  channels?: number;
  channelLayout?: string;
  sampleRate?: number;
  pixFmt?: string;
}

export interface MediaItem {
  id: string;
  serverId: string;
  name: string;
  title: string;
  path: string; // relative path or remote URL
  isDirectory: boolean;
  size: number;
  modifiedAt?: string;
  mediaKind: 'video' | 'audio' | 'folder' | 'other';
  extension: string;
  container?: string;
  duration?: number;
  bitrate?: number;
  videoCodec?: string;
  audioCodec?: string;
  resolution?: string;
  posterUrl?: string;
  tracks?: MediaStreamTrack[];
  playbackMode?: 'direct' | 'remux' | 'transcode';
  isLocalFile?: boolean;
  localObjectUrl?: string;
}

export interface CodecCapabilityReport {
  container: string;
  videoCodec: string;
  audioCodec: string;
  nativePlayable: boolean;
  recommendedMode: 'direct' | 'remux' | 'transcode';
  reason: string;
}

export interface EqBand {
  frequency: number;
  label: string;
  gain: number; // -12 to +12 dB
}
