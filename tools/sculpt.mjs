// Bakes the sculpted models into src/models.bin.gz.   node tools/sculpt.mjs [name ...]   (no names = everything)
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'fs';
import { Worker, isMainThread, parentPort, workerData } from 'worker_threads';
import { fileURLToPath } from 'url';
import { gzipSync, gunzipSync } from 'zlib';
import { reduce } from './sdf.mjs';
import { pack } from './pack.mjs';
const here = new URL('.', import.meta.url), MODELS = {};
for (const f of readdirSync(new URL('models/', here)).filter((f) => f.endsWith('.mjs')).sort()) Object.assign(MODELS, (await import(new URL('models/' + f, here))).default);
const OUT = new URL('../src/models.bin.gz', here);
const old = () => { const b = gunzipSync(readFileSync(OUT)), n = b.readUInt32LE(0), H = JSON.parse(b.subarray(4, 4 + n)), M = {}; for (const k in H) M[k] = H[k].parts.map((p) => unpart(b.subarray(4 + n + p.o), p, H[k])); return M; };
/** One stored part back to plain arrays (same steps as src/models.js). */
function unpart(B, { mat, v, t }, { min, size }) {
  const pos = new Float32Array(v * 3), nor = new Float32Array(v * 3), ao = [], idx = new Uint32Array(t); for (let c = 0; c < 3; c++) { let p = 0, n = 0; for (let i = 0; i < v; i++) { const d = B[v * c * 2 + i] | (B[v * (c * 2 + 1) + i] << 8); p = (p + ((d >> 1) ^ -(d & 1))) & 65535; pos[i * 3 + c] = (p / 65535) * size + min[c]; n = ((n + B[v * (6 + c) + i]) << 24) >> 24; nor[i * 3 + c] = n / 127; } }
  let l = 0, hi = 0; for (let i = 0; i < v; i++) { l = (l + B[v * 9 + i]) & 255; ao.push(l / 255); } for (let i = 0; i < t; i++) { const x = (hi - (B[v * 10 + i] | (B[v * 10 + t + i] << 8))) & 65535; idx[i] = x; if (x === hi) hi++; } return { mat, pos, nor, ao, idx };
}
/** The version seen from far away (and used for the shadows of people): loose leaves and tiny parts go, the rest is thinned out. */
function far(parts, name) {
  const area = (p) => { let A = 0; const P = p.pos, q = [0, 0, 0, 0, 0, 0]; for (let i = 0; i < p.idx.length; i += 3) { const a = p.idx[i] * 3, b = p.idx[i + 1] * 3, c = p.idx[i + 2] * 3; for (let k = 0; k < 3; k++) { q[k] = P[b + k] - P[a + k]; q[k + 3] = P[c + k] - P[a + k]; } A += Math.hypot(q[1] * q[5] - q[2] * q[4], q[2] * q[3] - q[0] * q[5], q[0] * q[4] - q[1] * q[3]); } return A; };
  const L = parts.map((p) => ({ p, a: area(p), sheet: LEAF[p.mat] && p.idx.length / 3 > 1 && p.pos.length / 3 / (p.idx.length / 3) > 0.9 })), T = L.reduce((s, l) => s + l.a, 0), total = name.startsWith('w-') ? 900 : 700;
  const keep = L.filter((l) => !l.sheet && l.a > T * 0.006); if (name === 'w-palm') return parts.map((p, i) => (L[i].sheet ? p : thin(p, 300)));
  const K = keep.reduce((s, l) => s + Math.sqrt(l.a), 0); return keep.map((l) => thin(l.p, Math.max(24, (total * Math.sqrt(l.a)) / K)));
}
const LEAF = { leafPaint: 1, leaf: 1, white: 1, hay: 1 }, thin = (p, n) => ({ mat: p.mat, ...reduce({ pos: new Float32Array(p.pos), nor: new Float32Array(p.nor), idx: new Uint32Array(p.idx), ao: p.ao }, Math.round(n), 1) });
if (!isMainThread) { parentPort.on('message', (n) => { const t = Date.now(); try { const r = MODELS[n](); parentPort.postMessage({ n, r, ms: Date.now() - t }); } catch (e) { parentPort.postMessage({ n, err: e.stack, ms: 0 }); } }); }
else {
  const want = process.argv.slice(2), names = want.length ? Object.keys(MODELS).filter((n) => want.some((w) => n === w || (w.endsWith('*') && n.startsWith(w.slice(0, -1))))) : Object.keys(MODELS);
  const M = existsSync(OUT) ? old() : {}; for (const k in M) if (!MODELS[k.replace('~', '')]) delete M[k]; for (const k in M) if (k.endsWith('~')) delete M[k];
  const q = names.slice(); let bad = 0;
  await Promise.all([0, 1, 2].slice(0, Math.max(1, q.length)).map(() => new Promise((done) => { const w = new Worker(fileURLToPath(import.meta.url)); const next = () => { const n = q.shift(); if (n) w.postMessage(n); else { w.terminate(); done(); } }; w.on('message', ({ n, r, err, ms }) => { if (err) { bad++; console.log('FAILED', n, err); } else { M[n] = r; console.log(n.padEnd(14), String(r.reduce((s, p) => s + p.idx.length / 3, 0)).padStart(6), 'tris', ms, 'ms'); } next(); }); w.on('error', (e) => { console.log('worker', e); bad++; done(); }); next(); })));
  for (const k of Object.keys(M)) if (!/^(tool|hand)-|^w-(sedan|pickup|van|bus|balloon)$/.test(k)) M[k + '~'] = far(M[k], k);
  const raw = pack(M), out = gzipSync(raw, { level: 9 }); writeFileSync(OUT, out); console.log('models.bin', (out.length / 1024) | 0, 'KB', (raw.length / 1024) | 0, 'KB unpacked', Object.keys(M).length, 'models'); if (bad) process.exitCode = 1;
}
