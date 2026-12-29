// Poses the rigged hand (WebXR generic hand, MIT) and refines it with one round of Loop subdivision.
import { readFileSync } from 'fs';
import * as THREE from 'three';
const b = readFileSync(new URL('./src-assets/hand-right.glb', import.meta.url)), jl = b.readUInt32LE(12), J = JSON.parse(b.subarray(20, 20 + jl)), bin = b.subarray(28 + jl);
const acc = (i) => { const a = J.accessors[i], v = J.bufferViews[a.bufferView], n = a.count * { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type], T = { 5126: Float32Array, 5123: Uint16Array, 5121: Uint8Array }[a.componentType], o = (v.byteOffset || 0) + (a.byteOffset || 0); return new T(new Uint8Array(bin.subarray(o, o + n * T.BYTES_PER_ELEMENT)).buffer); };
const A = J.meshes[0].primitives[0], pos = acc(A.attributes.POSITION), jo = acc(A.attributes.JOINTS_0), we = acc(A.attributes.WEIGHTS_0), idx = acc(A.indices), inv = acc(J.skins[0].inverseBindMatrices), joints = J.skins[0].joints;
const wm = (i) => { const n = J.nodes[i]; return new THREE.Matrix4().compose(new THREE.Vector3(...(n.translation ?? [0, 0, 0])), new THREE.Quaternion(...(n.rotation ?? [0, 0, 0, 1])), new THREE.Vector3(...(n.scale ?? [1, 1, 1]))); };
export const JP = joints.map((j) => new THREE.Vector3().setFromMatrixPosition(wm(j)));
const PALM = new THREE.Vector3(-1, 0, 0);
/** pose: { thumb: [[flex, spread, twist] x3], index: [knuckle, middle, tip, spread], middle, ring, pinky } in degrees. */
export function hand(pose, subdiv = 1) {
  const M = joints.map(() => new THREE.Matrix4()), rot = (axis, deg, p) => new THREE.Matrix4().makeTranslation(p.x, p.y, p.z).multiply(new THREE.Matrix4().makeRotationAxis(axis, (deg * Math.PI) / 180)).multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
  // Thumb: free turn at the base, then two hinge joints that flex across the palm.
  const T = pose.thumb, d0 = JP[2].clone().sub(JP[1]).normalize(), ax = d0.clone().cross(new THREE.Vector3(-0.3, 0, 0.95)).normalize(), ea = ax.clone(), eb = d0.clone(), ec = new THREE.Vector3().crossVectors(ea, eb).normalize();
  let acc0 = rot(eb, T[2], JP[1]).premultiply(rot(ec, T[1], JP[1])).premultiply(rot(ea, T[0], JP[1])); M[1] = acc0.clone(); acc0 = acc0.clone().multiply(rot(ax, T[3], JP[2])); M[2] = acc0.clone(); acc0 = acc0.clone().multiply(rot(ax, T[4], JP[3])); M[3] = acc0.clone(); M[4] = acc0.clone();
  ['index', 'middle', 'ring', 'pinky'].forEach((f, fi) => {
    const r = 5 + fi * 5, q = pose[f]; let a = new THREE.Matrix4();
    for (let k = 0; k < 3; k++) { const j = r + 1 + k, p = JP[j].clone(), d = JP[j + 1].clone().sub(p).normalize(), ax = new THREE.Vector3().crossVectors(d, PALM).normalize(); a = a.clone(); if (k === 0 && q[3]) a.multiply(rot(PALM, q[3], p)); a.multiply(rot(ax, q[k], p)); M[j] = a.clone(); if (k === 2) M[j + 1] = a.clone(); }
  });
  if (subdiv < 0) return JP.map((p, i) => p.clone().applyMatrix4(M[i]));
  // Joint matrices act in bind space. Skin with the original weights.
  const n = pos.length / 3, P = [], v = new THREE.Vector3(), s = new THREE.Vector3();
  for (let i = 0; i < n; i++) { s.set(0, 0, 0); let w = 0; for (let k = 0; k < 4; k++) { const g = we[i * 4 + k]; if (!g) continue; v.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]).applyMatrix4(M[jo[i * 4 + k]]); s.addScaledVector(v, g); w += g; } P.push(s.x / w, s.y / w, s.z / w); }
  // Weld seams, then subdivide.
  const key = new Map(), W = [], map = []; for (let i = 0; i < n; i++) { const k = [0, 1, 2].map((c) => Math.round(pos[i * 3 + c] * 2e5)).join(); let q = key.get(k); if (q === undefined) { q = W.length / 3; key.set(k, q); W.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); } map.push(q); }
  let I = []; for (let i = 0; i < idx.length; i += 3) { const t = [map[idx[i]], map[idx[i + 1]], map[idx[i + 2]]]; if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) I.push(...t); }
  let V = W; for (let s2 = 0; s2 < subdiv; s2++) [V, I] = loop(V, I);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); g.setIndex(I); g.computeVertexNormals();
  return { pos: g.attributes.position.array, nor: g.attributes.normal.array, idx: new Uint32Array(I), joints: JP.map((p, i) => p.clone().applyMatrix4(M[i])) };
}
/** Finds thumb (and index) angles that put the given joints on the given points. goals: [[joint, [x, y, z], weight]] */
export function solve(pose, goals, rest, limits) {
  let s = 7; const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647 - 0.5; };
  const get = (v) => ({ ...pose, thumb: v.slice(0, 5), index: v.length > 5 ? v.slice(5) : pose.index });
  const cost = (v) => { const J = hand(get(v), -1); let c = 0; for (const [j, p, w] of goals) c += w * ((J[j].x - p[0]) ** 2 + (J[j].y - p[1]) ** 2 + (J[j].z - p[2]) ** 2) * 1e6; v.forEach((q, i) => { c += ((q - rest[i]) / 25) ** 2 * 0.6; const [a, b] = limits[i]; if (q < a) c += (a - q) ** 2; if (q > b) c += (q - b) ** 2; }); return c; };
  let v = rest.slice(), c = cost(v), step = 25; for (let i = 0; i < 4000; i++) { const w = v.map((q) => q + (R() > 0 ? R() * step * 2 : 0)), d = cost(w); if (d < c) { v = w; c = d; } step = Math.max(0.6, step * 0.9988); }
  return get(v);
}
function loop(V, I) {
  const n = V.length / 3, E = new Map(), nb = Array.from({ length: n }, () => new Set()), bd = Array.from({ length: n }, () => []), ek = (a, b) => (a < b ? a * 1e6 + b : b * 1e6 + a);
  for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const a = I[i + k], b = I[i + ((k + 1) % 3)], c = I[i + ((k + 2) % 3)]; nb[a].add(b); nb[b].add(a); const e = ek(a, b); (E.get(e) ?? E.set(e, { a, b, o: [], v: 0 }).get(e)).o.push(c); }
  const out = []; for (const e of E.values()) if (e.o.length < 2) { bd[e.a].push(e.b); bd[e.b].push(e.a); }
  for (let i = 0; i < n; i++) { const B = bd[i], N = [...nb[i]]; for (let c = 0; c < 3; c++) { const p = V[i * 3 + c]; if (B.length >= 2) out.push(p * 0.75 + (V[B[0] * 3 + c] + V[B[1] * 3 + c]) * 0.125); else { const k = N.length, w = k === 3 ? 3 / 16 : 3 / (8 * k); let s = 0; for (const q of N) s += V[q * 3 + c]; out.push(p * (1 - k * w) + s * w); } } }
  for (const e of E.values()) { e.v = out.length / 3; for (let c = 0; c < 3; c++) out.push(e.o.length < 2 ? (V[e.a * 3 + c] + V[e.b * 3 + c]) / 2 : (V[e.a * 3 + c] + V[e.b * 3 + c]) * 0.375 + (V[e.o[0] * 3 + c] + V[e.o[1] * 3 + c]) * 0.125); }
  const J2 = []; for (let i = 0; i < I.length; i += 3) { const [a, b, c] = [I[i], I[i + 1], I[i + 2]], x = E.get(ek(a, b)).v, y = E.get(ek(b, c)).v, z = E.get(ek(c, a)).v; J2.push(a, x, z, x, b, y, z, y, c, x, y, z); }
  return [out, J2];
}
export function moved(m, mat4) { const n = new THREE.Matrix3().getNormalMatrix(mat4), v = new THREE.Vector3(), pos = new Float32Array(m.pos), nor = new Float32Array(m.nor); for (let i = 0; i < pos.length; i += 3) { v.fromArray(pos, i).applyMatrix4(mat4).toArray(pos, i); v.fromArray(nor, i).applyMatrix3(n).normalize().toArray(nor, i); } let idx = m.idx; if (mat4.determinant() < 0) { idx = new Uint32Array(idx); for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; } } return { ...m, pos, nor, idx }; }
