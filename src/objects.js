// Placement, culling, instancing, collisions and eating for everything that stands on (or floats above) the planet.
import * as THREE from 'three';
import { R, TOWNS, ground, biomeAt } from './planet.js';
import { buildTypes } from './types.js';
import { solidDist } from './build.js';
import { makeMaterial, makeDepthMaterial, makeBittenMaterials, MAX_BITES } from './materials.js';
import { rollFlavour } from './data.js';
import { rng, clamp } from './noise.js';

const CELL = 70;
const _p = new THREE.Vector3(), _q = new THREE.Vector3(), _m = new THREE.Matrix4(), _s = new THREE.Sphere(), _c = new THREE.Color();
export const ALIVE = 0, BITTEN = 1, EATEN = 2;

export class Objects {
  constructor(scene, shadowScene) {
    this.scene = scene; this.shadowScene = shadowScene;
    this.types = buildTypes(); this.byId = Object.fromEntries(this.types.map((t) => [t.id, t]));
    this.list = []; this.cells = new Map(); this.cellList = [];
    this.origin = new THREE.Vector3();
    this.group = new THREE.Group(); this.shadowGroup = new THREE.Group();
    scene.add(this.group); shadowScene.add(this.shadowGroup);
    this.mat = makeMaterial(); this.depthMat = makeDepthMaterial();
    this.bitten = new Set(); this.falling = new Set(); this.jiggling = new Set();
    this.sets = this.types.map((t) => [t.geo, t.low].map((g) => this.makeSet(g, this.mat, this.group, true)));
    this.shadowSets = this.types.map((t) => this.makeSet(t.cast, this.depthMat, this.shadowGroup, false));
    this.stats = { shown: 0, cells: 0, occluded: 0 };
    this.lod = 1; this.occlusion = true; this.queries = null;
    this.place();
    this.finishCells();
  }
  makeSet(geo, mat, parent, colour) {
    const make = (cap) => {
      const m = new THREE.InstancedMesh(geo, mat, cap);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; m.visible = false; m.matrixAutoUpdate = false;
      if (colour) { m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage); }
      parent.add(m); return m;
    };
    return { mesh: make(16), cap: 16, n: 0, near: [0, 0, 0], make, parent };
  }
  grow(s) {
    const old = s.mesh; s.cap *= 2; s.mesh = s.make(s.cap);
    s.mesh.instanceMatrix.array.set(old.instanceMatrix.array); if (old.instanceColor) s.mesh.instanceColor.array.set(old.instanceColor.array);
    s.parent.remove(old); old.dispose();
  }

  // ---- Placement -------------------------------------------------------------------------------------------
  /** dir = unit direction, alt = metres above the ground, face = heading vector or angle. */
  add(id, dir, yaw, o = {}) {
    const t = this.byId[id], n = this.list.length, scale = o.scale ?? 1, g = ground(dir.x, dir.y, dir.z);
    const up = dir.clone(), f = o.fwd ? o.fwd.clone() : _q.set(up.y, up.z, up.x).cross(up).normalize().clone();
    f.addScaledVector(up, -f.dot(up)).normalize().applyAxisAngle(up, yaw);
    const x = new THREE.Vector3().crossVectors(up, f);
    const flavour = o.flavour ?? rollFlavour(n + 1), ob = {
      i: n, t, up, x, f, scale, flavour, alt: o.alt ?? 0, state: ALIVE, eaten: 0, bites: [], mesh: null,
      base: R + g.h + (o.alt ?? -0.04 * Math.min(1, t.height)), tint: new THREE.Color(1, 1, 1), radius: t.radius * scale, height: t.height * scale, fall: 0, wob: 0, wobT: 0, drift: o.drift ?? 0,
    };
    if (t.tints) { const r = rng(n * 31 + 7); ob.tint.set(t.tints[(r() * t.tints.length) | 0]); if (o.vary !== 0) ob.tint.offsetHSL((r() - 0.5) * 0.03, 0, (r() - 0.5) * 0.06); }
    // Wide things sink a little so the planet's curve never shows under them.
    if (!o.alt) ob.base -= (t.foot * scale) ** 2 / (2 * R);
    ob.base0 = ob.base; ob.pos = up.clone().multiplyScalar(ob.base); ob.mid = up.clone().multiplyScalar(ob.base + t.cy * scale);
    this.list.push(ob);
    return ob;
  }
  matrix(ob, out, origin) {
    const s = ob.scale, { x, up, f, pos } = ob;
    out.set(x.x * s, up.x * s, f.x * s, pos.x - origin.x, x.y * s, up.y * s, f.y * s, pos.y - origin.y, x.z * s, up.z * s, f.z * s, pos.z - origin.z, 0, 0, 0, 1);
    return out;
  }

  place() {
    const T = TOWNS, dirOf = (t, a, b) => new THREE.Vector3().addScaledVector(t.X, a / R).addScaledVector(t.Z, b / R).addScaledVector(t.n, Math.sqrt(Math.max(0, 1 - (a * a + b * b) / (R * R)))).normalize();
    const put = (t, id, a, b, yaw = 0, o = {}) => this.add(id, dirOf(t, a, b), yaw, { fwd: t.Z, ...o });
    const S = Math.PI, W = S / 2;
    T.forEach((t, ti) => {
      const r = rng(1000 + ti), P = 60, N = Math.ceil(t.r / P), main = ti === 0;
      const dt = main ? { x: 30, z: -230 } : { x: 0, z: 0 };
      for (let i = -N; i < N; i++) for (let j = -N; j < N; j++) {
        const cx = i * P + 30, cz = j * P + 30, d = Math.hypot(cx, cz);
        if (d > t.r - 10) continue;
        const home = main && i === 0 && j === -1;
        const c = Math.hypot(cx - dt.x, cz - dt.z), roll = r();
        let kind = t.kind === 'city' ? (c < 75 ? 'down' : c < 150 ? 'mid' : 'sub') : c < 60 ? 'mid' : 'sub';
        if (roll < 0.1) kind = 'park';
        if (home) kind = 'home';
        const at = (id, x, z, yaw, o) => put(t, id, cx + x, cz + z, yaw, o);
        if (kind === 'home') {
          // The opening scene: two shops with an alley between them.
          at('shop', -12.2, 13.5, 0, { flavour: 1 }); at('shop', 12.2, 13.5, 0, { flavour: 7 }); at('wall', 0, 4.4, 0); at('pad', 0, 13.6, 0);
          at('dumpster', -1.7, 8.2, W); at('carton', 1.9, 7.2, 0.3); at('carton', 2.2, 7.9, 1.1, { scale: 0.8 }); at('trash', 2.3, 10.6, 0); at('carton', 1.5, 6.6, 2);
          at('house', -13, -13, S); at('tree', -2, -6, 0); at('oak', 6, -14, 1); at('house2', 14, -12.5, S); at('bush', -6, -5, 0); at('bush', 3, -3, 1); at('picnic', 0, -12, 0.4);
        } else if (kind === 'down') {
          const id = c < 40 ? 'towerC' : ['towerA', 'towerB', 'office', 'towerA'][(r() * 4) | 0];
          if (id === 'office') { at('office', -10, -10, 0); at('office', 11, 11, S); at('planter', 11, -10, 0); at('fountain', -10, 12, 0); } else { at(id, 0, 0, ((r() * 4) | 0) * W, { scale: 0.9 + r() * 0.2 }); for (const [x, z] of [[-18, -18], [18, -18], [-18, 18], [18, 18]]) at(r() < 0.5 ? 'planter' : 'tree', x, z, 0, { scale: 0.8 }); }
        } else if (kind === 'mid') {
          const q = r();
          if (q < 0.12) { at('crane', 4, 0, r() * 6); at('dumpster', -12, 6, 1); at('dumpster', -8, -12, 0); for (let k = 0; k < 6; k++) at('cone', -18 + k * 5, 19, 0); } else if (q < 0.24) { at('gas', 0, 6, 0); at('sedan', -2, 14, W); at('trash', 8, 13, 0); at('water', 14, -14, 0); } else if (q < 0.34) { at('church', 0, 0, 0); at('tree', 14, 10, 0); at('tree', -14, 10, 2); at('bench', 12, -8, W); } else {
            for (const [x, z, y] of [[-12, 13, 0], [12, 13, 0], [-12, -13, S], [12, -13, S]]) at(r() < 0.55 ? 'shop' : 'flats', x, z, y, { scale: 0.93 + r() * 0.1 });
          }
        } else if (kind === 'sub') {
          for (const [x, z, y] of [[-12, 12, 0], [12, 12, 0], [-12, -12, S], [12, -12, S]]) {
            if (r() < 0.1) { at('oak', x, z, r() * 6); continue; }
            at(r() < 0.55 ? 'house' : 'house2', x, z, y, { scale: 0.95 + r() * 0.12 });
            const f = Math.sign(z); for (const k of [-6.1, -2, 4.9]) if (r() < 0.75) at('fence', x + k, z + f * 8.6, 0);
            at('bush', x + 5 * (r() < 0.5 ? 1 : -1), z + f * 5.8, r() * 6, { scale: 0.8 + r() * 0.5 });
            if (r() < 0.6) at(r() < 0.6 ? 'tree' : 'pine', x + (r() - 0.5) * 9, z - f * 9.4, r() * 6, { scale: 0.7 + r() * 0.5 }); if (r() < 0.3) at('picnic', x + 3, z - f * 7, r() * 6);
          }
        } else {
          if (r() < 0.6) at('fountain', 0, 0, 0); else at('statue', 0, 0, 0, { scale: 0.3 });
          for (let k = 0; k < 12; k++) { const a = k * 0.5236 + r() * 0.2, q = 12 + r() * 8; at(['tree', 'oak', 'tree', 'pine'][(r() * 4) | 0], Math.cos(a) * q, Math.sin(a) * q, a, { scale: 0.7 + r() * 0.5 }); }
          for (let k = 0; k < 6; k++) at('bench', Math.cos(k * 1.047) * 6.5, Math.sin(k * 1.047) * 6.5, -k * 1.047 - W); for (let k = 0; k < 6; k++) at('bush', (r() - 0.5) * 38, (r() - 0.5) * 38, r() * 6); at('picnic', 9, -4, r());
        }
        // Street furniture along the west and south kerbs of every block, cars on the road.
        const X = i * P, Z = j * P;
        for (const [ax, q] of [[0, X], [1, Z]]) {
          for (const k of [16, 32, 46]) for (const s of [-1, 1]) {
            const road = (u, v, id, yaw, o) => (ax ? put(t, id, X + u, q + v, yaw, o) : put(t, id, q + v, Z + u, yaw + W, o));
            const face = ax ? (s > 0 ? S : 0) : s > 0 ? S : 0;
            const clear = main && Math.abs(q + (ax ? 0 : 0)) < 1 && ax === 1 && i === 0; // keep the opening street uncluttered
            if (k === 32) road(k + s * 4, s * 5.7, 'lamp', face);
            const e = r();
            if (!clear) { if (e < 0.16) road(k + 3, s * 7, 'tree', r() * 6, { scale: 0.62 }); else if (e < 0.27) road(k - 4, s * 6.9, 'bench', face); else if (e < 0.36) road(k + 5, s * 6, 'hydrant', face); else if (e < 0.45) road(k + 4, s * 6, 'trash', 0); else if (e < 0.51) road(k + 2, s * 6.2, 'mailbox', face); else if (e < 0.55) road(k, s * 6.8, 'stop', face); else if (e < 0.59) road(k, s * 7, 'booth', face); else if (e < 0.66) road(k - 2, s * 7, 'planter', 0); }
            if (r() < (clear ? 0.2 : 0.42)) { const v = r(); road(k - 3, s * 3.7, v < 0.7 ? 'sedan' : v < 0.88 ? 'pickup' : 'bus', W * s + (r() < 0.1 ? S : 0)); }
          }
        }
        put(t, 'light', X + 5.8, Z + 5.8, S); put(t, 'light', X - 5.8, Z - 5.8, 0);
      }
      if (main) {
        this.van = put(t, 'van', 30.5, -2.6, W, { vary: 0 }); this.hero = { wall: this.list.find((o) => o.t.id === 'wall') };
        put(t, 'hydrant', 37, -6.2, 0); put(t, 'trash', 22.6, -6.3, 0); put(t, 'cone', 34, 3.4, 0); put(t, 'cone', 26, 3.2, 0); put(t, 'mailbox', 41, -6.4, 0);
      }
    });
    // Landmarks: one of each somewhere on the globe.
    const land = (id, x, y, z, o = {}) => this.add(id, new THREE.Vector3(x, y, z).normalize(), o.yaw ?? 0, o);
    land('spire', 0.27, 1, 0.12); land('statue', -0.24, 1, 0.16); land('stadium', -0.13, 1, -0.29); land('pyramid', -0.8, 0.55, -0.1); land('pyramid', -0.79, 0.5, -0.19, { scale: 0.7 }); land('dish', 0.5, 0.8, -0.4); land('dish', 0.55, 0.78, -0.36); land('stadium', 0.95, 0.5, 0.4, { scale: 0.8 }); land('spire', -0.5, -0.18, 0.95, { scale: 0.8 });
    // The rest of the world by biome.
    const r = rng(77);
    const want = 15000;
    for (let i = 0; i < want; i++) {
      const y = 1 - (2 * (i + 0.5)) / want, a = i * 2.399963 + r() * 0.8, q = Math.sqrt(1 - y * y), d = _p.set(Math.cos(a) * q + (r() - 0.5) * 0.03, y + (r() - 0.5) * 0.03, Math.sin(a) * q + (r() - 0.5) * 0.03).normalize().clone();
      const g = ground(d.x, d.y, d.z), h = g.h, mo = g.moist, e = r(), yaw = r() * 6.28;
      if (g.mask > 0.02) continue;
      const o = { scale: 0.75 + r() * 0.7 };
      if (h < 0.05) { if (e < 0.006) this.add('ship', d, yaw, { alt: -1 }); else if (e < 0.03) this.add('sail', d, yaw, { alt: 0.1 }); else if (Math.abs(d.y) > 0.75 && e < 0.09) this.add('iceberg', d, yaw, { alt: -2, scale: o.scale * 1.3 }); continue; }
      if (h < 5) { if (e < 0.35) this.add('palm', d, yaw, o); else if (e < 0.5) this.add('rock', d, yaw, o); else if (e < 0.53) this.add('lighthouse', d, yaw); continue; }
      if (h > 95) { if (e < 0.3) this.add('crag', d, yaw, o); else if (e < 0.6) this.add('rock', d, yaw, { scale: o.scale * 2 }); continue; }
      if (mo < -0.28) { if (e < 0.4) this.add('cactus', d, yaw, o); else if (e < 0.6) this.add('rock', d, yaw, o); else if (e < 0.63) this.add('crag', d, yaw); continue; }
      if (e < 0.012) this.add('barn', d, yaw); else if (e < 0.022) this.add('silo', d, yaw); else if (e < 0.03) this.add('mill', d, yaw); else if (e < 0.04) this.add('turbine', d, yaw); else if (e < 0.05) this.add('water', d, yaw); else if (e < 0.13) this.add('hay', d, yaw, o); else if (e < 0.18) this.add('house', d, yaw);
      else if (e < 0.24) this.add('crag', d, yaw, { scale: o.scale * 0.7 }); else if (e < 0.32) this.add('rock', d, yaw, o);
      else if (mo > 0) for (let k = 0; k < 2; k++) { const d2 = d.clone().add(_q.set(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(0.018)).normalize(); if (ground(d2.x, d2.y, d2.z).h > 4) this.add(h > 45 || mo > 0.3 ? 'pine' : e < 0.6 ? 'oak' : 'tree', d2, yaw + k, { scale: 0.8 + r() * 0.7 }); }
      else this.add(e < 0.5 ? 'bush' : e < 0.8 ? 'tree' : 'oak', d, yaw, o);
    }
    for (let i = 0; i < 170; i++) { const y = 1 - (2 * (i + 0.5)) / 170, a = i * 2.399963, q = Math.sqrt(1 - y * y); this.add('cloud', new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q), r() * 6, { alt: 260 + r() * 240, scale: 0.8 + r() * 1.5 }); }
    for (let i = 0; i < 26; i++) this.add('balloon', new THREE.Vector3(r() - 0.5, i < 6 ? 1.6 : r() - 0.5, r() - 0.5).normalize(), r() * 6, { alt: 60 + r() * 120 });
    for (let i = 0; i < 16; i++) this.add('plane', new THREE.Vector3(r() - 0.5, i < 3 ? 1.5 : r() - 0.5, r() - 0.5).normalize(), r() * 6, { alt: 230 + r() * 90 });
  }

  // ---- Spatial cells ---------------------------------------------------------------------------------------
  key(p) { return ((Math.floor(p.x / CELL) + 64) << 16) | ((Math.floor(p.y / CELL) + 64) << 8) | (Math.floor(p.z / CELL) + 64); }
  finishCells() {
    for (const o of this.list) {
      const k = this.key(o.mid);
      let c = this.cells.get(k);
      if (!c) { c = { k, list: [], c: new THREE.Vector3(), r: 0, max: 0, hid: 0, q: null, box: null, asked: 0 }; this.cells.set(k, c); }
      c.list.push(o); o.cell = c;
    }
    this.cellList = [...this.cells.values()];
    for (const c of this.cellList) this.boundCell(c);
  }
  boundCell(c) {
    const b = new THREE.Box3();
    for (const o of c.list) if (o.state !== EATEN) b.union(new THREE.Box3().setFromCenterAndSize(o.mid, _q.setScalar(o.radius * 2)));
    c.empty = b.isEmpty(); if (c.empty) return;
    c.box = b; b.getCenter(c.c); c.r = Math.min(b.getSize(_q).length() / 2, 1e6);
    c.list.sort((a, d) => d.radius - a.radius);
    c.max = c.list.reduce((m, o) => (o.state === EATEN ? m : Math.max(m, o.radius)), 0);
  }
  /** Calls fn for every living object whose bounds come within r of p. */
  near(p, r, fn) {
    for (const c of this.cellList) {
      if (c.empty) continue;
      const d = c.c.x - p.x, e = c.c.y - p.y, f = c.c.z - p.z, s = c.r + r;
      if (d * d + e * e + f * f > s * s) continue;
      for (const o of c.list) if (o.state !== EATEN) { const x = o.mid.x - p.x, y = o.mid.y - p.y, z = o.mid.z - p.z, q = o.radius + r; if (x * x + y * y + z * z < q * q) fn(o); }
    }
  }

  // ---- Per-frame culling -----------------------------------------------------------------------------------
  /** Fill the instance buffers with what the camera can see. frusta = main (+ mirrored for reflections). */
  cull(cam, frusta, planet, S, proj) {
    const O = this.origin.set(Math.round(cam.x), Math.round(cam.y), Math.round(cam.z)), st = this.stats;
    const minAng = 0.0052 / this.lod, near0 = 0.085 / this.lod;
    for (const t of this.sets) for (const s of t) s.n = 0;
    st.shown = st.cells = st.occluded = 0;
    this.candidates = [];
    for (const c of this.cellList) {
      if (c.empty) continue;
      const d = cam.distanceTo(c.c), e = d - c.r;
      if (e > 0 && c.max < e * minAng) continue;
      if (planet.behind(cam, c.c, c.r)) continue;
      _s.set(c.c, c.r);
      let vis = false; for (const f of frusta) if (f.intersectsSphere(_s)) { vis = true; break; }
      if (!vis) { c.hid = 0; continue; }
      st.cells++;
      if (this.occlusion && e > S * 4) { this.candidates.push(c); if (c.hid > 1) { st.occluded++; continue; } } else c.hid = 0;
      for (const o of c.list) {
        if (o.radius < e * minAng) break;
        if (o.state !== ALIVE) continue;
        const q = cam.distanceTo(o.mid), a = o.radius / Math.max(q - o.radius, 0.01);
        if (a < minAng) continue;
        if (o.radius > 8 || c.r > 60) { _s.set(o.mid, o.radius); vis = false; for (const f of frusta) if (f.intersectsSphere(_s)) { vis = true; break; } if (!vis) continue; }
        this.push(this.sets[o.t.index][a > near0 ? 0 : 1], o, O, true); st.shown++;
      }
    }
    for (const t of this.sets) for (const s of t) this.flush(s, O);
    for (const o of this.bitten) {
      const d = cam.distanceTo(o.mid);
      o.mesh.visible = o.radius > d * minAng && !planet.behind(cam, o.mid, o.radius);
      if (!o.mesh.visible) continue;
      _p.copy(cam).sub(o.pos).divideScalar(o.scale);
      const lx = _p.dot(o.x), ly = _p.dot(o.up), lz = _p.dot(o.f);
      o.mats.own.uInside.value = solidDist(o.t.solids, lx, ly, lz) < (0.12 * S) / o.scale ? 1 : 0;
      o.mesh.geometry = o.radius / d > near0 * 0.5 ? o.t.geo : o.t.low;
    }
  }
  push(s, o, O, colour) {
    if (s.n >= s.cap) this.grow(s);
    this.matrix(o, _m, O).toArray(s.mesh.instanceMatrix.array, s.n * 16);
    if (colour) o.tint.toArray(s.mesh.instanceColor.array, s.n * 3);
    s.n++;
  }
  flush(s, O) {
    const m = s.mesh; m.count = s.n; m.visible = s.n > 0; if (!s.n) return;
    m.matrixWorld.setPosition(O); m.matrix.setPosition(O);
    for (const [a, n] of [[m.instanceMatrix, 16], [m.instanceColor, 3]]) if (a) { a.clearUpdateRanges(); a.addUpdateRange(0, s.n * n); a.needsUpdate = true; }
  }

  /** Shadow casters, sorted into cascades so each one draws only the prefix it needs. */
  shadowLists(centers, radii, S, planet) {
    const O = this.shadowOrigin ??= new THREE.Vector3(); O.copy(this.origin);
    const lists = (this._sl ??= this.types.map(() => [[], [], []]));
    for (const l of lists) for (const k of l) k.length = 0;
    const big = radii[2], c0 = centers[2];
    for (const c of this.cellList) {
      if (c.empty || c.max < S * 0.06) continue;
      if (c.c.distanceTo(c0) > c.r + big * 1.25) continue;
      for (const o of c.list) {
        if (o.radius < S * 0.08) break;
        if (o.state !== ALIVE) continue;
        let k = -1;
        for (let i = 0; i < 3; i++) if (o.mid.distanceTo(centers[i]) < radii[i] * 1.25 + o.radius * 2.2 && o.radius > radii[i] * 0.006) { k = i; break; }
        if (k >= 0) lists[o.t.index][k].push(o);
      }
    }
    this.shadowSets.forEach((s, i) => { s.n = 0; for (let k = 0; k < 3; k++) { for (const o of lists[i][k]) this.push(s, o, O, false); s.near[k] = s.n; } this.flush(s, O); });
    for (const o of this.bitten) o.shadow.visible = o.mid.distanceTo(c0) < big + o.radius && o.radius > S * 0.08;
  }
  useCascade(k) { for (const s of this.shadowSets) { s.mesh.count = s.near[k]; s.mesh.visible = s.near[k] > 0; } }

  // ---- Physics ---------------------------------------------------------------------------------------------
  toLocal(o, p, out) { const x = p.x - o.pos.x, y = p.y - o.pos.y, z = p.z - o.pos.z, s = 1 / o.scale; return out.set((x * o.x.x + y * o.x.y + z * o.x.z) * s, (x * o.up.x + y * o.up.y + z * o.up.z) * s, (x * o.f.x + y * o.f.y + z * o.f.z) * s); }
  /** Local distance to what is left of an object. */
  dist(o, l) {
    let d = solidDist(o.t.solids, l.x, l.y, l.z);
    for (const b of o.bites) d = Math.max(d, b.w - Math.hypot(l.x - b.x, l.y - b.y, l.z - b.z));
    return d;
  }
  /** Push a sphere out of the objects around it. */
  collide(p, r, minSize, found) {
    let hit = false;
    for (const o of found) {
      if (o.state === EATEN || o.height < minSize || o.alt > 1) continue;
      const s = o.scale;
      for (let k = 0; k < 2; k++) {
        const l = this.toLocal(o, p, _p), d = this.dist(o, l);
        if (d * s >= r) break;
        const e = Math.max(0.01, (r * 0.05) / s), x = l.x, y = l.y, z = l.z;
        const gx = this.dist(o, l.set(x + e, y, z)) - d, gy = this.dist(o, l.set(x, y + e, z)) - d, gz = this.dist(o, l.set(x, y, z + e)) - d, g = Math.hypot(gx, gy, gz);
        if (g < 1e-9) break;
        const m = Math.min(r - d * s, r * 1.5) / g;
        p.x += (o.x.x * gx + o.up.x * gy + o.f.x * gz) * m; p.y += (o.x.y * gx + o.up.y * gy + o.f.y * gz) * m; p.z += (o.x.z * gx + o.up.z * gy + o.f.z * gz) * m;
        hit = true; this.touch = o;
      }
    }
    return hit;
  }
  /** First object hit by a ray. */
  ray(o, d, max) {
    let best = max, who = null;
    const mid = _q.copy(o).addScaledVector(d, max / 2).clone(), ld = new THREE.Vector3(), lo = new THREE.Vector3(), l = new THREE.Vector3();
    this.near(mid, max / 2, (b) => {
      const vx = b.mid.x - o.x, vy = b.mid.y - o.y, vz = b.mid.z - o.z, t = vx * d.x + vy * d.y + vz * d.z, m2 = vx * vx + vy * vy + vz * vz - t * t;
      if (m2 > b.radius * b.radius) return;
      const s = b.scale; this.toLocal(b, o, lo); ld.set(d.dot(b.x), d.dot(b.up), d.dot(b.f));
      let q = Math.max(0, (t - b.radius) / s);
      const end = Math.min(best, t + b.radius) / s;
      for (let i = 0; i < 90 && q < end; i++) { l.copy(lo).addScaledVector(ld, q); const h = this.dist(b, l); if (h < 0.002 + q * 0.0008) { if (q * s < best) { best = q * s; who = b; } return; } q += Math.max(h * 0.9, 0.004); }
    });
    return who ? { t: best, o: who } : null;
  }

  // ---- Eating ----------------------------------------------------------------------------------------------
  /** Scoop a sphere (world space) out of an object. Returns { vol, done, inside }. */
  bite(o, p, r) {
    const l = this.toLocal(o, p, new THREE.Vector3()), lr = r / o.scale;
    // Volume by sampling the bite.
    const rand = this._r ??= rng(3), n = 90; let k = 0; const q = _p;
    for (let i = 0; i < n; i++) { let x, y, z; do { x = rand() * 2 - 1; y = rand() * 2 - 1; z = rand() * 2 - 1; } while (x * x + y * y + z * z > 1); q.set(l.x + x * lr, l.y + y * lr, l.z + z * lr); if (this.dist(o, q) < 0) k++; }
    let vol = (k / n) * 4.18879 * r ** 3;
    const total = o.t.volume * o.scale ** 3;
    if (o.state === ALIVE) this.open(o);
    o.eaten = Math.min(1, o.eaten + vol / total);
    this.addBite(o, l.x, l.y, l.z, lr);
    this.wobble(o, clamp((r / o.radius) * 0.5, 0.02, 0.22));
    // Not much left: the rest wobbles apart and goes down in one gulp.
    if (o.eaten > 0.62 || r > o.radius * 0.8) { vol += Math.max(0, total * (1 - o.eaten)); this.remove(o); return { vol, done: true }; }
    return { vol, done: false };
  }
  addBite(o, x, y, z, w) {
    if (o.bites.length < MAX_BITES) o.bites.push(new THREE.Vector4(x, y, z, w));
    else { // Merge into the nearest scoop so there is no limit on how long you can eat.
      let b = o.bites[0], m = 1e9; for (const c of o.bites) { const d = Math.hypot(c.x - x, c.y - y, c.z - z); if (d < m) { m = d; b = c; } }
      const nw = Math.max(b.w, w, (m + b.w + w) / 2), t = m > 1e-6 ? clamp((nw - b.w) / m) : 0; b.set(b.x + (x - b.x) * t, b.y + (y - b.y) * t, b.z + (z - b.z) * t, nw);
    }
    const u = o.mats.own; o.bites.forEach((b, i) => u.uBites.value[i].copy(b)); u.uBiteN.value = o.bites.length;
  }
  open(o) {
    o.state = BITTEN; o.mats = makeBittenMaterials(o.t.solids, o.flavour, o.tint); o.mats.own.uScale.value = o.scale;
    o.mesh = new THREE.Mesh(o.t.geo, o.mats.main); o.shadow = new THREE.Mesh(o.t.cast, o.mats.depth);
    for (const m of [o.mesh, o.shadow]) { m.matrixAutoUpdate = false; m.frustumCulled = m === o.mesh; }
    this.group.add(o.mesh); this.shadowGroup.add(o.shadow); this.bitten.add(o); this.syncMesh(o);
  }
  syncMesh(o) {
    if (!o.mesh) return;
    this.matrix(o, _m, { x: 0, y: 0, z: 0 });
    if (o.wob > 0.001) { // squash and shear like a jelly on a plate
      const a = o.wob * Math.sin(o.wobT * 19), b = o.wob * Math.cos(o.wobT * 15) * 0.7;
      _m.multiply(new THREE.Matrix4().set(1 - a * 0.4, b, 0, 0, 0, 1 + a * 0.8, 0, 0, 0, b * 0.6, 1 - a * 0.4, 0, 0, 0, 0, 1));
    }
    for (const m of [o.mesh, o.shadow]) { m.matrix.copy(_m); m.matrixWorld.copy(_m); m.matrixWorldNeedsUpdate = false; }
  }
  wobble(o, a) { o.wob = Math.max(o.wob, a); o.wobT = 0; if (o.mesh) this.jiggling.add(o); }
  remove(o) {
    o.state = EATEN; o.eaten = 1;
    if (o.mesh) { this.group.remove(o.mesh); this.shadowGroup.remove(o.shadow); o.mats.main.dispose(); o.mats.depth.dispose(); o.mesh = o.shadow = o.mats = null; }
    this.bitten.delete(o); this.falling.delete(o); this.jiggling.delete(o);
    if (!o.cell.list.some((q) => q.state !== EATEN)) o.cell.empty = true;
  }
  /** The ground under an area changed: things sink onto the new surface. */
  settle(p, r, planet) {
    this.near(p, r * 1.2, (o) => {
      if (o.alt > 1 || o.radius > r * 6) return;
      const h = planet.surface(o.up.x, o.up.y, o.up.z) - 0.04 * Math.min(1, o.t.height) - Math.min((o.t.foot * o.scale) ** 2 / (2 * R), 3);
      if (h < o.base - 0.03) { o.target = h; this.falling.add(o); }
    });
  }
  update(dt, S) {
    for (const o of this.falling) {
      o.fall += (12 + S * 5) * dt; o.base -= o.fall * dt;
      if (o.base <= o.target) { o.base = o.target; o.fall = 0; this.falling.delete(o); this.wobble(o, 0.1); }
      o.pos.copy(o.up).multiplyScalar(o.base); o.mid.copy(o.up).multiplyScalar(o.base + o.t.cy * o.scale);
      if (o.mesh) this.syncMesh(o);
      o.cell.r = Math.max(o.cell.r, o.cell.c.distanceTo(o.mid) + o.radius); o.cell.box.expandByPoint(o.pos);
    }
    for (const o of this.jiggling) { o.wobT += dt; o.wob *= Math.exp(-dt * 3.4); this.syncMesh(o); if (o.wob < 0.002) { o.wob = 0; this.syncMesh(o); this.jiggling.delete(o); } }
  }

  /** Put every object back where it started. */
  reset() {
    for (const o of this.list) {
      if (o.mesh) { this.remove(o); }
      if (o.state !== ALIVE || o.base !== o.base0) { o.state = ALIVE; o.base = o.base0; o.pos.copy(o.up).multiplyScalar(o.base); o.mid.copy(o.up).multiplyScalar(o.base + o.t.cy * o.scale); }
      o.eaten = o.fall = o.wob = 0; o.bites.length = 0;
    }
    this.falling.clear(); this.jiggling.clear(); for (const c of this.cellList) this.boundCell(c);
  }

  // ---- Save / load -----------------------------------------------------------------------------------------
  save() {
    const eaten = [], bitten = [];
    for (const o of this.list) if (o.state === EATEN) eaten.push(o.i); else if (o.state === BITTEN) bitten.push([o.i, +o.eaten.toFixed(3), o.bites.map((b) => [+b.x.toFixed(3), +b.y.toFixed(3), +b.z.toFixed(3), +b.w.toFixed(3)])]);
    // Run-length encode: huge scoops swallow thousands of neighbours.
    const runs = []; for (const i of eaten) { const l = runs.length; if (l && runs[l - 2] + runs[l - 1] === i) runs[l - 1]++; else runs.push(i, 1); }
    return { eaten: runs, bitten };
  }
  load(d, planet) {
    for (let k = 0; k < d.eaten.length; k += 2) for (let i = 0; i < d.eaten[k + 1]; i++) { const o = this.list[d.eaten[k] + i]; if (o) this.remove(o); }
    for (const [i, e, b] of d.bitten) { const o = this.list[i]; if (!o || o.state === EATEN) continue; this.open(o); o.eaten = e; for (const [x, y, z, w] of b) this.addBite(o, x, y, z, w); }
    for (const o of this.list) if (o.state !== EATEN && o.alt <= 1) {
      const h = planet.carve(o.up.x, o.up.y, o.up.z, o.base);
      if (h < o.base) { o.base = h; o.pos.copy(o.up).multiplyScalar(h); o.mid.copy(o.up).multiplyScalar(h + o.t.cy * o.scale); this.syncMesh(o); }
    }
    for (const c of this.cellList) this.boundCell(c);
  }
}
export { biomeAt };
