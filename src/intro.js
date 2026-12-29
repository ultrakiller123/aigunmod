// The opening: two robbers, an empty street, a squishy pavement, a wall and a fork.
import * as THREE from 'three';
import { R } from './planet.js';
import { Humanoid } from './tools.js';
import { FLAVOURS } from './data.js';
import { clamp, damp } from './noise.js';
import { ripple } from './gfx.js';
import { play } from './audio.js';
import { settings } from './settings.js';
import { keyName } from './ui.js';

const v = new THREE.Vector3(), w = new THREE.Vector3(), U = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3();
const kb = (g, k, touch) => (g.input.touch ? touch : `<kbd>${k}</kbd>`);

export class Intro {
  constructor(g) {
    this.g = g; this.stage = 'walk'; this.t = 0; this.done = false; this.said = new Set(); this.queue = []; this.wait = 0;
    const mk = (name, x, z, look, fl) => ({ name, x, z, h: new Humanoid(g.gfx.scene, g.gfx.shadowScene, look), hp: 2, stun: 0, yaw: Math.PI, fl, c: new THREE.Color(FLAVOURS[fl].color), holes: [], speed: 0, tilt: 0 });
    this.rob = [
      mk('Gary', 27.6, -5.6, { top: '#f1efe9', stripe: '#1c1d22', legs: '#25272d', mask: '#2a2c35', gloves: '#2a2c35' }, 0),
      mk('Terry', 32.6, -5.4, { top: '#1c1d22', stripe: '#c22b2b', legs: '#3b4a63', mask: '#3a1f47', gloves: '#2a2c35', sack: 1 }, 1),
    ];
    this.say([[null, 'A shortcut through the alley. Nothing ever happens here.', 2.6], ['Gary', 'Well, well, well. Look who is all alone.', 2.6], ['Terry', 'Get in the van. There is candy in the van.', 2.8], ['Gary', 'There is no candy, Terry. This is a kidnapping.', 3]]);
  }
  say(l) { this.queue.push(...l); }
  talk(dt) { if ((this.wait -= dt) > 0) return false; const q = this.queue.shift(); if (!q) return false; this.g.ui.sub(q[0], q[1], q[2] + 0.4); this.wait = q[2]; this.speaker = q[0]; if (q[0] && q[0] !== 'You') play.voice(q[0] === 'Gary' ? 0.85 : 1.25); return true; }
  world(x, z, h, out = new THREE.Vector3()) { U.set(x / R, 0, z / R); U.y = Math.sqrt(1 - U.x * U.x - U.z * U.z); return out.copy(U).multiplyScalar(this.g.planet.surface(U.x, U.y, U.z) + h); }
  get me() { return { x: this.g.pos.x, z: this.g.pos.z }; }
  go(s) { this.stage = s; this.t = 0; }

  update(dt) {
    const g = this.g, me = this.me; this.t += dt; this.talk(dt); const idle = this.queue.length === 0 && this.wait <= 0;
    this.moveRobbers(dt, me);
    let mark = null, label = '';
    switch (this.stage) {
      case 'walk': if (this.t > 5.2) { this.go('fight'); } break;
      case 'fight': {
        const r = this.rob.find((q) => q.hp > 0); if (!r) { this.go('after'); this.say([['You', 'Jelly?!', 1.6], ['You', 'They were jelly. Actual jelly. All the way through.', 3], ['You', 'Somebody in the street must have seen that.', 2.6]]); break; }
        g.ui.goal(`Punch ${r.name} ${kb(g, 'Click', '(tap Eat)')}`); mark = r.h.head.getWorldPosition(v).addScaledVector(g.up, 0.42).clone(); label = r.name; break;
      }
      case 'after': if (this.t > 2) { g.ui.goal(`Step into the street`); mark = this.world(24.5, 0.6, 1.3); label = 'Street'; if (Math.hypot(me.x - 24.5, me.z - 0.6) < 3.4 || me.z > -2.2) { this.go('empty'); this.queue.length = 0; this.wait = 0; g.ui.goal(''); this.say([['You', 'Hello?', 1.9], ['You', '...', 1.6], ['You', 'There is no one. The whole street is empty.', 3], ['You', 'I need to sit down for a second.', 2]]); } } break;
      case 'empty': if (idle) { g.ui.goal(`Sit down on the ground ${kb(g, keyName(settings.keys.sit), '(tap Sit)')}`); if (g.sit > 0.75) { this.go('sat'); play.wobble(); ripple(g.pos, 0.8, 0.075); g.trauma = 0.35; g.ui.goal(''); this.say([['You', 'Why is the ground wobbling?', 2.4], ['You', 'It is... squishy. The ground is jelly too.', 3]]); } } break;
      case 'sat': if (this.t > 1.6 && !this.w2) { this.w2 = 1; play.wobble(); ripple(g.pos, 0.8, 0.05); } if (idle) { g.ui.goal(`Get up and punch the wall ${kb(g, 'Click', '(tap Eat)')}`); mark = this.world(25.9, -8.3, 1.55); label = 'Wall'; } break;
      case 'wall': if (idle) { this.go('fork'); this.dropFork(); } break;
      case 'fork': {
        const p = this.fork.position, d = p.distanceTo(g.pos); this.fork.rotateY(dt * 1.6); this.sfork.position.copy(p); mark = p.clone().addScaledVector(g.up, 0.35); label = 'Fork';
        g.ui.goal(d < 2 ? `Pick up the fork ${kb(g, keyName(settings.keys.use), '(tap Pick up)')}` : 'Get the fork'); if (d < 0.75) this.use(); break;
      }
    }
    this.project(mark, label);
  }
  project(p, label) {
    const g = this.g, cam = g.gfx.cam; if (!p) { g.ui.marker(null); return; }
    w.copy(p).project(cam); const behind = w.z > 1; let x = w.x, y = w.y; if (behind) { x = -x; y = -1; }
    x = clamp(x, -0.88, 0.88); y = clamp(y, -0.6, 0.72); g.ui.marker({ x: (x * 0.5 + 0.5) * innerWidth, y: (0.5 - y * 0.5) * innerHeight }, label);
  }

  moveRobbers(dt, me) {
    const g = this.g; let holding = false;
    this.rob.forEach((r, i) => {
      if (r.hp <= 0) return; const dx = me.x - r.x, dz = me.z - r.z, d = Math.hypot(dx, dz) || 1; let sp = 0, reach = 0; r.stun = Math.max(0, r.stun - dt);
      if (this.stage === 'walk') { const tx = i ? 31.1 : 28.8, tz = -10.2 + i * 0.5, q = Math.hypot(tx - r.x, tz - r.z); if (q > 0.1) { sp = 1.5; r.x += ((tx - r.x) / q) * sp * dt; r.z += ((tz - r.z) / q) * sp * dt; } }
      else if (this.stage === 'fight' && !r.stun) {
        const turn = i === 0 || this.rob[0].hp <= 0; const want = turn ? 1.05 : 2.6; if (d > want) { sp = turn ? (i ? 3.4 : 2.1) : 1.5; r.x += (dx / d) * sp * dt; r.z += (dz / d) * sp * dt; } reach = turn && d < 3 ? 1 : 0;
        // Grabbed: they slowly drag you to the van until you hit back.
        if (turn && d < 1.25) { r.grab = (r.grab || 0) + dt; if (r.grab > 1.6) { holding = true; if (!r.told) { r.told = 1; this.queue.length = 0; this.wait = 0; this.say([[r.name, 'Got you! Into the van!', 2]]); } g.trauma = Math.max(g.trauma, 0.25); const vx = 30.4 - me.x, vz = -5 - me.z, l = Math.hypot(vx, vz); if (l > 1.4) { g.pos.addScaledVector(A.set(vx / l, 0, vz / l), 0.75 * dt); r.x += (vx / l) * 0.75 * dt; r.z += (vz / l) * 0.75 * dt; } } } else r.grab = 0;
      }
      if (r.push > 0.01) { r.x -= (dx / d) * r.push * dt; r.z -= (dz / d) * r.push * dt; r.push *= Math.exp(-dt * 6); }
      r.x = clamp(r.x, this.stage === 'walk' ? 26 : 27.4, this.stage === 'walk' ? 34 : 32.6); r.speed = damp(r.speed, sp, 8, dt); r.tilt = damp(r.tilt, r.stun ? 0.5 : 0, 9, dt);
      const talking = this.speaker === r.name && this.wait > 0; this.world(r.x, r.z, 0, v); B.set(dx / d, 0, dz / d); w.copy(v).normalize(); r.h.place(v, w, B.addScaledVector(w, -B.dot(w)).normalize());
      const j = r.jig || 0; r.jig = j * Math.exp(-dt * 2.6); const s = Math.sin(this.t * 24) * j; r.h.root.scale.set(1 + s * 0.16, 1 - s * 0.2, 1 + s * 0.16);
      r.h.animate(dt, r.speed * 2.6, { reach, lean: 0.05 - r.tilt * 0.9, look: r.stun ? 0.65 : talking ? Math.sin(this.t * 18) * 0.06 : 0, turn: 0, tilt: talking ? Math.sin(this.t * 5) * 0.08 : 0 }); r.h.sync(true, true);
    });
    g.held = holding;
  }

  /** A fist just landed at arm's length. */
  punched() {
    const g = this.g, me = this.me;
    if (this.stage === 'fight' || this.stage === 'walk') {
      let best = null, bd = 2.3; for (const r of this.rob) { if (r.hp <= 0) continue; const dx = r.x - me.x, dz = r.z - me.z, d = Math.hypot(dx, dz); if (d < bd && (dx * g.dir.x + dz * g.dir.z) / d > 0.55) { bd = d; best = r; } }
      if (best) { if (this.stage === 'walk') this.go('fight'); this.hit(best); } return;
    }
    const h = g.target(); if (!h || h.p.distanceTo(g.eyePos) > 2.6) return;
    if (this.stage === 'sat' && h.o && h.o.radius > 2) {
      play.punch(); g.trauma = 0.7; const c = h.p.clone().addScaledVector(g.dir, 0.05); g.objects.bite(h.o, c, 0.34); g.objects.bite(h.o, c.addScaledVector(g.dir, 0.22), 0.24); ripple(h.p, 0.9, 0.05); play.wobble();
      g.particles.burst(h.p, v.copy(g.dir).negate(), new THREE.Color(FLAVOURS[h.o.flavour].color), 0.06, 3.2, 40, 0); g.ui.goal(''); g.ui.marker(null); this.queue.length = 0; this.wait = 0; this.go('wall');
      this.say([['You', `The wall is ${FLAVOURS[h.o.flavour].name.toLowerCase()} jelly!`, 2.4], ['You', 'The robbers. The ground. The walls.', 2.4], ['You', 'The entire Earth is made of jelly.', 2.8], ['You', 'And I skipped lunch.', 2]]);
    } else { play.punch(); g.trauma = 0.3; ripple(h.p, 0.6, 0.02); }
  }
  hit(r) {
    const g = this.g, col = r.c, p = r.h.torso.getWorldPosition(v).addScaledVector(g.up, 0.32).clone(); r.hp--; r.stun = r.hp ? 1.5 : 0; r.push = 5.5; r.jig = 1; r.grab = 0; g.held = false; play.punch(); g.trauma = 0.85; g.gfx.bitePulse = 1; ripple(p, 0.8, 0.03); this.wait = 0;
    const back = w.copy(g.dir).negate().clone();
    if (r.hp > 0) {
      r.h.hole('torso', [[0.02, 0.33, 0.13, 0.135], [-0.05, 0.25, 0.12, 0.08], [0.02, 0.33, 0.0, 0.1], [0.02, 0.33, -0.1, 0.095]], r.fl); g.particles.burst(p, back.addScaledVector(g.up, 0.4), col, 0.045, 2.6, 34, 0);
      this.queue.length = 0; this.say(r.name === 'Gary' ? [['Gary', 'Ow. Wait. Why am I... strawberry?', 2.4]] : [['Terry', 'Oh no. I am lime. I hate lime.', 2.2]]);
    } else {
      play.squish(1); play.pop(); for (const [dy, s] of [[0.1, 0.07], [0.5, 0.1], [0.9, 0.09]]) g.particles.burst(p.clone().addScaledVector(g.up, dy - 0.45), A.copy(g.dir).multiplyScalar(0.9).addScaledVector(g.up, 0.7).clone(), col, s, 3.6, 46, 0);
      r.h.dispose(); this.queue.length = 0; if (r.name === 'Gary') this.say([['Terry', 'GARY?! What did you do to Gary?!', 2.4]]);
    }
  }
  dropFork() {
    const g = this.g, m = g.hands.tools.fork; this.fork = new THREE.Mesh(m.geometry, g.body.mat); this.sfork = new THREE.Object3D(); const x = clamp(g.pos.x, 14, 27) - 1.8, z = -4.2; this.world(x, z, 0.75, this.fork.position); this.fork.quaternion.setFromUnitVectors(v.set(0, 1, 0), w.copy(this.fork.position).normalize()); this.fork.scale.setScalar(1.5); this.fork.frustumCulled = false; g.gfx.scene.add(this.fork); play.pop(); g.ui.sub(null, 'Something shiny is lying on the pavement.', 3);
  }
  use() { if (this.stage !== 'fork' || this.fork.position.distanceTo(this.g.pos) > 2.2) return; const g = this.g; this.done = true; g.sitOn = false; g.setTool(0, true); play.tool(); g.ui.toast('Eat the entire Earth', 'One fork at a time.', 4); g.ui.sub(null, ''); g.tutorial(); g.save(); }
  dispose() { for (const r of this.rob) if (r.hp > 0) r.h.dispose(); this.fork?.removeFromParent(); this.g.held = false; this.g.ui.marker(null); this.g.ui.sub(null, ''); this.g.hud(true); }
}
