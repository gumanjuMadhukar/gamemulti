import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.webmanifest': 'application/manifest+json', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
  '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.tile': 'application/octet-stream', '.bin': 'application/octet-stream'
};
const SQUEEZE = new Set(['.html', '.js', '.css', '.json', '.svg', '.wasm']);
const KEEP_BYTES = 64 * 1024 * 1024;
const zip = promisify(gzip);

/** Serves the built game without blocking the matches: compressed once and remembered, and cached by browsers */
export function staticFiles(root) {
  const packed = new Map();
  let held = 0;
  async function squeeze(file, tag) {
    const have = packed.get(file);
    if (have?.tag === tag) return have.body;
    const body = zip(await fs.promises.readFile(file), { level: 6 });
    if (have) held -= have.size;
    const entry = { tag, body, size: 0 };
    packed.set(file, entry);
    entry.size = (await body).length;
    held += entry.size;
    for (const [k, v] of packed) { if (held <= KEEP_BYTES) break; if (v !== entry) { packed.delete(k); held -= v.size; } }
    return body;
  }
  const find = async (file) => { try { const s = await fs.promises.stat(file); return s.isFile() ? s : null; } catch { return null; } };

  return async function serve(req, res, urlPath) {
    try {
      let rel;
      try { rel = decodeURIComponent(urlPath); } catch { rel = '/'; }
      let file = path.join(root, rel === '/' ? 'index.html' : rel);
      if (file.includes('\0') || (file !== root && !file.startsWith(root + path.sep))) { res.writeHead(403).end('Forbidden'); return; }
      let stat = await find(file);
      if (!stat) { file = path.join(root, 'index.html'); stat = await find(file); }
      const ext = path.extname(file).toLowerCase();
      // Known web files only: dist/ also holds PHP source, which must never be sent as a download
      if (!stat || !MIME[ext]) { res.writeHead(404).end('Not found'); return; }
      const tag = `W/"${stat.size.toString(36)}-${Math.floor(stat.mtimeMs).toString(36)}"`;
      const headers = {
        'Content-Type': MIME[ext], ETag: tag, 'X-Content-Type-Options': 'nosniff',
        // The build puts a fingerprint in script names, so those never change; the page itself is always checked
        'Cache-Control': /-[\w-]{8}\.(js|css|wasm)$/.test(file) ? 'public, max-age=31536000, immutable' : ext === '.html' || file.endsWith('sw.js') ? 'no-cache' : 'public, max-age=3600'
      };
      if (req.headers['if-none-match'] === tag) { res.writeHead(304, headers).end(); return; }
      if (SQUEEZE.has(ext) && stat.size > 1024 && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
        const body = await squeeze(file, tag);
        res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding', 'Content-Length': body.length });
        res.end(req.method === 'HEAD' ? undefined : body);
        return;
      }
      res.writeHead(200, { ...headers, 'Content-Length': stat.size });
      if (req.method === 'HEAD') { res.end(); return; }
      fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
    } catch {
      if (res.headersSent) res.destroy(); else res.writeHead(500).end('Error');
    }
  };
}
