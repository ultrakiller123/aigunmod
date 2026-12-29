// Small deterministic random + gradient noise helpers shared by the terrain, layout and textures.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const P = new Uint8Array(512);
{
  const r = rng(90210);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = (r() * (i + 1)) | 0;
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255];
}

function g(h, x, y, z) {
  h &= 15;
  const u = h < 8 ? x : y;
  const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
  return (h & 1 ? -u : u) + (h & 2 ? -v : v);
}

/** Perlin noise, about -1..1. `w` (optional, integer) makes it tile with that period. */
export function n3(x, y, z, w = 256) {
  let X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  x -= X; y -= Y; z -= Z;
  let X1 = X + 1, Y1 = Y + 1, Z1 = Z + 1;
  if (w === 256) {
    X &= 255; Y &= 255; Z &= 255; X1 &= 255; Y1 &= 255; Z1 &= 255;
  } else {
    X = ((X % w) + w) % w; Y = ((Y % w) + w) % w; Z = ((Z % w) + w) % w;
    X1 = (X + 1) % w; Y1 = (Y + 1) % w; Z1 = (Z + 1) % w;
  }
  const u = x * x * x * (x * (x * 6 - 15) + 10);
  const v = y * y * y * (y * (y * 6 - 15) + 10);
  const t = z * z * z * (z * (z * 6 - 15) + 10);
  const A = P[X], B = P[X1];
  const AA = P[A + Y], AB = P[A + Y1], BA = P[B + Y], BB = P[B + Y1];
  const a = g(P[AA + Z], x, y, z), b = g(P[BA + Z], x - 1, y, z);
  const c = g(P[AB + Z], x, y - 1, z), d = g(P[BB + Z], x - 1, y - 1, z);
  const e = g(P[AA + Z1], x, y, z - 1), f = g(P[BA + Z1], x - 1, y, z - 1);
  const i = g(P[AB + Z1], x, y - 1, z - 1), j = g(P[BB + Z1], x - 1, y - 1, z - 1);
  const l1 = a + u * (b - a), l2 = c + u * (d - c), l3 = e + u * (f - e), l4 = i + u * (j - i);
  const m1 = l1 + v * (l2 - l1), m2 = l3 + v * (l4 - l3);
  return m1 + t * (m2 - m1);
}

export function fbm(x, y, z, oct) {
  let s = 0, a = 0.5;
  for (let i = 0; i < oct; i++) {
    s += a * n3(x, y, z);
    x = x * 2.03 + 17.1; y = y * 2.03 + 3.7; z = z * 2.03 + 9.2;
    a *= 0.5;
  }
  return s;
}

/** Tileable 2D fbm on the unit square. */
export function tfbm(u, v, freq, oct, seed = 0) {
  let s = 0, a = 0.5, f = freq;
  for (let i = 0; i < oct; i++) {
    s += a * n3(u * f, v * f, seed + i * 7.3, f);
    f *= 2; a *= 0.5;
  }
  return s;
}

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
