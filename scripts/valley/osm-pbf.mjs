// Minimal OpenStreetMap .pbf reader: plain JavaScript, no dependencies.
// Format: https://wiki.openstreetmap.org/wiki/PBF_Format
import { openSync, readSync, closeSync, fstatSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

const text = new TextDecoder();

class Reader {
  constructor(buf, pos = 0, end = buf.length) { this.b = buf; this.p = pos; this.end = end; }
  /** Unsigned varint as a double; exact up to 2^53, which covers every OSM id */
  varint() {
    const b = this.b;
    let c = b[this.p++];
    if (c < 128) return c;
    let v = c & 127, mul = 128;
    do { c = b[this.p++]; v += (c & 127) * mul; mul *= 128; } while (c >= 128);
    return v;
  }
  signed() { const v = this.varint(); return v % 2 ? -(v + 1) / 2 : v / 2; }
  /** Calls fn(field, wireType) for each field; fn must consume the value or return false to skip it */
  fields(fn) {
    while (this.p < this.end) {
      const key = this.varint();
      const type = key & 7;
      if (fn(key >>> 3, type) === false) this.skip(type);
    }
  }
  skip(type) { if (type === 0) this.varint(); else if (type === 2) { const n = this.varint(); this.p += n; } else if (type === 1) this.p += 8; else this.p += 4; }
  sub() { const n = this.varint(); const r = new Reader(this.b, this.p, this.p + n); this.p += n; return r; }
  bytes() { const n = this.varint(); this.p += n; return this.b.subarray(this.p - n, this.p); }
  packed(signed) { const r = this.sub(); const out = []; while (r.p < r.end) out.push(signed ? r.signed() : r.varint()); return out; }
}

function* blocks(file) {
  const fd = openSync(file, 'r');
  const size = fstatSync(fd).size;
  const read = (pos, n) => { const b = Buffer.allocUnsafe(n); readSync(fd, b, 0, n, pos); return b; };
  let pos = 0;
  while (pos < size) {
    const headLen = read(pos, 4).readUInt32BE(0);
    let type = '', dataLen = 0;
    const h = new Reader(read(pos + 4, headLen));
    h.fields((f) => { if (f === 1) type = text.decode(h.bytes()); else if (f === 3) dataLen = h.varint(); else return false; });
    if (type === 'OSMData') {
      const r = new Reader(read(pos + 4 + headLen, dataLen));
      let raw = null;
      r.fields((f) => { if (f === 1) raw = r.bytes(); else if (f === 3) raw = inflateSync(r.bytes()); else return false; });
      yield raw;
    }
    pos += 4 + headLen + dataLen;
  }
  closeSync(fd);
}

/**
 * Reads a whole file once. Handlers:
 *   node(id, lat, lon, tags|null), way(id, refs, tags), relation(id, members, tags)
 * Files are ordered nodes, ways, relations, so node positions are known before ways arrive.
 */
export function readPbf(file, { node, way, relation }) {
  for (const raw of blocks(file)) {
    const strings = [], groups = [];
    let gran = 100, latOff = 0, lonOff = 0;
    const top = new Reader(raw);
    top.fields((f) => {
      if (f === 1) { const s = top.sub(); s.fields(() => { strings.push(s.bytes()); }); } else if (f === 2) groups.push(top.sub());
      else if (f === 17) gran = top.varint(); else if (f === 19) latOff = top.varint(); else if (f === 20) lonOff = top.varint(); else return false;
    });
    const cache = new Map();
    const str = (i) => { let s = cache.get(i); if (s === undefined) cache.set(i, (s = text.decode(strings[i]))); return s; };
    for (const g of groups) {
      g.fields((f) => {
        if (f === 2 && node) {
          const d = g.sub();
          let ids, lats, lons, kv;
          d.fields((k) => { if (k === 1) ids = d.sub(); else if (k === 8) lats = d.sub(); else if (k === 9) lons = d.sub(); else if (k === 10) kv = d.sub(); else return false; });
          let id = 0, lat = 0, lon = 0;
          while (ids.p < ids.end) {
            id += ids.signed(); lat += lats.signed(); lon += lons.signed();
            let tags = null;
            if (kv && kv.p < kv.end) for (let k = kv.varint(); k !== 0; k = kv.varint()) { const v = kv.varint(); (tags ??= {})[str(k)] = str(v); }
            node(id, (latOff + gran * lat) * 1e-9, (lonOff + gran * lon) * 1e-9, tags);
          }
        } else if (f === 3 && way) {
          const w = g.sub();
          let id = 0, keys = [], vals = [], refs = null;
          w.fields((k) => { if (k === 1) id = w.varint(); else if (k === 2) keys = w.packed(); else if (k === 3) vals = w.packed(); else if (k === 8) refs = w.sub(); else return false; });
          if (!keys.length || !refs) return;
          const tags = {};
          keys.forEach((k, i) => { tags[str(k)] = str(vals[i]); });
          const out = [];
          for (let r = 0; refs.p < refs.end;) out.push((r += refs.signed()));
          way(id, out, tags);
        } else if (f === 4 && relation) {
          const w = g.sub();
          let id = 0, keys = [], vals = [], roles = [], mem = [], types = [];
          w.fields((k) => { if (k === 1) id = w.varint(); else if (k === 2) keys = w.packed(); else if (k === 3) vals = w.packed(); else if (k === 8) roles = w.packed(); else if (k === 9) mem = w.packed(true); else if (k === 10) types = w.packed(); else return false; });
          const tags = {};
          keys.forEach((k, i) => { tags[str(k)] = str(vals[i]); });
          let r = 0;
          relation(id, mem.map((d, i) => ({ ref: (r += d), type: types[i], role: str(roles[i]) })), tags);
        } else return false;
      });
    }
  }
}
