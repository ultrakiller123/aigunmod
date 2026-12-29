// First-person hands, the ten pieces of tableware, and the humanoid used for the robbers and for you.
import * as THREE from 'three';
import { Builder, mat, L } from './build.js';
import { makeMaterial, makeDepthMaterial, makeBittenMaterials } from './materials.js';
import { clamp, damp, smooth, lerp } from './noise.js';

const skin = '#e0a07c', hoodie = '#ff7a1a', P = L.PLAIN, F = L.FABRIC, X = L.METAL;
const steel = mat(X, '#e6ebf2', 0.35, 1), dark = mat(P, '#23262d', 0.7);
const WARE = { steel, dark, wood: mat(L.WOOD, '#a8693a'), gold: mat(X, '#ffc447', 0.4, 1), red: mat(P, '#e0262c', 0.4), crystal: mat(P, '#dff3ff', 0.12, 0.35), sea: mat(P, '#2f8cff', 0.2), land: mat(P, '#4ccb4a', 0.5), skin: mat(P, skin, 1.1), sleeve: mat(F, hoodie) };
const TOOLS = ['fork', 'spoon', 'spork', 'scoop', 'ladle', 'server', 'cleaver', 'trident', 'bowl', 'world'];
// Where the scoop of jelly rides, and how big it is.
export const TIP = { fork: [0, 0.012, -0.275, 0.042], spoon: [0, 0.008, -0.262, 0.034], spork: [0, 0.01, -0.265, 0.038], scoop: [0, 0.02, -0.262, 0.05], ladle: [0, 0.005, -0.33, 0.06], server: [0, 0.03, -0.26, 0.055], cleaver: [0.035, 0.0, -0.22, 0.065], trident: [0, 0.02, -0.36, 0.07], bowl: [0, 0.05, -0.305, 0.11], world: [0, 0.03, -0.345, 0.08] };

const TS = 1.18; // tableware is drawn a touch oversized so its shape reads
const POSE = { // position xyz, rotation xyz
  idle: [0.2, -0.205, -0.42, 0.24, 0.16, 0.05], wind: [0.27, -0.1, -0.34, 0.6, 0.25, 0.35], hit: [0.1, -0.17, -0.56, 0.1, 0.2, 0.1],
  lift: [0.11, -0.13, -0.46, 0.42, 0.2, -0.1], mouth: [0.06, -0.2, -0.27, 0.62, 0.35, 0.12], dig: [0.2, 0.0, -0.42, 0.95, 0.1, 0.25],
};
const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));

export class Hands {
  constructor(gfx) {
    this.root = new THREE.Group(); this.root.renderOrder = 1; gfx.cam.add(this.root); gfx.viewmodel = this.root;
    const m = makeMaterial({ VIEWMODEL: 1 }), mk = (fn) => { const b = new Builder(); fn(b); const s = new THREE.Mesh(b.geometry(), m); s.frustumCulled = false; s.renderOrder = -1; return s; };
    this.right = new THREE.Group(); this.left = new THREE.Group(); this.root.add(this.right, this.left);
    this.fists = [mk((b) => b.baked('hand-fist', WARE)), mk((b) => b.baked('hand-fist', WARE, true))]; this.grip = mk((b) => b.baked('hand-grip', WARE)); this.right.add(this.fists[0], this.grip); this.left.add(this.fists[1]);
    this.tools = {};
    for (const id of TOOLS) { const t = mk((b) => b.baked('tool-' + id, WARE)); t.visible = false; t.scale.setScalar(TS); this.tools[id] = t; this.right.add(t); }
    this.blob = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 4), makeMaterial({ JELLY: '.1', VIEWMODEL: 1 })); paintWhite(this.blob.geometry); this.blob.visible = false; this.blob.frustumCulled = false; this.blob.renderOrder = -1; this.right.add(this.blob);
    this.tool = null; this.mode = 'idle'; this.t = 0; this.bobT = 0; this.sway = new THREE.Vector2(); this.punchSide = 1; this.scale = 1; this.lp = null; this.hidden = 0;
  }
  setTool(id) { for (const k in this.tools) this.tools[k].visible = k === id; this.tool = id; this.swap = 1; this.grip.visible = !!id; this.fists[0].visible = !id; }
  icon() { return this.tool; }
  /** phase 0..1 of the scoop animation, `dig` 0..1 while winding up a big one. */
  update(dt, S, st) {
    this.root.scale.setScalar(S / 1.8); this.bobT += dt * st.speed * 9; this.swap = damp(this.swap ?? 0, 0, 7, dt);
    this.sway.x = damp(this.sway.x, clamp(-st.dx * 0.0009, -0.05, 0.05), 9, dt); this.sway.y = damp(this.sway.y, clamp(st.dy * 0.0009, -0.05, 0.05), 9, dt);
    const bx = Math.sin(this.bobT) * 0.012 * st.bob, by = -Math.abs(Math.cos(this.bobT)) * 0.014 * st.bob, br = Math.sin(performance.now() * 0.0016) * 0.004;
    let p = POSE.idle, blob = 0;
    if (st.eat) {
      const k = st.eat.p; // 0 wind up .. .32 hit .. .5 lift .. .82 mouth .. 1 idle
      if (k < 0.2) p = mix(POSE.idle, st.eat.dig ? POSE.dig : POSE.wind, smooth(0, 0.2, k)); else if (k < 0.32) p = mix(st.eat.dig ? POSE.dig : POSE.wind, POSE.hit, smooth(0.2, 0.32, k)); else if (k < 0.52) p = mix(POSE.hit, POSE.lift, smooth(0.34, 0.52, k)); else if (k < 0.8) p = mix(POSE.lift, POSE.mouth, smooth(0.52, 0.76, k)); else p = mix(POSE.mouth, POSE.idle, smooth(0.8, 1, k));
      if (k > 0.33 && k < 0.8 && st.eat.got) blob = smooth(0.33, 0.42, k) * (1 - smooth(0.74, 0.8, k));
    } else if (st.dig > 0) { p = mix(POSE.idle, POSE.dig, smooth(0, 1, st.dig)); p = p.map((v, i) => v + Math.sin(performance.now() * 0.06 + i * 2) * 0.004 * st.dig); }
    const punch = st.punch;
    const fists = !this.tool;
    const set = (g, side, q, extra) => { g.position.set(q[0] * side + bx + this.sway.x, q[1] + by + br + this.sway.y - this.swap * 0.25 * (side > 0 ? 1 : 0) - extra, q[2]); g.rotation.set(q[3], q[4] * side, q[5] * side); };
    if (fists) {
      const base = [0.19, -0.18, -0.44, 0.42, 0.28, 0.2], hit = [0.035, -0.075, -0.74, 0.34, 0.24, 1.2], back = [0.25, -0.17, -0.34, 0.45, 0.35, 0.1];
      const f = (on) => { if (!on || punch == null) return base; const k = punch; return k < 0.18 ? mix(base, back, k / 0.18) : k < 0.4 ? mix(back, hit, smooth(0.18, 0.36, k)) : mix(hit, base, smooth(0.45, 1, k)); };
      set(this.right, 1, f(this.punchSide > 0), this.hidden * 0.5); set(this.left, -1, f(this.punchSide < 0), this.hidden * 0.5); this.left.visible = true;
    } else { set(this.right, 1, p, this.hidden * 0.5); this.left.visible = false; }
    this.blob.visible = blob > 0.01 && !!this.tool;
    if (this.blob.visible) { const t = TIP[this.tool], w = Math.sin(performance.now() * 0.03) * 0.07, r = t[3] * blob * (st.eat.dig ? 1.35 : 1); this.blob.position.set(t[0] * TS, t[1] * TS + r * 0.25, t[2] * TS); this.blob.scale.set(r * (1 + w), r * (0.82 - w), r * (1 + w)); this.blob.material.uniforms.uTint.value.copy(st.eat.color); }
  }
}
export function paintWhite(g) {
  const n = g.attributes.position.count, m = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { m[i * 4 + 1] = 127; m[i * 4 + 3] = 255; }
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3)); g.setAttribute('aMat', new THREE.BufferAttribute(m, 4, true));
}

/** Jointed person, 1.8 m tall, facing +Z. The solids are what a punch digs jelly out of. */
export class Humanoid {
  constructor(scene, shadowScene, look, shadowOnly = false) {
    this.root = new THREE.Group(); this.sroot = new THREE.Group(); scene.add(this.root); shadowScene.add(this.sroot);
    const rob = !!look.mask, who = rob ? 'robber-' : 'you-', shoe = look.shoes ?? '#1d1e22', M = {
      skin: mat(P, look.skin ?? skin, 1.1), top: mat(F, look.top), stripe: mat(F, look.stripe ?? look.top), legs: mat(F, look.legs), shoe: mat(P, shoe, 0.9), sole: mat(P, rob ? '#2c2e35' : '#ffffff', 1), lace: mat(F, rob ? '#c9a15a' : '#e6e6ea'), accent: mat(P, look.top, 0.7), hair: mat(P, look.hair ?? '#3b2417', 0.9),
      eye: mat(P, '#ffffff', 0.3), iris: mat(P, look.iris ?? '#3d7fc4', 0.3), dark, white: mat(F, '#f4f2ec'), steel, mask: mat(F, look.mask ?? '#23262d'), maskRim: mat(F, look.stripe ?? '#3a3f4a'), glove: mat(F, look.gloves ?? '#23262d'), cuff: mat(F, look.top), belt: mat(P, '#5a3420', 0.9), sack: mat(F, '#d9b56b') };
    this.mat = makeMaterial(); const depth = makeDepthMaterial(); this.meshes = [];
    const part = (parent, x, y, z, names, flip, solids = []) => { const [g, far] = ['', '~'].map((q) => { const b = new Builder(); for (const n of names) b.baked(n + q, M, flip); return b.geometry(); }), m = new THREE.Mesh(g, this.mat), s = new THREE.Mesh(far, depth); m.position.set(x, y, z); m.frustumCulled = s.frustumCulled = false; (parent ?? this.root).add(m); this.sroot.add(s); s.matrixAutoUpdate = false; this.meshes.push([m, s]); m.solids = solids; return m; };
    this.hips = part(null, 0, 0.92, 0, ['hips']);
    const chest = new Builder(); chest.solid(2, 0, 0.26, 0, 0.185, 0.36, 0.13); chest.solid(1, 0, 0.25, 0, 0.15, 0.25, 0.15);
    this.torso = part(this.hips, 0, 0.05, 0, [who + 'torso', ...(look.sack ? ['sack'] : [])], false, chest.solids);
    this.head = part(this.torso, 0, 0.6, 0, [who + 'head']);
    // s = -1 is the right-hand side.
    this.arms = [-1, 1].map((s) => { const u = part(this.torso, s * 0.235, 0.47, 0, [who + 'arm'], s > 0), f = part(u, 0, -0.27, 0, [who + 'forearm'], s > 0); return { u, f, s }; });
    this.legs = [-1, 1].map((s) => { const u = part(this.hips, s * 0.095, -0.03, 0, ['leg-upper'], s > 0), f = part(u, 0, -0.42, 0, [rob ? 'boot' : 'sneaker'], s > 0); return { u, f, s }; });
    this.walkT = 0; this.shadowOnly = shadowOnly; this.reach = 0; this.jelly = 0; this.scale = 1; this.lean = 0;
  }
  /** pos on the ground, up, facing. */
  place(pos, up, fwd, S = 1.8) {
    const x = _x.crossVectors(up, fwd).normalize(), f = _f.crossVectors(x, up);
    this.root.matrix.makeBasis(x, up, f); this.root.quaternion.setFromRotationMatrix(this.root.matrix); this.root.position.copy(pos); this.root.scale.setScalar(S / 1.8);
  }
  animate(dt, speed, o = {}) {
    this.walkT += dt * speed; const t = this.walkT, a = Math.min(1, speed / 5), w = Math.sin(t) * 0.75 * a;
    this.hips.position.y = 0.92 - (o.sit ?? 0) * 0.62 + Math.abs(Math.cos(t)) * 0.03 * a; this.torso.rotation.set((o.lean ?? 0.05) + a * 0.08, Math.sin(t) * 0.08 * a, 0); this.head.rotation.set(o.look ?? 0, o.turn ?? Math.sin(performance.now() * 0.001) * 0.1, o.tilt ?? 0);
    this.reach = damp(this.reach, o.reach ?? 0, 8, dt);
    for (const l of this.arms) { l.u.rotation.set(lerp(-w * l.s - 0.05, -1.45, this.reach) + (o.eat && l.s < 0 ? -1.2 - Math.sin(o.eat * 6.28) * 0.9 : 0), 0, l.s * lerp(0.12, -0.08, this.reach)); l.f.rotation.x = lerp(-0.35 - a * 0.5, -0.12, this.reach) + (o.eat && l.s < 0 ? -1.1 : 0); }
    for (const l of this.legs) { l.u.rotation.x = w * l.s - (o.sit ?? 0) * 1.45; l.f.rotation.x = Math.max(0, -Math.cos(t) * l.s) * 0.9 * a + (o.sit ?? 0) * 0.6; }
  }
  /** Bend the right arm so the hand is at `hand` and what it holds points at `at` (both in metres of a 1.8 m body, from the torso). */
  feed(hand, at, held) {
    const { u, f } = this.arms[0], a = 0.27, b = 0.33, t = _a.set(...hand).sub(u.position), d = clamp(t.length(), 0.12, 0.595), dir = t.normalize(), c = (a * a + d * d - b * b) / (2 * a * d);
    const pole = _b.set(-0.55, -1, -0.15).addScaledVector(dir, -_b.dot(dir)).normalize(), elbow = _c.copy(dir).multiplyScalar(a * c).addScaledVector(pole, a * Math.sqrt(Math.max(0, 1 - c * c)));
    u.quaternion.setFromUnitVectors(_down, _d.copy(elbow).normalize()); _q.copy(u.quaternion).invert();
    f.quaternion.setFromUnitVectors(_down, _d.copy(dir).multiplyScalar(d).sub(elbow).applyQuaternion(_q).normalize());
    const s = _d.set(...at).sub(_e.set(...hand)).applyQuaternion(_q).applyQuaternion(_q.copy(f.quaternion).invert()).normalize(), tw = Math.atan2(s.x, s.z); // roll the wrist so the handle lies in the fist
    f.rotateY(tw); s.applyAxisAngle(_down, tw); held.quaternion.setFromUnitVectors(_back, s); held.rotateZ(Math.PI);
  }
  sync(visible, casts) {
    this.root.visible = visible && !this.shadowOnly; this.sroot.visible = casts; if (!visible && !casts) return;
    this.root.updateMatrixWorld(true); for (const [m, s] of this.meshes) { s.matrix.copy(m.matrixWorld); s.matrixWorld.copy(m.matrixWorld); }
  }
  /** Punch a hole in the chest (or face): swaps that part for the bitten material. */
  hole(which, bites, flavour) {
    const m = this[which]; m.own ??= makeBittenMaterials(m.solids, flavour); m.material = m.own.main; m.own.own.uScale.value = m.getWorldScale(_x).x;
    bites.forEach((b, i) => m.own.own.uBites.value[i].set(...b)); m.own.own.uBiteN.value = bites.length;
  }
  dispose() { this.root.removeFromParent(); this.sroot.removeFromParent(); for (const p of this.meshes) for (const m of p) m.geometry.dispose(); }
}
const V3 = THREE.Vector3, _x = new V3(), _f = new V3(), _a = new V3(), _b = new V3(), _c = new V3(), _d = new V3(), _e = new V3(), _down = new V3(0, -1, 0), _back = new V3(0, 0, -1), _q = new THREE.Quaternion();
