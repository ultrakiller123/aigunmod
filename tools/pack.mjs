// The model file: gzip of [u32 header length, JSON { name: { min, size, parts: [{ mat, v, t, o }] } }, blobs].
// Each blob is a list of byte planes that compress well: position differences (x, y, z: low bytes, high bytes),
// normal and occlusion differences, then indices counted back from the newest vertex (low bytes, high bytes).
// src/models.js undoes this in the browser.
export function pack(M) {
  const head = {}, blobs = []; let off = 0;
  for (const name of Object.keys(M).sort()) {
    const parts = M[name]; let a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9]; for (const p of parts) for (let i = 0; i < p.pos.length; i++) { if (!Number.isFinite(p.pos[i])) throw new Error('Bad number in ' + name + ' ' + p.mat); a[i % 3] = Math.min(a[i % 3], p.pos[i]); b[i % 3] = Math.max(b[i % 3], p.pos[i]); }
    const s = Math.max(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    head[name] = { min: a, size: s, parts: parts.map((q) => {
      const p = ordered(q), v = p.pos.length / 3, t = p.idx.length, B = new Uint8Array(v * 10 + t * 2); if (v > 65535) throw new Error(name + ' too dense');
      const zig = (d) => { d = (d << 16) >> 16; return ((d << 1) ^ (d >> 31)) & 65535; };
      for (let c = 0; c < 3; c++) { let last = 0, n = 0; for (let i = 0; i < v; i++) { const x = Math.round(((p.pos[i * 3 + c] - a[c]) / s) * 65535), d = zig(x - last); last = x; B[v * c * 2 + i] = d & 255; B[v * (c * 2 + 1) + i] = d >> 8; const m = Math.round(Math.max(-1, Math.min(1, p.nor[i * 3 + c])) * 127); B[v * (6 + c) + i] = m - n; n = m; } }
      let l = 0; for (let i = 0; i < v; i++) { const x = Math.round(Math.min(1, p.ao[i]) * 85) * 3; B[v * 9 + i] = x - l; l = x; }
      let hi = 0; for (let i = 0; i < t; i++) { const x = p.idx[i], d = hi - x; B[v * 10 + i] = d & 255; B[v * 10 + t + i] = d >> 8; if (x === hi) hi++; }
      const o = off; off += B.length; blobs.push(B); return { mat: p.mat, v, t, o };
    }) };
  }
  const h = Buffer.from(JSON.stringify(head)), n = Buffer.alloc(4); n.writeUInt32LE(h.length); return Buffer.concat([n, h, ...blobs]);
}
/** Vertices in the order the triangles first use them. */
function ordered(p) {
  const map = new Int32Array(p.pos.length / 3).fill(-1), pos = [], nor = [], ao = [], idx = []; let n = 0;
  for (const k of p.idx) { if (map[k] < 0) { map[k] = n++; for (let c = 0; c < 3; c++) { pos.push(p.pos[k * 3 + c]); nor.push(p.nor[k * 3 + c]); } ao.push(p.ao[k]); } idx.push(map[k]); }
  return { mat: p.mat, pos, nor, ao, idx };
}
