// Procedural PBR texture arrays. Every layer has real maps: albedo, normal, roughness and ambient occlusion.
import * as THREE from 'three';
import { tfbm, rng, clamp, smooth, lerp, n3 } from './noise.js';
import { settings } from './settings.js';

/** Sharpness of ground seen at a glancing angle. By far the most expensive part of the picture, so it follows the quality level. */
export const ANISO = { low: 1, medium: 2, high: 4, ultra: 8 };

export const L = {
  PLAIN: 0, CONCRETE: 1, BRICK: 2, GRASS: 3, ROCK: 4, SAND: 5, METAL: 6, WOOD: 7,
  ROOF: 8, LEAVES: 9, GLASS: 10, FABRIC: 11, SNOW: 12, WATER: 13, ASPHALT: 14, DIRT: 15,
};
/** Metres covered by one repeat of each layer. */
export const TILE = [3, 3, 2.4, 3, 5, 4, 2, 2, 2.4, 2.4, 6, 0.3, 4, 8, 1.6, 3];

function fields(S) {
  const mk = (fn) => {
    const a = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) a[y * S + x] = fn(x / S, y / S);
    return a;
  };
  const cell = (freq, seed) => {
    const r = rng(seed), px = new Float32Array(freq * freq), py = new Float32Array(freq * freq), id = new Float32Array(freq * freq);
    for (let i = 0; i < freq * freq; i++) { px[i] = r(); py[i] = r(); id[i] = r(); }
    const f1 = new Float32Array(S * S), edge = new Float32Array(S * S), who = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = (x / S) * freq, v = (y / S) * freq, cx = Math.floor(u), cy = Math.floor(v);
      let a = 9, b = 9, w = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const k = ((cy + j + freq) % freq) * freq + ((cx + i + freq) % freq);
        const dx = cx + i + px[k] - u, dy = cy + j + py[k] - v, d = Math.sqrt(dx * dx + dy * dy);
        if (d < a) { b = a; a = d; w = id[k]; } else if (d < b) b = d;
      }
      const o = y * S + x;
      f1[o] = a; edge[o] = b - a; who[o] = w;
    }
    return { f1, edge, who };
  };
  return {
    lo: mk((u, v) => tfbm(u, v, 3, 5, 1)), mid: mk((u, v) => tfbm(u, v, 12, 4, 40)), hi: mk((u, v) => tfbm(u, v, 48, 3, 90)),
    ridge: mk((u, v) => 1 - Math.abs(tfbm(u, v, 5, 5, 140)) * 2.6), streak: mk((u, v) => n3(u * 4, v * 96, 3.3, 96) * 0.6 + n3(u * 16, v * 192, 8.1, 192) * 0.4),
    big: cell(9, 5), small: cell(40, 6),
  };
}

// Clean arcade materials: flat colour, one clear pattern each, and the detail lives in the normal, roughness and AO maps.
// Each painter writes [r, g, b, tintMask, height, roughness] for texel (u, v). Colours are sRGB 0..1.
const PAINT = {
  [L.PLAIN]: (f, i, u, v, o) => { const c = 0.96 + f.lo[i] * 0.05; set(o, c, c, c, 1, 0.5 + f.lo[i] * 0.05, 0.4 + f.lo[i] * 0.12); },
  [L.CONCRETE]: (f, i, u, v, o) => {
    const fx = (u * 2) % 1, fy = (v * 2) % 1, j = smooth(0.004, 0.02, Math.min(fx, 1 - fx, fy, 1 - fy)), id = hash(Math.floor(u * 2) * 3 + Math.floor(v * 2) * 17), c = (0.88 + id * 0.07 + f.lo[i] * 0.08) * lerp(0.72, 1, j);
    set(o, c, c, c, 1, 0.7 * j + f.mid[i] * 0.05, 0.62 + f.lo[i] * 0.15 + (1 - j) * 0.25);
  },
  [L.BRICK]: (f, i, u, v, o) => {
    const rows = 10, cols = 4, ry = v * rows, row = Math.floor(ry), bx = u * cols + (row % 2) * 0.5, col = Math.floor(bx) % cols, x = bx - Math.floor(bx), y = ry - row;
    const e = Math.min(Math.min(x, 1 - x) * 2.4, Math.min(y, 1 - y)), m = smooth(0.05, 0.1, e), id = hash(row * 13 + col * 57), k = 0.84 + id * 0.16;
    set(o, lerp(0.8, k, m), lerp(0.78, k, m), lerp(0.76, k, m), m, smooth(0.04, 0.22, e) * (0.8 + id * 0.1), lerp(0.85, 0.42 + id * 0.12, m));
  },
  [L.GRASS]: (f, i, u, v, o) => {
    const t = smooth(-0.25, 0.25, f.lo[i]), k = 1 - smooth(0, 0.6, f.small.f1[i]);
    set(o, lerp(0.28, 0.42, t), lerp(0.66, 0.78, t) + k * 0.03, lerp(0.16, 0.2, t), 0, k * 0.5 + f.lo[i] * 0.3 + 0.3, 0.66 - k * 0.12);
  },
  [L.ROCK]: (f, i, u, v, o) => { const e = smooth(0, 0.16, f.big.edge[i]), c = 0.78 + f.big.who[i] * 0.16 - (1 - e) * 0.1; set(o, c, c, c * 1.02, 1, f.big.who[i] * 0.35 + e * 0.45 + f.lo[i] * 0.2, 0.58 + f.big.who[i] * 0.2); },
  [L.SAND]: (f, i, u, v, o) => { const r = Math.sin((v * 6 + f.lo[i] * 1.6) * Math.PI * 2) * 0.5 + 0.5; set(o, 0.98, 0.85 + r * 0.03, 0.56 + r * 0.05, 0, r * 0.7 + 0.1, 0.7); },
  [L.METAL]: (f, i, u, v, o) => { const c = 0.95 + f.streak[i] * 0.03; set(o, c, c, c, 1, 0.5 + f.streak[i] * 0.02, 0.3 + f.streak[i] * 0.05 + f.lo[i] * 0.08); },
  [L.WOOD]: (f, i, u, v, o) => {
    const n = 6, y = v * n, p = Math.floor(y), e = Math.min(y - p, 1 - (y - p)), gap = smooth(0.02, 0.09, e), id = hash(p * 31 + 3), ring = smooth(0.35, 0.65, Math.sin((u * 2 + f.lo[i] * 3 + id * 9 + (y - p) * 0.7) * 6.28) * 0.5 + 0.5);
    const c = (0.86 + id * 0.12 - ring * 0.07) * lerp(0.6, 1, gap); set(o, c, c * 0.98, c * 0.95, 1, gap * 0.75 + ring * 0.06, 0.46 + ring * 0.12 + (1 - gap) * 0.3);
  },
  [L.ROOF]: (f, i, u, v, o) => {
    const rows = 6, cols = 6, ry = v * rows, r = Math.floor(ry), x = u * cols + (r % 2) * 0.5, c = Math.floor(x) % cols, fx = x - Math.floor(x), fy = ry - r, side = smooth(0, 0.08, Math.min(fx, 1 - fx)), id = hash(r * 17 + c * 71), bow = 1 - Math.pow(Math.abs(fx - 0.5) * 2, 3) * 0.4;
    const k = (0.88 + id * 0.12) * lerp(0.7, 1, side * smooth(0, 0.12, fy)); set(o, k, k, k, 1, (1 - fy) * 0.75 * bow * lerp(0.4, 1, side), 0.46 + id * 0.1);
  },
  [L.LEAVES]: (f, i, u, v, o) => { const k = smooth(0.75, 0.05, f.big.f1[i]), c = 0.82 + k * 0.12 + f.big.who[i] * 0.06; set(o, c, c, c * 0.95, 1, k * 0.8 + f.lo[i] * 0.1, 0.52 + (1 - k) * 0.25); },
  [L.GLASS]: (f, i, u, v, o) => {
    const x = u * 2, y = v * 2, X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y, w = smooth(0.05, 0.065, Math.min(fx, 1 - fx)) * smooth(0.09, 0.105, fy) * smooth(0.05, 0.065, 1 - fy), id = hash(X * 7 + Y * 131);
    set(o, lerp(0.95, 0.1 + id * 0.05, w), lerp(0.95, 0.24 + id * 0.08, w), lerp(0.95, 0.38 + id * 0.1, w), 1 - w, 1 - w * 0.6, lerp(0.45, 0.05, w));
  },
  [L.FABRIC]: (f, i, u, v, o) => { const w = Math.sin((u + v) * 6.2832 * 12) * 0.5 + 0.5; set(o, 0.95, 0.95, 0.95, 1, w * 0.35 + 0.2, 0.78); },
  [L.SNOW]: (f, i, u, v, o) => set(o, 0.97, 0.985, 1, 0, 0.5 + f.lo[i] * 0.7, 0.42 + f.lo[i] * 0.2),
  [L.WATER]: (f, i, u, v, o) => { const h = f.lo[i]; set(o, 0.03, 0.5 + h * 0.12, 0.86 + h * 0.08, 0, h * 0.8 + 0.4, 0.07); },
  [L.ASPHALT]: (f, i, u, v, o) => { const s = f.small, k = smooth(0.6, 0.2, s.f1[i]) * 0.5, c = 0.33 + f.lo[i] * 0.05 + k * s.who[i] * 0.05; set(o, c, c * 1.01, c * 1.1, 0, k * 0.1 + f.lo[i] * 0.12 + 0.3, 0.68 - k * 0.08); },
  [L.DIRT]: (f, i, u, v, o) => { const st = f.big.who[i] > 0.7 ? smooth(0.34, 0.2, f.big.f1[i]) : 0, c = 0.6 + f.lo[i] * 0.12 + st * 0.1; set(o, c, c * 0.72, c * 0.44, 0, 0.3 + f.lo[i] * 0.4 + st * 0.5, 0.76); },
};
function set(o, r, g, b, m, h, ro) { o[0] = r; o[1] = g; o[2] = b; o[3] = m; o[4] = h; o[5] = ro; }
const hash = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

// How strongly each layer's height field becomes a normal map.
const BUMP = [0.4, 0.9, 1.2, 1.0, 1.7, 1.4, 0.3, 1.1, 1.6, 1.7, 0.9, 0.8, 1.2, 1.4, 0.7, 1.5];

export async function makeTextures(S, onProgress) {
  const N = 16, px = S * S;
  const albedo = new Uint8Array(px * 4 * N), nra = new Uint8Array(px * 4 * N);
  const f = fields(S), o = new Float32Array(6), H = new Float32Array(px), blur = new Float32Array(px), tmp = new Float32Array(px);
  const wrap = S - 1, rad = Math.max(2, S >> 6);
  for (let l = 0; l < N; l++) {
    const paint = PAINT[l], base = l * px * 4;
    for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) {
      paint(f, i, x / S, y / S, o);
      const k = base + i * 4;
      albedo[k] = clamp(o[0]) * 255; albedo[k + 1] = clamp(o[1]) * 255; albedo[k + 2] = clamp(o[2]) * 255; albedo[k + 3] = clamp(o[3]) * 255;
      H[i] = o[4];
      nra[k + 2] = clamp(o[5], 0.03, 1) * 255;
    }
    // Separable box blur of the height: crevices below their surroundings get occluded.
    const inv = 1 / (rad * 2 + 1);
    for (let y = 0; y < S; y++) {
      let s = 0;
      for (let k = -rad; k <= rad; k++) s += H[y * S + (k & wrap)];
      for (let x = 0; x < S; x++) { tmp[y * S + x] = s * inv; s += H[y * S + ((x + rad + 1) & wrap)] - H[y * S + ((x - rad) & wrap)]; }
    }
    for (let x = 0; x < S; x++) {
      let s = 0;
      for (let k = -rad; k <= rad; k++) s += tmp[(k & wrap) * S + x];
      for (let y = 0; y < S; y++) { blur[y * S + x] = s * inv; s += tmp[((y + rad + 1) & wrap) * S + x] - tmp[((y - rad) & wrap) * S + x]; }
    }
    const amp = BUMP[l] * (S / 512) * 6;
    for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) {
      const dx = (H[y * S + ((x - 1) & wrap)] - H[y * S + ((x + 1) & wrap)]) * amp;
      const dy = (H[((y - 1) & wrap) * S + x] - H[((y + 1) & wrap) * S + x]) * amp;
      const q = 127.5 / Math.sqrt(dx * dx + dy * dy + 1), k = base + i * 4;
      nra[k] = 127.5 + dx * q; nra[k + 1] = 127.5 + dy * q;
      nra[k + 3] = clamp(0.92 + (H[i] - blur[i]) * 1.6, 0.25, 1) * 255;
    }
    onProgress?.((l + 1) / N);
    await new Promise((r) => setTimeout(r));
  }
  const mk = (data, srgb) => {
    const t = new THREE.DataArrayTexture(data, S, S, N);
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true; t.anisotropy = ANISO[settings.preset] ?? 4; t.needsUpdate = true;
    return t;
  };
  return { albedo: mk(albedo, true), nra: mk(nra, false) };
}

/** Small tiling 3D noise: r = low frequency, g = high frequency. Drives the "alive" motion, clouds and jelly bubbles. */
export function makeNoise3D(S = 32) {
  const d = new Uint8Array(S * S * S * 4);
  let i = 0;
  for (let z = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, w = z / S;
    const a = n3(u * 4, v * 4, w * 4, 4), b = n3(u * 8 + 5, v * 8, w * 8, 8), c = n3(u * 4, v * 4 + 2, w * 4 + 1, 4), e = n3(u * 16, v * 16, w * 16, 16);
    d[i++] = clamp(0.5 + (a * 0.6 + b * 0.35) * 0.8) * 255;
    d[i++] = clamp(0.5 + (b * 0.5 + e * 0.5) * 0.9) * 255;
    d[i++] = clamp(0.5 + (c * 0.6 + b * 0.3) * 0.8) * 255;
    d[i++] = clamp(0.5 + e * 0.8) * 255;
  }
  const t = new THREE.Data3DTexture(d, S, S, S);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
