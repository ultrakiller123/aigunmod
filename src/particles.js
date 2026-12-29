// Jelly chunks that bounce and get slurped up, plus floating dust that catches the light.
import * as THREE from 'three';
import { makeMaterial, U, COMMON } from './materials.js';
import { paintWhite } from './tools.js';
import { settings } from './settings.js';

const N = 420, m = new THREE.Matrix4(), v = new THREE.Vector3(), u = new THREE.Vector3();
export class Particles {
  constructor(scene, planet) {
    this.planet = planet; this.p = []; this.i = 0;
    const g = new THREE.IcosahedronGeometry(1, 3); paintWhite(g);
    this.mesh = new THREE.InstancedMesh(g, makeMaterial({ JELLY: '.4', WOBBLE: '1.6' }), N); this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.matrixAutoUpdate = false; scene.add(this.mesh);
    const n = 340, a = new Float32Array(n * 3); for (let i = 0; i < a.length; i++) a[i] = Math.random();
    const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(a, 3));
    this.motes = new THREE.Points(mg, new THREE.ShaderMaterial({ uniforms: { ...U, uC: { value: new THREE.Vector3() }, uH: { value: 800 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: COMMON + 'uniform vec3 uC; uniform float uH; varying float vA; void main(){ float B = uS*9.; vec3 q = position + vec3(sin(uTime*.13+position.y*40.), cos(uTime*.1+position.z*30.), sin(uTime*.12+position.x*50.))*.02 + vec3(0.,uTime*.006,0.); vec3 w = uC + (fract(q - fract(uC/B)) - .5)*B; vec4 p = viewMatrix*vec4(w,1.); gl_Position = projectionMatrix*p; float d = length(p.xyz)/uS; vA = smoothstep(4.4,2.,d)*smoothstep(.25,.8,d)*(.5+.5*sin(uTime*1.3+position.x*90.))*(1.-uSpace); gl_PointSize = clamp(uH*.0065/d*(1.+position.z), 1., 9.); }',
      fragmentShader: COMMON + 'varying float vA; void main(){ float r = length(gl_PointCoord-.5); gl_FragColor = vec4((uSunCol*.10+.05)*smoothstep(.5,.05,r)*vA, 1.); }' }));
    this.motes.frustumCulled = false; this.motes.renderOrder = 8; scene.add(this.motes);
  }
  /** Splash of jelly. n scales with the setting; suck = fraction that flies to your mouth. */
  burst(pos, dir, color, size, speed, n, suck = 0.5) {
    n = Math.round(n * settings.particles);
    for (let i = 0; i < n; i++) {
      const vel = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(1.5).add(dir).multiplyScalar(speed * (0.4 + Math.random() * 0.8));
      const o = { p: pos.clone().addScaledVector(vel, 0.02), v: vel, s: size * (0.35 + Math.random() * Math.random()), c: color, t: 0, life: 1.1 + Math.random() * 1.3, suck: Math.random() < suck, rest: false };
      if (this.p.length < N) this.p.push(o); else this.p[this.i = (this.i + 1) % N] = o;
    }
  }
  update(dt, S, mouth, cam, H) {
    const g = 8 * S; let n = 0; const P = this.p, A = this.mesh.instanceMatrix.array, C = this.mesh.instanceColor.array;
    for (let i = P.length - 1; i >= 0; i--) {
      const o = P[i]; o.t += dt;
      if (o.t > o.life) { P[i] = P[P.length - 1]; P.pop(); continue; }
      const r = o.p.length(); u.copy(o.p).divideScalar(r || 1);
      if (o.suck && o.t > 0.28) { v.copy(mouth).sub(o.p); const d = v.length(); if (d < S * 0.12) { o.t = o.life; continue; } o.v.lerp(v.multiplyScalar((6 * S + d * 4) / d), Math.min(1, dt * 9)); }
      else if (!o.rest) o.v.addScaledVector(u, -g * dt);
      if (!o.rest) o.p.addScaledVector(o.v, dt);
      if (!o.suck && !o.rest) { const h = this.planet.surface(u.x, u.y, u.z, 1); if (o.p.length() < h + o.s * 0.5) { o.p.setLength(h + o.s * 0.5); const k = o.v.dot(u); o.v.addScaledVector(u, -k * 1.45).multiplyScalar(0.62); if (o.v.length() < S * 0.25) o.rest = true; } }
    }
    const O = this.mesh.position.set(Math.round(cam.x), Math.round(cam.y), Math.round(cam.z));
    for (const o of P) { const s = o.s * Math.min(1, (o.life - o.t) * 3.5), q = o.rest ? 0.7 : 1; m.makeScale(s * (o.rest ? 1.2 : 1), s * q, s * (o.rest ? 1.2 : 1)).setPosition(o.p.x - O.x, o.p.y - O.y, o.p.z - O.z).toArray(A, n * 16); o.c.toArray(C, n * 3); n++; }
    this.mesh.count = n; this.mesh.visible = n > 0; this.mesh.updateMatrix(); this.mesh.matrixWorld.copy(this.mesh.matrix);
    this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor.needsUpdate = true;
    this.motes.visible = settings.particles > 0.5; this.motes.material.uniforms.uC.value.copy(cam); this.motes.material.uniforms.uH.value = H;
  }
}
