import { apiUrl } from '../net/server';
import { DownloadProgress, ManifestChunk } from '../types';

const DB_NAME = 'empire-rule-dlc-v1';
const STORE_NAME = 'chunks';

interface StoredChunk {
  id: string;
  version: string;
  hash: string;
  sizeBytes: number;
  savedAt: number;
  data: ArrayBuffer;
}

const FALLBACK_CHUNKS: ManifestChunk[] = [
  { id: 'kathmandu', name: 'Basantapur (Kathmandu)', mode: 'classic', url: '/maps/kathmandu.json', version: '1.2.0', required: true, description: 'Core Durbar Square heritage arena & urban alleys.', sizeBytes: 97932, hash: 'ktm-local', available: true },
  { id: 'bhaktapur', name: 'Bhaktapur Courtyard', mode: 'ranked', url: '/maps/bhaktapur.json', version: '1.1.0', required: false, description: 'Dense brick lanes suited for ranked close-quarters drops.', sizeBytes: 86585, hash: 'bkt-local', available: true },
  { id: 'patan', name: 'Patan Royal Sector', mode: 'classic', url: '/maps/patan.json', version: '1.1.0', required: false, description: 'Multi-compound courtyards with vertical sightlines.', sizeBytes: 51813, hash: 'ptn-local', available: true },
  { id: 'pokhara', name: 'Pokhara Lakeside', mode: 'classic', url: '/maps/pokhara.json', version: '1.0.2', required: false, description: 'Open lakeside approaches for sniper & vehicle rotation.', sizeBytes: 28409, hash: 'pkr-local', available: true },
  { id: 'mustang', name: 'Mustang High Pass', mode: 'arcade', url: '/maps/mustang.json', version: '1.0.1', required: false, description: 'High-altitude arid ridge arena with long-range cover.', sizeBytes: 6223, hash: 'mst-local', available: true }
];

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function fetchManifest(): Promise<ManifestChunk[]> {
  try {
    const res = await fetch(apiUrl('/api/manifest.php'), { cache: 'no-store' });
    if (res.ok) {
      const ct = res.headers.get('content-type') || '';
      if (ct.includes('application/json')) {
        const data = await res.json();
        if (Array.isArray(data?.chunks) && data.chunks.length > 0) return data.chunks as ManifestChunk[];
      }
    }
  } catch {
    // Local Node server without PHP runtime falls through to embedded map catalog
  }
  return FALLBACK_CHUNKS;
}

export async function getCachedChunkMeta(id: string): Promise<Omit<StoredChunk, 'data'> | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => {
        const r = req.result as StoredChunk | undefined;
        resolve(r ? { id: r.id, version: r.version, hash: r.hash, sizeBytes: r.sizeBytes, savedAt: r.savedAt } : null);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function getCachedChunkIds(chunks: ManifestChunk[]): Promise<Set<string>> {
  const out = new Set<string>();
  for (const c of chunks) {
    const meta = await getCachedChunkMeta(c.id);
    if (meta && (meta.hash === c.hash || meta.version === c.version)) out.add(c.id);
  }
  return out;
}

export async function downloadAndCacheChunk(
  chunk: ManifestChunk,
  onProgress: (p: DownloadProgress) => void
): Promise<boolean> {
  const t0 = performance.now();
  onProgress({ id: chunk.id, status: 'downloading', loaded: 0, total: chunk.sizeBytes, pct: 0, speedMbps: 0 });
  try {
    const res = await fetch(chunk.url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const total = Number(res.headers.get('content-length')) || chunk.sizeBytes || 1;
    let buffer: ArrayBuffer;

    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      const parts: Uint8Array[] = [];
      let loaded = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          parts.push(value);
          loaded += value.byteLength;
          const elapsedSec = Math.max(0.05, (performance.now() - t0) / 1000);
          onProgress({
            id: chunk.id,
            status: 'downloading',
            loaded,
            total: Math.max(total, loaded),
            pct: Math.min(99, Math.round((loaded / Math.max(total, loaded)) * 100)),
            speedMbps: Number((loaded / (1024 * 1024) / elapsedSec).toFixed(2))
          });
        }
      }
      const merged = new Uint8Array(loaded);
      let off = 0;
      for (const p of parts) { merged.set(p, off); off += p.byteLength; }
      buffer = merged.buffer;
    } else {
      buffer = await res.arrayBuffer();
    }

    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({
        id: chunk.id,
        version: chunk.version,
        hash: chunk.hash,
        sizeBytes: buffer.byteLength,
        savedAt: Date.now(),
        data: buffer
      } satisfies StoredChunk);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    const elapsedSec = Math.max(0.05, (performance.now() - t0) / 1000);
    onProgress({
      id: chunk.id,
      status: 'cached',
      loaded: buffer.byteLength,
      total: buffer.byteLength,
      pct: 100,
      speedMbps: Number((buffer.byteLength / (1024 * 1024) / elapsedSec).toFixed(2))
    });
    return true;
  } catch (err) {
    onProgress({
      id: chunk.id,
      status: 'error',
      loaded: 0,
      total: chunk.sizeBytes,
      pct: 0,
      speedMbps: 0,
      error: err instanceof Error ? err.message : 'Download failed'
    });
    return false;
  }
}
