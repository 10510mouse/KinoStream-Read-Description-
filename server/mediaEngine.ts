import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { MediaItem, MediaStreamTrack, ServerProtocol } from '../src/types/media.ts';

const execFileAsync = promisify(execFile);

export const MEDIA_VAULT_DIR = path.resolve(process.cwd(), 'media-vault');

const VIDEO_EXTS = new Set([
  'mp4', 'm4v', 'mkv', 'webm', 'avi', 'mov', 'ts', 'm2ts', 'flv', 'wmv', 'mpg', 'mpeg', '3gp', 'ogv',
]);

const AUDIO_EXTS = new Set([
  'flac', 'mp3', 'aac', 'm4a', 'ogg', 'opus', 'wav', 'alac', 'aiff', 'wma', 'ac3', 'dts', 'ape', 'wv',
]);

export function classifyMediaFile(filename: string): {
  mediaKind: 'video' | 'audio' | 'other';
  extension: string;
} {
  const ext = path.extname(filename).replace(/^\./, '').toLowerCase();
  if (VIDEO_EXTS.has(ext)) return { mediaKind: 'video', extension: ext };
  if (AUDIO_EXTS.has(ext)) return { mediaKind: 'audio', extension: ext };
  return { mediaKind: 'other', extension: ext };
}

export function cleanTitleFromFilename(filename: string): string {
  const base = path.basename(filename, path.extname(filename));
  return base.replace(/[._-]+/g, ' ').trim();
}

export function getMimeType(ext: string): string {
  const map: Record<string, string> = {
    mp4: 'video/mp4',
    m4v: 'video/mp4',
    webm: 'video/webm',
    ogv: 'video/ogg',
    mov: 'video/quicktime',
    mkv: 'video/x-matroska',
    avi: 'video/x-msvideo',
    ts: 'video/mp2t',
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    aac: 'audio/aac',
    flac: 'audio/flac',
    ogg: 'audio/ogg',
    opus: 'audio/opus',
    wav: 'audio/wav',
  };
  return map[ext.toLowerCase()] || 'application/octet-stream';
}

export async function ensureSampleMediaVault(): Promise<void> {
  const moviesDir = path.join(MEDIA_VAULT_DIR, 'Cinema Reels');
  const audioDir = path.join(MEDIA_VAULT_DIR, 'Lossless Audio');
  fs.mkdirSync(moviesDir, { recursive: true });
  fs.mkdirSync(audioDir, { recursive: true });

  const alpineImg = path.resolve(process.cwd(), 'src/assets/images/cinema_alpine_reel_1796160925682.jpg');
  const studioImg = path.resolve(process.cwd(), 'src/assets/images/cinema_studio_reel_1796160926459.jpg');
  const tapeImg = path.resolve(process.cwd(), 'src/assets/images/album_nocturne_tape_1796160927825.jpg');
  const echoImg = path.resolve(process.cwd(), 'src/assets/images/album_submerged_echo_1796160927518.jpg');

  const srtPath = path.join(moviesDir, 'Alpine_Nocturne_HEVC_AC3.srt');
  if (!fs.existsSync(srtPath)) {
    fs.writeFileSync(
      srtPath,
      [
        '1',
        '00:00:00,500 --> 00:00:04,500',
        'Alpine Nocturne — Mastered in 10-bit HEVC with Dolby AC-3 audio',
        '',
        '2',
        '00:00:05,000 --> 00:00:09,500',
        'Streamed seamlessly through KinoStream Universal Codec Bridge',
        '',
        '3',
        '00:00:10,000 --> 00:00:14,500',
        'Switch audio tracks or inspect stream telemetry in real time',
        '',
      ].join('\n'),
      'utf8',
    );
  }

  const mkvOut = path.join(moviesDir, 'Alpine_Nocturne_HEVC_AC3.mkv');
  if (!fs.existsSync(mkvOut) && fs.existsSync(alpineImg)) {
    await runFfmpeg([
      '-y',
      '-loop', '1', '-t', '15', '-i', alpineImg,
      '-f', 'lavfi', '-t', '15', '-i', 'sine=frequency=110:sample_rate=48000',
      '-f', 'lavfi', '-t', '15', '-i', 'sine=frequency=220:sample_rate=48000',
      '-i', srtPath,
      '-filter_complex',
      '[0:v]scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,eq=brightness=0.02:contrast=1.04[v];[1:a]volume=0.18,afade=t=in:ss=0:d=1,afade=t=out:st=13:d=2[a1];[2:a]volume=0.15,afade=t=in:ss=0:d=1,afade=t=out:st=13:d=2[a2]',
      '-map', '[v]', '-map', '[a1]', '-map', '[a2]', '-map', '3:0',
      '-c:v', 'libx265', '-preset', 'ultrafast', '-crf', '28', '-tag:v', 'hvc1',
      '-c:a:0', 'ac3', '-b:a:0', '384k',
      '-c:a:1', 'aac', '-b:a:1', '192k',
      '-c:s', 'srt',
      '-metadata:s:a:0', 'language=eng', '-metadata:s:a:0', 'title=Master AC-3 Surround',
      '-metadata:s:a:1', 'language=eng', '-metadata:s:a:1', 'title=Studio AAC Stereo',
      '-metadata:s:s:0', 'language=eng', '-metadata:s:s:0', 'title=English SDH',
      '-metadata', 'title=Alpine Nocturne (HEVC / AC-3)',
      mkvOut,
    ]);
  }

  const webmOut = path.join(moviesDir, 'Analog_Studio_VP9_Opus.webm');
  if (!fs.existsSync(webmOut) && fs.existsSync(studioImg)) {
    await runFfmpeg([
      '-y',
      '-loop', '1', '-t', '14', '-i', studioImg,
      '-f', 'lavfi', '-t', '14', '-i', 'anoisesrc=color=pink:amplitude=0.06:sample_rate=48000',
      '-f', 'lavfi', '-t', '14', '-i', 'sine=frequency=164.81:sample_rate=48000',
      '-filter_complex',
      '[0:v]scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720[v];[1:a][2:a]amix=inputs=2:weights=0.25 0.18,afade=t=in:ss=0:d=1,afade=t=out:st=12:d=2[a]',
      '-map', '[v]', '-map', '[a]',
      '-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '900k',
      '-c:a', 'libopus', '-b:a', '128k',
      '-metadata', 'title=Analog Mastering Session (VP9 / Opus)',
      webmOut,
    ]);
  }

  const mp4Out = path.join(moviesDir, 'Highway_Broadcast_H264.mp4');
  if (!fs.existsSync(mp4Out) && fs.existsSync(alpineImg)) {
    await runFfmpeg([
      '-y',
      '-loop', '1', '-t', '12', '-i', alpineImg,
      '-f', 'lavfi', '-t', '12', '-i', 'sine=frequency=196:sample_rate=48000',
      '-filter_complex',
      '[0:v]scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720[v];[1:a]volume=0.18,afade=t=in:ss=0:d=0.8,afade=t=out:st=10.5:d=1.5[a]',
      '-map', '[v]', '-map', '[a]',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
      '-c:a', 'aac', '-b:a', '192k',
      '-metadata', 'title=Highway Broadcast Reel (H.264 / AAC)',
      mp4Out,
    ]);
  }

  const flacOut = path.join(audioDir, 'Nocturne_Tape_Master.flac');
  if (!fs.existsSync(flacOut) && fs.existsSync(tapeImg)) {
    await runFfmpeg([
      '-y',
      '-f', 'lavfi', '-t', '18', '-i', 'sine=frequency=146.83:sample_rate=48000',
      '-f', 'lavfi', '-t', '18', '-i', 'sine=frequency=220.00:sample_rate=48000',
      '-f', 'lavfi', '-t', '18', '-i', 'sine=frequency=293.66:sample_rate=48000',
      '-i', tapeImg,
      '-filter_complex',
      '[0:a][1:a][2:a]amix=inputs=3:weights=0.35 0.25 0.2,afade=t=in:ss=0:d=1.5,afade=t=out:st=16:d=2[a]',
      '-map', '[a]', '-map', '3:v',
      '-c:a', 'flac', '-sample_fmt', 's32',
      '-c:v', 'mjpeg', '-disposition:v', 'attached_pic',
      '-metadata', 'title=Nocturne Tape Master',
      '-metadata', 'artist=Ampex Studio Ensemble',
      '-metadata', 'album=Magnetic Tape Studies',
      flacOut,
    ]);
  }

  const oggOut = path.join(audioDir, 'Submerged_Echoes_Vorbis.ogg');
  if (!fs.existsSync(oggOut)) {
    await runFfmpeg([
      '-y',
      '-f', 'lavfi', '-t', '16', '-i', 'sine=frequency=130.81:sample_rate=48000',
      '-f', 'lavfi', '-t', '16', '-i', 'sine=frequency=196.00:sample_rate=48000',
      '-filter_complex',
      '[0:a][1:a]amix=inputs=2:weights=0.3 0.2,aecho=0.8:0.88:60:0.4,afade=t=in:ss=0:d=1.2,afade=t=out:st=14:d=2[a]',
      '-map', '[a]',
      '-c:a', 'libvorbis', '-q:a', '6',
      '-metadata', 'title=Submerged Echoes',
      '-metadata', 'artist=Brutalist Acoustics',
      '-metadata', 'album=Concrete Resonance',
      oggOut,
    ]);
  }

  const wavOut = path.join(audioDir, 'Studio_Impulse_PCM24.wav');
  if (!fs.existsSync(wavOut) && fs.existsSync(echoImg)) {
    await runFfmpeg([
      '-y',
      '-f', 'lavfi', '-t', '12', '-i', 'sine=frequency=174.61:sample_rate=48000',
      '-f', 'lavfi', '-t', '12', '-i', 'sine=frequency=261.63:sample_rate=48000',
      '-filter_complex',
      '[0:a][1:a]amix=inputs=2:weights=0.28 0.2,afade=t=in:ss=0:d=1,afade=t=out:st=10:d=2[a]',
      '-map', '[a]',
      '-c:a', 'pcm_s24le',
      '-metadata', 'title=Studio Impulse 24-bit PCM',
      wavOut,
    ]);
  }
}

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', args, { stdio: 'ignore' });
    proc.on('error', reject);
    proc.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with code ${code}`));
    });
  });
}

export async function probeMediaSource(
  sourceUrlOrPath: string,
  headers?: Record<string, string>,
): Promise<{
  container: string;
  duration: number;
  bitrate: number;
  tracks: MediaStreamTrack[];
  videoCodec?: string;
  audioCodec?: string;
  resolution?: string;
}> {
  const args = [
    '-v', 'quiet',
    '-print_format', 'json',
    '-show_format',
    '-show_streams',
  ];

  if (headers && Object.keys(headers).length > 0 && /^https?:\/\//i.test(sourceUrlOrPath)) {
    const headerStr = Object.entries(headers)
      .map(([k, v]) => `${k}: ${v}`)
      .join('\r\n') + '\r\n';
    args.push('-headers', headerStr);
  }

  args.push(sourceUrlOrPath);

  const { stdout } = await execFileAsync('ffprobe', args, { timeout: 15000 });
  const parsed = JSON.parse(stdout);

  const tracks: MediaStreamTrack[] = [];
  let videoCodec: string | undefined;
  let audioCodec: string | undefined;
  let resolution: string | undefined;

  for (const s of parsed.streams || []) {
    if (s.codec_type === 'video' && s.disposition?.attached_pic !== 1) {
      const track: MediaStreamTrack = {
        index: s.index,
        type: 'video',
        codec: s.codec_name || 'unknown',
        codecLongName: s.codec_long_name,
        width: s.width,
        height: s.height,
        fps: s.avg_frame_rate,
        bitrate: s.bit_rate ? Number(s.bit_rate) : undefined,
        pixFmt: s.pix_fmt,
      };
      tracks.push(track);
      if (!videoCodec) {
        videoCodec = track.codec;
        if (s.width && s.height) resolution = `${s.width}x${s.height}`;
      }
    } else if (s.codec_type === 'audio') {
      const track: MediaStreamTrack = {
        index: s.index,
        type: 'audio',
        codec: s.codec_name || 'unknown',
        codecLongName: s.codec_long_name,
        language: s.tags?.language,
        title: s.tags?.title,
        channels: s.channels,
        channelLayout: s.channel_layout,
        sampleRate: s.sample_rate ? Number(s.sample_rate) : undefined,
        bitrate: s.bit_rate ? Number(s.bit_rate) : undefined,
      };
      tracks.push(track);
      if (!audioCodec) {
        audioCodec = track.codec;
      }
    } else if (s.codec_type === 'subtitle') {
      tracks.push({
        index: s.index,
        type: 'subtitle',
        codec: s.codec_name || 'sub',
        codecLongName: s.codec_long_name,
        language: s.tags?.language,
        title: s.tags?.title,
      });
    }
  }

  const fmt = parsed.format || {};
  return {
    container: (fmt.format_name || 'unknown').split(',')[0],
    duration: fmt.duration ? Number(fmt.duration) : 0,
    bitrate: fmt.bit_rate ? Number(fmt.bit_rate) : 0,
    tracks,
    videoCodec,
    audioCodec,
    resolution,
  };
}

export function determineRecommendedPlaybackMode(
  ext: string,
  videoCodec?: string,
  audioCodec?: string,
  mediaKind?: 'video' | 'audio' | 'folder' | 'other',
): 'direct' | 'remux' | 'transcode' {
  const e = ext.toLowerCase();
  const vc = (videoCodec || '').toLowerCase();
  const ac = (audioCodec || '').toLowerCase();

  if (mediaKind === 'audio') {
    const directAudio = new Set(['mp3', 'aac', 'm4a', 'flac', 'ogg', 'opus', 'wav']);
    const directAudioCodecs = new Set(['mp3', 'aac', 'flac', 'opus', 'vorbis', 'pcm_s16le', 'pcm_s24le']);
    if (directAudio.has(e) && (!ac || directAudioCodecs.has(ac))) {
      return 'direct';
    }
    return 'transcode';
  }

  // Video playback
  const nativeContainer = e === 'mp4' || e === 'm4v' || e === 'webm';
  const h264 = vc === 'h264' || vc === 'avc1';
  const vp = vc === 'vp8' || vc === 'vp9';
  const nativeAudio = !ac || ac === 'aac' || ac === 'mp3' || ac === 'opus' || ac === 'vorbis';

  if (nativeContainer && (h264 || vp) && nativeAudio) {
    return 'direct';
  }
  if ((h264 || vc === 'av1') && !nativeContainer && nativeAudio) {
    return 'remux';
  }
  if (h264 && !nativeAudio) {
    return 'remux'; // Video copy, transcode audio to AAC
  }
  return 'transcode';
}

export function inferPosterForVaultFile(relPath: string): string | undefined {
  const lower = relPath.toLowerCase();
  if (lower.includes('alpine') || lower.includes('highway')) {
    return '/src/assets/images/cinema_alpine_reel_1796160925682.jpg';
  }
  if (lower.includes('studio')) {
    return '/src/assets/images/cinema_studio_reel_1796160926459.jpg';
  }
  if (lower.includes('nocturne_tape') || lower.includes('tape')) {
    return '/src/assets/images/album_nocturne_tape_1796160927825.jpg';
  }
  if (lower.includes('submerged') || lower.includes('impulse')) {
    return '/src/assets/images/album_submerged_echo_1796160927518.jpg';
  }
  return undefined;
}

export async function listLocalDirectory(
  rootDir: string,
  relPath: string,
  serverId: string,
  protocol: ServerProtocol,
  probeFiles = true,
): Promise<MediaItem[]> {
  const cleanRel = relPath.replace(/^\/+/, '');
  const targetDir = path.resolve(rootDir, cleanRel);

  // Prevent escaping rootDir for vault protocol
  if (protocol === 'vault' && !targetDir.startsWith(rootDir)) {
    throw new Error('Access outside media vault is not permitted');
  }

  if (!fs.existsSync(targetDir)) {
    return [];
  }

  const entries = fs.readdirSync(targetDir, { withFileTypes: true });
  const items: MediaItem[] = [];

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const fullPath = path.join(targetDir, entry.name);
    const entryRel = cleanRel ? `${cleanRel}/${entry.name}` : entry.name;
    const stat = fs.statSync(fullPath);

    if (entry.isDirectory()) {
      items.push({
        id: `${serverId}:${entryRel}`,
        serverId,
        name: entry.name,
        title: cleanTitleFromFilename(entry.name),
        path: entryRel,
        isDirectory: true,
        size: 0,
        modifiedAt: stat.mtime.toISOString(),
        mediaKind: 'folder',
        extension: '',
      });
      continue;
    }

    const { mediaKind, extension } = classifyMediaFile(entry.name);
    if (mediaKind === 'other') continue;

    let probeData: Awaited<ReturnType<typeof probeMediaSource>> | null = null;
    if (probeFiles) {
      try {
        probeData = await probeMediaSource(fullPath);
      } catch {
        probeData = null;
      }
    }

    const playbackMode = determineRecommendedPlaybackMode(
      extension,
      probeData?.videoCodec,
      probeData?.audioCodec,
      mediaKind,
    );

    items.push({
      id: `${serverId}:${entryRel}`,
      serverId,
      name: entry.name,
      title: cleanTitleFromFilename(entry.name),
      path: entryRel,
      isDirectory: false,
      size: stat.size,
      modifiedAt: stat.mtime.toISOString(),
      mediaKind,
      extension,
      container: probeData?.container || extension,
      duration: probeData?.duration || 0,
      bitrate: probeData?.bitrate || 0,
      videoCodec: probeData?.videoCodec,
      audioCodec: probeData?.audioCodec,
      resolution: probeData?.resolution,
      tracks: probeData?.tracks || [],
      playbackMode,
      posterUrl: protocol === 'vault' ? inferPosterForVaultFile(entryRel) : undefined,
    });
  }

  return items.sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export function buildBasicAuthHeader(username?: string, password?: string): Record<string, string> {
  if (!username) return {};
  const token = Buffer.from(`${username}:${password || ''}`).toString('base64');
  return { Authorization: `Basic ${token}` };
}

export function validateRemoteUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are supported');
  }
  const host = parsed.hostname.toLowerCase();
  if (host === '169.254.169.254' || host === 'metadata.google.internal') {
    throw new Error('Access to cloud metadata endpoints is blocked');
  }
  return parsed;
}

export async function browseWebDavDirectory(
  baseUrl: string,
  relPath: string,
  serverId: string,
  username?: string,
  password?: string,
): Promise<MediaItem[]> {
  const base = validateRemoteUrl(baseUrl);
  const normalizedBase = base.toString().replace(/\/+$/, '');
  const cleanRel = relPath.replace(/^\/+/, '');
  const targetUrl = cleanRel ? `${normalizedBase}/${cleanRel}` : `${normalizedBase}/`;

  const res = await fetch(targetUrl, {
    method: 'PROPFIND',
    headers: {
      Depth: '1',
      'Content-Type': 'application/xml',
      ...buildBasicAuthHeader(username, password),
    },
    body: `<?xml version="1.0" encoding="utf-8" ?>
<D:propfind xmlns:D="DAV:">
  <D:prop>
    <D:displayname/>
    <D:getcontentlength/>
    <D:getlastmodified/>
    <D:resourcetype/>
  </D:prop>
</D:propfind>`,
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok && res.status !== 207) {
    throw new Error(`WebDAV server responded with HTTP ${res.status}`);
  }

  const xml = await res.text();
  const responses = xml.match(/<(?:[a-zA-Z0-9_-]+:)?response\b[\s\S]*?<\/(?:[a-zA-Z0-9_-]+:)?response>/gi) || [];
  const targetPathname = new URL(targetUrl).pathname.replace(/\/+$/, '');
  const items: MediaItem[] = [];

  for (const block of responses) {
    const hrefMatch = block.match(/<(?:[a-zA-Z0-9_-]+:)?href[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?href>/i);
    if (!hrefMatch) continue;
    const rawHref = hrefMatch[1].trim();
    const resolvedHref = new URL(rawHref, targetUrl);
    const hrefPathname = resolvedHref.pathname.replace(/\/+$/, '');
    if (hrefPathname === targetPathname) continue; // skip self

    const decodedName = decodeURIComponent(hrefPathname.split('/').pop() || '');
    if (!decodedName || decodedName.startsWith('.')) continue;

    const isCollection = /<(?:[a-zA-Z0-9_-]+:)?collection\s*\/?>/i.test(block);
    const sizeMatch = block.match(/<(?:[a-zA-Z0-9_-]+:)?getcontentlength[^>]*>(\d+)<\/(?:[a-zA-Z0-9_-]+:)?getcontentlength>/i);
    const modMatch = block.match(/<(?:[a-zA-Z0-9_-]+:)?getlastmodified[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?getlastmodified>/i);

    const entryRel = cleanRel ? `${cleanRel.replace(/\/+$/, '')}/${decodedName}` : decodedName;

    if (isCollection) {
      items.push({
        id: `${serverId}:${entryRel}`,
        serverId,
        name: decodedName,
        title: cleanTitleFromFilename(decodedName),
        path: entryRel,
        isDirectory: true,
        size: 0,
        modifiedAt: modMatch?.[1]?.trim(),
        mediaKind: 'folder',
        extension: '',
      });
      continue;
    }

    const { mediaKind, extension } = classifyMediaFile(decodedName);
    if (mediaKind === 'other') continue;

    items.push({
      id: `${serverId}:${entryRel}`,
      serverId,
      name: decodedName,
      title: cleanTitleFromFilename(decodedName),
      path: entryRel,
      isDirectory: false,
      size: sizeMatch ? Number(sizeMatch[1]) : 0,
      modifiedAt: modMatch?.[1]?.trim(),
      mediaKind,
      extension,
      container: extension,
      playbackMode: determineRecommendedPlaybackMode(extension, undefined, undefined, mediaKind),
    });
  }

  return items.sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export async function browseHttpIndexDirectory(
  baseUrl: string,
  relPath: string,
  serverId: string,
  username?: string,
  password?: string,
): Promise<MediaItem[]> {
  const base = validateRemoteUrl(baseUrl);
  const normalizedBase = base.toString().replace(/\/+$/, '');
  const cleanRel = relPath.replace(/^\/+/, '');
  const targetUrl = cleanRel ? `${normalizedBase}/${cleanRel.replace(/\/+$/, '')}/` : `${normalizedBase}/`;

  const res = await fetch(targetUrl, {
    headers: {
      Accept: 'application/json, text/html;q=0.9',
      ...buildBasicAuthHeader(username, password),
    },
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    throw new Error(`HTTP file server responded with ${res.status}`);
  }

  const contentType = res.headers.get('content-type') || '';
  const body = await res.text();
  const items: MediaItem[] = [];
  const seen = new Set<string>();

  if (contentType.includes('application/json')) {
    const json = JSON.parse(body);
    const list = Array.isArray(json) ? json : Array.isArray(json.items) ? json.items : [];
    for (const row of list) {
      const name = String(row.name || row.filename || '');
      if (!name || seen.has(name)) continue;
      seen.add(name);
      const isDir = Boolean(row.isDirectory || row.type === 'directory' || name.endsWith('/'));
      const cleanName = name.replace(/\/+$/, '');
      const entryRel = cleanRel ? `${cleanRel.replace(/\/+$/, '')}/${cleanName}` : cleanName;
      if (isDir) {
        items.push({
          id: `${serverId}:${entryRel}`,
          serverId,
          name: cleanName,
          title: cleanTitleFromFilename(cleanName),
          path: entryRel,
          isDirectory: true,
          size: 0,
          mediaKind: 'folder',
          extension: '',
        });
      } else {
        const { mediaKind, extension } = classifyMediaFile(cleanName);
        if (mediaKind === 'other') continue;
        items.push({
          id: `${serverId}:${entryRel}`,
          serverId,
          name: cleanName,
          title: cleanTitleFromFilename(cleanName),
          path: entryRel,
          isDirectory: false,
          size: Number(row.size || 0),
          mediaKind,
          extension,
          container: extension,
          playbackMode: determineRecommendedPlaybackMode(extension, undefined, undefined, mediaKind),
        });
      }
    }
    return items;
  }

  // Parse Apache / Nginx / Caddy / Python http.server HTML autoindex links
  const linkRegex = /<a\s+[^>]*href=["']([^"'#?]+)["'][^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = linkRegex.exec(body)) !== null) {
    const href = match[1].trim();
    if (!href || href === '../' || href === './' || href === '/' || href.startsWith('..')) continue;
    if (href.startsWith('mailto:') || href.startsWith('javascript:')) continue;

    const resolved = new URL(href, targetUrl);
    const pathName = resolved.pathname;
    const isDir = href.endsWith('/');
    const rawSegment = pathName.replace(/\/+$/, '').split('/').pop() || '';
    const name = decodeURIComponent(rawSegment);
    if (!name || name.startsWith('.') || seen.has(name)) continue;
    seen.add(name);

    const entryRel = cleanRel ? `${cleanRel.replace(/\/+$/, '')}/${name}` : name;

    if (isDir) {
      items.push({
        id: `${serverId}:${entryRel}`,
        serverId,
        name,
        title: cleanTitleFromFilename(name),
        path: entryRel,
        isDirectory: true,
        size: 0,
        mediaKind: 'folder',
        extension: '',
      });
    } else {
      const { mediaKind, extension } = classifyMediaFile(name);
      if (mediaKind === 'other') continue;
      items.push({
        id: `${serverId}:${entryRel}`,
        serverId,
        name,
        title: cleanTitleFromFilename(name),
        path: entryRel,
        isDirectory: false,
        size: 0,
        mediaKind,
        extension,
        container: extension,
        playbackMode: determineRecommendedPlaybackMode(extension, undefined, undefined, mediaKind),
      });
    }
  }

  return items.sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}
