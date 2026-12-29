// Geometry builder: objects are described as a few primitives. The "solid" ones double as an analytic
// distance field, which is what collisions, aiming and the jelly inside of a bite are computed from.
import * as THREE from 'three';
import { L } from './textures.js';
import { clamp } from './noise.js';
import { eachPart } from './models.js';

const V = new THREE.Vector3(), N = new THREE.Vector3(), M = new THREE.Matrix4(), E = new THREE.Euler(), C = new THREE.Color();
/** Material: [texture layer, colour, roughness multiplier, metalness, takes the per-object paint colour] */
export const mat = (layer, color, rough = 1, metal = 0, paint = 0) => ({ layer, color, rough, metal, paint });

export class Builder {
  constructor(lod = 0) { this.lod = lod; this.p = []; this.n = []; this.c = []; this.m = []; this.i = []; this.ready = []; this.solids = []; this.xf = null; }

  /** Everything added inside fn is moved / rotated by the transform (visual only). */
  at(x, y, z, ry, fn, rx = 0, rz = 0) {
    const old = this.xf, m = new THREE.Matrix4().makeRotationFromEuler(E.set(rx, ry, rz)).setPosition(x, y, z);
    this.xf = old ? old.clone().multiply(m) : m;
    fn(); this.xf = old;
  }
  vert(x, y, z, nx, ny, nz, m) {
    V.set(x, y, z); N.set(nx, ny, nz);
    if (this.xf) { V.applyMatrix4(this.xf); N.transformDirection(this.xf); }
    this.p.push(V.x, V.y, V.z); this.n.push(N.x, N.y, N.z);
    C.set(m.color); this.c.push(C.r, C.g, C.b);
    this.m.push(m.layer, clamp(m.rough * 127.5, 0, 255), m.metal * 255, m.paint * 255);
    return this.p.length / 3 - 1;
  }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  solid(t, x, y, z, hx, hy, hz) {
    if (this.xf) { V.set(x, y, z).applyMatrix4(this.xf); x = V.x; y = V.y; z = V.z; }
    this.solids.push({ t, x, y, z, hx, hy, hz });
  }

  box(x, y, z, w, h, d, m, o = {}) {
    if (o.detail && this.lod) return this;
    const hx = w / 2, hy = h / 2, hz = d / 2;
    const b = this.lod ? 0 : Math.min((o.bevel ?? 0.035) * 1.5, hx * 0.45, hy * 0.45, hz * 0.45);
    if (o.solid) this.solid(0, x, y, z, hx, hy, hz);
    const id = {};
    // Six faces; the bevel strips join them and get smooth rounded shading from the shared normals.
    const face = (nx, ny, nz, ux, uy, uz, vx, vy, vz) => {
      const r = [];
      for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const sx = Math.sign(nx + ux * s + vx * t), sy = Math.sign(ny + uy * s + vy * t), sz = Math.sign(nz + uz * s + vz * t);
        const k = this.vert(x + sx * (hx - (nx ? 0 : b)), y + sy * (hy - (ny ? 0 : b)), z + sz * (hz - (nz ? 0 : b)), nx, ny, nz, m);
        id[`${sx},${sy},${sz},${nx ? 'x' : ny ? 'y' : 'z'}`] = k; r.push(k);
      }
      this.quad(...r);
    };
    face(1, 0, 0, 0, 0, -1, 0, 1, 0); face(-1, 0, 0, 0, 0, 1, 0, 1, 0);
    face(0, 1, 0, 1, 0, 0, 0, 0, -1); if (!o.noBottom) face(0, -1, 0, 1, 0, 0, 0, 0, 1);
    face(0, 0, 1, 1, 0, 0, 0, 1, 0); face(0, 0, -1, -1, 0, 0, 0, 1, 0);
    if (b > 0 && !o.noBottom) {
      const g = (a, bb, c, ax) => id[`${a},${bb},${c},${ax}`];
      const tri = (a, bb, c) => this.i.push(a, bb, c); // winding is fixed in geometry()
      for (const s of [-1, 1]) for (const t of [-1, 1]) {
        let a = g(s, t, -1, 'x'), bb = g(s, t, 1, 'x'), c = g(s, t, 1, 'y'), d = g(s, t, -1, 'y');
        tri(a, bb, c); tri(a, c, d);
        a = g(-1, s, t, 'y'); bb = g(1, s, t, 'y'); c = g(1, s, t, 'z'); d = g(-1, s, t, 'z');
        tri(a, bb, c); tri(a, c, d);
        a = g(s, -1, t, 'z'); bb = g(s, 1, t, 'z'); c = g(s, 1, t, 'x'); d = g(s, -1, t, 'x');
        tri(a, bb, c); tri(a, c, d);
        for (const q of [-1, 1]) tri(g(s, t, q, 'x'), g(s, t, q, 'y'), g(s, t, q, 'z'));
      }
    }
    return this;
  }

  /** Tapered cylinder along Y. r1 = bottom radius, r2 = top radius. */
  cyl(x, y, z, r1, r2, h, m, o = {}) {
    if (o.detail && this.lod) return this;
    const seg = this.lod ? Math.max(5, Math.min(8, (o.seg ?? 16) >> 1)) : (o.seg ?? 16), hy = h / 2, b = this.lod || r1 < 0.03 ? 0 : Math.min((o.bevel ?? 0.025) * 1.5, h * 0.3, Math.max(r1, r2) * 0.3);
    if (o.solid) this.solid(1, x, y, z, r1, hy, r2);
    const rings = [];
    const sl = (r1 - r2) / h, nl = Math.hypot(1, sl);
    const ring = (r, yy, nr, ny) => {
      const s = this.p.length / 3;
      for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a); this.vert(x + c * r, y + yy, z + q * r, c * nr, ny, q * nr, m); }
      rings.push(s);
    };
    ring(Math.max(0, r1 - b), -hy, 0.05, -1);
    ring(r1, -hy + b, 1 / nl, sl / nl); ring(r2, hy - b, 1 / nl, sl / nl);
    ring(Math.max(0, r2 - b), hy, 0.05, 1);
    for (let k = 0; k < 3; k++) { if (k !== 1 && b === 0) continue; for (let i = 0; i < seg; i++) { const a = rings[k] + i, c = rings[k + 1] + i; this.i.push(a, c, a + 1, a + 1, c, c + 1); } }
    const cap = (r, yy, ny, rs) => { if (r < 1e-4) return; const c = this.vert(x, y + yy, z, 0, ny, 0, m); const s = this.p.length / 3; for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2; this.vert(x + Math.cos(a) * rs, y + yy, z + Math.sin(a) * rs, 0, ny, 0, m); } for (let i = 0; i < seg; i++) ny > 0 ? this.i.push(c, s + i + 1, s + i) : this.i.push(c, s + i, s + i + 1); };
    cap(r1, -hy, -1, Math.max(0, r1 - b)); cap(r2, hy, 1, Math.max(0, r2 - b));
    return this;
  }

  /** Ellipsoid. `lump` pushes the surface around for leaves, rocks and clouds. */
  sph(x, y, z, rx, ry, rz, m, o = {}) {
    if (o.detail && this.lod) return this;
    const W = this.lod ? 8 : (o.seg ?? 20), H = this.lod ? 5 : Math.max(6, (W * 0.6) | 0), s0 = this.p.length / 3, lump = o.lump ?? 0;
    if (o.solid) this.solid(2, x, y, z, rx * 0.97, ry * 0.97, rz * 0.97);
    const k = o.freq ?? 3, sd = o.seed ?? 0;
    const f = (a, b) => {
      const cx = Math.sin(b) * Math.cos(a), cy = Math.cos(b), cz = Math.sin(b) * Math.sin(a);
      const d = 1 + lump * (Math.sin(cx * k * 2.1 + sd) * Math.sin(cy * k * 1.9 + sd * 2) + 0.6 * Math.sin(cz * k * 3.1 + cx * k * 1.7 + sd * 3) + (o.facet ? 0.6 * Math.sin(cy * 9 + cx * 7 + sd) : 0));
      return [cx * rx * d, cy * ry * d, cz * rz * d];
    };
    for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) {
      const a = (i / W) * Math.PI * 2, b = clamp((j / H) * Math.PI, 0.001, Math.PI - 0.001), q = f(a, b);
      let nx, ny, nz;
      if (lump) {
        const e = 0.05, p1 = f(a + e, b), p2 = f(a - e, b), p3 = f(a, Math.min(b + e, Math.PI - 0.0005)), p4 = f(a, Math.max(b - e, 0.0005));
        const ux = p1[0] - p2[0], uy = p1[1] - p2[1], uz = p1[2] - p2[2], vx = p3[0] - p4[0], vy = p3[1] - p4[1], vz = p3[2] - p4[2];
        nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx;
        if (nx * q[0] + ny * q[1] + nz * q[2] < 0) { nx = -nx; ny = -ny; nz = -nz; }
      } else { nx = q[0] / (rx * rx); ny = q[1] / (ry * ry); nz = q[2] / (rz * rz); }
      const l = Math.hypot(nx, ny, nz) || 1;
      this.vert(x + q[0], y + q[1], z + q[2], nx / l, ny / l, nz / l, m);
    }
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const a = s0 + j * (W + 1) + i, b = a + W + 1; if (j) this.i.push(a, a + 1, b + 1); if (j < H - 1) this.i.push(a, b + 1, b); }
    return this;
  }

  /** Gable roof / wedge: triangle across X, extruded along Z. */
  gable(x, y, z, w, h, d, m, o = {}) {
    const hx = w / 2, hz = d / 2, hy = h / 2, l = Math.hypot(h, hx);
    if (o.solid) this.solid(3, x, y, z, hx, hy, hz);
    for (const s of [-1, 1]) {
      const nx = (s * h) / l, ny = hx / l;
      const a = this.vert(x + s * hx, y - hy, z + hz * s, nx, ny, 0, m), b = this.vert(x + s * hx, y - hy, z - hz * s, nx, ny, 0, m);
      const c = this.vert(x, y + hy, z - hz * s, nx, ny, 0, m), e = this.vert(x, y + hy, z + hz * s, nx, ny, 0, m);
      this.quad(a, b, c, e);
      const g = o.end ?? m;
      const p = this.vert(x - hx * s, y - hy, z + hz * s, 0, 0, s, g), q = this.vert(x + hx * s, y - hy, z + hz * s, 0, 0, s, g), r = this.vert(x, y + hy, z + hz * s, 0, 0, s, g);
      this.i.push(p, q, r);
    }
    return this;
  }

  /** Any three.js geometry (used for the tableware). */
  geo(g, m, o = {}) {
    if (o.detail && this.lod) return this;
    const s = this.p.length / 3, p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) this.vert(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), m);
    if (g.index) for (let i = 0; i < g.index.count; i++) this.i.push(s + g.index.getX(i)); else for (let i = 0; i < p.count; i++) this.i.push(s + i);
    g.dispose();
    return this;
  }

  /** A sculpted model. `mats` maps its material names to materials; `flip` mirrors it left to right. */
  baked(name, mats, flip = false) {
    eachPart(name, (q) => {
      const M = mats[q.mat]; if (!M) throw new Error(`No material "${q.mat}" for ${name}`);
      const s = this.p.length / 3, f = flip ? -1 : 1; C.set(M.color); const { r, g, b } = C, rough = clamp(M.rough * 127.5, 0, 255);
      for (let i = 0; i < q.v; i++) {
        const j = i * 3; V.set((q.pos[j] * q.k + q.min[0]) * f, q.pos[j + 1] * q.k + q.min[1], q.pos[j + 2] * q.k + q.min[2]); N.set((q.nor[j] / 127) * f, q.nor[j + 1] / 127, q.nor[j + 2] / 127);
        if (this.xf) { V.applyMatrix4(this.xf); N.transformDirection(this.xf); }
        const o = q.ao[i] / 255; this.p.push(V.x, V.y, V.z); this.n.push(N.x, N.y, N.z); this.c.push(r * o, g * o, b * o); this.m.push(M.layer, rough, M.metal * 255, M.paint * 255);
      }
      for (let i = 0; i < q.idx.length; i += 3) this.ready.push(s + q.idx[i], s + q.idx[i + (flip ? 2 : 1)], s + q.idx[i + (flip ? 1 : 2)]);
    });
    return this;
  }

  geometry() {
    // Make every triangle face the way its vertex normals point.
    const { p: P, n: Q, i: I } = this;
    for (let k = 0; k < I.length; k += 3) {
      const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const d = (uy * vz - uz * vy) * (Q[a] + Q[b] + Q[c]) + (uz * vx - ux * vz) * (Q[a + 1] + Q[b + 1] + Q[c + 1]) + (ux * vy - uy * vx) * (Q[a + 2] + Q[b + 2] + Q[c + 2]);
      if (d < 0) { const t = I[k + 1]; I[k + 1] = I[k + 2]; I[k + 2] = t; }
    }
    const g = new THREE.BufferGeometry(), n = this.p.length / 3; for (const k of this.ready) I.push(k); this.ready = [];
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.n.map((v) => Math.round(clamp(v, -1, 1) * 127))), 3, true));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aMat', new THREE.BufferAttribute(new Uint8Array(this.m), 4, true));
    g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

/** Distance from a local point to the solid parts of an object (negative inside). Mirrors the GLSL version. */
export function solidDist(S, x, y, z) {
  let d = 1e9;
  for (let i = 0; i < S.length; i++) {
    const p = S[i], a = x - p.x, b = y - p.y, c = z - p.z;
    let e;
    if (p.t === 0) {
      const u = Math.abs(a) - p.hx, v = Math.abs(b) - p.hy, w = Math.abs(c) - p.hz;
      e = Math.hypot(Math.max(u, 0), Math.max(v, 0), Math.max(w, 0)) + Math.min(Math.max(u, v, w), 0);
    } else if (p.t === 1) {
      const f = clamp((b + p.hy) / (2 * p.hy)), u = Math.hypot(a, c) - (p.hx + (p.hz - p.hx) * f), v = Math.abs(b) - p.hy;
      e = Math.min(Math.max(u, v), 0) + Math.hypot(Math.max(u, 0), Math.max(v, 0));
    } else if (p.t === 2) {
      e = (Math.hypot(a / p.hx, b / p.hy, c / p.hz) - 1) * Math.min(p.hx, p.hy, p.hz);
    } else {
      const l = Math.hypot(2 * p.hy, p.hx);
      e = Math.max(-b - p.hy, Math.abs(c) - p.hz, ((Math.abs(a) - p.hx) * 2 * p.hy + (b + p.hy) * p.hx) / l);
    }
    if (e < d) d = e;
  }
  return d;
}
export { L };
