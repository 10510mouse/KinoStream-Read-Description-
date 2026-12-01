import 'dotenv/config';
import express from 'express';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { buildAndroidMedia3ProjectZip } from './server/androidExport.ts';
import {
  MEDIA_VAULT_DIR,
  browseHttpIndexDirectory,
  browseWebDavDirectory,
  buildBasicAuthHeader,
  classifyMediaFile,
  determineRecommendedPlaybackMode,
  ensureSampleMediaVault,
  getMimeType,
  listLocalDirectory,
  probeMediaSource,
  validateRemoteUrl,
} from './server/mediaEngine.ts';
import type { FileServerConfig, ServerProtocol } from './src/types/media.ts';

const PORT = Number(process.env.PORT) || 3000;
const SERVERS_FILE = path.resolve(process.cwd(), '.kinostream-servers.json');

const BUILTIN_VAULT_SERVER: FileServerConfig = {
  id: 'builtin-vault',
  name: 'Studio Media Vault',
  protocol: 'vault',
  url: 'builtin',
  status: 'connected',
};

function loadServers(): FileServerConfig[] {
  try {
    if (fs.existsSync(SERVERS_FILE)) {
      const raw = JSON.parse(fs.readFileSync(SERVERS_FILE, 'utf8'));
      if (Array.isArray(raw)) {
        const custom = raw.filter((s) => s && s.id && s.id !== BUILTIN_VAULT_SERVER.id);
        return [BUILTIN_VAULT_SERVER, ...custom];
      }
    }
  } catch {
    // fallback to default
  }
  return [BUILTIN_VAULT_SERVER];
}

function saveServers(servers: FileServerConfig[]): void {
  const custom = servers.filter((s) => s.id !== BUILTIN_VAULT_SERVER.id);
  fs.writeFileSync(SERVERS_FILE, JSON.stringify(custom, null, 2), 'utf8');
}

function sanitizeServerForClient(server: FileServerConfig) {
  return {
    id: server.id,
    name: server.name,
    protocol: server.protocol,
    url: server.url,
    username: server.username || '',
    hasPassword: Boolean(server.password),
    status: server.status || 'connected',
    lastScannedAt: server.lastScannedAt,
  };
}

function resolveServerTarget(
  server: FileServerConfig,
  relPath: string,
): { isRemote: boolean; target: string; headers?: Record<string, string> } {
  const cleanRel = relPath.replace(/^\/+/, '');
  if (server.protocol === 'vault') {
    const full = path.resolve(MEDIA_VAULT_DIR, cleanRel);
    if (!full.startsWith(MEDIA_VAULT_DIR)) {
      throw new Error('Invalid vault path');
    }
    return { isRemote: false, target: full };
  }
  if (server.protocol === 'local-path') {
    const root = path.resolve(server.url);
    const full = cleanRel ? path.resolve(root, cleanRel) : root;
    if (!full.startsWith(root)) {
      throw new Error('Invalid local path');
    }
    return { isRemote: false, target: full };
  }
  const base = validateRemoteUrl(server.url).toString().replace(/\/+$/, '');
  const encodedRel = cleanRel
    .split('/')
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const remoteUrl = encodedRel ? `${base}/${encodedRel}` : `${base}/`;
  return {
    isRemote: true,
    target: remoteUrl,
    headers: buildBasicAuthHeader(server.username, server.password),
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const vaultReadyPromise = ensureSampleMediaVault().catch((err) => {
    console.error('Sample media vault initialization error:', err);
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/servers', (_req, res) => {
    const servers = loadServers();
    res.json({ servers: servers.map(sanitizeServerForClient) });
  });

  app.post('/api/servers/test', async (req, res) => {
    try {
      const { protocol, url, username, password } = req.body as {
        protocol: ServerProtocol;
        url: string;
        username?: string;
        password?: string;
      };

      if (protocol === 'vault') {
        await vaultReadyPromise;
        return res.json({ ok: true, message: 'Built-in multi-codec vault ready' });
      }

      if (protocol === 'local-path') {
        const resolved = path.resolve(String(url || '').trim());
        if (!resolved || !fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
          return res.status(400).json({ ok: false, error: 'Directory does not exist on server host' });
        }
        const entries = fs.readdirSync(resolved);
        return res.json({ ok: true, message: `Accessible (${entries.length} entries found)` });
      }

      if (protocol === 'webdav') {
        const items = await browseWebDavDirectory(url, '', 'test', username, password);
        return res.json({ ok: true, message: `Connected via WebDAV (${items.length} media items/folders)` });
      }

      if (protocol === 'http-index') {
        const items = await browseHttpIndexDirectory(url, '', 'test', username, password);
        return res.json({ ok: true, message: `Connected via HTTP Index (${items.length} media items/folders)` });
      }

      return res.status(400).json({ ok: false, error: 'Unsupported server protocol' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Connection failed';
      return res.status(400).json({ ok: false, error: msg });
    }
  });

  app.post('/api/servers', async (req, res) => {
    try {
      const { name, protocol, url, username, password } = req.body as {
        name: string;
        protocol: ServerProtocol;
        url: string;
        username?: string;
        password?: string;
      };

      if (!name?.trim() || !url?.trim()) {
        return res.status(400).json({ error: 'Server name and URL/path are required' });
      }

      if (protocol === 'webdav' || protocol === 'http-index') {
        validateRemoteUrl(url.trim());
      } else if (protocol === 'local-path') {
        const resolved = path.resolve(url.trim());
        if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
          return res.status(400).json({ error: 'Local directory path does not exist' });
        }
      } else {
        return res.status(400).json({ error: 'Invalid protocol' });
      }

      const servers = loadServers();
      const newServer: FileServerConfig = {
        id: `srv-${Date.now().toString(36)}`,
        name: name.trim(),
        protocol,
        url: protocol === 'local-path' ? path.resolve(url.trim()) : url.trim(),
        username: username?.trim() || undefined,
        password: password || undefined,
        status: 'connected',
        lastScannedAt: Date.now(),
      };
      servers.push(newServer);
      saveServers(servers);
      return res.status(201).json({ server: sanitizeServerForClient(newServer) });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to add server' });
    }
  });

  app.delete('/api/servers/:id', (req, res) => {
    const { id } = req.params;
    if (id === BUILTIN_VAULT_SERVER.id) {
      return res.status(400).json({ error: 'Cannot remove built-in media vault' });
    }
    const servers = loadServers();
    const filtered = servers.filter((s) => s.id !== id);
    saveServers(filtered);
    return res.json({ ok: true });
  });

  app.get('/api/browse', async (req, res) => {
    try {
      const serverId = String(req.query.serverId || BUILTIN_VAULT_SERVER.id);
      const relPath = String(req.query.path || '');
      const servers = loadServers();
      const server = servers.find((s) => s.id === serverId);
      if (!server) {
        return res.status(404).json({ error: 'Server not found' });
      }

      if (server.protocol === 'vault') {
        await vaultReadyPromise;
        const items = await listLocalDirectory(MEDIA_VAULT_DIR, relPath, server.id, 'vault', true);
        return res.json({ server: sanitizeServerForClient(server), path: relPath, items });
      }

      if (server.protocol === 'local-path') {
        const items = await listLocalDirectory(server.url, relPath, server.id, 'local-path', true);
        return res.json({ server: sanitizeServerForClient(server), path: relPath, items });
      }

      if (server.protocol === 'webdav') {
        const items = await browseWebDavDirectory(
          server.url,
          relPath,
          server.id,
          server.username,
          server.password,
        );
        return res.json({ server: sanitizeServerForClient(server), path: relPath, items });
      }

      if (server.protocol === 'http-index') {
        const items = await browseHttpIndexDirectory(
          server.url,
          relPath,
          server.id,
          server.username,
          server.password,
        );
        return res.json({ server: sanitizeServerForClient(server), path: relPath, items });
      }

      return res.status(400).json({ error: 'Unsupported server protocol' });
    } catch (err) {
      return res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to browse file server',
      });
    }
  });

  app.get('/api/probe', async (req, res) => {
    try {
      const serverId = String(req.query.serverId || BUILTIN_VAULT_SERVER.id);
      const relPath = String(req.query.path || '');
      if (!relPath) {
        return res.status(400).json({ error: 'Missing path parameter' });
      }

      const server = loadServers().find((s) => s.id === serverId);
      if (!server) return res.status(404).json({ error: 'Server not found' });

      if (server.protocol === 'vault') await vaultReadyPromise;
      const { target, headers } = resolveServerTarget(server, relPath);
      const probe = await probeMediaSource(target, headers);
      const { mediaKind, extension } = classifyMediaFile(relPath);
      const playbackMode = determineRecommendedPlaybackMode(
        extension,
        probe.videoCodec,
        probe.audioCodec,
        mediaKind,
      );

      return res.json({
        ...probe,
        extension,
        mediaKind,
        playbackMode,
      });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to probe media stream',
      });
    }
  });

  app.get('/api/subtitles', async (req, res) => {
    try {
      const serverId = String(req.query.serverId || BUILTIN_VAULT_SERVER.id);
      const relPath = String(req.query.path || '');
      const subIdx = Math.max(0, Number(req.query.subIdx || 0));
      const server = loadServers().find((s) => s.id === serverId);
      if (!server) return res.status(404).json({ error: 'Server not found' });

      if (server.protocol === 'vault') await vaultReadyPromise;
      const { isRemote, target, headers } = resolveServerTarget(server, relPath);

      const args: string[] = ['-v', 'quiet'];
      if (isRemote && headers && Object.keys(headers).length > 0) {
        const headerStr = Object.entries(headers)
          .map(([k, v]) => `${k}: ${v}`)
          .join('\r\n') + '\r\n';
        args.push('-headers', headerStr);
      }
      args.push('-i', target, '-map', `0:s:${subIdx}`, '-f', 'webvtt', 'pipe:1');

      res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');

      const proc = spawn('ffmpeg', args);
      let hasData = false;
      proc.stdout.on('data', (chunk) => {
        hasData = true;
        res.write(chunk);
      });
      proc.on('close', () => {
        if (!hasData) {
          res.write('WEBVTT\n\n');
        }
        res.end();
      });
      req.on('close', () => {
        if (!proc.killed) proc.kill('SIGKILL');
      });
    } catch {
      res.status(200).type('text/vtt').send('WEBVTT\n\n');
    }
  });

  app.get('/api/stream', async (req, res) => {
    try {
      const serverId = String(req.query.serverId || BUILTIN_VAULT_SERVER.id);
      const relPath = String(req.query.path || '');
      const requestedMode = String(req.query.mode || 'auto');
      const seekSec = Math.max(0, Number(req.query.t || 0));
      const audioIdx = Math.max(0, Number(req.query.audioIdx || 0));
      const forceAudioOnly = req.query.kind === 'audio';

      if (!relPath) return res.status(400).json({ error: 'Missing path parameter' });

      const server = loadServers().find((s) => s.id === serverId);
      if (!server) return res.status(404).json({ error: 'Server not found' });

      if (server.protocol === 'vault') await vaultReadyPromise;
      const { isRemote, target, headers } = resolveServerTarget(server, relPath);

      if (!isRemote && !fs.existsSync(target)) {
        return res.status(404).json({ error: 'Media file not found' });
      }

      const { mediaKind, extension } = classifyMediaFile(relPath);
      let mode = requestedMode;
      let videoCodec: string | undefined;
      let audioCodec: string | undefined;

      if (mode === 'auto') {
        try {
          const probe = await probeMediaSource(target, headers);
          videoCodec = probe.videoCodec;
          audioCodec = probe.audioCodec;
          mode = determineRecommendedPlaybackMode(extension, videoCodec, audioCodec, mediaKind);
          // If user specifically picked a non-default audio track on a multi-audio file, remux/transcode so the chosen track plays
          if (audioIdx > 0 && mode === 'direct') {
            mode = 'remux';
          }
        } catch {
          mode = extension === 'mp4' || extension === 'webm' || extension === 'mp3' ? 'direct' : 'transcode';
        }
      }

      // 1. DIRECT STREAM WITH HTTP 206 PARTIAL CONTENT RANGE SUPPORT
      if (mode === 'direct') {
        if (!isRemote) {
          const stat = fs.statSync(target);
          const fileSize = stat.size;
          const mime = getMimeType(extension);
          const range = req.headers.range;

          if (range) {
            const parts = range.replace(/bytes=/, '').split('-');
            const start = parseInt(parts[0], 10);
            const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
            const chunkSize = end - start + 1;
            res.writeHead(206, {
              'Content-Range': `bytes ${start}-${end}/${fileSize}`,
              'Accept-Ranges': 'bytes',
              'Content-Length': chunkSize,
              'Content-Type': mime,
            });
            fs.createReadStream(target, { start, end }).pipe(res);
          } else {
            res.writeHead(200, {
              'Content-Length': fileSize,
              'Accept-Ranges': 'bytes',
              'Content-Type': mime,
            });
            fs.createReadStream(target).pipe(res);
          }
          return;
        } else {
          // Remote proxy with Range pass-through
          const upstreamHeaders: Record<string, string> = { ...(headers || {}) };
          if (req.headers.range) {
            upstreamHeaders.Range = req.headers.range;
          }
          const upstream = await fetch(target, { headers: upstreamHeaders });
          if (!upstream.ok && upstream.status !== 206) {
            return res.status(upstream.status).end();
          }
          const forwardHeaders: Record<string, string> = {
            'Content-Type': upstream.headers.get('content-type') || getMimeType(extension),
            'Accept-Ranges': upstream.headers.get('accept-ranges') || 'bytes',
          };
          const cl = upstream.headers.get('content-length');
          const cr = upstream.headers.get('content-range');
          if (cl) forwardHeaders['Content-Length'] = cl;
          if (cr) forwardHeaders['Content-Range'] = cr;
          res.writeHead(upstream.status, forwardHeaders);

          if (upstream.body) {
            const reader = upstream.body.getReader();
            req.on('close', () => {
              reader.cancel().catch(() => {});
            });
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (!res.write(value)) {
                await new Promise((r) => res.once('drain', r));
              }
            }
          }
          return res.end();
        }
      }

      // 2. SEAMLESS REMUX OR REAL-TIME FFMPEG TRANSCODING
      const args: string[] = ['-v', 'error'];
      if (isRemote && headers && Object.keys(headers).length > 0) {
        const headerStr = Object.entries(headers)
          .map(([k, v]) => `${k}: ${v}`)
          .join('\r\n') + '\r\n';
        args.push('-headers', headerStr);
      }
      if (seekSec > 0) {
        args.push('-ss', String(seekSec));
      }
      args.push('-i', target);

      const isAudioOnly = forceAudioOnly || mediaKind === 'audio';
      if (isAudioOnly) {
        args.push(
          '-vn',
          '-map', `0:a:${audioIdx}?`,
          '-c:a', 'libmp3lame',
          '-b:a', '320k',
          '-f', 'mp3',
          'pipe:1',
        );
        res.writeHead(200, {
          'Content-Type': 'audio/mpeg',
          'Cache-Control': 'no-cache',
          'X-KinoStream-Mode': mode,
        });
      } else {
        const canCopyVideo =
          mode === 'remux' && (videoCodec === 'h264' || videoCodec === 'avc1');
        args.push('-map', '0:v:0?', '-map', `0:a:${audioIdx}?`);
        if (canCopyVideo) {
          args.push('-c:v', 'copy');
        } else {
          args.push(
            '-c:v', 'libx264',
            '-preset', 'ultrafast',
            '-tune', 'zerolatency',
            '-crf', '22',
            '-pix_fmt', 'yuv420p',
          );
        }
        args.push(
          '-c:a', 'aac',
          '-b:a', '192k',
          '-ac', '2',
          '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
          '-f', 'mp4',
          'pipe:1',
        );
        res.writeHead(200, {
          'Content-Type': 'video/mp4',
          'Cache-Control': 'no-cache',
          'X-KinoStream-Mode': canCopyVideo ? 'remux' : 'transcode',
        });
      }

      const ff = spawn('ffmpeg', args);
      ff.stdout.pipe(res);
      ff.stderr.on('data', (d) => {
        console.error('FFmpeg stream notice:', d.toString().trim());
      });
      ff.on('error', (err) => {
        console.error('FFmpeg spawn error:', err);
        if (!res.headersSent) res.status(500).end();
        else res.end();
      });
      req.on('close', () => {
        if (!ff.killed) ff.kill('SIGKILL');
      });
    } catch (err) {
      if (!res.headersSent) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Streaming failed' });
      } else {
        res.end();
      }
    }
  });

  app.get('/api/android-project', (_req, res) => {
    const zip = buildAndroidMedia3ProjectZip();
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="KinoStream-Android-Media3.zip"');
    res.setHeader('Content-Length', zip.length);
    res.send(zip);
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KinoStream server running on http://localhost:${PORT}`);
  });
}

startServer();
