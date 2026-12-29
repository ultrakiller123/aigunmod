// Small sculpting kit: shapes are distance functions f(x, y, z) that can be blended smoothly, then meshed at high
// resolution, simplified, and given baked crevice shading.
import { MeshoptSimplifier } from 'meshoptimizer';
await MeshoptSimplifier.ready;
const { min, max, abs, hypot, sin, cos, sqrt, PI, floor, round } = Math;
export const clamp = (x, a = 0, b = 1) => min(b, max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const smin = (a, b, k) => { if (k <= 0) return min(a, b); const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
export const smax = (a, b, k) => -smin(-a, -b, k);
/** Smooth curve through [t, value] keys (monotone, no overshoot). */
export const key = (K) => {
  K = K.slice().sort((a, b) => a[0] - b[0]); const n = K.length, s = [], t = [];
  for (let i = 0; i < n - 1; i++) s.push((K[i + 1][1] - K[i][1]) / (K[i + 1][0] - K[i][0]));
  for (let i = 0; i < n; i++) t.push(i === 0 ? s[0] : i === n - 1 ? s[n - 2] : s[i - 1] * s[i] <= 0 ? 0 : (2 * s[i - 1] * s[i]) / (s[i - 1] + s[i]));
  return (x) => { if (x <= K[0][0]) return K[0][1]; if (x >= K[n - 1][0]) return K[n - 1][1]; let i = 0; while (x > K[i + 1][0]) i++; const h = K[i + 1][0] - K[i][0], u = (x - K[i][0]) / h, u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * K[i][1] + (u3 - 2 * u2 + u) * h * t[i] + (3 * u2 - 2 * u3) * K[i + 1][1] + (u3 - u2) * h * t[i + 1]; };
};
// Shapes
export const sph = (X, Y, Z, r) => (x, y, z) => hypot(x - X, y - Y, z - Z) - r;
export const ell = (X, Y, Z, a, b, c) => { const m = min(a, b, c); return (x, y, z) => { const u = (x - X) / a, v = (y - Y) / b, w = (z - Z) / c, k = hypot(u, v, w), g = hypot(u / a, v / b, w / c); return g < 1e-9 ? -m : (k * (k - 1)) / g; }; };
export const box = (X, Y, Z, w, h, d, r = 0) => (x, y, z) => { const a = abs(x - X) - w / 2 + r, b = abs(y - Y) - h / 2 + r, c = abs(z - Z) - d / 2 + r; return hypot(max(a, 0), max(b, 0), max(c, 0)) + min(max(a, b, c), 0) - r; };
export const cap = (a, b, r1, r2 = r1) => { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = dx * dx + dy * dy + dz * dz || 1e-9; return (x, y, z) => { const u = x - a[0], v = y - a[1], w = z - a[2], t = clamp((u * dx + v * dy + w * dz) / L); return hypot(u - dx * t, v - dy * t, w - dz * t) - (r1 + (r2 - r1) * t); }; };
export const cyl = (X, Y, Z, r, h, e = 0, r2 = r) => (x, y, z) => { const t = clamp((y - Y) / h + 0.5), a = hypot(x - X, z - Z) - (r + (r2 - r) * t) + e, b = abs(y - Y) - h / 2 + e; return min(max(a, b), 0) + hypot(max(a, 0), max(b, 0)) - e; };
export const tor = (X, Y, Z, R, r) => (x, y, z) => hypot(hypot(x - X, z - Z) - R, y - Y) - r;
/** Spun profile: radius as a function of height, `d2(r, y)`. */
export const spin = (d2) => (x, y, z) => d2(hypot(x, z), y);
/** Signed distance to a closed polygon, optionally rounded. */
export const poly = (P, r = 0) => { const n = P.length; return (x, y) => { let d = 1e9, s = 1; for (let i = 0, j = n - 1; i < n; j = i++) { const ex = P[j][0] - P[i][0], ey = P[j][1] - P[i][1], wx = x - P[i][0], wy = y - P[i][1], t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey)), bx = wx - ex * t, by = wy - ey * t; d = min(d, bx * bx + by * by); const a = y >= P[i][1], b = y < P[j][1], c = ex * wy > ey * wx; if ((a && b && c) || (!a && !b && !c)) s = -s; } return s * sqrt(d) - r; }; };
/** Extrude a 2D distance by thickness h with edge rounding e. */
export const ext = (d, t, h, e) => { const a = d + e, b = abs(t) - h + e; return min(max(a, b), 0) + hypot(max(a, 0), max(b, 0)) - e; };
// Combining
export const U = (k, ...f) => (f.length === 1 ? f[0] : (x, y, z) => { let d = f[0](x, y, z); for (let i = 1; i < f.length; i++) d = smin(d, f[i](x, y, z), k); return d; });
export const I = (k, ...f) => (x, y, z) => { let d = f[0](x, y, z); for (let i = 1; i < f.length; i++) d = smax(d, f[i](x, y, z), k); return d; };
export const cut = (k, a, ...f) => (x, y, z) => { let d = a(x, y, z); for (const g of f) d = smax(d, -g(x, y, z), k); return d; };
export const grow = (f, r) => (x, y, z) => f(x, y, z) - r;
export const bump = (f, g) => (x, y, z) => { const d = f(x, y, z); return abs(d) > 0.4 ? d : d - g(x, y, z); };
/** Move / rotate (degrees, XYZ order) / scale a shape. */
export const at = (f, p = [0, 0, 0], r = [0, 0, 0], s = 1) => {
  const [a, b, c] = r.map((v) => (v * PI) / 180), ca = cos(a), sa = sin(a), cb = cos(b), sb = sin(b), cc = cos(c), sc = sin(c);
  const m = [cb * cc, -cb * sc, sb, ca * sc + sa * sb * cc, ca * cc - sa * sb * sc, -sa * cb, sa * sc - ca * sb * cc, sa * cc + ca * sb * sc, ca * cb];
  return (x, y, z) => { x = (x - p[0]) / s; y = (y - p[1]) / s; z = (z - p[2]) / s; return f(m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z) * s; };
};
export const mirX = (f) => (x, y, z) => f(abs(x), y, z), mirZ = (f) => (x, y, z) => f(x, y, abs(z));
/** n copies around Y. */
export const ring = (n, f, off = 0) => (x, y, z) => { const a = Math.atan2(z, x) - off, w = (2 * PI) / n, q = a - round(a / w) * w, r = hypot(x, z); return f(r * cos(q), y, r * sin(q)); };
export const rep = (f, axis, step, lo, hi) => (x, y, z) => { const v = axis === 0 ? x : axis === 1 ? y : z, q = clamp(round(v / step), lo, hi) * step; return axis === 0 ? f(x - q, y, z) : axis === 1 ? f(x, y - q, z) : f(x, y, z - q); };
// Noise
const h3 = (x, y, z) => { let n = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
export const noise = (x, y, z) => { const i = floor(x), j = floor(y), k = floor(z), u = x - i, v = y - j, w = z - k, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), c = w * w * (3 - 2 * w), l = lerp; return l(l(l(h3(i, j, k), h3(i + 1, j, k), a), l(h3(i, j + 1, k), h3(i + 1, j + 1, k), a), b), l(l(h3(i, j, k + 1), h3(i + 1, j, k + 1), a), l(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), a), b), c) * 2 - 1; };
export const fbm = (x, y, z, o = 3) => { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * noise(x, y, z); x = x * 2.03 + 7; y = y * 2.03 + 3; z = z * 2.03 + 5; a *= 0.5; } return s; };
/** Distance to the nearest of a jittered set of points: rounded clumps. */
export const cells = (x, y, z) => { const i = floor(x), j = floor(y), k = floor(z); let d = 9; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) { const I = i + a, J = j + b, K = k + c, u = I + h3(I, J, K) - x, v = J + h3(I + 9, J, K) - y, w = K + h3(I, J + 9, K) - z; d = min(d, u * u + v * v + w * w); } return sqrt(d); };
export const rng = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** Surface nets over the box lo..hi. Blocks far from the surface are skipped. */
function mesh(f, lo, hi, h) {
  const B = 8, N = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / h / B) * B), [nx, ny, nz] = N, sx = nx + 1, sy = ny + 1, val = new Map();
  const G = new Float32Array(sx * sy * (nz + 1)).fill(NaN), P = (i, j, k) => i + sx * (j + sy * k), R = h * B * 0.87 * 1.9;
  const live = [];
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    if (abs(f(lo[0] + (i + B / 2) * h, lo[1] + (j + B / 2) * h, lo[2] + (k + B / 2) * h)) > R) continue; live.push([i, j, k]);
    for (let c = k; c <= k + B; c++) for (let b = j; b <= j + B; b++) for (let a = i; a <= i + B; a++) { const p = P(a, b, c); if (G[p] !== G[p]) G[p] = f(lo[0] + a * h, lo[1] + b * h, lo[2] + c * h); }
  }
  const pos = [], idx = []; const vid = val;
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], c = new Float32Array(8);
  for (const [bi, bj, bk] of live) for (let k = bk; k < bk + B; k++) for (let j = bj; j < bj + B; j++) for (let i = bi; i < bi + B; i++) {
    let m = 0; for (let q = 0; q < 8; q++) { c[q] = G[P(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]; if (c[q] < 0) m |= 1 << q; }
    if (m === 0 || m === 255) continue;
    let x = 0, y = 0, z = 0, n = 0; for (const [a, b] of E) { if ((c[a] < 0) === (c[b] < 0)) continue; const t = c[a] / (c[a] - c[b]); x += (a & 1) + ((b & 1) - (a & 1)) * t; y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++; }
    vid.set(P(i, j, k), pos.length / 3); pos.push(lo[0] + (i + x / n) * h, lo[1] + (j + y / n) * h, lo[2] + (k + z / n) * h);
  }
  const quad = (a, b, c2, d, flip) => { a = vid.get(a); b = vid.get(b); c2 = vid.get(c2); d = vid.get(d); if (a === undefined || b === undefined || c2 === undefined || d === undefined) return; flip ? idx.push(a, c2, b, a, d, c2) : idx.push(a, b, c2, a, c2, d); };
  for (const [bi, bj, bk] of live) for (let k = bk; k < bk + B; k++) for (let j = bj; j < bj + B; j++) for (let i = bi; i < bi + B; i++) {
    const s = G[P(i, j, k)] < 0;
    if (j && k && s !== G[P(i + 1, j, k)] < 0) quad(P(i, j - 1, k - 1), P(i, j, k - 1), P(i, j, k), P(i, j - 1, k), !s);
    if (i && k && s !== G[P(i, j + 1, k)] < 0) quad(P(i - 1, j, k - 1), P(i - 1, j, k), P(i, j, k), P(i, j, k - 1), !s);
    if (i && j && s !== G[P(i, j, k + 1)] < 0) quad(P(i - 1, j - 1, k), P(i, j - 1, k), P(i, j, k), P(i - 1, j, k), !s);
  }
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
}
const grad = (f, x, y, z, e) => { const a = f(x + e, y, z) - f(x - e, y, z), b = f(x, y + e, z) - f(x, y - e, z), c = f(x, y, z + e) - f(x, y, z - e), l = hypot(a, b, c) || 1; return [a / l, b / l, c / l, l / (2 * e)]; };
export function compact(pos, nor, idx, ao, col) {
  const map = new Map(), P = [], N = [], A = [], C = [], out = new Uint32Array(idx.length);
  for (let i = 0; i < idx.length; i++) { let v = map.get(idx[i]); if (v === undefined) { v = map.size; map.set(idx[i], v); const q = idx[i] * 3; P.push(pos[q], pos[q + 1], pos[q + 2]); N.push(nor[q], nor[q + 1], nor[q + 2]); if (ao) A.push(ao[idx[i]]); } out[i] = v; }
  return { pos: new Float32Array(P), nor: new Float32Array(N), ao: ao ? A : null, idx: out };
}
export function reduce(m, tris, err) {
  if (m.idx.length / 3 <= tris) return m;
  const [idx] = MeshoptSimplifier.simplifyWithAttributes(m.idx, m.pos, 3, m.nor, 3, [0.35, 0.35, 0.35], null, tris * 3, err ?? 1, ['LockBorder'].slice(1));
  return compact(m.pos, m.nor, idx, m.ao);
}
/** parts: [{ mat, f, lo, hi, h, tris, group }] -> meshes with normals and baked occlusion against `scene`. */
export function sculpt(parts, o = {}) {
  const all = parts.filter((p) => p.f && !p.noAO).map((p) => p.f), scene = o.ao ?? ((x, y, z) => { let d = 1e9; for (const f of all) d = min(d, f(x, y, z)); return d; });
  return parts.map((p) => {
    if (p.mesh) return { mat: p.mat, ...p.mesh, ao: p.mesh.ao ?? shade(p.mesh, scene, o.reach ?? p.h * 14) };
    let m = mesh(p.f, p.lo, p.hi, p.h); if (!m.idx.length) throw new Error('empty part ' + p.mat);
    const n = m.pos.length / 3, nor = new Float32Array(n * 3), e = p.h * 0.45;
    for (let i = 0; i < n; i++) { let x = m.pos[i * 3], y = m.pos[i * 3 + 1], z = m.pos[i * 3 + 2], g; for (let k = 0; k < 3; k++) { g = grad(p.f, x, y, z, e); const d = clamp(p.f(x, y, z) / max(g[3], 0.35), -p.h * 0.6, p.h * 0.6); x -= g[0] * d; y -= g[1] * d; z -= g[2] * d; } g = grad(p.f, x, y, z, e); m.pos.set([x, y, z], i * 3); nor.set(g.slice(0, 3), i * 3); }
    m.nor = nor; m = reduce(m, p.tris ?? 3000); m.ao = shade(m, scene, o.reach ?? p.h * 14); return { mat: p.mat, ...m };
  });
}
function shade(m, scene, R) {
  const n = m.pos.length / 3, ao = []; for (let i = 0; i < n; i++) { let s = 0, w = 0; for (let k = 1; k <= 5; k++) { const h = (R * k * k) / 25 + R * 0.02, q = 1 / k; s += clamp(scene(m.pos[i * 3] + m.nor[i * 3] * h, m.pos[i * 3 + 1] + m.nor[i * 3 + 1] * h, m.pos[i * 3 + 2] + m.nor[i * 3 + 2] * h) / h) * q; w += q; } ao.push(0.42 + 0.58 * Math.pow(clamp(s / w), 0.9)); } return ao;
}
