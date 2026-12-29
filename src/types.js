// Every kind of object on the planet, built from primitives (buildings) or sculpted (tools/models). Sizes are metres, origin on the ground.
import * as THREE from 'three';
import { Builder, mat, L, solidDist } from './build.js';
import { rng } from './noise.js';
import { hasModel } from './models.js';

const m = {
  dark: mat(L.PLAIN, '#22252b', 0.9), black: mat(L.FABRIC, '#17181c'), white: mat(L.PLAIN, '#eceae4'), trim: mat(L.PLAIN, '#f3efe4', 0.9),
  steel: mat(L.METAL, '#c9ced6', 0.8, 1), chrome: mat(L.METAL, '#e8ecf2', 0.35, 1), iron: mat(L.METAL, '#4a4f57', 1.1, 0.8), brass: mat(L.METAL, '#e2b04a', 0.7, 1),
  paint: mat(L.PLAIN, '#ffffff', 0.55, 0, 1), carPaint: mat(L.PLAIN, '#ffffff', 0.2, 0.25, 1), rubber: mat(L.FABRIC, '#1d1e20', 0.95),
  glass: mat(L.PLAIN, '#1c4a70', 0.09, 0.2), red: mat(L.PLAIN, '#d4231f', 0.45), yellow: mat(L.PLAIN, '#f3b415', 0.6), orange: mat(L.PLAIN, '#f4600f', 0.7),
  lampOn: mat(L.PLAIN, '#fff2c8', 0.3), wood: mat(L.WOOD, '#d98a45'), darkWood: mat(L.WOOD, '#8e5530'), plank: mat(L.WOOD, '#efb978'),
  concrete: mat(L.CONCRETE, '#dcdde6'), conPaint: mat(L.CONCRETE, '#ffffff', 1, 0, 1), brick: mat(L.BRICK, '#e8573a'), brickPaint: mat(L.BRICK, '#ffffff', 1, 0, 1),
  roof: mat(L.ROOF, '#f0532f'), roofDark: mat(L.ROOF, '#4a5a86'), roofPaint: mat(L.ROOF, '#ffffff', 1, 0, 1), leaf: mat(L.LEAVES, '#5cc83a'), leafDark: mat(L.LEAVES, '#2c9a4a'),
  leafPaint: mat(L.LEAVES, '#ffffff', 1, 0, 1), rock: mat(L.ROCK, '#a9b0cc'), snow: mat(L.SNOW, '#ffffff'), glassWall: mat(L.GLASS, '#ffffff', 1, 0, 1), sandstone: mat(L.CONCRETE, '#ffd27a'),
  cardboard: mat(L.PLAIN, '#e0a05c', 1.3), canvas: mat(L.FABRIC, '#ffffff', 1, 0, 1), hay: mat(L.FABRIC, '#ffcf4a'), ice: mat(L.SNOW, '#cfeefc', 0.35), cloud: mat(L.SNOW, '#ffffff', 1.6), cactus: mat(L.LEAVES, '#35b562'), verdigris: mat(L.CONCRETE, '#7be0bd', 0.9),
};
export { m as MATS };

// A framed window on a wall. nx/nz pick the side it faces.
function win(b, x, y, z, w, h, side, sill = true) {
  const ry = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 }[side];
  b.at(x, y, z, ry, () => {
    b.box(0, 0, 0.0, w, h, 0.06, m.glass, { bevel: 0.01 });
    b.box(0, h / 2 + 0.05, 0.03, w + 0.24, 0.12, 0.16, m.trim, { detail: 1, bevel: 0.02 });
    b.box(-w / 2 - 0.05, 0, 0.03, 0.12, h, 0.12, m.trim, { detail: 1, bevel: 0.02 }); b.box(w / 2 + 0.05, 0, 0.03, 0.12, h, 0.12, m.trim, { detail: 1, bevel: 0.02 });
    b.box(0, 0, 0.035, 0.05, h, 0.05, m.trim, { detail: 1, bevel: 0.01 }); b.box(0, 0, 0.035, w, 0.05, 0.05, m.trim, { detail: 1, bevel: 0.01 });
    if (sill) b.box(0, -h / 2 - 0.07, 0.09, w + 0.34, 0.13, 0.3, m.concrete, { detail: 1, bevel: 0.03 });
  });
}
function door(b, x, z, side, color = m.darkWood, w = 1.1, h = 2.2) {
  b.at(x, h / 2, z, { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 }[side], () => {
    b.box(0, 0, 0.02, w, h, 0.1, color, { bevel: 0.02 });
    b.box(0, h / 2 + 0.08, 0.05, w + 0.3, 0.16, 0.2, m.trim, { detail: 1 }); b.box(-w / 2 - 0.08, 0, 0.05, 0.14, h, 0.18, m.trim, { detail: 1 }); b.box(w / 2 + 0.08, 0, 0.05, 0.14, h, 0.18, m.trim, { detail: 1 });
    b.box(-w * 0.22, h * 0.2, 0.075, w * 0.3, h * 0.36, 0.03, color, { detail: 1 }); b.box(w * 0.22, h * 0.2, 0.075, w * 0.3, h * 0.36, 0.03, color, { detail: 1 });
    b.sph(w * 0.38, -0.05, 0.12, 0.05, 0.05, 0.05, m.brass, { detail: 1, seg: 10 });
    b.box(0, -h / 2 + 0.07, 0.35, w + 0.5, 0.15, 0.7, m.concrete, { detail: 1 });
  });
}
function wheel(b, x, y, z, r, w) {
  b.at(x, y, z, 0, () => {
    b.cyl(0, 0, 0, r, r, w, m.rubber, { seg: 20, bevel: 0.05 });
    b.cyl(0, 0, 0, r * 0.62, r * 0.62, w + 0.02, m.chrome, { seg: 12, bevel: 0.02 });
    b.cyl(0, 0, 0, r * 0.2, r * 0.2, w + 0.06, m.iron, { seg: 8, detail: 1 });
  }, 0, Math.PI / 2);
}
function acUnit(b, x, y, z) {
  b.box(x, y + 0.5, z, 1.5, 1, 1.2, m.steel, { detail: 1 }); b.cyl(x, y + 1.04, z, 0.42, 0.42, 0.08, m.iron, { detail: 1, seg: 14 });
}
function car(b, o) {
  const { l, w, h, cab, cz } = o, r = o.r ?? 0.34;
  b.box(0, r + 0.28 + o.body / 2 - 0.1, 0, w, o.body, l, m.carPaint, { solid: 1, bevel: 0.14 });
  b.box(0, r + 0.05, 0, w - 0.1, 0.25, l - 0.2, m.dark, {});
  const y = r + 0.18 + o.body, ch = h - y;
  b.box(0, y + ch / 2 - 0.04, cz, w - 0.22, ch, cab, m.glass, { solid: 1, bevel: 0.16 });
  b.box(0, y + ch - 0.05, cz, w - 0.28, 0.12, cab - 0.3, m.carPaint, { bevel: 0.05 });
  for (const s of [-1, 1]) for (const e of [-0.5, 0, 0.5]) b.box(s * (w / 2 - 0.12), y + ch / 2 - 0.02, cz + e * (cab - 0.12), 0.07, ch, 0.09, m.carPaint, { detail: 1, bevel: 0.02 });
  for (const s of [-1, 1]) {
    b.box(s * (w / 2 - 0.3), r + 0.18 + o.body * 0.62, l / 2, 0.36, 0.17, 0.08, m.lampOn, { bevel: 0.04 }); b.box(s * (w / 2 - 0.26), r + 0.18 + o.body * 0.62, -l / 2, 0.3, 0.17, 0.08, m.red, { bevel: 0.04 });
    b.box(s * (w / 2 + 0.1), y + 0.08, cz + cab / 2 - 0.2, 0.2, 0.14, 0.1, m.carPaint, { detail: 1 });
    b.box(s * (w / 2 + 0.01), y - 0.18, cz - 0.1, 0.03, 0.04, 0.18, m.chrome, { detail: 1 });
    for (const e of [-1, 1]) wheel(b, s * (w / 2 - 0.08), r, e * (l / 2 - o.wx), r, 0.24);
  }
  b.box(0, r + 0.2, l / 2 + 0.03, w - 0.1, 0.2, 0.16, m.iron, { bevel: 0.05 }); b.box(0, r + 0.2, -l / 2 - 0.03, w - 0.1, 0.2, 0.16, m.iron, { bevel: 0.05 });
  b.box(0, r + 0.45, l / 2 + 0.02, 0.5, 0.13, 0.04, m.white, { detail: 1 }); b.box(0, r + 0.6, l / 2 + 0.01, w - 1, 0.14, 0.04, m.dark, { detail: 1 });
}
function tower(b, w, d, h, wallMat, step) {
  b.box(0, h * 0.5, 0, w, h, d, m.glassWall, { solid: 1, bevel: 0.1, noBottom: 1 });
  b.box(0, 2.6, 0, w + 1.6, 5.2, d + 1.6, wallMat, { solid: 1, bevel: 0.15 });
  b.box(0, h + 0.6, 0, w + 0.6, 1.4, d + 0.6, wallMat, {});
  for (const s of [-1, 1]) for (const t of [-1, 1]) b.box(s * w / 2, h / 2, t * d / 2, 1.1, h, 1.1, wallMat, {});
  if (step) { b.box(0, h + step / 2, 0, w * 0.62, step, d * 0.62, m.glassWall, { solid: 1 }); b.box(0, h + step + 0.5, 0, w * 0.66, 1, d * 0.66, wallMat, {}); }
  for (let y = 12; y < h; y += 12) b.box(0, y, 0, w + 0.5, 0.7, d + 0.5, wallMat, { detail: 1, bevel: 0.1 });
  for (let i = -1; i <= 1; i++) { b.box(i * w * 0.25, h / 2, 0, 0.35, h, d + 0.6, wallMat, { detail: 1 }); b.box(0, h / 2, i * d * 0.25, w + 0.6, h, 0.35, wallMat, { detail: 1 }); }
  const t = h + (step || 0) + 1;
  acUnit(b, w * 0.18, t, 0); acUnit(b, -w * 0.18, t, d * 0.12);
  for (const s of ['s', 'n']) door(b, 0, (s === 's' ? 1 : -1) * (d / 2 + 0.8), s, m.glass, 2.4, 3);
}
function house(b, w, d, h, roofH, wall, roof, two) {
  b.box(0, h / 2, 0, w, h, d, wall, { solid: 1, bevel: 0.05 });
  b.box(0, 0.2, 0, w + 0.2, 0.5, d + 0.2, m.concrete, { bevel: 0.05 });
  b.gable(0, h + roofH / 2 - 0.02, 0, w + 0.9, roofH, d + 0.9, roof, { solid: 1, end: wall });
  b.box(0, h + roofH, 0, 0.34, 0.16, d + 1, roof, { detail: 1 });
  for (const s of [-1, 1]) b.box(s * (w / 2 + 0.42), h - 0.02, 0, 0.16, 0.16, d + 1, m.trim, { detail: 1 });
  b.box(w * 0.28, h + roofH * 0.75, -d * 0.2, 0.9, roofH * 0.9, 0.9, m.brick, { solid: 1 }); b.box(w * 0.28, h + roofH * 1.2, -d * 0.2, 1.1, 0.16, 1.1, m.concrete, { detail: 1 });
  door(b, -w * 0.12, d / 2, 's', m.red);
  b.box(-w * 0.12, 2.75, d / 2 + 0.7, 2.6, 0.14, 1.6, roof, {}); for (const s of [-1, 1]) b.cyl(-w * 0.12 + s * 1.15, 1.35, d / 2 + 1.35, 0.07, 0.07, 2.7, m.trim, { seg: 8 });
  for (const y of two ? [1.6, h - 1.5] : [1.6]) {
    win(b, w * 0.27, y, d / 2 + 0.01, 1.5, 1.4, 's'); win(b, -w * 0.38, y, d / 2 + 0.01, 1.1, 1.4, 's'); win(b, -w * 0.25, y, -d / 2 - 0.01, 1.4, 1.4, 'n'); win(b, w * 0.22, y, -d / 2 - 0.01, 1.4, 1.4, 'n');
    for (const s of ['e', 'w']) { const x = (s === 'e' ? 1 : -1) * (w / 2 + 0.01); win(b, x, y, d * 0.22, 1.3, 1.4, s); win(b, x, y, -d * 0.22, 1.3, 1.4, s); }
  }
}
function tree(b, h, r, leaf, seed) {
  b.cyl(0, h * 0.28, 0, 0.22 * h / 6, 0.13 * h / 6, h * 0.58, m.darkWood, { solid: 1, seg: 9 });
  b.at(0, h * 0.42, 0, 0.6, () => b.cyl(0, 0.5, 0, 0.09, 0.05, 1.4, m.darkWood, { detail: 1, seg: 6 }), 0, 0.8);
  b.sph(0, h * 0.66, 0, r, r * 0.82, r, leaf, { solid: 1, lump: 0.11, freq: 3, seed, seg: 26 });
  b.sph(r * 0.55, h * 0.55, r * 0.2, r * 0.6, r * 0.5, r * 0.6, leaf, { solid: 1, lump: 0.13, seed: seed + 2, seg: 18 });
  b.sph(-r * 0.5, h * 0.58, -r * 0.35, r * 0.62, r * 0.55, r * 0.6, leaf, { solid: 1, lump: 0.13, seed: seed + 5, seg: 18 });
  b.sph(r * 0.1, h * 0.84, -r * 0.1, r * 0.6, r * 0.5, r * 0.6, leaf, { lump: 0.12, seed: seed + 7, seg: 18 });
}

/** name, tint choices (or null), builder. `col: false` = never blocks the player. */
export const TYPES = {
  // Street furniture
  hydrant: ['Fire hydrant', ['#d9261c', '#e8b10f'], (b) => {
    b.cyl(0, 0.05, 0, 0.2, 0.19, 0.1, m.paint, { seg: 18 }); b.cyl(0, 0.38, 0, 0.14, 0.13, 0.6, m.paint, { solid: 1, seg: 18 }); b.sph(0, 0.68, 0, 0.16, 0.14, 0.16, m.paint, { solid: 1, seg: 16 });
    b.cyl(0, 0.83, 0, 0.05, 0.04, 0.08, m.brass, { seg: 6, detail: 1 }); b.cyl(0, 0.6, 0, 0.175, 0.175, 0.04, m.paint, { detail: 1 });
    for (const a of [0, Math.PI / 2, -Math.PI / 2]) b.at(0, 0.47, 0, a, () => { b.cyl(0, 0.17, 0, 0.075, 0.075, 0.12, m.paint, { seg: 12 }); b.cyl(0, 0.24, 0, 0.06, 0.05, 0.05, m.brass, { seg: 6, detail: 1 }); }, Math.PI / 2);
  }],
  mailbox: ['Mailbox', ['#1f4fc2', '#c22a1f'], (b) => {
    b.box(0, 0.75, 0, 0.55, 0.9, 0.5, m.paint, { solid: 1, bevel: 0.04 }); b.at(0, 1.2, 0, 0, () => b.cyl(0, 0, 0, 0.25, 0.25, 0.55, m.paint, { seg: 20 }), 0, Math.PI / 2);
    for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(x * 0.22, 0.16, z * 0.2, 0.07, 0.32, 0.07, m.iron);
    b.box(0, 1.13, 0.255, 0.4, 0.05, 0.03, m.dark, { detail: 1 }); b.box(0, 0.8, 0.26, 0.3, 0.2, 0.02, m.white, { detail: 1 });
  }],
  trash: ['Trash can', ['#3c6e47', '#5b6169'], (b) => {
    b.cyl(0, 0.45, 0, 0.27, 0.33, 0.9, m.paint, { solid: 1, seg: 22 }); b.cyl(0, 0.95, 0, 0.36, 0.3, 0.12, m.iron, { seg: 22 }); b.sph(0, 1.0, 0, 0.28, 0.12, 0.28, m.iron, { seg: 18 });
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; b.box(Math.cos(a) * 0.315, 0.45, Math.sin(a) * 0.315, 0.035, 0.75, 0.035, m.iron, { detail: 1, bevel: 0.01 }); }
  }],
  bench: ['Park bench', null, (b) => {
    for (let i = 0; i < 4; i++) b.box(0, 0.46, -0.16 + i * 0.13, 1.8, 0.05, 0.11, m.wood, i ? { bevel: 0.015 } : { bevel: 0.015 });
    for (let i = 0; i < 3; i++) b.box(0, 0.62 + i * 0.15, -0.27 - i * 0.03, 1.8, 0.11, 0.045, m.wood, { bevel: 0.015 });
    b.solid(0, 0, 0.3, 0, 0.9, 0.2, 0.26); b.solid(0, 0, 0.68, -0.28, 0.9, 0.25, 0.06);
    for (const s of [-1, 1]) { b.box(s * 0.72, 0.23, 0, 0.07, 0.44, 0.46, m.iron); b.box(s * 0.72, 0.7, -0.33, 0.07, 0.6, 0.06, m.iron); b.box(s * 0.82, 0.66, 0, 0.06, 0.05, 0.5, m.iron, { detail: 1 }); }
  }],
  lamp: ['Street lamp', null, (b) => {
    b.cyl(0, 0.25, 0, 0.2, 0.12, 0.5, m.iron, { seg: 12, solid: 1 }); b.cyl(0, 2.6, 0, 0.075, 0.05, 4.7, m.iron, { solid: 1, seg: 12 }); b.cyl(0, 0.9, 0, 0.1, 0.1, 0.08, m.iron, { detail: 1 }); b.cyl(0, 4.2, 0, 0.09, 0.09, 0.08, m.iron, { detail: 1 });
    b.box(0, 5, 0.45, 0.08, 0.08, 1.1, m.iron); b.box(0, 4.95, 1.05, 0.34, 0.16, 0.7, m.iron, { solid: 1, bevel: 0.05 }); b.box(0, 4.85, 1.05, 0.26, 0.05, 0.56, m.lampOn);
  }],
  light: ['Traffic light', null, (b) => {
    b.cyl(0, 1.7, 0, 0.09, 0.07, 3.4, m.iron, { solid: 1, seg: 12 }); b.box(0, 3.5, 0.08, 0.38, 1.05, 0.3, m.yellow, { solid: 1, bevel: 0.05 });
    [[0.32, '#ff2b1d'], [0, '#ffb21c'], [-0.32, '#25d35a']].forEach(([y, c]) => { b.at(0, 3.5 + y, 0.24, 0, () => { b.cyl(0, 0, 0, 0.11, 0.11, 0.05, mat(L.PLAIN, c, 0.3), { seg: 16 }); b.cyl(0, 0.05, 0, 0.135, 0.135, 0.1, m.dark, { seg: 16, detail: 1 }); }, Math.PI / 2); });
  }],
  cone: ['Traffic cone', null, (b) => {
    b.box(0, 0.03, 0, 0.42, 0.06, 0.42, m.orange); b.cyl(0, 0.36, 0, 0.15, 0.035, 0.62, m.orange, { solid: 1, seg: 18 }); b.cyl(0, 0.42, 0, 0.108, 0.076, 0.16, m.white, { seg: 18, bevel: 0 });
  }],
  carton: ['Cardboard box', null, (b) => {
    b.box(0, 0.24, 0, 0.6, 0.48, 0.5, m.cardboard, { solid: 1, bevel: 0.012 }); b.box(0, 0.482, 0, 0.1, 0.008, 0.505, m.plank, { detail: 1 }); b.box(0.12, 0.3, 0.252, 0.2, 0.14, 0.005, m.white, { detail: 1 });
  }],
  dumpster: ['Dumpster', ['#2f6b46', '#2d5a8a'], (b) => {
    b.box(0, 0.75, 0, 2.2, 1.1, 1.2, m.paint, { solid: 1, bevel: 0.05 }); for (let i = -2; i <= 2; i++) b.box(i * 0.48, 0.72, 0.62, 0.09, 0.95, 0.08, m.paint, { detail: 1 });
    b.at(0, 1.36, -0.03, 0, () => { b.box(-0.55, 0, 0, 1.06, 0.07, 1.26, m.dark); b.box(0.55, 0, 0, 1.06, 0.07, 1.26, m.dark); }, 0.12);
    for (const x of [-0.9, 0.9]) for (const z of [-0.45, 0.45]) b.cyl(x, 0.1, z, 0.09, 0.09, 0.2, m.rubber, { seg: 10 }); b.box(1.14, 0.95, 0, 0.1, 0.12, 0.7, m.iron, { detail: 1 }); b.box(-1.14, 0.95, 0, 0.1, 0.12, 0.7, m.iron, { detail: 1 });
  }],
  sedan: ['Car', ['#ff2f3d', '#fafafa', '#1f84ff', '#2a2f45', '#ffc400', '#19c47c', '#b06bff'], (b) => car(b, { l: 4.3, w: 1.8, h: 1.46, cab: 2.2, cz: -0.2, body: 0.55, wx: 0.8 })],
  pickup: ['Pickup truck', ['#ff6a1f', '#3d6fd6', '#f5f2ea', '#1fb574'], (b) => {
    car(b, { l: 5.2, w: 1.95, h: 1.85, cab: 1.7, cz: 0.4, body: 0.6, wx: 1.0, r: 0.42 });
    b.box(0, 1.35, -1.55, 1.95, 0.35, 2.0, m.carPaint, { bevel: 0.05 }); b.box(0, 1.5, -1.55, 1.65, 0.1, 1.7, m.dark, {});
  }],
  van: ['Suspicious white van', ['#f1f0ea'], (b) => {
    b.box(0, 1.35, -0.35, 2, 1.95, 4.3, m.carPaint, { solid: 1, bevel: 0.16 }); b.box(0, 0.85, 2.1, 1.96, 0.95, 1.1, m.carPaint, { solid: 1, bevel: 0.18 }); b.at(0, 1.66, 1.82, 0, () => b.box(0, 0, 0, 1.78, 0.95, 0.1, m.glass, { bevel: 0.03 }), -0.55);
    b.box(0, 0.45, 0, 1.9, 0.2, 5, m.dark);
    for (const s of [-1, 1]) { for (const z of [-1.7, 1.75]) wheel(b, s * 0.94, 0.36, z, 0.36, 0.26); b.box(s * 1.0, 1.7, 1.15, 0.05, 0.6, 0.95, m.glass, { bevel: 0.02 }); b.box(s * 0.7, 0.95, 2.66, 0.36, 0.22, 0.06, m.lampOn); b.box(s * 0.85, 1.1, -2.51, 0.16, 0.5, 0.05, m.red); b.box(s * 1.01, 1.0, -0.6, 0.04, 0.04, 3.0, m.iron, { detail: 1 }); b.box(s * 1.13, 1.45, 1.75, 0.16, 0.28, 0.1, m.dark, { detail: 1 }); }
    b.box(0, 1.35, -2.51, 0.03, 1.7, 0.03, m.dark, { detail: 1 }); b.box(0.15, 1.2, -2.54, 0.05, 0.3, 0.06, m.chrome, { detail: 1 }); b.box(0, 0.5, 2.68, 1.9, 0.22, 0.14, m.iron); b.box(0, 0.5, -2.54, 1.9, 0.22, 0.14, m.iron);
  }],
  bus: ['City bus', ['#d8412f', '#f2b61d', '#2b7fc4'], (b) => {
    b.box(0, 1.65, 0, 2.5, 2.6, 11, m.carPaint, { solid: 1, bevel: 0.2 }); b.box(0, 2.0, 0.1, 2.54, 0.95, 10, m.glass, { bevel: 0.05 }); b.box(0, 1.9, 5.45, 2.2, 1.35, 0.14, m.glass, { bevel: 0.06 });
    for (let i = -4; i <= 4; i++) b.box(0, 2.0, i * 1.15, 2.58, 1.0, 0.1, m.carPaint, { detail: 1 });
    b.box(0, 3.05, 0, 1.6, 0.25, 4, m.white, {}); b.box(0, 2.75, 5.5, 1.5, 0.28, 0.08, m.lampOn);
    for (const s of [-1, 1]) { for (const z of [-3.4, 3.4]) wheel(b, s * 1.15, 0.5, z, 0.5, 0.32); b.box(s * 0.9, 0.85, 5.5, 0.4, 0.25, 0.08, m.lampOn); b.box(s * 0.9, 0.85, -5.5, 0.35, 0.25, 0.08, m.red); }
  }],
  bush: ['Bush', ['#54cc3e', '#8be04a', '#2fb458'], (b) => { b.sph(0, 0.5, 0, 0.75, 0.6, 0.7, m.leafPaint, { solid: 1, lump: 0.12, seg: 20 }); b.sph(0.5, 0.38, 0.2, 0.45, 0.42, 0.45, m.leafPaint, { lump: 0.14, seed: 3, seg: 14 }); b.sph(-0.45, 0.36, -0.2, 0.45, 0.42, 0.45, m.leafPaint, { lump: 0.14, seed: 5, seg: 14 }); }],
  planter: ['Flower planter', ['#ff5c8a', '#ffc93c', '#b06bff'], (b) => {
    b.box(0, 0.3, 0, 1.6, 0.6, 0.6, m.concrete, { solid: 1, bevel: 0.04 }); b.box(0, 0.6, 0, 1.4, 0.05, 0.42, m.darkWood); const r = rng(4);
    for (let i = 0; i < 16; i++) { const x = (r() - 0.5) * 1.3, z = (r() - 0.5) * 0.35, h = 0.14 + r() * 0.16; b.sph(x, 0.62 + h * 0.4, z, 0.1, 0.09, 0.1, m.leaf, { seg: 8, detail: 1 }); b.sph(x, 0.64 + h, z, 0.065, 0.05, 0.065, m.leafPaint, { seg: 8 }); }
  }],
  fence: ['Picket fence', null, (b) => {
    for (let i = 0; i < 12; i++) { const x = -1.83 + i * 0.333; b.box(x, 0.5, 0, 0.14, 0.95, 0.04, m.trim, { bevel: 0.012 }); b.gable(x, 1.02, 0, 0.14, 0.1, 0.04, m.trim); }
    b.box(0, 0.3, -0.05, 4, 0.09, 0.05, m.trim); b.box(0, 0.75, -0.05, 4, 0.09, 0.05, m.trim); b.solid(0, 0, 0.5, 0, 2, 0.5, 0.05);
  }],
  wall: ['Brick wall', null, (b) => { b.box(0, 1.35, 0, 6, 2.7, 0.7, m.brick, { solid: 1, bevel: 0.03 }); b.box(0, 2.76, 0, 6.2, 0.14, 0.9, m.concrete); }],
  stop: ['Bus stop', null, (b) => {
    b.box(0, 2.45, 0, 3.4, 0.12, 1.5, m.iron, { solid: 1 }); b.box(0, 1.2, -0.7, 3.3, 2.1, 0.06, m.glass, { solid: 1 }); b.box(-1.65, 1.2, -0.2, 0.06, 2.1, 1, m.glass, { solid: 1 });
    for (const x of [-1.6, 1.6]) for (const z of [-0.65, 0.65]) b.cyl(x, 1.2, z, 0.04, 0.04, 2.4, m.steel, { seg: 8 }); b.box(0, 0.5, -0.4, 2.2, 0.08, 0.4, m.wood); b.box(1.66, 1.3, -0.1, 0.12, 1.7, 1.1, m.orange, { solid: 1 }); b.box(0, 2.62, 0.7, 1.2, 0.24, 0.06, m.yellow);
  }],
  booth: ['Phone booth', ['#c8201c'], (b) => {
    b.box(0, 1.2, 0, 0.92, 2.2, 0.92, m.glass, { solid: 1 }); for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(x * 0.46, 1.2, z * 0.46, 0.12, 2.4, 0.12, m.paint);
    b.box(0, 2.45, 0, 1.08, 0.3, 1.08, m.paint, { bevel: 0.06 }); b.sph(0, 2.58, 0, 0.5, 0.14, 0.5, m.paint, { seg: 16 }); b.box(0, 0.12, 0, 1.08, 0.24, 1.08, m.paint);
    for (let i = 1; i < 6; i++) for (const a of [0, 1, 2, 3]) b.at(0, 0.24 + i * 0.35, 0, a * Math.PI / 2, () => b.box(0, 0, 0.47, 0.86, 0.03, 0.03, m.paint, { detail: 1, bevel: 0.005 }));
  }],
  picnic: ['Picnic table', null, (b) => {
    for (let i = 0; i < 5; i++) b.box(0, 0.75, -0.32 + i * 0.16, 1.9, 0.05, 0.14, m.plank, { bevel: 0.012 }); for (const s of [-1, 1]) { b.box(0, 0.45, s * 0.72, 1.9, 0.05, 0.28, m.plank); for (const t of [-1, 1]) b.at(t * 0.65, 0.37, s * 0.35, 0, () => b.box(0, 0, 0, 0.09, 0.85, 0.09, m.wood), s * -0.45); }
    b.solid(0, 0, 0.4, 0, 0.95, 0.38, 0.8);
  }],
  fountain: ['Fountain', null, (b) => {
    b.cyl(0, 0.3, 0, 3.1, 3.0, 0.6, m.concrete, { solid: 1, seg: 36, bevel: 0.08 }); b.cyl(0, 0.62, 0, 2.7, 2.7, 0.06, mat(L.WATER, '#ffffff', 0.7), { seg: 36 }); b.cyl(0, 1.2, 0, 0.35, 0.25, 1.4, m.concrete, { solid: 1 }); b.cyl(0, 1.9, 0, 0.3, 1.3, 0.3, m.concrete, { solid: 1, seg: 28 });
    b.cyl(0, 2.07, 0, 1.15, 1.15, 0.05, mat(L.WATER, '#ffffff', 0.7), { seg: 28 }); b.sph(0, 2.4, 0, 0.35, 0.45, 0.35, m.concrete, { seg: 18 });
  }],
  // Buildings
  shop: ['Corner shop', ['#ff6b4a', '#ffbe5c', '#e4526b', '#57b8d9'], (b) => {
    const w = 18, d = 16, h = 9;
    b.box(0, h / 2, 0, w, h, d, m.brickPaint, { solid: 1, bevel: 0.04 }); b.box(0, h + 0.3, 0, w + 0.5, 0.7, d + 0.5, m.concrete, { solid: 1, bevel: 0.06 }); b.box(0, 4.1, 0, w + 0.24, 0.34, d + 0.24, m.concrete, { bevel: 0.05 });
    for (const x of [-5.6, 0, 5.6]) { b.box(x, 1.95, d / 2 + 0.03, 4.4, 2.7, 0.12, m.glass); b.box(x, 0.35, d / 2 + 0.08, 4.8, 0.7, 0.2, m.darkWood); for (const s of [-1.1, 1.1]) b.box(x + s, 1.95, d / 2 + 0.1, 0.08, 2.7, 0.08, m.trim, { detail: 1 }); }
    b.at(0, 3.62, d / 2 + 0.75, 0, () => { for (let i = 0; i < 17; i++) b.box(-8 + i, 0, 0, 1, 0.08, 1.7, i % 2 ? m.red : m.white, { bevel: 0.01 }); }, 0.32);
    b.box(0, 4.75, d / 2 + 0.12, 9, 0.8, 0.2, m.dark, { bevel: 0.05 }); b.box(0, 4.75, d / 2 + 0.24, 7.6, 0.3, 0.06, m.lampOn, { detail: 1 });
    for (const x of [-6.6, -2.2, 2.2, 6.6]) { win(b, x, 6.7, d / 2 + 0.01, 1.7, 2, 's'); win(b, x, 6.7, -d / 2 - 0.01, 1.7, 2, 'n'); }
    for (const z of [-4.5, 0, 4.5]) { win(b, w / 2 + 0.01, 6.7, z, 1.6, 2, 'e'); win(b, -w / 2 - 0.01, 6.7, z, 1.6, 2, 'w'); }
    door(b, 3, -d / 2, 'n', m.iron); acUnit(b, -4, h + 0.6, -2); acUnit(b, 5, h + 0.6, 3); b.cyl(w / 2 + 0.1, h / 2, d / 2 - 0.4, 0.07, 0.07, h, m.iron, { detail: 1, seg: 8 }); b.cyl(-w / 2 - 0.1, h / 2, d / 2 - 0.4, 0.07, 0.07, h, m.iron, { detail: 1, seg: 8 });
  }],
  house: ['House', ['#fff0c9', '#9fe8d2', '#ffae8c', '#9ccbff', '#ffdf62'], (b) => house(b, 9, 8, 3.2, 2.6, m.paint, m.roof, false)],
  house2: ['Town house', ['#ff8f66', '#f7f1e6', '#63cdb1', '#ffcb5c'], (b) => house(b, 8.5, 9, 6, 3, m.brickPaint, m.roofDark, true)],
  flats: ['Apartment block', ['#ffc680', '#c9b0f0', '#ff8f70', '#8fc4e8'], (b) => {
    const w = 16, d = 14, h = 21; b.box(0, h / 2, 0, w, h, d, m.brickPaint, { solid: 1, bevel: 0.05 }); b.box(0, h + 0.35, 0, w + 0.6, 0.8, d + 0.6, m.concrete, { solid: 1 }); b.box(0, 1.5, 0, w + 0.3, 3, d + 0.3, m.concrete, {});
    for (let f = 1; f < 7; f++) for (const x of [-5.4, -1.8, 1.8, 5.4]) { win(b, x, f * 3 + 1.6, d / 2 + 0.01, 1.5, 1.7, 's', f % 2 === 0); win(b, x, f * 3 + 1.6, -d / 2 - 0.01, 1.5, 1.7, 'n', false); }
    for (let f = 1; f < 7; f++) for (const z of [-4, 0, 4]) { win(b, w / 2 + 0.01, f * 3 + 1.6, z, 1.4, 1.7, 'e', false); win(b, -w / 2 - 0.01, f * 3 + 1.6, z, 1.4, 1.7, 'w', false); }
    for (let f = 1; f < 7; f += 1) for (const x of [-5.4, 5.4]) { b.box(x, f * 3 + 0.55, d / 2 + 0.75, 2.8, 0.14, 1.5, m.concrete, {}); b.box(x, f * 3 + 1.1, d / 2 + 1.45, 2.8, 0.06, 0.06, m.iron, { detail: 1 }); for (let i = -3; i <= 3; i++) b.box(x + i * 0.44, f * 3 + 0.85, d / 2 + 1.45, 0.035, 0.55, 0.035, m.iron, { detail: 1, bevel: 0 }); }
    door(b, 0, d / 2 + 0.15, 's', m.darkWood, 1.8, 2.4); acUnit(b, 3, h + 0.7, 2); acUnit(b, -3, h + 0.7, -3); b.cyl(-5, h + 2.2, 4, 1.1, 1.1, 2.2, m.wood, { seg: 16 }); b.cyl(-5, h + 3.7, 4, 1.25, 0.05, 0.8, m.iron, { seg: 16 });
  }],
  office: ['Office building', ['#bfe9ff', '#fff0cc', '#a6c6ff'], (b) => { tower(b, 20, 18, 34, m.concrete, 0); }],
  towerA: ['Skyscraper', ['#8fd8ff', '#ffe0a0'], (b) => { tower(b, 22, 22, 78, m.conPaint, 16); b.cyl(0, 104, 0, 0.5, 0.1, 18, m.steel, { seg: 8 }); }],
  towerB: ['Skyscraper', ['#6fa8ff', '#7be6cf'], (b) => { tower(b, 26, 20, 112, m.steel, 22); }],
  towerC: ['Mega tower', ['#9adcff'], (b) => {
    b.cyl(0, 80, 0, 17, 12, 160, m.glassWall, { solid: 1, seg: 40, bevel: 0.3 }); b.cyl(0, 3, 0, 19, 19, 6, m.concrete, { solid: 1, seg: 40 }); for (let y = 16; y < 160; y += 16) b.cyl(0, y, 0, 17.5 - y / 32, 17.4 - y / 32, 1.2, m.steel, { seg: 40, detail: 1 });
    b.cyl(0, 164, 0, 12, 4, 8, m.steel, { solid: 1, seg: 40 }); b.cyl(0, 183, 0, 0.9, 0.1, 32, m.steel, { seg: 10 });
  }],
  church: ['Church', ['#fff4dc', '#ffd9b0'], (b) => {
    house(b, 11, 20, 7, 5, m.conPaint, m.roofDark, false); b.box(0, 9, 11.5, 5, 18, 5, m.conPaint, { solid: 1 }); b.at(0, 21.5, 11.5, Math.PI / 4, () => b.cyl(0, 0, 0, 3.7, 0.05, 7, m.roofDark, { seg: 4, bevel: 0 })); b.solid(1, 0, 21.5, 11.5, 2.6, 3.5, 0.1);
    b.at(0, 14.6, 14.02, 0, () => { b.cyl(0, 0, 0, 1.2, 1.2, 0.12, m.white, { seg: 28 }); b.box(0.2, 0.1, 0, 0.1, 0.05, 0.8, m.dark, { detail: 1 }); b.box(-0.25, 0.1, 0, 0.6, 0.05, 0.1, m.dark, { detail: 1 }); }, Math.PI / 2); door(b, 0, 14, 's', m.darkWood, 2, 3.2);
    b.cyl(0, 26, 11.5, 0.06, 0.06, 2.2, m.brass, { seg: 6 }); b.box(0, 26.4, 11.5, 1.0, 0.12, 0.12, m.brass);
  }],
  water: ['Water tower', ['#e3e6e8', '#7ec3d9'], (b) => { for (const x of [-1, 1]) for (const z of [-1, 1]) b.cyl(x * 3, 8, z * 3, 0.25, 0.2, 16, m.steel, { seg: 8 }); b.solid(0, 0, 8, 0, 3.2, 8, 3.2); b.sph(0, 19.5, 0, 5.6, 4.6, 5.6, m.paint, { solid: 1, seg: 30 }); b.cyl(0, 19.5, 0, 5.8, 5.8, 0.5, m.steel, { seg: 30 }); for (const y of [5, 10.5]) for (const a of [0, 1]) b.at(0, y, 0, a * Math.PI / 2, () => { b.box(0, 0, 3, 6, 0.16, 0.16, m.steel); b.box(0, 0, -3, 6, 0.16, 0.16, m.steel); }); b.cyl(0, 24.4, 0, 0.6, 0.1, 1, m.steel, { seg: 10 }); }],
  crane: ['Tower crane', null, (b) => { b.box(0, 26, 0, 2, 52, 2, m.yellow, { solid: 1 }); b.box(0, 53, 12, 1.8, 2, 46, m.yellow, { solid: 1 }); b.box(0, 54.5, 0, 2.6, 3, 2.6, m.white, { solid: 1 }); b.box(0, 51.6, -9, 2.4, 3, 3.4, m.concrete, { solid: 1 }); b.cyl(0, 42, 28, 0.06, 0.06, 20, m.dark, { seg: 6 }); for (let y = 2; y < 52; y += 2.5) b.box(0, y, 0, 2.14, 0.14, 2.14, m.dark, { detail: 1 }); b.box(0, 0.5, 0, 5, 1, 5, m.concrete, { solid: 1 }); }],
  gas: ['Gas station', null, (b) => { b.box(0, 5.2, 0, 14, 0.8, 9, m.red, { solid: 1 }); b.box(0, 5.2, 0, 14.1, 0.3, 9.1, m.white); for (const x of [-4.5, 4.5]) { b.cyl(x, 2.4, 0, 0.3, 0.3, 4.8, m.white, { solid: 1 }); b.box(x, 0.12, 0, 1.6, 0.24, 5, m.concrete); for (const z of [-1.5, 1.5]) { b.box(x, 1.05, z, 0.8, 1.7, 0.6, m.red, { solid: 1 }); b.box(x, 1.45, z, 0.84, 0.5, 0.45, m.glass); } } b.box(0, 1.9, -9.5, 12, 3.8, 6, m.white, { solid: 1 }); b.box(0, 1.7, -6.46, 9, 2.2, 0.1, m.glass); }],
  // Countryside
  tree: ['Tree', ['#6fd63c', '#3fc05a', '#a4e03a', '#ff9d2e'], (b) => tree(b, 6.5, 2.1, m.leafPaint, 1)],
  oak: ['Big oak', ['#4cc53f', '#7ddc42', '#ff8130'], (b) => tree(b, 11, 4.2, m.leafPaint, 9)],
  pine: ['Pine tree', ['#1fa866', '#33bd62', '#159a78'], (b) => { b.cyl(0, 1.2, 0, 0.28, 0.2, 2.4, m.darkWood, { solid: 1, seg: 9 }); [[2.4, 2.5, 3.2], [4.4, 2.0, 3.0], [6.3, 1.5, 2.6], [8, 1.0, 2.2]].forEach(([y, r, h], i) => b.at(0, y + h / 2 - 0.6, 0, i, () => b.cyl(0, 0, 0, r, 0.05, h, m.leafPaint, { seg: 14, bevel: 0.08 }))); b.solid(1, 0, 5.2, 0, 2.2, 4, 0.1); }],
  palm: ['Palm tree', null, (b) => { b.at(0, 0, 0, 0, () => b.cyl(0, 3.2, 0, 0.24, 0.16, 6.4, m.wood, { seg: 10, solid: 1 }), 0, 0.07); for (let i = 0; i < 9; i++) b.at(-0.45, 6.5, 0, i * 0.698, () => b.at(1.2, 0.1, 0, 0, () => b.sph(0, 0, 0, 1.5, 0.09, 0.36, m.leaf, { seg: 12, lump: 0.05 }), 0, -0.35)); b.solid(2, -0.45, 6.4, 0, 2, 0.6, 2); for (let i = 0; i < 3; i++) b.sph(-0.45 + Math.cos(i * 2.1) * 0.25, 6.2, Math.sin(i * 2.1) * 0.25, 0.16, 0.18, 0.16, m.darkWood, { seg: 10 }); }],
  cactus: ['Cactus', null, (b) => { b.cyl(0, 1.5, 0, 0.32, 0.28, 3, m.cactus, { solid: 1, seg: 14, bevel: 0.2 }); for (const s of [-1, 1]) { b.at(s * 0.55, 1.4 + s * 0.25, 0, 0, () => b.cyl(0, 0, 0, 0.17, 0.17, 0.8, m.cactus, { seg: 10 }), 0, Math.PI / 2); b.cyl(s * 0.9, 1.9 + s * 0.25, 0, 0.18, 0.15, 1.2, m.cactus, { seg: 10, bevel: 0.1 }); } }],
  rock: ['Boulder', null, (b) => b.sph(0, 0.5, 0, 1.2, 0.9, 1, m.rock, { solid: 1, lump: 0.13, freq: 2.4, facet: 1, seg: 20 })],
  crag: ['Giant rock', null, (b) => { b.sph(0, 4, 0, 6, 7, 5.2, m.rock, { solid: 1, lump: 0.14, freq: 2.2, facet: 1, seg: 30 }); b.sph(4, 2, 2, 4, 4, 3.6, m.rock, { solid: 1, lump: 0.14, seed: 4, facet: 1, seg: 22 }); }],
  hay: ['Hay bale', null, (b) => { b.at(0, 0.75, 0, 0, () => b.cyl(0, 0, 0, 0.75, 0.75, 1.3, m.hay, { seg: 24, bevel: 0.08 }), 0, Math.PI / 2); b.solid(0, 0, 0.75, 0, 0.65, 0.7, 0.7); }],
  barn: ['Barn', ['#ff3b30', '#ff7a2e'], (b) => { b.box(0, 3, 0, 12, 6, 18, mat(L.WOOD, '#ffffff', 1, 0, 1), { solid: 1 }); b.gable(0, 8.2, 0, 13.4, 4.4, 19, m.roofDark, { solid: 1, end: mat(L.WOOD, '#ffffff', 1, 0, 1) }); b.box(0, 2.2, 9.04, 4.4, 4.4, 0.16, m.darkWood); for (const r of [0.79, -0.79]) b.at(0, 2.2, 9.16, 0, () => b.box(0, 0, 0, 0.24, 5.8, 0.08, m.trim, { detail: 1 }), 0, r); b.box(0, 6.8, 9.3, 1.8, 1.8, 0.2, m.trim); }],
  silo: ['Grain silo', null, (b) => { b.cyl(0, 6.5, 0, 2.6, 2.6, 13, m.steel, { solid: 1, seg: 28 }); b.sph(0, 13, 0, 2.6, 1.7, 2.6, m.steel, { solid: 1, seg: 28 }); for (let y = 1.5; y < 13; y += 1.6) b.cyl(0, y, 0, 2.66, 2.66, 0.12, m.iron, { seg: 28, detail: 1 }); }],
  mill: ['Windmill', null, (b) => { b.cyl(0, 6, 0, 3.4, 2.1, 12, m.white, { solid: 1, seg: 24 }); b.sph(0, 12, 0, 2.3, 1.9, 2.3, m.roof, { solid: 1, seg: 20 }); door(b, 0, 3.2, 's'); b.at(0, 12, 2.7, 0.0, () => { b.sph(0, 0, 0, 0.4, 0.4, 0.4, m.darkWood, { seg: 10 }); for (let i = 0; i < 4; i++) b.at(0, 0, 0.1, 0, () => { b.box(0, 3.6, 0, 0.16, 6.6, 0.12, m.darkWood); b.box(0.55, 4, 0, 1.0, 5.4, 0.04, m.canvas); for (let k = 0; k < 6; k++) b.box(0.55, 1.6 + k, 0.03, 1.1, 0.06, 0.06, m.darkWood, { detail: 1 }); }, 0, i * Math.PI / 2 + 0.4); }); }],
  turbine: ['Wind turbine', null, (b) => { b.cyl(0, 24, 0, 1.3, 0.7, 48, m.white, { solid: 1, seg: 20 }); b.box(0, 48.6, 0, 2, 2, 5, m.white, { solid: 1, bevel: 0.5 }); b.at(0, 48.6, 2.9, 0, () => { b.sph(0, 0, 0, 1, 1, 1, m.white, { seg: 14 }); for (let i = 0; i < 3; i++) b.at(0, 0, 0, 0, () => b.sph(0, 11, 0, 0.8, 11, 0.16, m.white, { seg: 12 }), 0, i * 2.094 + 0.3); }); }],
  lighthouse: ['Lighthouse', null, (b) => { for (let i = 0; i < 6; i++) b.cyl(0, 2 + i * 4, 0, 4 - i * 0.36, 3.64 - i * 0.36, 4, i % 2 ? m.white : m.red, { seg: 28, bevel: 0 }); b.solid(1, 0, 12, 0, 4, 12, 1.9); b.cyl(0, 24.3, 0, 2.8, 2.8, 0.5, m.iron, { seg: 24 }); b.cyl(0, 26, 0, 1.5, 1.5, 3, m.lampOn, { solid: 1, seg: 20 }); b.cyl(0, 28.4, 0, 2.1, 0.1, 1.9, m.red, { solid: 1, seg: 20 }); }],
  ship: ['Cargo ship', ['#a5302a', '#27506e'], (b) => { b.box(0, 2.6, 0, 13, 7, 62, m.paint, { solid: 1, bevel: 0.8 }); b.at(0, 2.6, 31, 0.785, () => b.box(0, 0, 0, 9.1, 7, 9.1, m.paint)); b.box(0, 11, -24, 11, 11, 8, m.white, { solid: 1 }); b.box(0, 15, -19.9, 10, 1.4, 0.2, m.glass); b.cyl(0, 19, -26, 1.6, 1.4, 6, m.red, { solid: 1 }); const c = ['#d94f30', '#2f77b5', '#e0a526', '#4f8f4a', '#8a8f99']; const r = rng(8); for (let z = 0; z < 6; z++) for (let x = 0; x < 4; x++) for (let y = 0; y < 1 + ((r() * 3) | 0); y++) b.box(-4.5 + x * 3, 7.4 + y * 2.6, -14 + z * 7, 2.7, 2.5, 6.4, mat(L.METAL, c[(r() * 5) | 0], 1.6, 0.1), { bevel: 0.05 }); b.solid(0, 0, 9, 3, 6, 3, 20); }],
  sail: ['Sailboat', ['#ffffff', '#ff6b6b', '#ffd166'], (b) => { b.sph(0, 0.4, 0, 1.5, 1.1, 4.2, m.white, { solid: 1, seg: 20 }); b.box(0, 1.1, -0.4, 1.8, 0.4, 3.4, m.wood); b.cyl(0, 5.5, 0.3, 0.09, 0.06, 9.5, m.steel, { solid: 1, seg: 8 }); b.at(0, 5.6, -1.4, 0, () => b.gable(0, 0, 0, 0.08, 8, 3.2, m.canvas)); }],
  iceberg: ['Iceberg', null, (b) => { b.sph(0, 3, 0, 14, 12, 11, m.ice, { solid: 1, lump: 0.16, freq: 2.1, facet: 1, seg: 34 }); b.sph(10, 1, 6, 6, 5, 6, m.ice, { solid: 1, lump: 0.18, facet: 1, seed: 3, seg: 20 }); }],
  pyramid: ['Pyramid', null, (b) => { const n = 16; for (let i = 0; i < n; i++) b.box(0, 2 + i * 4, 0, 96 - i * 6, 4, 96 - i * 6, m.sandstone, { bevel: 0.25 }); for (let i = 0; i < 8; i++) b.solid(0, 0, 4 + i * 8, 0, 46.5 - i * 6, 4, 46.5 - i * 6); }],
  spire: ['Iron tower', null, (b) => { const M = mat(L.METAL, '#8a5a3c', 1.4, 0.5); for (const x of [-1, 1]) for (const z of [-1, 1]) for (let i = 0; i < 6; i++) { const s = (k) => 26 * Math.pow(1 - k / 7, 2.2) + 1.2; const a = s(i), c = s(i + 1); b.at((x * (a + c)) / 2, 12 + i * 24, (z * (a + c)) / 2, 0, () => b.box(0, 0, 0, 3.4 - i * 0.4, 25.5, 3.4 - i * 0.4, M), (-z * (a - c)) / 24.5, (x * (a - c)) / 24.5); } for (const [y, w] of [[26, 42], [62, 24], [118, 8]]) b.box(0, y, 0, w, 2.4, w, M, { solid: 1 }); b.solid(1, 0, 72, 0, 22, 72, 2); b.cyl(0, 158, 0, 1.4, 0.15, 30, M, { solid: 1, seg: 10 }); for (let i = 0; i < 5; i++) for (const t of [0, 1]) { const w = 2 * (26 * Math.pow(1 - (i + 0.5) / 7, 2.2) + 1.2); b.at(0, 12 + i * 24, 0, t * Math.PI / 2, () => { for (const q of [-1, 1]) for (const r of [-1, 1]) b.at(0, 0, q * w / 2, 0, () => b.box(0, 0, 0, 0.7, Math.hypot(w, 22), 0.7, M, { bevel: 0.05 }), 0, r * Math.atan2(w, 22)); }); } }],
  statue: ['Giant statue', null, (b) => { const G = mat(L.CONCRETE, '#8fc9b0', 0.9); b.box(0, 9, 0, 16, 18, 16, m.concrete, { solid: 1, bevel: 0.4 }); b.box(0, 19, 0, 13, 2, 13, m.concrete); b.cyl(0, 32, 0, 5.4, 3, 24, G, { solid: 1, seg: 22 }); b.sph(0, 45, 0, 4.2, 4, 3, G, { solid: 1, seg: 20 }); b.sph(0, 51.5, 0, 2.3, 2.9, 2.4, G, { solid: 1, seg: 20 }); b.at(4.4, 51, 0, 0, () => b.cyl(0, 0, 0, 1.2, 0.9, 13, G, { seg: 12 }), 0, -0.2); b.cyl(6, 58.6, 0, 0.6, 1.4, 2.4, m.brass, { seg: 12 }); b.sph(6, 61, 0, 1.1, 1.8, 1.1, m.brass, { seg: 12, lump: 0.12 }); b.at(-3.6, 41, 2.2, 0, () => b.box(0, 0, 0, 3.4, 5, 1, G, { bevel: 0.2 }), 0.2, 0.3); for (let i = 0; i < 7; i++) b.at(0, 53.6, 0, 0, () => b.cyl(0, 3, 0, 0.35, 0.03, 3, G, { seg: 6 }), 0, (i - 3) * 0.42); }],
  stadium: ['Stadium', null, (b) => { b.cyl(0, 9, 0, 40, 47, 18, m.concrete, { seg: 48, bevel: 0.4 }); b.solid(1, 0, 9, 0, 40, 9, 47); b.cyl(0, 18.3, 0, 48, 46, 1.4, m.white, { seg: 48 }); b.cyl(0, 19.2, 0, 34, 34, 0.4, mat(L.GRASS, '#ffffff'), { seg: 40 }); for (let i = 0; i < 24; i++) { const a = i / 24 * 6.283; b.box(Math.cos(a) * 44.6, 9, Math.sin(a) * 44.6, 1.2, 18, 1.2, m.white, { bevel: 0.1 }); } }],
  dish: ['Radio telescope', null, (b) => { b.cyl(0, 9, 0, 6, 3.4, 18, m.concrete, { solid: 1, seg: 20 }); b.at(0, 24, 0, 0, () => { b.cyl(0, 0, 0, 2, 17, 8, m.white, { seg: 40, bevel: 0.2 }); b.cyl(0, 9, 0, 0.3, 0.3, 14, m.steel, { seg: 8 }); b.sph(0, 16, 0, 1.4, 1.4, 1.4, m.red, { seg: 14 }); }, 0.5); b.solid(1, 0, 24, 0, 8, 4, 14); }],
  cloud: ['Cloud', null, (b) => { const o = { solid: 1, lump: 0.09, seg: 26 }; b.sph(0, 0, 0, 34, 15, 22, m.cloud, o); b.sph(24, -3, 5, 22, 11, 16, m.cloud, { ...o, seed: 2 }); b.sph(-25, -2, -3, 24, 12, 17, m.cloud, { ...o, seed: 4 }); b.sph(8, 8, -2, 19, 13, 15, m.cloud, { ...o, seed: 6 }); b.sph(-9, 6, 8, 16, 11, 13, m.cloud, { ...o, seed: 8 }); }],
  balloon: ['Hot air balloon', ['#ff5a5f', '#ffb400', '#3dbd8c', '#7a5cff'], (b) => { b.sph(0, 12, 0, 7, 8, 7, m.canvas, { solid: 1, seg: 30 }); b.cyl(0, 4.6, 0, 1.4, 3.6, 3, m.canvas, { seg: 24 }); b.box(0, 0.8, 0, 2, 1.5, 2, m.wood, { solid: 1 }); for (const x of [-1, 1]) for (const z of [-1, 1]) b.cyl(x * 0.95, 2.4, z * 0.95, 0.04, 0.04, 2.4, m.dark, { seg: 5 }); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; b.at(0, 12, 0, a, () => b.box(0, 0, 7.02, 0.3, 5, 0.12, m.white, { detail: 1 })); } }],
  plane: ['Airliner', null, (b) => { b.sph(0, 0, 0, 2.2, 2.2, 19, m.white, { solid: 1, seg: 28 }); b.at(0, -0.6, 1, 0, () => { b.at(9, 0, -2.4, -0.42, () => b.box(0, 0, 0, 18, 0.4, 4, m.steel)); b.at(-9, 0, -2.4, 0.42, () => b.box(0, 0, 0, 18, 0.4, 4, m.steel)); }); b.solid(0, 0, -0.6, -2, 16, 0.4, 3); b.at(0, 3.6, -16, 0, () => b.box(0, 0, 0, 0.36, 6, 3.4, m.red), -0.45); b.box(0, 1, -16.5, 12, 0.3, 2.6, m.white); for (const s of [-1, 1]) b.at(s * 6.2, -1.7, 1.4, 0, () => b.cyl(0, 0, 0, 0.9, 1.05, 3.6, m.red, { seg: 16 }), Math.PI / 2); for (const s of [-1, 1]) b.box(s * 2.0, 0.5, 2, 0.5, 0.4, 20, m.glass, { detail: 1 }); }],
};

// ---- Modelled detail for every single type. Only the near model gets it, so it costs nothing at a distance. ----
const bolt = (b, x, y, z, r = 0.02, M = m.steel) => b.sph(x, y, z, r, r, r, M, { seg: 8 });
const ringOf = (n, r, fn, off = 0) => { for (let i = 0; i < n; i++) { const a = off + (i / n) * Math.PI * 2; fn(Math.cos(a) * r, Math.sin(a) * r, a, i); } };
const pebbles = (b, n, r, M, seed = 1, y = 0) => { const q = rng(seed); ringOf(n, 1, (x, z) => { const k = r * (0.85 + q() * 0.4), s = 0.05 + q() * 0.09; b.sph(x * k, y + s * 0.4, z * k, s * 1.3, s, s, M, { seg: 9 }); }, 0.3); };
const tufts = (b, n, r, seed = 2, h = 0.22) => { const q = rng(seed); ringOf(n, 1, (x, z, a) => { const k = r * (0.8 + q() * 0.4); for (const t of [-1, 0, 1]) b.at(x * k + t * 0.05, h * 0.5, z * k, a, () => b.cyl(0, 0, 0, 0.022, 0.002, h * (1 - Math.abs(t) * 0.25), m.leaf, { seg: 5, bevel: 0 }), t * 0.3, t * 0.25); }); };
const ladder = (b, x, z, y0, y1, w = 0.5) => { for (const s of [-1, 1]) b.box(x + (s * w) / 2, (y0 + y1) / 2, z, 0.06, y1 - y0, 0.06, m.iron); for (let y = y0 + 0.2; y < y1; y += 0.4) b.box(x, y, z, w, 0.05, 0.05, m.steel, { bevel: 0.01 }); };
const rail = (b, w, d, y, step = 1.5) => { for (const s of [-1, 1]) { b.box(0, y + 1, (s * d) / 2, w, 0.07, 0.07, m.steel); b.box((s * w) / 2, y + 1, 0, 0.07, 0.07, d, m.steel); for (let x = -w / 2; x <= w / 2 + 0.01; x += step) b.box(x, y + 0.5, (s * d) / 2, 0.05, 1, 0.05, m.steel, { bevel: 0.01 }); for (let z = -d / 2; z <= d / 2 + 0.01; z += step) b.box((s * w) / 2, y + 0.5, z, 0.05, 1, 0.05, m.steel, { bevel: 0.01 }); } };
const mullions = (b, w, d, y0, y1, dx, dy, M, t = 0.22) => { for (let y = y0; y < y1; y += dy) b.box(0, y, 0, w + t * 2, t, d + t * 2, M, { bevel: 0.04 }); for (let x = -w / 2 + dx; x < w / 2 - 0.1; x += dx) for (const s of [-1, 1]) b.box(x, (y0 + y1) / 2, (s * d) / 2, t, y1 - y0, t * 2, M, { bevel: 0.04 }); for (let z = -d / 2 + dx; z < d / 2 - 0.1; z += dx) for (const s of [-1, 1]) b.box((s * w) / 2, (y0 + y1) / 2, z, t * 2, y1 - y0, t, M, { bevel: 0.04 }); };
const houseBits = (b, w, d, h, rh) => {
  for (const s of [-1, 1]) { b.cyl(s * (w / 2 + 0.38), h / 2, d / 2 + 0.3, 0.06, 0.06, h, m.trim, { seg: 10 }); for (let i = 0; i < 5; i++) b.at(s * (w / 4 + 0.22), h + rh / 2 + 0.06, 0, 0, () => b.box(0, 0, -d / 2 + (i * d) / 4, Math.hypot(w / 2 + 0.45, rh), 0.07, 0.12, m.trim, { bevel: 0.02 }), 0, -s * Math.atan2(rh, w / 2 + 0.45)); }
  for (const x of [w * 0.27, -w * 0.38]) { b.box(x, 0.72, d / 2 + 0.2, 1.3, 0.26, 0.3, m.wood); const q = rng(x * 9 + 40); for (let i = 0; i < 6; i++) b.sph(x - 0.5 + i * 0.2, 0.92, d / 2 + 0.2, 0.09, 0.09, 0.09, [m.red, m.yellow, m.leaf][(q() * 3) | 0], { seg: 9 }); }
  for (let i = 0; i < 3; i++) b.box(-w * 0.12, 0.06, d / 2 + 1.1 + i * 0.75, 1.2, 0.1, 0.6, m.concrete); b.sph(-w * 0.12, 2.6, d / 2 + 0.7, 0.13, 0.13, 0.13, m.lampOn, { seg: 12 }); b.box(-w * 0.12 + 0.85, 1.35, d / 2 + 0.05, 0.2, 0.28, 0.08, m.brass);
  b.at(0, h + rh * 0.42, d / 2 + 0.46, 0, () => { b.cyl(0, 0, 0, 0.42, 0.42, 0.08, m.glass, { seg: 22 }); b.geo(new THREE.TorusGeometry(0.44, 0.06, 8, 24).rotateX(Math.PI / 2), m.trim); }, Math.PI / 2); b.cyl(w * 0.28, h + rh * 1.34, -d * 0.2, 0.16, 0.13, 0.3, m.orange, { seg: 14 });
};
const flower = (b, x, y, z, M, s = 1) => { ringOf(5, 0.055 * s, (u, w) => b.sph(x + u, y, z + w, 0.04 * s, 0.02 * s, 0.04 * s, M, { seg: 8 })); b.sph(x, y + 0.012 * s, z, 0.03 * s, 0.025 * s, 0.03 * s, m.yellow, { seg: 8 }); };
const EXTRA = {
  mailbox: (b) => { b.box(0.27, 1.34, 0.05, 0.03, 0.24, 0.05, m.red); b.box(0, 1.0, 0.262, 0.16, 0.05, 0.04, m.chrome); for (const x of [-0.24, 0.24]) for (const y of [0.4, 1.1]) bolt(b, x, y, 0.255, 0.014); b.box(0, 0.33, 0, 0.6, 0.05, 0.55, m.paint); },
  bench: (b) => { for (const s of [-1, 1]) { for (let i = 0; i < 4; i++) bolt(b, s * 0.72, 0.492, -0.16 + i * 0.13, 0.013); b.geo(new THREE.TorusGeometry(0.07, 0.014, 8, 18, 4.6).rotateY(1.571).translate(s * 0.82, 0.58, 0.14), m.iron); b.box(s * 0.72, 0.02, 0, 0.1, 0.04, 0.56, m.iron); } b.box(0, 0.78, -0.255, 0.26, 0.06, 0.012, m.brass); },
  lamp: (b) => { ringOf(6, 0.16, (x, z) => bolt(b, x, 0.04, z, 0.022)); for (let i = 0; i < 3; i++) b.geo(new THREE.TorusGeometry(0.082, 0.014, 8, 18).rotateX(1.571).translate(0, 1.4 + i * 0.12, 0), m.brass); b.geo(new THREE.TorusGeometry(0.34, 0.025, 8, 18, 1.57).rotateY(-1.571).translate(0, 4.62, 0.36), m.iron); b.box(0.09, 1.05, 0, 0.03, 0.3, 0.14, m.steel); b.sph(0, 5.08, 0, 0.08, 0.1, 0.08, m.brass, { seg: 12 }); },
  light: (b) => { ringOf(6, 0.13, (x, z) => bolt(b, x, 0.04, z, 0.02)); b.cyl(0, 0.05, 0, 0.17, 0.15, 0.06, m.iron, { seg: 16 }); b.box(0.12, 1.15, 0, 0.1, 0.22, 0.16, m.yellow); b.at(0.18, 1.17, 0, 0, () => b.cyl(0, 0, 0, 0.035, 0.035, 0.04, m.red, { seg: 12 }), 0, 1.571); b.box(0, 3.5, -0.09, 0.5, 1.2, 0.03, m.dark); b.sph(0, 4.08, 0.08, 0.09, 0.06, 0.09, m.iron, { seg: 12 }); },
  carton: (b) => { for (const s of [-1, 1]) { b.box(s * 0.305, 0.3, 0, 0.012, 0.05, 0.13, m.dark, { bevel: 0.004 }); b.at(s * 0.42, 0.5, 0, 0, () => b.box(0, 0, 0, 0.26, 0.014, 0.48, m.cardboard, { bevel: 0.004 }), 0, -s * 0.5); } for (let i = 0; i < 3; i++) b.box(-0.17 + i * 0.07, 0.12, 0.254, 0.045, 0.06, 0.006, m.red, { bevel: 0.002 }); },
  dumpster: (b) => { b.sph(0.4, 1.42, 0.1, 0.3, 0.2, 0.28, m.black, { seg: 14, lump: 0.08 }); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) bolt(b, s * 1.11, 0.4 + i * 0.25, 0.5, 0.025); b.box(0, 0.75, 0.68, 0.7, 0.4, 0.02, m.white); b.at(-0.9, 1.45, 0.3, 0.3, () => b.box(0, 0, 0, 0.5, 0.06, 0.4, m.cardboard), 0.2); },
  planter: (b) => { for (const s of [-1, 1]) { b.box(0, 0.1, s * 0.3, 1.66, 0.09, 0.05, m.white); for (let i = 0; i < 4; i++) b.box(-0.6 + i * 0.4, 0.32, s * 0.302, 0.28, 0.26, 0.03, m.concrete); } const q = rng(4); for (let i = 0; i < 12; i++) flower(b, (q() - 0.5) * 1.3, 0.8 + q() * 0.1, (q() - 0.5) * 0.35, i % 3 ? m.white : m.orange, 0.9); },
  fence: (b) => { for (const x of [-2, 2]) { b.box(x, 0.6, -0.03, 0.16, 1.2, 0.16, m.trim); b.sph(x, 1.26, -0.03, 0.1, 0.1, 0.1, m.trim, { seg: 12 }); } for (let i = 0; i < 12; i++) for (const y of [0.3, 0.75]) bolt(b, -1.83 + i * 0.333, y, 0.024, 0.012); tufts(b, 3, 0.9, 7); },
  wall: (b) => { for (const x of [-2.9, 0, 2.9]) { b.box(x, 1.4, 0, 0.7, 2.8, 0.95, m.brick); b.box(x, 2.92, 0, 0.9, 0.18, 1.15, m.concrete); b.sph(x, 3.14, 0, 0.18, 0.2, 0.18, m.concrete, { seg: 16 }); } const q = rng(3); for (let i = 0; i < 16; i++) b.box(-2.5 + q() * 5, 0.24 + Math.floor(q() * 9) * 0.24, 0.355, 0.5, 0.2, 0.06, m.brick, { bevel: 0.02 }); b.box(0, 0.12, 0, 6.1, 0.24, 0.85, m.concrete); },
  pad: (b) => { b.box(0, 0.045, 5, 0.7, 0.05, 0.7, m.iron); for (let i = -3; i <= 3; i++) b.box(i * 0.09, 0.075, 5, 0.03, 0.02, 0.56, m.dark, { bevel: 0.006 }); b.at(0, 0.06, -2, 0, () => { b.cyl(0, 0, 0, 0.42, 0.42, 0.04, m.iron, { seg: 26 }); ringOf(8, 0.27, (x, z) => bolt(b, x, 0.02, z, 0.03, m.steel)); }); },
  stop: (b) => { for (let i = 0; i < 4; i++) b.box(0, 0.52, -0.55 + i * 0.1, 2.2, 0.04, 0.07, m.plank, { bevel: 0.01 }); for (const x of [-0.9, 0.9]) b.box(x, 0.25, -0.4, 0.07, 0.5, 0.36, m.steel); for (const x of [-0.8, 0, 0.8]) b.box(x, 1.2, -0.66, 0.05, 2.1, 0.03, m.steel); b.box(0.4, 1.5, -0.65, 0.6, 0.8, 0.03, m.white); b.box(0.4, 1.62, -0.63, 0.45, 0.3, 0.02, m.red); b.box(1.73, 1.4, -0.1, 0.02, 1.1, 0.8, m.white); b.at(1.75, 1.45, -0.1, 0, () => b.sph(0, 0, 0, 0.02, 0.3, 0.3, m.red, { seg: 16 })); },
  booth: (b) => { b.box(0, 2.42, 0.55, 0.8, 0.16, 0.03, m.white); b.box(0, 1.35, -0.25, 0.36, 0.6, 0.16, m.dark); b.at(-0.12, 1.45, -0.12, 0, () => { b.cyl(0, 0, 0, 0.03, 0.03, 0.2, m.steel, { seg: 10 }); for (const s of [-1, 1]) b.sph(0, s * 0.11, 0.03, 0.045, 0.035, 0.05, m.dark, { seg: 10 }); }); for (let i = 0; i < 9; i++) b.box(0.06 + (i % 3) * 0.05, 1.5 - Math.floor(i / 3) * 0.05, -0.16, 0.035, 0.035, 0.02, m.steel, { bevel: 0.006 }); b.box(0.4, 1.2, 0.51, 0.04, 0.24, 0.05, m.brass); b.sph(0, 2.75, 0, 0.07, 0.07, 0.07, m.brass, { seg: 12 }); },
  picnic: (b) => { b.cyl(-0.4, 0.8, 0.05, 0.16, 0.18, 0.025, m.white, { seg: 22 }); b.sph(-0.4, 0.86, 0.05, 0.12, 0.07, 0.12, m.red, { seg: 14 }); b.cyl(0.3, 0.85, -0.1, 0.045, 0.055, 0.14, m.glass, { seg: 14 }); b.box(0.45, 0.79, 0.18, 0.3, 0.02, 0.22, m.yellow, { bevel: 0.006 }); for (const s of [-1, 1]) for (let i = 0; i < 5; i++) bolt(b, s * 0.65, 0.778, -0.32 + i * 0.16, 0.012); },
  fountain: (b) => { ringOf(16, 3.06, (x, z, a) => b.at(x, 0.62, z, -a, () => b.box(0, 0, 0, 0.36, 0.14, 0.9, m.white))); ringOf(10, 0.9, (x, z, a) => b.at(x * 1.5, 1.55, z * 1.5, -a, () => b.sph(0, 0, 0, 0.09, 0.5, 0.09, mat(L.WATER, '#ffffff', 0.7), { seg: 9 }), 0, 0.35)); for (let i = 0; i < 9; i++) b.sph(Math.cos(i * 2.4) * (1.6 + (i % 3) * 0.3), 0.67, Math.sin(i * 2.4) * (1.6 + (i % 3) * 0.3), 0.07, 0.015, 0.07, m.brass, { seg: 10 }); },
  shop: (b) => { const z = 8.05; for (let i = -8; i <= 8; i++) b.box(i * 1.08, 8.75, z + 0.12, 0.34, 0.3, 0.3, m.white); for (const s of [-1, 1]) { for (let y = 0.5; y < 8.4; y += 0.8) b.box(s * 8.75, y, z - 0.15, 0.6 + (Math.round(y / 0.8) % 2) * 0.25, 0.42, 0.42, m.white); b.at(s * 7.6, 3.1, z + 0.55, 0, () => { b.box(0, 0.3, -0.25, 0.06, 0.06, 0.6, m.brass); b.sph(0, 0, 0, 0.17, 0.2, 0.17, m.lampOn, { seg: 14 }); b.cyl(0, 0.2, 0, 0.18, 0.05, 0.12, m.brass, { seg: 14 }); }); } b.at(-3.4, 4.75, z + 0.3, 0, () => b.geo(new THREE.TorusGeometry(0.24, 0.09, 10, 24), m.red)); b.at(3.4, 4.75, z + 0.3, 0, () => b.geo(new THREE.TorusGeometry(0.24, 0.09, 10, 24), m.red)); for (const x of [-7, -4.2, 4.2, 7]) { b.cyl(x, 0.25, z + 0.55, 0.2, 0.26, 0.5, m.orange, { seg: 16 }); b.sph(x, 0.75, z + 0.55, 0.3, 0.34, 0.3, m.leaf, { seg: 14, lump: 0.08 }); } b.box(-6, 10.6, 3, 2.2, 1.8, 2, m.white); b.cyl(3, 10.2, -4, 0.3, 0.3, 1.2, m.steel, { seg: 14 }); b.sph(3, 10.9, -4, 0.42, 0.26, 0.42, m.steel, { seg: 14 }); for (const x of [-6.6, 6.6]) { b.box(x, 5.45, z + 0.3, 1.7, 0.3, 0.36, m.wood); for (let i = 0; i < 6; i++) flower(b, x - 0.65 + i * 0.26, 5.68, z + 0.3, i % 2 ? m.yellow : m.red, 1.6); } ladder(b, -8, -8.2, 0.6, 9.2); },
  house: (b) => houseBits(b, 9, 8, 3.2, 2.6), house2: (b) => houseBits(b, 8.5, 9, 6, 3),
  flats: (b) => { for (let y = 3; y < 21; y += 3) b.box(0, y, 0, 16.25, 0.28, 14.25, m.white); for (const s of [-1, 1]) for (const t of [-1, 1]) b.box(s * 8, 10.5, t * 7, 0.9, 21, 0.9, m.white); b.box(0, 3.2, 7.9, 4, 0.2, 1.8, m.red); for (const s of [-1, 1]) b.cyl(s * 1.7, 1.6, 8.6, 0.1, 0.1, 3.2, m.white, { seg: 12 }); for (let f = 1; f < 7; f += 2) for (const x of [-5.4, 5.4]) b.sph(x + 0.8, f * 3 + 0.9, 7.95, 0.3, 0.34, 0.3, m.leaf, { seg: 10, lump: 0.1 }); for (let f = 1; f < 7; f++) b.box(8.25, f * 3 + 0.8, 2, 0.5, 0.6, 0.9, m.steel); rail(b, 15.6, 13.6, 21.6, 1.9); b.geo(new THREE.TorusGeometry(0.6, 0.05, 8, 20).translate(5, 23.6, -4), m.steel); b.cyl(5, 22.7, -4, 0.05, 0.05, 2.2, m.steel, { seg: 8 }); },
  office: (b) => { mullions(b, 20, 18, 6.5, 33, 3.33, 3.4, m.white); rail(b, 19.6, 17.6, 35, 2.4); b.box(0, 3.6, 10.6, 7, 0.3, 2.6, m.red); for (const x of [-3, 3]) b.cyl(x, 1.8, 11.6, 0.14, 0.14, 3.6, m.steel, { seg: 12 }); b.box(0, 7, 9.5, 8, 1.6, 0.3, m.white); for (let i = 0; i < 5; i++) b.box(-2.8 + i * 1.4, 7, 9.7, 0.9, 0.9, 0.2, m.red); },
  towerA: (b) => { mullions(b, 22, 22, 7, 77, 3.66, 3.5, m.white, 0.3); mullions(b, 13.6, 13.6, 80, 94, 3.4, 3.4, m.white, 0.3); rail(b, 21, 21, 79.4, 3); b.box(0, 5.8, 12.6, 9, 0.4, 3, m.orange); ringOf(6, 1.6, (x, z) => b.cyl(x, 97, z, 0.12, 0.05, 5, m.steel, { seg: 8 })); },
  towerB: (b) => { mullions(b, 26, 20, 7, 111, 4.33, 4, m.steel, 0.3); mullions(b, 16, 12.4, 114, 134, 4, 4, m.steel, 0.3); rail(b, 25, 19, 113.4, 3); b.cyl(0, 136, 0, 5, 5, 0.6, m.dark, { seg: 30 }); b.box(0, 136.35, 0, 0.7, 0.1, 4, m.white); for (const s of [-1, 1]) b.box(s * 1.4, 136.35, 0, 0.7, 0.1, 5, m.white); b.box(0, 5.6, 11.6, 10, 0.4, 3, m.yellow); },
  towerC: (b) => { ringOf(20, 1, (x, z) => { const a = Math.atan2(z, x); b.at(x * 14.6, 82, z * 14.6, -a, () => b.box(0, 0, 0, 0.7, 153, 0.7, m.white, { bevel: 0.1 }), 0, 0.0325); }); for (let y = 8; y < 160; y += 5.3) b.geo(new THREE.TorusGeometry(17.1 - y / 32, 0.18, 6, 48).rotateX(1.571).translate(0, y, 0), m.steel); ringOf(8, 13.5, (x, z) => b.sph(x, 169, z, 0.7, 0.7, 0.7, m.lampOn, { seg: 12 })); ringOf(12, 19.4, (x, z, a) => b.at(x, 2.4, z, -a, () => b.box(0, 0, 0, 0.5, 4.4, 4.2, m.glass))); for (let i = 0; i < 5; i++) b.geo(new THREE.TorusGeometry(1.8 - i * 0.28, 0.14, 8, 24).rotateX(1.571).translate(0, 172 + i * 4, 0), m.red); },
  church: (b) => { for (const s of [-1, 1]) for (let i = -2; i <= 2; i++) { b.box(s * 5.8, 2.6, i * 3.8, 0.9, 5.2, 0.8, m.white); b.at(s * 5.53, 4.3, i * 3.8 + 1.9, 0, () => { b.box(0, 0, 0, 0.12, 2, 1, [m.red, m.yellow, m.glass][(i + 2) % 3]); b.at(0, 1, 0, 0, () => b.cyl(0, 0, 0, 0.5, 0.5, 0.12, m.yellow, { seg: 18 }), 0, 1.571); }); } for (const y of [6, 11.8, 17.6]) b.box(0, y, 11.5, 5.5, 0.4, 5.5, m.white); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) b.box(s * 2.56, 16.2 - i * 0.35, 11.5, 0.12, 0.16, 1.8, m.darkWood); ringOf(12, 1, (x, z, a) => b.box(x, 14.6 + z, 14.1, 0.14, 0.14, 0.05, m.dark)); b.at(0, 4.5, 14.1, 0, () => b.geo(new THREE.TorusGeometry(0.9, 0.12, 10, 24), m.brass)); },
  water: (b) => { ladder(b, 0, 3.3, 0.5, 16); ringOf(20, 6.1, (x, z) => b.cyl(x, 20.2, z, 0.05, 0.05, 1, m.steel, { seg: 6 })); b.geo(new THREE.TorusGeometry(6.1, 0.06, 8, 48).rotateX(1.571).translate(0, 20.7, 0), m.steel); ringOf(16, 5.55, (x, z) => b.sph(x, 18.4, z, 0.12, 0.12, 0.12, m.steel, { seg: 8 })); b.cyl(0, 8, 0, 0.45, 0.45, 15.4, m.paint, { seg: 16 }); for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(x * 3, 0.3, z * 3, 1.1, 0.6, 1.1, m.concrete); b.geo(new THREE.TorusGeometry(5.62, 0.22, 8, 48).rotateX(1.571).translate(0, 20.9, 0), m.red); },
  crane: (b) => { for (let y = 1; y < 51; y += 2.5) for (const a of [0, 1, 2, 3]) b.at(0, y + 1.2, 0, (a * Math.PI) / 2, () => b.box(0, 0, 1.05, 0.14, 3, 0.14, m.dark, { bevel: 0.02 }), 0, y % 5 < 2.5 ? 0.7 : -0.7); for (let z = -9; z < 34; z += 2.4) for (const s of [-1, 1]) b.at(s * 0.95, 53, z, 0, () => b.box(0, 0, 0, 0.12, 2.9, 0.12, m.dark, { bevel: 0.02 }), 0.75); ladder(b, 0, 1.2, 1, 51); b.box(1.5, 54.6, 1.35, 1.6, 1.8, 0.1, m.glass); b.box(0, 31.8, 28, 1, 0.8, 1, m.yellow); b.geo(new THREE.TorusGeometry(0.4, 0.12, 8, 18, 4.6).translate(0, 31, 28), m.steel); b.cyl(0, 58, 0, 0.16, 0.05, 5, m.yellow, { seg: 8 }); b.sph(0, 60.6, 0, 0.25, 0.25, 0.25, m.red, { seg: 12 }); },
  gas: (b) => { for (const x of [-4.5, 4.5]) for (const z of [-1.5, 1.5]) { for (const s of [-1, 1]) { b.box(x + s * 0.43, 1.05, z, 0.06, 0.32, 0.14, m.dark); b.geo(new THREE.TorusGeometry(0.24, 0.025, 8, 16, Math.PI).rotateY(1.571).rotateX(Math.PI).translate(x + s * 0.44, 0.92, z), m.dark); } b.box(x, 1.97, z, 0.86, 0.14, 0.66, m.white); b.cyl(x, 0.55, z + 1.0, 0.09, 0.09, 0.9, m.yellow, { seg: 12 }); } for (let i = -3; i <= 3; i++) for (const z of [-2, 2]) b.box(i * 2, 4.78, z, 0.8, 0.05, 0.8, m.lampOn); for (let i = -4; i <= 4; i++) b.box(i * 1, 1.7, -6.38, 0.07, 2.2, 0.08, m.steel); b.box(0, 4, -9.5, 12.4, 0.3, 6.4, m.red); b.box(4.6, 0.6, -5.9, 1.2, 1.2, 0.7, m.glass); },
  barn: (b) => { for (const s of [-1, 1]) { b.box(s * 6, 3, 9, 0.4, 6, 0.4, m.trim); b.box(s * 6, 3, -9, 0.4, 6, 0.4, m.trim); for (let i = -2; i <= 2; i++) win(b, s * 6.02, 3, i * 3.4, 1.2, 1.2, s > 0 ? 'e' : 'w'); b.box(s * 2.25, 2.2, 9.14, 0.2, 4.5, 0.14, m.trim); } b.box(0, 4.5, 9.14, 4.7, 0.2, 0.14, m.trim); b.box(0, 2.2, 9.16, 0.14, 4.4, 0.1, m.trim); b.box(0, 9.2, 9.9, 0.3, 0.3, 1.8, m.darkWood); b.cyl(0, 8.4, 10.5, 0.03, 0.03, 1.5, m.dark, { seg: 6 }); b.box(0, 11, 0, 1.4, 1.4, 1.4, m.white); b.gable(0, 12, 0, 1.8, 0.7, 1.8, m.roofDark); b.cyl(0, 12.8, 0, 0.04, 0.04, 1, m.iron, { seg: 6 }); b.at(0, 13.1, 0, 0.6, () => b.box(0, 0, 0, 1, 0.08, 0.06, m.brass)); },
  silo: (b) => { ladder(b, 0, 2.72, 0.4, 13); b.box(0, 1.2, -2.55, 1.2, 2.2, 0.3, m.red); ringOf(12, 2.5, (x, z) => bolt(b, x, 13.3, z, 0.08)); b.cyl(0, 14.8, 0, 0.5, 0.35, 0.5, m.red, { seg: 18 }); b.at(1.6, 14.2, 0, 0, () => b.cyl(0, 0, 0, 0.16, 0.16, 3, m.steel, { seg: 12 }), 0, 0.9); b.cyl(0, 0.2, 0, 3, 2.9, 0.4, m.concrete, { seg: 28 }); },
  mill: (b) => { for (const [y, a] of [[4, 0.8], [7, 2.4], [9.4, 0.6]]) { const r = 3.45 - y * 0.108; b.at(Math.sin(a) * r, y, Math.cos(a) * r, a, () => win(b, 0, 0, 0, 0.9, 1.2, 's')); } b.geo(new THREE.TorusGeometry(2.75, 0.14, 8, 32).rotateX(1.571).translate(0, 6.4, 0), m.wood); ringOf(16, 2.95, (x, z) => b.cyl(x, 6.9, z, 0.04, 0.04, 0.9, m.wood, { seg: 6 })); b.geo(new THREE.TorusGeometry(2.95, 0.05, 8, 32).rotateX(1.571).translate(0, 7.35, 0), m.wood); b.cyl(0, 0.3, 0, 3.7, 3.6, 0.6, m.rock, { seg: 26 }); b.sph(0, 14, 0, 0.25, 0.4, 0.25, m.brass, { seg: 12 }); },
  turbine: (b) => { b.box(0, 1.6, 1.25, 1, 2.2, 0.2, m.red); for (let i = 0; i < 3; i++) b.box(0, 0.12 + i * 0.16, 2.2 - i * 0.28, 1.4, 0.16, 0.3, m.steel); for (const y of [12, 24, 36]) b.cyl(0, y, 0, 1.34 - y * 0.0125, 1.34 - y * 0.0125, 0.3, m.steel, { seg: 22 }); for (let i = 0; i < 4; i++) b.box(0, 49.64, -1.8 + i * 0.5, 1.2, 0.08, 0.2, m.dark); b.sph(0, 49.9, -2, 0.2, 0.25, 0.2, m.red, { seg: 12 }); b.cyl(0, 0.3, 0, 2.4, 2.2, 0.6, m.concrete, { seg: 28 }); for (let i = 0; i < 3; i++) b.at(0, 48.6, 2.9, 0, () => b.box(0, 20.3, 0, 0.5, 1.4, 0.4, m.red), 0, i * 2.094 + 0.3); },
  lighthouse: (b) => { ringOf(18, 2.7, (x, z) => b.cyl(x, 25, z, 0.04, 0.04, 1, m.white, { seg: 6 })); b.geo(new THREE.TorusGeometry(2.7, 0.05, 8, 36).rotateX(1.571).translate(0, 25.5, 0), m.white); ringOf(8, 1.55, (x, z) => b.box(x, 26, z, 0.12, 3, 0.12, m.iron)); for (const [y, a] of [[6, 0], [12, 1.4], [18, 0.4]]) { const r = 4 - y * 0.09; b.at(Math.sin(a) * r, y, Math.cos(a) * r, a, () => win(b, 0, 0, 0, 0.9, 1.4, 's')); } door(b, 0, 3.95, 's', m.darkWood, 1.3, 2.4); b.sph(0, 29.6, 0, 0.3, 0.3, 0.3, m.brass, { seg: 12 }); pebbles(b, 14, 4.8, m.rock, 5); },
  ship: (b) => { for (const s of [-1, 1]) { for (let i = 0; i < 8; i++) b.at(s * 6.55, 3.6, -26 + i * 4, 0, () => b.geo(new THREE.TorusGeometry(0.4, 0.1, 8, 18).rotateY(1.571), m.brass)); b.box(s * 6.55, 1.0, 0, 0.12, 0.5, 60, m.white); for (let z = -29; z < 30; z += 2.6) b.box(s * 6.2, 6.7, z, 0.1, 1.2, 0.1, m.white); b.box(s * 6.2, 7.3, 0, 0.1, 0.1, 60, m.white); b.at(s * 5.8, 8.6, -25, 0, () => b.sph(0, 0, 0, 0.8, 0.7, 2.4, m.orange, { seg: 14 })); } for (let y = 8; y < 14; y += 2.4) for (let i = -2; i <= 2; i++) b.box(i * 2, y, -19.95, 1, 1, 0.12, m.glass); b.cyl(0, 19.4, -22, 0.12, 0.08, 6, m.white, { seg: 8 }); b.at(0, 21.4, -22, 0.4, () => b.box(0, 0, 0, 3, 0.3, 0.3, m.white)); b.cyl(0, 20.6, -26, 1.65, 1.62, 0.8, m.white, { seg: 20 }); b.at(0, 5.8, 36, 0, () => b.cyl(0, 1, 0, 0.12, 0.1, 5, m.white, { seg: 8 })); },
  pyramid: (b) => { b.box(0, 7, 47.5, 10, 14, 6, m.sandstone, { bevel: 0.3 }); b.box(0, 5, 50.6, 5, 10, 0.4, m.dark); b.box(0, 14.6, 47.8, 12, 1.4, 7, m.yellow); for (const s of [-1, 1]) { b.cyl(s * 7.5, 7, 51, 1, 0.8, 14, m.sandstone, { seg: 16 }); b.sph(s * 7.5, 14.6, 51, 1.2, 1.2, 1.2, m.brass, { seg: 16 }); } b.at(0, 67, 0, 0.785, () => b.cyl(0, 0, 0, 4.4, 0.05, 6, m.brass, { seg: 4, bevel: 0 })); const q = rng(3); for (let i = 0; i < 14; i++) for (let k = 0; k < 7; k++) { const w = 96 - i * 6, a = ((q() * 4) | 0) * 1.571; b.at(0, 2 + i * 4, 0, a, () => b.box((q() - 0.5) * (w - 8), 0, w / 2, 4 + q() * 3, 3.2, 0.7, m.sandstone, { bevel: 0.12 })); } },
  spire: (b) => { for (const y of [27.6, 63.6]) rail(b, y < 40 ? 41 : 23, y < 40 ? 41 : 23, y, 2.4); for (const a of [0, 1, 2, 3]) b.at(0, 13, 0, (a * Math.PI) / 2, () => b.geo(new THREE.TorusGeometry(19, 0.8, 8, 36, Math.PI).translate(0, -6, 23), mat(L.METAL, '#d06a3c', 1.4, 0.4))); for (const y of [84, 100]) b.box(0, y, 0, 13 - (y - 84) * 0.2, 0.8, 13 - (y - 84) * 0.2, m.brass); for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(x * 26, 1.5, z * 26, 8, 3, 8, m.concrete, { bevel: 0.2 }); b.cyl(0, 122, 0, 4.4, 4, 6, m.glass, { seg: 24 }); b.sph(0, 173, 0, 0.8, 0.8, 0.8, m.red, { seg: 14 }); },
  stadium: (b) => { for (let i = 0; i < 5; i++) b.geo(new THREE.TorusGeometry(35.5 + i * 1.9, 0.9, 6, 56).rotateX(1.571).translate(0, 19 + i * 0.9, 0), [m.red, m.white, m.yellow, m.white, m.red][i]); b.box(0, 19.44, 0, 0.5, 0.08, 40, m.white); b.geo(new THREE.TorusGeometry(6, 0.22, 4, 36).rotateX(1.571).translate(0, 19.42, 0), m.white); for (const s of [-1, 1]) { b.box(0, 21, s * 26, 9, 0.3, 0.3, m.white); for (const x of [-4.4, 4.4]) b.box(x, 20.2, s * 26, 0.3, 1.9, 0.3, m.white); } ringOf(4, 47, (x, z, a) => { b.cyl(x, 26, z, 0.7, 0.4, 34, m.steel, { seg: 10 }); b.at(x, 43, z, -a, () => { b.box(0, 0, 0, 1, 5, 8, m.dark); for (let i = 0; i < 12; i++) b.sph(-0.6, -1.5 + (i % 3) * 1.5, -3 + Math.floor(i / 3) * 2, 0.3, 0.6, 0.6, m.lampOn, { seg: 10 }); }); }, 0.785); },
  dish: (b) => { b.at(0, 24, 0, 0, () => { for (const r of [6, 10, 14, 16.6]) b.geo(new THREE.TorusGeometry(r, 0.16, 6, 44).rotateX(1.571).translate(0, -4 + (r - 2) * 0.545, 0), m.steel); ringOf(3, 9, (x, z) => { const l = Math.hypot(9, 13); b.at(x / 2 + x * 0.3, 9, z / 2 + z * 0.3, 0, () => b.cyl(0, 0, 0, 0.18, 0.18, l, m.steel, { seg: 8 }), Math.atan2(-z, 13), Math.atan2(x, 13)); }); }, 0.5); door(b, 0, 5.7, 's', m.red, 1.6, 2.6); ladder(b, 4.2, 3.2, 1, 17); b.box(0, 18.8, 0, 6, 2.4, 5, m.steel); rail(b, 8, 8, 17.6, 1.6); },
};
TYPES.pad = ['Alley floor', null, (b) => b.box(0, 0.02, 0, 6.3, 0.1, 17.4, m.concrete, { solid: 1, noBottom: 1 })];
export const TYPE_IDS = Object.keys(TYPES);

// Edible insides of the sculpted types whose shape is not already described by the primitives above: [kind, x, y, z, hx, hy, hz].
const treeSolid = (h, r) => [[1, 0, h * 0.28, 0, (0.2 * h) / 6, h * 0.29, (0.13 * h) / 6], ...[[0, h * 0.66, 0, r, r * 0.82, r], [r * 0.55, h * 0.55, r * 0.2, r * 0.6, r * 0.5, r * 0.6], [-r * 0.5, h * 0.58, -r * 0.35, r * 0.62, r * 0.55, r * 0.6], [r * 0.1, h * 0.84, -r * 0.1, r * 0.6, r * 0.5, r * 0.6]].map((c) => [2, c[0], c[1], c[2], c[3] * 0.86, c[4] * 0.86, c[5] * 0.86])];
const SOLIDS = {
  tree: treeSolid(6.5, 2.1), oak: treeSolid(11, 4.2),
  rock: [[2, 0, 0.42, 0, 1.12, 0.88, 0.93], [2, 0.95, 0.12, 0.62, 0.46, 0.38, 0.42], [2, -0.95, 0.1, 0.55, 0.33, 0.27, 0.31]],
  crag: [[2, 0, 3.5, 0, 5.8, 7.1, 5.05], [2, 4, 1.6, 2, 3.7, 4.1, 3.35], [2, -4.6, 0.8, 1.6, 2.4, 2.4, 2.2], [2, -1.6, 6.8, -0.8, 3, 4.1, 2.8]],
  iceberg: [[2, 0, 1.5, 0, 12.1, 12.1, 9.8], [2, 10, 0, 6, 6, 5.6, 5.6], [2, -9, 0, 5, 4.6, 3.7, 4.6], [2, -3, 5, -3, 5.6, 11.6, 4.7]],
  statue: [[0, 0, 9, 0, 7.7, 9, 7.7], [1, 0, 30, 0, 5, 11, 3.2], [2, 0, 41.5, 0, 3.7, 6.5, 2.8], [2, 0, 51.4, 0, 1.75, 2.4, 2], [1, 5.2, 51.5, 0.3, 1, 5.5, 0.7], [2, 6, 60, 0.4, 1, 2.2, 1]],
};
/** Shadow casters sit slightly inside the visible surface, otherwise the simpler shape throws specks of shadow on the detailed one. */
function inset(g, d) { const c = g.clone(), p = c.attributes.position, n = c.attributes.normal; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) - n.getX(i) * d, p.getY(i) - n.getY(i) * d, p.getZ(i) - n.getZ(i) * d); return c; }

/** Builds both detail levels plus the numbers the game needs (radius, height, edible volume). */
export function buildTypes() {
  const rand = rng(5);
  return TYPE_IDS.map((id, index) => {
    const [name, tints, make] = TYPES[id];
    let b0 = new Builder(0), b1 = new Builder(1), sculpted = 'w-' + id;
    make(b0); make(b1);
    if (hasModel(sculpted)) { const s = SOLIDS[id]?.map(([t, x, y, z, hx, hy, hz]) => ({ t, x, y, z, hx, hy, hz })) ?? b0.solids; b0 = new Builder(0).baked(sculpted, m); b0.solids = s; if (hasModel(sculpted + '~')) b1 = new Builder(1).baked(sculpted + '~', m); } else if (EXTRA[id]) EXTRA[id](b0); else throw new Error('No detail model for ' + id);
    const geo = b0.geometry(), low = b1.geometry(), bb = geo.boundingBox, solids = b0.solids.slice(0, 10);
    const sx = bb.max.x - bb.min.x, sy = bb.max.y - bb.min.y, sz = bb.max.z - bb.min.z;
    let inside = 0;
    const n = 3000;
    for (let i = 0; i < n; i++) if (solidDist(solids, bb.min.x + rand() * sx, bb.min.y + rand() * sy, bb.min.z + rand() * sz) < 0) inside++;
    const c = geo.boundingSphere.center, cast = hasModel(sculpted) ? inset(low, geo.boundingSphere.radius * 0.03) : low;
    return {
      id, index, name, tints, geo, low, cast, solids, volume: Math.max(0.01, (inside / n) * sx * sy * sz),
      cy: c.y, radius: geo.boundingSphere.radius + Math.hypot(c.x, c.z), height: bb.max.y, foot: Math.max(sx, sz) / 2,
    };
  });
}
