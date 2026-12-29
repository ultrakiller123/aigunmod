// The ten pieces of tableware (handle along +Z towards you, head along -Z, up = +Y) and your hands.
import * as THREE from 'three';
import { sculpt, key, ss, clamp, lerp, smin, smax, ext, ell, sph, cap, cyl, tor, box, poly, U, I, cut, bump, at, ring, mirX, rep, noise, fbm } from '../sdf.mjs';
import { hand, moved, solve } from '../hand.mjs';
const { abs, hypot, min, max, sin, cos, PI, sqrt } = Math;
const X90 = [90, 0, 0];

/** A pressed-metal plate: outline half-width w(z), centre line c(x, z), half thickness t(x, z). */
const plate = (d2, c, t, e = 0.9, k = 0.75) => (x, y, z) => { const h = t(x, z); return ext(d2(x, z), y - c(x, z), h, h * e) * k; };
const strip = (w, z0, z1, r = 0.004) => (x, z) => smax(abs(x) - w(z), max(z0 - z, z - z1) , r);
/** The gently domed, waisted handle all steel cutlery shares, with a pressed border line and a teardrop end. */
const cutlery = (o = {}) => {
  const w = key([[0.105, 0.0135], [0.075, 0.0145], [0.03, 0.0112], [-0.05, 0.0072], [-0.13, 0.0052], [-0.17, 0.0054], [-0.2, 0.0075]]), arch = key([[0.105, -0.004], [0.06, 0.0015], [-0.02, 0.003], [-0.1, 0.001], [-0.16, -0.004], [-0.2, -0.0065]]);
  const d2 = strip(w, -0.2, 0.108, 0.012), f = plate(d2, (x, z) => arch(z), (x, z) => 0.0036 - x * x * 7 - (z > 0 ? 0 : 0.0002), 0.7);
  return bump(f, (x, y, z) => { if (y < arch(z)) return 0; const e = -d2(x, z); return -0.0009 * ss(0.0012, 0.0002, abs(e - 0.0034)) * ss(-0.12, -0.02, z) + 0.0011 * ss(0.0042, 0.0005, hypot(x * 1.1, (z - 0.075) * 0.42)); });
};
const neckTo = (y) => key([[-0.17, -0.0045], [-0.2, -0.0065], [-0.235, y]]);

const TOOLS = {
  fork: () => {
    const w = key([[-0.185, 0.0055], [-0.205, 0.0125], [-0.225, 0.0205], [-0.245, 0.0222], [-0.335, 0.0205]]), c0 = key([[-0.17, -0.0045], [-0.2, -0.008], [-0.235, -0.0105], [-0.28, -0.007], [-0.335, 0.006]]);
    const out = strip(w, -0.336, -0.18, 0.004), slot = (x, z) => { const u = abs(x); const q = u > 0.0055 ? u - 0.0112 : u; const zz = max(z + 0.246 - (u > 0.0055 ? 0.0 : 0.003), 0); return hypot(q, zz) - lerp(0.0021, 0.0033, clamp((-0.25 - z) / 0.08)); };
    const tip = (x, z) => { const u = abs(x), q = u > 0.0112 ? u - 0.0163 : u - 0.0056; return z < -0.318 ? abs(q) - lerp(0.0034, 0.0009, ss(-0.318, -0.336, z)) : -1; };
    const d2 = (x, z) => smax(smax(out(x, z), -slot(x, z), 0.0015), tip(x, z), 0.001);
    const head = plate(d2, (x, z) => c0(z) + x * x * 9 * ss(-0.19, -0.23, z) * ss(-0.31, -0.25, z), (x, z) => lerp(0.0027, 0.0017, ss(-0.24, -0.336, z)), 0.95);
    return [{ mat: 'steel', f: U(0.006, cutlery(), head), h: 0.00105, tris: 7000 }];
  },
  spoon: () => {
    const w = key([[-0.178, 0.0052], [-0.195, 0.012], [-0.225, 0.0255], [-0.265, 0.0292], [-0.3, 0.0235], [-0.322, 0.0115], [-0.329, 0.002]]), d2 = (x, z) => smax((abs(x) - w(z)) * 0.8, max(-0.33 - z, z + 0.176), 0.004);
    const bowl = plate(d2, (x, z) => { const q = clamp(1 - hypot(x / 0.029, (z + 0.262) / 0.066) ** 2, -0.1, 1); return -0.006 - 0.0165 * Math.pow(max(q, 0), 0.85) + 0.004 * ss(-0.27, -0.33, z); }, () => 0.0019, 0.95, 0.6);
    return [{ mat: 'steel', f: U(0.007, cutlery(), bowl), h: 0.00115, tris: 6000 }];
  },
  spork: () => {
    const w = key([[-0.178, 0.0055], [-0.195, 0.014], [-0.22, 0.027], [-0.262, 0.0325], [-0.335, 0.0265]]), out = (x, z) => smax((abs(x) - w(z)) * 0.85, max(-0.336 - z, z + 0.176), 0.004);
    const slot = (x, z) => { const u = abs(x) - 0.0085; return hypot(u + (z + 0.3) * 0.05, max(z + 0.302, 0)) - lerp(0.002, 0.0052, clamp((-0.302 - z) / 0.034)); };
    const d2 = (x, z) => smax(smax(out(x, z), -slot(x, z), 0.002), -(z + 0.336) + abs(abs(abs(x) - 0.0085) - 0.0085) * 0.25 - 0.002, 0.003);
    const bowl = plate(d2, (x, z) => { const q = clamp(1 - hypot(x / 0.034, (z + 0.262) / 0.075) ** 2, 0, 1); return -0.005 - 0.0175 * Math.pow(q, 0.9) + 0.007 * ss(-0.29, -0.336, z); }, () => 0.002, 0.95, 0.6);
    const grip = bump(cap([0, 0.0015, 0.1], [0, 0.001, -0.05], 0.0135, 0.0095), (x, y, z) => -0.0014 * ss(0.5, 1, cos(z * 520)) * ss(-0.04, -0.02, z) * ss(0.075, 0.06, z));
    const slim = (x, y, z) => grip(x, y * 1.35, z) * 0.8;
    return [{ mat: 'steel', f: U(0.007, cutlery(), bowl), h: 0.00115, tris: 6000 }, { mat: 'red', f: slim, h: 0.0012, tris: 2600 }];
  },
  scoop: () => {
    const C = [0, 0.0, -0.262], shell = (x, y, z) => smax(abs(hypot(x, y - 0.0, z - C[2]) - 0.0465) - 0.0022, y - 0.003, 0.003), rim = tor(0, 0.002, C[2], 0.0468, 0.0034);
    const stem = bump(cap([0, -0.004, -0.06], [0, -0.012, -0.222], 0.0075, 0.0088), (x, y, z) => -0.001 * ss(0.0015, 0, abs(z + 0.082)) - 0.001 * ss(0.0015, 0, abs(z + 0.09)));
    const blade = (x, y, z) => { const r = hypot(x, y, z - C[2]), a = Math.atan2(x, -y); return smax(abs(r - 0.0432) - 0.0013, abs(a + 0.35) * 0.043 - 0.0055, 0.001); };
    const lever = U(0.004, cap([0.0, 0.006, -0.082], [0.026, 0.017, -0.07], 0.0035), cap([0.026, 0.017, -0.07], [0.03, 0.019, -0.03], 0.0042, 0.0052)), gear = at(bump(cyl(0, 0, 0, 0.0125, 0.0045, 0.0008), (x, y, z) => -0.0016 * ss(-0.1, 0.5, cos(Math.atan2(z, x) * 16)) * ss(0.0095, 0.011, hypot(x, z))), [0, 0.004, -0.205]), rack = box(0.011, 0.004, -0.15, 0.004, 0.004, 0.11, 0.001);
    const pin = cyl(0, 0.0, -0.216, 0.0035, 0.024, 0.001), grip = bump(cap([0, 0, 0.1], [0, 0, -0.05], 0.0165, 0.0135), (x, y, z) => -0.0022 * ss(0.35, 1, cos((z + 0.004) * 420)) * ss(-0.045, -0.03, z) * ss(0.07, 0.055, z) + 0.0025 * ss(-0.035, -0.055, z));
    const cp = cyl(0, 0, 0, 0.0172, 0.006, 0.0015);
    return [{ mat: 'steel', f: U(0.006, shell, stem, rim), h: 0.0012, tris: 6500 }, { mat: 'steel', f: blade, h: 0.0009, tris: 900 }, { mat: 'steel', f: U(0, lever, rack), h: 0.001, tris: 1500 }, { mat: 'gold', f: U(0, gear, pin), h: 0.0008, tris: 1600 }, { mat: 'red', f: grip, h: 0.0012, tris: 3000 }, { mat: 'steel', f: at(cp, [0, 0, 0.115], X90), h: 0.001, tris: 500 }];
  },
  ladle: () => {
    const C = [0, -0.018, -0.33], R = 0.062, shell = (x, y, z) => { const a = Math.atan2(x, z - C[2]), spout = 0.006 * ss(0.4, 1, cos(a * 1 - PI / 2) ** 8), r = hypot(x, (y - C[1]) * 1.12, z - C[2]); return smax(abs(r - R - spout * ss(-0.03, 0.01, y - C[1])) - 0.0024, y - C[1] - 0.006, 0.003) * 0.85; }, rim = tor(0, C[1] + 0.006, C[2], R * 0.995, 0.0036);
    const cz = key([[0.1, 0.004], [0.02, 0.002], [-0.1, 0.006], [-0.2, 0.017], [-0.255, 0.013], [-0.275, -0.012]]), w = key([[0.1, 0.011], [0, 0.0095], [-0.15, 0.0075], [-0.25, 0.0095], [-0.275, 0.013]]);
    const stem = plate(strip(w, -0.276, 0.02, 0.004), (x, z) => cz(z), () => 0.0036, 0.8, 0.55), rivets = U(0, sph(0, 0.0162, -0.2, 0.0045), sph(0, 0.0125, -0.183, 0.0045));
    const grip = bump(ell(0, 0.002, 0.025, 0.0165, 0.0135, 0.1), (x, y, z) => -0.0013 * ss(0.0022, 0.0006, abs(abs(z - 0.025) - 0.066)) + 0.0006 * sin(z * 260 + noise(x * 90, y * 90, z * 12) * 3) * 0.5), collar = at(cyl(0, 0, 0, 0.0115, 0.016, 0.0025), [0, 0.0025, -0.063], X90), loop = at(tor(0, 0, 0, 0.0095, 0.0024), [0, 0.002, 0.131], [0, 0, 90]);
    return [{ mat: 'steel', f: U(0.006, shell, rim, stem), h: 0.00135, tris: 7000 }, { mat: 'steel', f: U(0.001, rivets, collar, loop), h: 0.001, tris: 1800 }, { mat: 'wood', f: grip, h: 0.0013, tris: 2600 }];
  },
  server: () => {
    const P = poly([[-0.008, -0.17], [-0.03, -0.2], [-0.056, -0.232], [-0.04, -0.29], [0, -0.372], [0.04, -0.29], [0.056, -0.232], [0.03, -0.2], [0.008, -0.17]], 0.004), hole = (x, z) => { const u = abs(x), a = hypot(max(abs(z + 0.268) - 0.03 + u * 0.9, 0), min(abs(u - 0.0), abs(u - 0.02))) - 0.0042; return a; };
    const d2 = (x, z) => smax(P(x, z), -hole(x, z), 0.0015), teeth = (x, z) => (x > 0.012 && z < -0.24 ? 0.0011 * cos(z * 1300) : 0), blade = plate((x, z) => d2(x, z) + teeth(x, z), (x, z) => -0.014 + 0.0015 * cos(x * 40), (x, z) => 0.0021 - 0.001 * ss(0.006, 0, -P(x, z)), 0.8);
    const cz = key([[-0.045, 0.001], [-0.1, 0.006], [-0.15, -0.004], [-0.185, -0.014]]), neck = plate(strip(key([[-0.04, 0.009], [-0.1, 0.0062], [-0.15, 0.0075], [-0.185, 0.013]]), -0.19, -0.03, 0.004), (x, z) => cz(z), () => 0.0045, 0.8, 0.6);
    const shape = key([[0.12, 0.0105], [0.1, 0.0155], [0.06, 0.0142], [0.01, 0.0125], [-0.045, 0.0108]]), grip = (x, y, z) => smax(hypot(x, (y - 0.001) * 1.25) - shape(z), max(-0.048 - z, z - 0.116), 0.006) * 0.85, bolster = at(cyl(0, 0, 0, 0.0128, 0.011, 0.003), [0, 0.001, -0.05], X90);
    const rv = U(0, ...[0.085, 0.045, 0.0].map((z) => at(cyl(0, 0, 0, 0.0042, 0.0236, 0.001), [0, 0, z], [0, 0, 90])));
    return [{ mat: 'steel', f: U(0.008, blade, neck), h: 0.0012, tris: 6500 }, { mat: 'gold', f: U(0, bolster, rv), h: 0.001, tris: 1800 }, { mat: 'wood', f: grip, h: 0.0013, tris: 2200 }];
  },
  cleaver: () => {
    const P = poly([[-0.062, 0.016], [-0.085, 0.022], [-0.335, 0.026], [-0.345, 0.016], [-0.346, -0.094], [-0.33, -0.104], [-0.115, -0.098], [-0.085, -0.075], [-0.078, -0.022]], 0.004), hole = (z, y) => hypot(z + 0.317, y + 0.002) - 0.0095;
    const blade = (x, y, z) => { const d = smax(P(z, y), -hole(z, y), 0.002), e = y + 0.1, t = lerp(0.0006, 0.0036, ss(-0.004, 0.026, e)) + 0.0008 * ss(0.03, 0.0, 0.026 - y); return ext(d, x, t, t * 0.6) * 0.85; };
    const etch = bump(blade, (x, y, z) => -0.0005 * ss(0.0012, 0, abs(hypot((z + 0.2) * 1, (y + 0.03) * 1.2) - 0.02)) - 0.0005 * ss(0.0012, 0, abs(hypot((z + 0.2) * 1, (y + 0.03) * 1.2) - 0.015)));
    const side = poly([[0.115, 0.012], [0.12, -0.016], [0.095, -0.021], [0.055, -0.0135], [0.02, -0.0155], [-0.025, -0.013], [-0.06, -0.016], [-0.062, 0.013], [0, 0.0145], [0.07, 0.0115]], 0.003), full = (x, y, z) => { const h = 0.0125 - max(0, abs(y + 0.001) - 0.006) * 0.25; return ext(side(z, y), x, h, 0.0065); };
    const scale = (x, y, z) => max(full(x, y, z), 0.0022 - abs(x)), tang = (x, y, z) => ext(side(z, y) - 0.0004, x, 0.0026, 0.0006), rv = U(0, ...[0.08, 0.03, -0.025].map((z) => at((x, y, z2) => min(cyl(0, 0, 0, 0.0052, 0.0264, 0.0012)(x, y, z2)), [0, -0.001, z], [0, 0, 90]))), bol = box(0, -0.001, -0.066, 0.022, 0.034, 0.012, 0.004);
    return [{ mat: 'steel', f: etch, h: 0.0013, tris: 4500 }, { mat: 'steel', f: U(0.002, tang, bol), h: 0.0011, tris: 2200 }, { mat: 'gold', f: rv, h: 0.0009, tris: 900 }, { mat: 'wood', f: scale, h: 0.0013, tris: 3200 }];
  },
  trident: () => {
    const cy = key([[-0.17, 0.001], [-0.22, -0.006], [-0.3, -0.008], [-0.4, 0.012]]), prong = (s) => (x, y, z) => { const t = clamp((-0.2 - z) / 0.215), px = s * key([[0, 0.0], [0.12, 0.02], [0.28, 0.031], [1, 0.029]])(t), r = lerp(0.0062, 0.0012, ss(0.55, 1, t)); return (hypot(hypot(x - px, (y - cy(z)) * 1.0), max(-0.415 - z, z + 0.195, 0)) - r) * 0.72; };
    const stem = bump(cap([0, 0.001, -0.05], [0, -0.002, -0.2], 0.0085, 0.0078), (x, y, z) => 0.0022 * (ss(0.004, 0, abs(z + 0.072)) + ss(0.003, 0, abs(z + 0.082)) + ss(0.005, 0, abs(z + 0.182))) + 0.0012 * sin(Math.atan2(y, x) * 3 + z * 320) * ss(-0.09, -0.1, z) * ss(-0.172, -0.16, z));
    const guard = at(U(0.003, cap([-0.017, 0, 0], [0.017, 0, 0], 0.0036), sph(-0.019, 0, 0, 0.0052), sph(0.019, 0, 0, 0.0052)), [0, 0.0005, -0.055]);
    const grip = bump(cap([0, 0, 0.105], [0, 0, -0.045], 0.0145, 0.0118), (x, y, z) => { const a = Math.atan2(y, x) / (2 * PI); return 0.0013 * abs(sin((z * 95 + a) * PI)) + 0.0009 * abs(sin((z * 95 - a) * PI)) - 0.001; }), pom = U(0.004, sph(0, 0, 0.123, 0.0165), at(tor(0, 0, 0, 0.0145, 0.003), [0, 0, 0.11], X90));
    return [{ mat: 'steel', f: U(0.008, stem, prong(-1), prong(1)), h: 0.0012, tris: 6500 }, { mat: 'gold', f: U(0, guard, pom), h: 0.0011, tris: 2200 }, { mat: 'dark', f: grip, h: 0.0011, tris: 4200 }];
  },
  bowl: () => {
    const C = [0, 0.012, -0.305], R = 0.125, r0 = (x, y, z) => hypot(x, (y - C[1]) * 1.18, z - C[2]), facet = (x, y, z) => { const a = Math.atan2(x, z - C[2]), v = (y - C[1]) / R; const q = abs(((a / (2 * PI)) * 18 + v * 3.2) % 1 + (a < 0 ? 1 : 0)) % 1, q2 = abs(((a / (2 * PI)) * 18 - v * 3.2) % 1 + 2) % 1; return v < -0.1 && v > -0.74 ? 0.0042 * (abs(q - 0.5) + abs(q2 - 0.5)) - 0.002 : 0.0006; };
    const glass = bump((x, y, z) => smax(max(r0(x, y, z) - R, R - 0.0065 - r0(x, y, z)), y - C[1] - 0.002, 0.003) * 0.85, (x, y, z) => (r0(x, y, z) > R - 0.003 ? facet(x, y, z) : 0)), foot = (x, y, z) => cyl(0, C[1] - 0.107, 0, 0.044, 0.012, 0.004, 0.034)(x, y, z - C[2]);
    const rim = bump(tor(0, C[1] + 0.002, C[2], R - 0.003, 0.0058), (x, y, z) => 0.0012 * cos(Math.atan2(x, z - C[2]) * 60)), arm = U(0.006, cap([0, 0.0, -0.05], [0, 0.006, -0.13], 0.0095, 0.0085), cap([0, 0.006, -0.13], [0, 0.012, -0.178], 0.0085, 0.0125), sph(0, 0.003, -0.092, 0.0135), cap([-0.034, 0.013, -0.187], [0, 0.013, -0.176], 0.006, 0.0085), cap([0.034, 0.013, -0.187], [0, 0.013, -0.176], 0.006, 0.0085));
    const prof = key([[0.118, 0.004], [0.112, 0.0135], [0.098, 0.0165], [0.084, 0.0125], [0.05, 0.0165], [0.01, 0.0148], [-0.03, 0.0125], [-0.05, 0.0145]]), grip = (x, y, z) => smax(hypot(x, y) - prof(z), max(-0.052 - z, z - 0.117), 0.003) * 0.7;
    return [{ mat: 'crystal', f: U(0.004, glass, foot), h: 0.0021, tris: 9000 }, { mat: 'gold', f: U(0.003, rim, arm), h: 0.0014, tris: 6000 }, { mat: 'wood', f: grip, h: 0.0013, tris: 2400 }];
  },
  world: () => {
    const c = -0.345, w = (z) => 0.064 * sqrt(max(0, 1 - ((z - c) / 0.098) ** 2)) * (1 + (z - c) * 1.4), d2 = (x, z) => (hypot(x / 0.064, (z - c) / 0.098) - 1) * 0.062;
    const dish = plate(d2, (x, z) => 0.006 - 0.036 * Math.pow(clamp(1 - hypot(x / 0.063, (z - c) / 0.097) ** 2), 0.85), () => 0.0029, 0.9, 0.55), lip = (x, y, z) => { const d = d2(x, z); return hypot(d, y - 0.006) - 0.0042; };
    const eng = bump(U(0.004, dish, lip), (x, y, z) => { const a = Math.atan2(x, z - c); return y > -0.028 && d2(x, z) > -0.016 && d2(x, z) < -0.005 ? 0.0012 * cos(a * 34) : 0; });
    const tw = bump(cap([0, 0.002, -0.05], [0, 0.0, -0.235], 0.0112, 0.0095), (x, y, z) => 0.0026 * sin(Math.atan2(y, x) * 4 + z * 210) * ss(-0.075, -0.095, z) * ss(-0.225, -0.205, z)), beads = U(0.001, ...[-0.068, -0.08, -0.226, -0.24].map((z, i) => at(tor(0, 0, 0, 0.0105 - (i > 1 ? 0.002 : 0), 0.0042), [0, 0.001, z], X90))), wings = U(0.005, ...[-1, 1].map((s) => cap([0, 0, -0.232], [s * 0.03, 0.004, -0.268], 0.007, 0.0045)));
    const grip = bump(cap([0, 0, 0.1], [0, 0, -0.05], 0.0168, 0.0138), (x, y, z) => { const a = Math.atan2(y, x); return 0.0016 * abs(sin(a * 4 + z * 90)) - 0.0008; }), cage = U(0.0015, at(tor(0, 0, 0, 0.0302, 0.0022), [0, 0, 0.139], [0, 0, 90]), at(tor(0, 0, 0, 0.0302, 0.0022), [0, 0, 0.139], X90), at(tor(0, 0, 0, 0.02, 0.005), [0, 0, 0.108], X90)), sea = sph(0, 0, 0.139, 0.0272), land = (x, y, z) => smax(hypot(x, y, z - 0.139) - 0.0285, 0.004 - 0.05 * fbm(x * 55 + 4, y * 55 + 1, z * 55, 3), 0.0008) * 0.7;
    const gems = (list) => U(0, ...list.map((z) => at(bump(ell(0, 0, 0, 0.0065, 0.0045, 0.0065), (x, y, z2) => 0.0005 * cos(Math.atan2(z2, x) * 8)), [0, 0.0125 + 0.0015, z])));
    return [{ mat: 'gold', f: U(0.005, eng, tw, beads, wings), h: 0.00145, tris: 11000 }, { mat: 'gold', f: grip, h: 0.0013, tris: 4200 }, { mat: 'gold', f: cage, h: 0.0011, tris: 2600 }, { mat: 'sea', f: sea, h: 0.0016, tris: 1200 }, { mat: 'land', f: land, h: 0.0011, tris: 2600 }, { mat: 'red', f: gems([-0.06]), h: 0.0008, tris: 700 }];
  },
};
const LO = [-0.14, -0.13, -0.46], HI = [0.14, 0.05, 0.18], out = {};
const fit = (p) => { // shrink the box to the part so the grid stays small
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], s = 0.006; for (let x = LO[0]; x <= HI[0]; x += s) for (let y = LO[1]; y <= HI[1]; y += s) for (let z = LO[2]; z <= HI[2]; z += s) if (p.f(x, y, z) < s * 1.1) [x, y, z].forEach((v, i) => { lo[i] = min(lo[i], v); hi[i] = max(hi[i], v); });
  return { ...p, lo: lo.map((v) => v - s * 1.5), hi: hi.map((v) => v + s * 1.5) };
};
for (const k in TOOLS) out['tool-' + k] = () => sculpt(TOOLS[k]().map(fit), { reach: 0.02 });

// ---- Hands ----
const TL = [[-20, 60], [-45, 45], [-50, 50], [0, 55], [0, 65]], CURL = { middle: [58, 78, 46, 0], ring: [66, 82, 46, 0], pinky: [68, 80, 46, 0] };
const HO = [0.008, -0.012, 0.012], along = (s, up, side) => [HO[0] + up, HO[1] - 0.9 * s - 0.44 * side, HO[2] - 0.44 * s + 0.9 * side];
export const GRIP = solve({ ...CURL, index: [30, 30, 15, 0] }, [[4, along(0.052, 0.0, -0.0145), 1], [3, along(0.026, 0.0, -0.02), 0.5], [9, along(0.098, 0.0125, 0.001), 1.5], [8, along(0.083, 0.0165, 0.001), 0.8]], [10, 0, 0, 20, 20, 30, 34, 16, 0], [...TL, [0, 80], [5, 80], [2, 40], [-22, 22]]);
const FC = { index: [80, 100, 58, 0], middle: [82, 100, 60, 0], ring: [84, 100, 60, 0], pinky: [84, 98, 60, 0] }, fj = hand({ ...FC, thumb: [0, 0, 0, 0, 0] }, -1), mid = (a, b, t, o) => a.clone().lerp(b, t).toArray().map((v, i) => v + o[i]);
export const FIST = solve(FC, [[4, mid(fj[12], fj[13], 0.35, [-0.0175, -0.001, 0.002]), 1], [3, mid(fj[7], fj[8], 0.3, [-0.0175, -0.001, -0.008]), 1]], [25, 0, 0, 30, 40], TL);
export const RELAX = { thumb: [8, 0, 0, 14, 16], index: [18, 24, 14, 0], middle: [24, 28, 18, 0], ring: [30, 32, 20, 0], pinky: [34, 36, 22, 0] };
const basis = (x, y, z, o) => new THREE.Matrix4().makeBasis(x, y, z).multiply(new THREE.Matrix4().makeTranslation(-o.x, -o.y, -o.z)), V = (...a) => new THREE.Vector3(...a);
/** Hand space (fingers -Y, palm -X, thumb -Z) to tool space. */
export const gripMat = () => { const z = V(0, 0.9, 0.44).normalize(), y = V(1, 0, 0), x = y.clone().cross(z); return new THREE.Matrix4().makeBasis(x, y, z).transpose().multiply(new THREE.Matrix4().makeTranslation(-HO[0], -HO[1], -HO[2])); };
export const fistMat = () => new THREE.Matrix4().makeBasis(V(1, 0, 0), V(0, 0, 1), V(0, -1, 0)).multiply(new THREE.Matrix4().makeTranslation(-0.03, 0.02, -0.01));
// Sleeve, in hand space: ribbed cuff, then soft bunched folds up the forearm.
const sleeveF = (bend) => { const ax = (y) => [0.037 + bend[0] * (y - 0.06), 0.009 + bend[1] * (y - 0.06)], r = key([[0.05, 0.028], [0.066, 0.0315], [0.1, 0.034], [0.108, 0.0395], [0.13, 0.047], [0.2, 0.05], [0.42, 0.06], [0.64, 0.068]]);
  const P = (x, y, z) => { const c = ax(y); return [x - c[0], z - c[1]]; }, rad = (x, y, z) => { const [u, v] = P(x, y, z); return hypot(u * 1.14, v * 0.95); };
  const cuff = (x, y, z) => { const [u, v] = P(x, y, z), a = Math.atan2(v, u), R = r(y) + 0.0011 * cos(a * 44) * ss(0.054, 0.06, y); return smax(abs(rad(x, y, z) - R + 0.0025) - 0.0032, max(0.056 - y, y - 0.106), 0.003) * 0.8; };
  const CR = [[0.122, 0.6, 0.012, 1.1, 1], [0.14, 2.9, 0.016, 1.0, 0.9], [0.158, 4.9, -0.014, 1.2, 1], [0.183, 1.6, 0.02, 0.9, 0.8], [0.205, 3.9, -0.018, 1.0, 0.8], [0.24, 0.2, 0.022, 1.0, 0.7], [0.262, 2.4, -0.02, 0.9, 0.6], [0.3, 5.2, 0.024, 1.0, 0.6], [0.335, 1.2, -0.02, 1.1, 0.5], [0.38, 3.4, 0.024, 1.1, 0.7], [0.42, 0.7, -0.02, 1.2, 0.8], [0.45, 2.2, 0.02, 1.2, 0.8]];
  const arm = (x, y, z) => { const [u, v] = P(x, y, z), a = Math.atan2(v, u); let f = 0.0022 * fbm(u * 16 + 5, y * 12, v * 16, 2) * 2;
    for (const [cy, ca, sl, wd, am] of CR) { let q = a - ca; q -= 2 * PI * Math.round(q / (2 * PI)); const k = ss(wd * 1.5, 0, abs(q)); if (k <= 0) continue; const t = (y - cy - sl * q - 0.004 * cos(q * 2)) / 0.0075; f += am * k * (0.0034 * Math.exp(-(t - 1.1) * (t - 1.1)) - 0.0044 * Math.exp(-t * t * 1.4) + 0.0022 * Math.exp(-(t + 1.3) * (t + 1.3))); }
    return smax(rad(x, y, z) - r(y) - f * ss(0.1, 0.112, y), max(0.101 - y, y - 0.64), 0.006) * 0.75; };
  const seam = (x, y, z) => { const c = ax(y), a = 2.4; return hypot(x - c[0] - cos(a) * r(y) * 0.86, z - c[1] - sin(a) * r(y) * 1.03) - 0.0016; };
  return [cuff, arm, seam]; };
const handModel = (pose, mat, bend) => () => { const h = hand(pose, 1), M = mat(), [cuff, arm] = sleeveF(bend), S = { lo: [-0.05, 0.045, -0.08], hi: [0.19, 0.65, 0.13] };
  const parts = sculpt([{ mat: 'skin', mesh: { pos: h.pos, nor: h.nor, idx: h.idx } }, { mat: 'sleeve', f: cuff, ...S, h: 0.0016, tris: 5000 }, { mat: 'sleeve', f: arm, ...S, h: 0.0032, tris: 5500 }], { reach: 0.02 });
  return parts.map((p) => moved(p, M)); };
out['hand-grip'] = handModel(GRIP, gripMat, [0.05, 0.0]); out['hand-fist'] = handModel(FIST, fistMat, [0, 0]);
export default out;
