// The edible planet: a spherical height field with bites carved out of it analytically, drawn as a
// cube-sphere quadtree with skirts, horizon culling and a time-budgeted build queue.
import * as THREE from 'three';
import { n3, fbm, smooth, clamp, lerp } from './noise.js';
import { U, makeMaterial, makeDepthMaterial } from './materials.js';

export const R = 2000;
const GRID = 32, VN = GRID + 3, VC = VN * VN;

// Town centres. Local coordinates are metres on the tangent plane, streets run every 60 m.
function town(name, x, y, z, r, h, kind) {
  const n = new THREE.Vector3(x, y, z).normalize();
  const X = Math.abs(n.y) > 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0).cross(n).normalize();
  const Z = new THREE.Vector3().crossVectors(X, n).normalize();
  if (n.y > 0.99) Z.set(0, 0, 1);
  return { name, n, X, Z, r, h, kind };
}
export const TOWNS = [
  town('Jellyville', 0, 1, 0, 420, 7, 'city'),
  town('Port Gelatin', 1, 0.35, 0.2, 230, 6, 'town'),
  town('Wobbleton', -0.7, 0.2, 0.75, 260, 6, 'city'),
  town('Aspic Falls', 0.1, -0.35, 1, 200, 8, 'town'),
  town('Pectin Bay', -0.6, -0.3, -0.8, 240, 6, 'city'),
  town('Little Quiver', 0.65, -0.55, -0.6, 190, 7, 'town'),
  town('Southwobble', 0.05, -1, 0.05, 220, 6, 'city'),
];

const FACES = [
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
];
const G = { h: 0, moist: 0, mask: 0, tx: 0, tz: 0 };

/** Original ground: fills G with height above sea level, moisture, town mask and street coordinates. */
export function ground(x, y, z, cell = 0) {
  let mask = 0, near = 0, th = 0, tx = 0, tz = 0;
  for (let i = 0; i < TOWNS.length; i++) {
    const t = TOWNS[i], d = x * t.n.x + y * t.n.y + z * t.n.z;
    if (d < 0.9) continue;
    const a = (x * t.X.x + y * t.X.y + z * t.X.z) * R, b = (x * t.Z.x + y * t.Z.y + z * t.Z.z) * R, r = Math.hypot(a, b);
    const k = 1 - smooth(t.r + 20, t.r + 210, r);
    near = Math.max(near, 1 - smooth(t.r + 90, t.r + 420, r));
    if (k > mask) mask = k;
    if (r < t.r + 210) { th = t.h; tx = a; tz = b; }
  }
  const c = fbm(x * 1.7 + 4.1, y * 1.7 + 1.3, z * 1.7 + 8.8, 4) + near * 0.5;
  const land = smooth(-0.02, 0.1, c);
  const moist = n3(x * 5 + 31, y * 5, z * 5);
  let h = 0;
  if (land > 0) {
    const hill = fbm(x * 8, y * 8 + 9, z * 8, 4) + 0.35;
    const m = smooth(0.1, 0.4, c - near * 0.5) * (1 - near);
    const rg = m > 0 ? 1 - Math.abs(fbm(x * 4.2 + 2, y * 4.2, z * 4.2 + 5, 5)) * 2.4 : 0;
    h = land * (4 + Math.max(0, hill) * 26 * (1 - near * 0.5) + Math.max(0, rg) * Math.max(0, rg) * m * 200);
    if (cell < 6) h += n3(x * 160, y * 160, z * 160) * 1.2 * land * (1 - mask);
    if (cell < 0.4) h += n3(x * 1500, y * 1500, z * 1500) * 0.07 * land * (1 - mask);
  }
  if (mask > 0) {
    let flat = th;
    if (mask > 0.98) {
      const gx = Math.abs(((tx / 60 + 1000.5) % 1) - 0.5) * 60, gz = Math.abs(((tz / 60 + 1000.5) % 1) - 0.5) * 60;
      flat += 0.13 * smooth(5.0, 5.12, Math.min(gx, gz)); // kerbs
    }
    h = lerp(h, flat, mask);
  }
  G.h = h; G.moist = moist; G.mask = mask; G.tx = tx; G.tz = tz;
  return G;
}
export function biomeAt(x, y, z) {
  const g = ground(x, y, z);
  return g.h < 0.1 ? 'sea' : g.mask > 0.5 ? 'town' : g.h < 5 ? 'sand' : g.h > 135 ? 'snow' : g.h > 80 ? 'rock' : 'grass';
}

/** Where a bite leaves the surface along one direction. A bite around the planet's centre only eats what it reaches. */
const cut = (q, disc, k, h) => (k > 0 ? q - Math.sqrt(disc) : q + Math.sqrt(disc) >= h ? 0 : h);
const _v = new THREE.Vector3(), _c = new THREE.Vector3();

class Node {
  constructor(face, level, ix, iy) {
    this.face = face; this.level = level; this.ix = ix; this.iy = iy;
    this.size = (R * 1.5708) / (1 << level);
    this.kids = null; this.patch = null; this.queued = false; this.seen = 0;
    const [f, u, v] = FACES[face], s = 2 / (1 << level);
    const a = Math.tan((((ix + 0.5) * s - 1) * Math.PI) / 4), b = Math.tan((((iy + 0.5) * s - 1) * Math.PI) / 4);
    this.d = new THREE.Vector3(f[0] + u[0] * a + v[0] * b, f[1] + u[1] * a + v[1] * b, f[2] + u[2] * a + v[2] * b).normalize();
    this.c = new THREE.Vector3(); this.r = this.size * 0.75;
  }
}

export class Planet {
  constructor(scene, shadowScene) {
    this.bites = []; // flat records {x, y, z, r}
    this.minR = R - 1; // no surface is closer to the centre than this: used as the horizon occluder
    this.group = new THREE.Group(); this.shadowGroup = new THREE.Group();
    scene.add(this.group); shadowScene.add(this.shadowGroup);
    this.mat = makeMaterial({ TERRAIN: 1 }); this.depth = makeDepthMaterial({ TERRAIN: 1 });
    this.free = []; this.all = new Set(); this.queue = []; this.frame = 0; this.drawn = []; this.lod = 1;
    this.index = this.makeIndex(); this.coarse = this.makeCoarse();
    this.roots = FACES.map((_, f) => this.node(f, 0, 0, 0));
    // Even spread of directions that tracks how much of the planet is left.
    const n = 9000;
    this.sd = new Float32Array(n * 3); this.sh = new Float32Array(n); this.so = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * 2.399963;
      this.sd.set([Math.cos(a) * r, y, Math.sin(a) * r], i * 3);
      this.so[i] = this.sh[i] = R + ground(this.sd[i * 3], y, this.sd[i * 3 + 2], 10).h;
    }
    this.total = this.volume(); this.left = 1; this.maxR = R + 220;
  }
  volume() { let s = 0; for (let i = 0; i < this.sh.length; i++) s += this.sh[i] ** 3; return ((s / this.sh.length) * 4 * Math.PI) / 3; }

  makeIndex() {
    const a = [];
    for (let j = 0; j < VN - 1; j++) for (let i = 0; i < VN - 1; i++) {
      const p = j * VN + i, q = p + 1, s = p + VN, t = s + 1;
      if ((i + j) & 1) a.push(p, q, s, q, t, s); else a.push(p, q, t, p, t, s);
    }
    return new THREE.Uint16BufferAttribute(a, 1);
  }
  /** A quarter of the triangles, for distant shadows. */
  makeCoarse() {
    const a = [], L = [0]; for (let i = 1; i < VN - 1; i += 2) L.push(i); L.push(VN - 2, VN - 1);
    const S = [...new Set(L)];
    for (let j = 0; j < S.length - 1; j++) for (let i = 0; i < S.length - 1; i++) { const p = S[j] * VN + S[i], q = S[j] * VN + S[i + 1], s = S[j + 1] * VN + S[i], t = S[j + 1] * VN + S[i + 1]; a.push(p, q, s, q, t, s); }
    return new THREE.Uint16BufferAttribute(a, 1);
  }
  node(f, l, x, y) { const n = new Node(f, l, x, y); this.recenter(n); return n; }
  recenter(n) { n.c.copy(n.d).multiplyScalar(this.surface(n.d.x, n.d.y, n.d.z, n.size / GRID)); }

  /** Distance from the planet centre to the surface in direction (x, y, z), bites included. */
  surface(x, y, z, cell = 0) { return this.carve(x, y, z, R + ground(x, y, z, cell).h); }
  carve(x, y, z, h) {
    const B = this.bites;
    for (let i = 0; i < B.length; i++) {
      const b = B[i], q = x * b.x + y * b.y + z * b.z, disc = q * q - b.k;
      if (disc > 0 && (q > 0 || b.k < 0)) { const t = cut(q, disc, b.k, h); if (t < h) h = t; }
    }
    return h;
  }

  alloc() {
    const p = this.free.pop();
    if (p) return p;
    const g = new THREE.BufferGeometry(), F = (n) => new THREE.BufferAttribute(new Float32Array(VC * n), n);
    g.setAttribute('position', F(3)); g.setAttribute('normal', F(3)); g.setAttribute('aGeo', F(4)); g.setAttribute('aTown', F(2)); g.setIndex(this.index);
    g.boundingSphere = new THREE.Sphere();
    const mesh = new THREE.Mesh(g, this.mat), far = new THREE.BufferGeometry(), sh = new THREE.Mesh(g, this.depth);
    far.setAttribute('position', g.attributes.position); far.setAttribute('normal', g.attributes.normal); far.setAttribute('aGeo', g.attributes.aGeo); far.setAttribute('aTown', g.attributes.aTown); far.setIndex(this.coarse); far.boundingSphere = g.boundingSphere;
    mesh.frustumCulled = false; mesh.matrixAutoUpdate = sh.matrixAutoUpdate = false; mesh.renderOrder = 2;
    this.group.add(mesh); this.shadowGroup.add(sh);
    return { mesh, sh, geo: g, far, dir: new Float64Array(VC * 3), h: new Float64Array(VC), base: new Float64Array(VC), o: new THREE.Vector3() };
  }

  build(n) {
    const p = this.alloc(), [f, u, v] = FACES[n.face], s = 2 / (1 << n.level), cell = n.size / GRID;
    const geo = p.geo.attributes.aGeo.array, tw = p.geo.attributes.aTown.array;
    n.patch = p; n.queued = false; this.all.add(n);
    for (let j = 0, k = 0; j < VN; j++) for (let i = 0; i < VN; i++, k++) {
      const a = Math.tan((((n.ix + clamp((i - 1) / GRID)) * s - 1) * Math.PI) / 4), b = Math.tan((((n.iy + clamp((j - 1) / GRID)) * s - 1) * Math.PI) / 4);
      let x = f[0] + u[0] * a + v[0] * b, y = f[1] + u[1] * a + v[1] * b, z = f[2] + u[2] * a + v[2] * b;
      const l = 1 / Math.hypot(x, y, z); x *= l; y *= l; z *= l;
      p.dir[k * 3] = x; p.dir[k * 3 + 1] = y; p.dir[k * 3 + 2] = z;
      const g = ground(x, y, z, cell);
      p.base[k] = p.h[k] = R + g.h;
      geo[k * 4 + 1] = g.h; geo[k * 4 + 2] = g.moist; geo[k * 4 + 3] = g.mask; tw[k * 2] = g.tx; tw[k * 2 + 1] = g.tz;
    }
    p.o.copy(n.d).multiplyScalar(R);
    // Original terrain normals, from neighbouring heights.
    const N = p.geo.attributes.normal.array, D = p.dir, H = p.base;
    const at = (i, j, o) => { const k = clamp(j, 1, GRID + 1) * VN + clamp(i, 1, GRID + 1), h = H[k]; o[0] = D[k * 3] * h; o[1] = D[k * 3 + 1] * h; o[2] = D[k * 3 + 2] * h; };
    const A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0], E = [0, 0, 0];
    for (let j = 0, k = 0; j < VN; j++) for (let i = 0; i < VN; i++, k++) {
      const I = clamp(i, 1, GRID + 1), J = clamp(j, 1, GRID + 1);
      at(I + 1, J, A); at(I - 1, J, B); at(I, J + 1, C); at(I, J - 1, E);
      const ax = A[0] - B[0], ay = A[1] - B[1], az = A[2] - B[2], bx = C[0] - E[0], by = C[1] - E[1], bz = C[2] - E[2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const l = 1 / Math.hypot(nx, ny, nz); nx *= l; ny *= l; nz *= l;
      N[k * 3] = nx; N[k * 3 + 1] = ny; N[k * 3 + 2] = nz;
    }
    const reach = n.size * 0.8 + 260;
    _c.copy(n.d).multiplyScalar(R);
    for (const b of this.bites) {
      if (b.r < cell * 0.4) continue;
      const dx = b.x - _c.x, dy = b.y - _c.y, dz = b.z - _c.z;
      if (n.level < 2 || b.r > 120 || dx * dx + dy * dy + dz * dz < (reach + b.r) ** 2) this.press(p, b);
    }
    this.finish(n);
  }

  /** Push one bite into a patch. Returns true if any vertex moved. */
  press(p, b) {
    const D = p.dir, H = p.h, N = p.geo.attributes.normal.array, k0 = b.k;
    let hit = false;
    for (let k = 0, i = 0; k < VC; k++, i += 3) {
      const x = D[i], y = D[i + 1], z = D[i + 2], q = x * b.x + y * b.y + z * b.z, disc = q * q - k0;
      if (disc <= 0 || (q <= 0 && k0 > 0)) continue;
      const t = cut(q, disc, k0, H[k]);
      if (t >= H[k]) continue;
      H[k] = t; hit = true;
      const nx = b.x - x * t, ny = b.y - y * t, nz = b.z - z * t, l = 1 / Math.hypot(nx, ny, nz);
      N[i] = nx * l; N[i + 1] = ny * l; N[i + 2] = nz * l;
    }
    return hit;
  }

  finish(n) {
    const p = n.patch, g = p.geo, P = g.attributes.position.array, geo = g.attributes.aGeo.array, D = p.dir, H = p.h;
    const mid = ((VN >> 1) * VN + (VN >> 1));
    p.o.copy(n.d).multiplyScalar(H[mid]);
    const skirt = n.size * 0.035;
    let r2 = 0, top = 0;
    for (let j = 0, k = 0; j < VN; j++) for (let i = 0; i < VN; i++, k++) {
      const e = i === 0 || j === 0 || i === VN - 1 || j === VN - 1, h = e ? Math.max(0, H[k] - skirt) : H[k];
      const x = D[k * 3] * h - p.o.x, y = D[k * 3 + 1] * h - p.o.y, z = D[k * 3 + 2] * h - p.o.z;
      P[k * 3] = x; P[k * 3 + 1] = y; P[k * 3 + 2] = z;
      geo[k * 4] = p.base[k] - H[k];
      r2 = Math.max(r2, x * x + y * y + z * z); if (h > top) top = h;
    }
    n.top = top; n.c.copy(p.o); n.r = Math.sqrt(r2);
    g.boundingSphere.radius = n.r;
    for (const m of [p.mesh, p.sh]) { m.position.copy(p.o); m.updateMatrix(); m.matrixWorld.copy(m.matrix); }
    for (const a in g.attributes) g.attributes[a].needsUpdate = true;
  }

  /** Carve a sphere out of the planet. Returns the removed volume in cubic metres. */
  bite(x, y, z, r) {
    const b = { x, y, z, r, k: x * x + y * y + z * z - r * r }, l = Math.hypot(x, y, z);
    // Volume: sample columns across the bite before and after.
    let vol = 0;
    if (l > 1e-3) {
      const up = _v.set(x / l, y / l, z / l), t1 = _c.set(up.y, up.z, up.x).cross(up).normalize(), t2 = new THREE.Vector3().crossVectors(up, t1), n = 7;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const u = ((i + 0.5) / n) * 2 - 1, w = ((j + 0.5) / n) * 2 - 1;
        if (u * u + w * w > 1) continue;
        const px = x + (t1.x * u + t2.x * w) * r, py = y + (t1.y * u + t2.y * w) * r, pz = z + (t1.z * u + t2.z * w) * r, d = Math.hypot(px, py, pz) || 1e-3;
        const dx = px / d, dy = py / d, dz = pz / d, h = this.surface(dx, dy, dz), q = dx * x + dy * y + dz * z, s = q * q - b.k;
        if (s > 0) { const t = cut(q, s, b.k, h); if (t < h) vol += ((h ** 3 - Math.max(0, t) ** 3) / (3 * Math.max(d, r * 0.5) ** 2)) * ((2 * r) / n) ** 2; }
      }
    }
    this.addBite(b);
    for (const n of this.all) {
      if (b.r < n.size / GRID * 0.4) continue;
      const d = Math.hypot(n.c.x - x, n.c.y - y, n.c.z - z);
      if (d < n.r + r && this.press(n.patch, b)) this.finish(n);
    }
    const walk = (n) => { if (!n.patch) { if (Math.hypot(n.c.x - x, n.c.y - y, n.c.z - z) < n.size + r) this.recenter(n); } n.kids?.forEach(walk); };
    this.roots.forEach(walk);
    this.sample(b);
    return vol;
  }
  addBite(b) {
    const { x, y, z, r } = b;
    this.bites = this.bites.filter((o) => Math.hypot(o.x - x, o.y - y, o.z - z) + o.r > r * 0.985);
    this.bites.push(b);
    this.minR = Math.max(0, Math.min(this.minR, Math.hypot(x, y, z) - r));
  }
  sample(b) {
    const D = this.sd, H = this.sh;
    let hit = false;
    for (let i = 0, j = 0; i < H.length; i++, j += 3) {
      const q = D[j] * b.x + D[j + 1] * b.y + D[j + 2] * b.z, s = q * q - b.k;
      if (s > 0 && (q > 0 || b.k < 0)) { const t = cut(q, s, b.k, H[i]); if (t < H[i]) { H[i] = t; hit = true; } }
    }
    if (hit) { this.left = this.volume() / this.total; let m = 0; for (const h of H) if (h > m) m = h; this.maxR = m; }
  }
  load(list) {
    for (let i = 0; i < list.length; i += 4) {
      const [x, y, z, r] = list.slice(i, i + 4), b = { x, y, z, r, k: x * x + y * y + z * z - r * r };
      this.addBite(b); this.sample(b);
    }
    this.reset();
  }
  clear() { this.bites = []; this.minR = R - 1; this.sh.set(this.so); this.left = 1; this.maxR = R + 220; this.reset(); }
  reset() { for (const n of [...this.all]) this.drop(n); this.roots = FACES.map((_, f) => this.node(f, 0, 0, 0)); this.queue = []; }
  drop(n) { if (n.patch) { n.patch.mesh.visible = n.patch.sh.visible = false; this.free.push(n.patch); n.patch = null; } this.all.delete(n); }

  /** Hidden behind the solid part of the planet? */
  behind(cam, c, r) {
    const o = this.minR * 0.995, d2 = cam.lengthSq();
    if (o < 1 || d2 < o * o) return false;
    const h2 = d2 - o * o; // squared distance to the horizon
    const vx = c.x - cam.x, vy = c.y - cam.y, vz = c.z - cam.z, t = -(vx * cam.x + vy * cam.y + vz * cam.z) / Math.sqrt(d2);
    if (t < h2 / Math.sqrt(d2) + r) return false; // in front of the horizon plane
    const l2 = vx * vx + vy * vy + vz * vz, perp = Math.sqrt(Math.max(0, l2 - t * t));
    return perp + r * 1.05 < (t - r) * (o / Math.sqrt(h2)) * 0.999;
  }

  /** Pick what to draw. `budget` is milliseconds of building allowed this frame. */
  update(cam, S, frustum, budget, detail = 1) {
    this.frame++;
    const wantCell = (0.034 * S) / 1.8 / this.lod / detail, max = clamp(Math.ceil(Math.log2((R * 1.5708) / GRID / wantCell)), 2, 12);
    const K = 1.75 * this.lod * detail, out = [], q = [];
    const need = (n, pr) => { if (!n.patch && !n.queued) { n.queued = true; q.push(n); } n.pr = pr; n.seen = this.frame; };
    const visit = (n) => {
      n.seen = this.frame;
      if (n.level > 0 && this.behind(cam, n.c, n.r + 30)) { n.hidden = true; if (n.patch) return true; }
      const d = Math.max(0, cam.distanceTo(n.c) - n.r * 0.55);
      if (n.level < max && d < n.size * K && !(n.level > 1 && this.behind(cam, n.c, n.r + 30))) {
        if (!n.kids) n.kids = [0, 1, 2, 3].map((i) => this.node(n.face, n.level + 1, n.ix * 2 + (i & 1), n.iy * 2 + (i >> 1)));
        let ok = true;
        for (const k of n.kids) { if (!k.patch) { need(k, d / n.size); ok = false; } else k.seen = this.frame; }
        if (ok) { for (const k of n.kids) visit(k); return true; }
      } else if (n.kids && d > n.size * K * 1.15) { this.prune(n); }
      if (n.patch) out.push(n); else need(n, -1);
      return !!n.patch;
    };
    this.roots.forEach(visit);
    for (const n of this.queue) if (n.seen === this.frame && !n.patch) q.push(n); else n.queued = false;
    q.sort((a, b) => a.pr - b.pr);
    const t0 = performance.now();
    let i = 0;
    for (; i < q.length; i++) { if (i > 0 && performance.now() - t0 > budget) break; if (!q[i].patch) this.build(q[i]); }
    this.queue = q.slice(i);
    for (const n of this.all) n.patch.mesh.visible = false;
    this.drawn = out; let shown = 0;
    for (const n of out) {
      n.vis = !this.behind(cam, n.c, n.r) && frustum.intersectsSphere(_s.set(n.c, n.r));
      n.patch.mesh.visible = n.vis; if (n.vis) shown++;
    }
    this.shown = shown;
    return this.queue.length;
  }
  prune(n) { for (const k of n.kids) { if (k.kids) this.prune(k); this.drop(k); k.queued = false; } n.kids = null; }

  /** Terrain casters for one shadow cascade. */
  shadowCull(c, r, coarse) {
    for (const n of this.all) n.patch.sh.visible = false;
    for (const n of this.drawn) if ((n.patch.sh.visible = n.c.distanceTo(c) < n.r + r)) n.patch.sh.geometry = coarse ? n.patch.far : n.patch.geo;
  }

  /** March a ray to the surface. Returns the hit distance or -1. */
  ray(o, d, max, step) {
    let t = 0, prev = 0;
    const f = (s) => { const x = o.x + d.x * s, y = o.y + d.y * s, z = o.z + d.z * s, l = Math.hypot(x, y, z) || 1e-6; return l - this.surface(x / l, y / l, z / l); };
    let v = f(0);
    if (v < 0) return 0;
    while (t < max) {
      prev = t; t += Math.max(step, v * 0.45);
      v = f(Math.min(t, max));
      if (v < 0) { let a = prev, b = Math.min(t, max); for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (f(m) < 0) b = m; else a = m; } return b; }
    }
    return -1;
  }
}
const _s = new THREE.Sphere();
export { U };
