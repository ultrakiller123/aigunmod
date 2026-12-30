// The game itself: movement on a sphere (then in space), eating, growing, upgrades, saving and the ending.
import * as THREE from 'three';
import { R, ground, TOWNS } from './planet.js';
import { ALIVE, BITTEN, EATEN } from './objects.js';
import { settings, saveSettings, loadGame, saveGame, clearGame } from './settings.js';
import { FLAVOURS, TOOLS, UPGRADES, MAX_LEVEL, layerAt, milestone, fmt, fmtLen, fmtTime, COMPARE, skinMul, softMul, allMul, armMul, digMul, speedMul } from './data.js';
import { solidDist } from './build.js';
import { clamp, damp, lerp, smooth } from './noise.js';
import { ripple } from './gfx.js';
import { play, setSize, initAudio, volumes, tickMusic } from './audio.js';
import { UI, $, keyName } from './ui.js';
import { Intro } from './intro.js';

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
const COLORS = FLAVOURS.map((f) => new THREE.Color(f.color));
const aimDir = new THREE.Vector3();
export const KCAL = 700; // kcal per cubic metre of plain strawberry
export const BASE_R = 0.11; // scoop radius as a share of your height
/** How much taller one scoop makes you (as a factor). Bigger scoops count for more, with diminishing returns. */
export const growth = (S, vol) => 1 + 0.0062 * Math.pow(vol / (2.1 * (BASE_R * S) ** 3), 0.42);
/** Walking speed in m/s. Giants take slower strides for their size, or they would lap the planet in seconds. */
export const pace = (S) => 1.65 * S * Math.pow(S / 1.8, -0.2);
const SPACE_AT = R * 0.6;
const fresh = () => ({ cal: 0, S: 1.8, points: 0, earned: 0, up: Object.fromEntries(UPGRADES.map((u) => [u.id, 0])), tool: -1, best: -1, time: 0, scoops: 0, objects: 0, flavours: {}, golden: 0 });

export class Game {
  constructor(gfx, planet, objects, hands, body, input, particles) {
    Object.assign(this, { gfx, planet, objects, hands, body, input, particles });
    this.state = 'title'; this.p = fresh();
    this.pos = new THREE.Vector3(0, R + 7, 0); this.fwd = new THREE.Vector3(0, 0, 1); this.up = new THREE.Vector3(0, 1, 0); this.vel = new THREE.Vector3(); this.vy = 0; this.pitch = 0; this.dir = new THREE.Vector3();
    this.S = 1.8; this.sit = 0; this.sitOn = false; this.runOn = false; this.grounded = true; this.eat = null; this.punchT = null; this.holdT = 0; this.trauma = 0; this.stepD = 0; this.space = 0; this.inSpace = false; this.third = false; this.speed = 0; this.eyeH = 0.92; this.near = []; this.titleT = 0; this.saveT = 0; this.kick = 0; this.bobT = 0; this.lx = this.ly = 0;
    this.ui = new UI(this); this.intro = null;
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.018, 6, 48), new THREE.MeshBasicMaterial({ color: '#ffe680', transparent: true, opacity: 0.75, depthWrite: false })); this.ring.renderOrder = 9; this.ring.visible = false; gfx.scene.add(this.ring); gfx.hideInRefl = [this.ring, particles.motes];
    this.bindInput();
  }
  get nextMilestone() { return milestone(this.p.earned); }
  get tool() { return TOOLS[this.p.tool]; }

  // ---- Flow --------------------------------------------------------------------------------------------------
  toTitle() {
    this.state = 'title'; this.input.active = false; this.input.unlock(); this.ui.closeAll(); $('title').hidden = false; $('hud').hidden = true; $('touch').classList.remove('on');
    const s = loadGame(); $('b-continue').hidden = !s; $('b-continue').textContent = s ? `Continue (${fmtLen(s.p.S)} tall)` : 'Continue'; $('b-play').textContent = s ? 'New game' : 'Play'; $('b-play').className = s ? '' : 'big';
    this.hands.root.visible = false; this.ring.visible = false; this.space = 1; this.third = false;
    // Take a few planet-sized bites out of the poster shot.
    this.resetWorld(); const a = [[0.62, 0.5, 0.85, 880], [0.95, 0.75, 0.2, 520], [0.1, 0.05, 1.1, 460], [0.95, 0.05, 0.75, 330]].flatMap(([x, y, z, r]) => { const l = Math.hypot(x, y, z), d = R + r * 0.12; return [(x / l) * d, (y / l) * d, (z / l) * d, r]; });
    this.planet.load(a); this.hiddenObjs = this.objects.list.filter((o) => { for (let i = 0; i < a.length; i += 4) if (Math.hypot(o.pos.x - a[i], o.pos.y - a[i + 1], o.pos.z - a[i + 2]) < a[i + 3] * 1.02) return true; return false; });
    for (const o of this.hiddenObjs) o.state = EATEN; this.dirtyWorld = true;
  }
  resetWorld() {
    if (!this.dirtyWorld) return;
    this.planet.clear(); for (const o of this.hiddenObjs || []) o.state = ALIVE; this.hiddenObjs = null;
    if (this.objectsTouched) { this.objects.reset(); this.objectsTouched = false; }
    this.dirtyWorld = false;
  }
  start(cont) {
    initAudio(); const s = cont ? loadGame() : null;
    this.resetWorld(); this.p = fresh(); this.dirtyWorld = this.objectsTouched = true; this.intro?.dispose(); this.intro = null; this.state = 'play'; this.inSpace = false; this.space = 0; this.sitOn = this.runOn = false; this.eat = null; this.punchT = null; this.vel.set(0, 0, 0); this.vy = 0; this.ending = null; this.input.release(); this.body.root.visible = false;
    if (s) {
      Object.assign(this.p, s.p); this.planet.load(s.bites); this.objects.load(s.objects, this.planet); this.pos.fromArray(s.pos); this.fwd.fromArray(s.fwd); this.pitch = s.pitch; this.S = this.p.S; this.inSpace = !!s.space; this.space = this.inSpace ? 1 : 0; this.setTool(this.p.tool, true); this.up.fromArray(s.up ?? this.pos.clone().normalize().toArray()); this.ui.goal(''); this.gfx.frameQ.setFromUnitVectors(v1.set(0, 1, 0), v2.copy(this.pos).normalize());
    } else {
      clearGame(); this.S = 1.8; this.pitch = 0; this.setTool(-1, true); this.spawn(30, -19.5, 0, 1); this.gfx.frameQ.identity(); const skip = $('skip').checked; if (skip) { this.spawn(25.5, 1, 0.15, -1); this.setTool(0); this.tutorial(); } else this.intro = new Intro(this);
    }
    setSize(this.S); this.ui.closeAll(); $('title').hidden = true; $('hud').hidden = false; $('hud').classList.remove('last'); $('touch').classList.add('on'); this.hands.root.visible = true; this.gfx.shadowDirty = 3; this.fadeIn = 1;
    this.warm?.(); this.resume(); this.hud(true);
  }
  spawn(x, z, fx, fz) { v1.set(x / R, Math.sqrt(1 - (x * x + z * z) / (R * R)), z / R); this.pos.copy(v1).multiplyScalar(this.planet.surface(v1.x, v1.y, v1.z)); this.up.copy(v1); this.fwd.set(fx, 0, fz).addScaledVector(v1, -v1.dot(v2.set(fx, 0, fz))).normalize(); }
  tutorial() { this.ui.goal(this.input.touch ? 'Hold Eat for a big scoop, tap it for a quick one' : 'Click to scoop. Hold to dig a big one.'); this.tut = 8; }
  resume() { if (this.state === 'title') { $('title').hidden = false; return; } if (this.state === 'end') return; this.state = 'play'; this.ui.closeAll(); this.input.active = true; this.input.lock(); this.ui.show('click', false); this.canvasFocus(); setTimeout(() => { if (this.state === 'play' && !this.input.locked && !this.input.drag && !this.input.touch && !this.ending) this.ui.show('click', true); }, 700); }
  canvasFocus() { this.input.canvas.focus({ preventScroll: true }); }
  pause() { if (this.state !== 'play' || this.ending) return; this.state = 'pause'; this.input.active = false; this.input.release(); this.input.unlock(); $('p-stats').textContent = `${fmt(this.p.cal)} kcal in ${fmtTime(this.p.time)}, ${this.p.scoops} scoops, ${this.p.objects} things swallowed whole.`; this.ui.closeAll(); this.ui.open('pause'); this.save(); }
  toggleUpgrades() { if (this.ui.openScreen === 'upgrades') { this.ui.back(); return; } if (this.state !== 'play' || this.ending || this.intro) return; this.state = 'pause'; this.input.active = false; this.input.release(); this.input.unlock(); this.ui.openUpgrades(); }
  quit() { this.save(); this.fadeIn = 1; this.toTitle(); }
  wipe() { clearGame(); if (this.state === 'title') { this.ui.stack = []; this.toTitle(); $('title').hidden = true; this.ui.stack = ['title']; $('settings').hidden = false; } }
  again() { clearGame(); this.ending = null; this.fadeIn = 1; this.state = 'play'; $('skip').checked = true; this.start(false); }
  stay() { this.ui.closeAll(); $('hud').classList.remove('last'); this.state = 'play'; this.ending = null; this.afterlife = true; this.input.active = true; this.input.lock(); }
  save() {
    if (this.intro || this.ending || this.state === 'title' || this.afterlife || this.p.tool < 0) return;
    const f = (a) => a.map((x) => +x.toFixed(3));
    saveGame({ p: this.p, pos: f(this.pos.toArray()), fwd: f(this.fwd.toArray()), up: f(this.up.toArray()), pitch: this.pitch, space: this.inSpace, bites: f(this.planet.bites.flatMap((b) => [b.x, b.y, b.z, b.r])), objects: this.objects.save() });
  }
  settingChanged(id, live) {
    volumes(); if (['tex'].includes(id)) return;
    this.planet.lod = this.objects.lod = settings.lod; this.objects.occlusion = settings.occlusion; if (!settings.occlusion) for (const c of this.objects.cellList) c.hid = 0;
    if (live && !['sun', 'alive'].includes(id)) return;
    if (id === 'sun') { this.gfx.setSun(settings.sun); this.gfx.shadowDirty = 3; } else if (['all', 'res', 'msaa', 'shadows', 'volumetric', 'planar', 'ao', 'alive'].includes(id)) this.gfx.apply();
  }

  bindInput() {
    const I = this.input, on = I.on;
    on.escape = () => { if (this.ui.openScreen && this.ui.openScreen !== 'title' && this.ui.openScreen !== 'ending') this.ui.back(); else if (this.state === 'play' && (I.drag || I.touch || !I.locked)) this.pause(); };
    on.unlock = () => { if (this.state === 'play' && !this.ending) this.pause(); };
    on.fullscreen = () => this.ui.fullscreen(); on.upgrades = () => this.toggleUpgrades(); on.dragMode = () => { this.ui.show('click', false); this.ui.toast('', 'Mouse capture is blocked here: drag to look around'); };
    on.camera = () => { if (this.live && !this.intro) { this.third = !this.third; } };
    on.digit = (n) => { if (this.ui.openScreen === 'upgrades') this.buy(UPGRADES[n - 1].id); };
    on.jump = () => { if (this.live) this.wantJump = 0.15; };
    on.run = () => { if (settings.toggleRun) this.runOn = !this.runOn; };
    on.sit = () => { if (this.live && settings.toggleSit && !this.inSpace) this.sitOn = !this.sitOn; };
    on.use = () => { if (this.live) this.intro?.use(); };
    on.nextTool = () => this.live && this.cycle(1); on.wheel = (d) => this.live && this.cycle(-d);
    on.fire = () => { if (!this.live) return; initAudio(); if (this.p.tool < 0) { this.punch(); return; } if (I.fast) return; this.holding = true; this.holdT = 0; };
    on.fireUp = () => { if (this.holding) { this.holding = false; if (this.live && this.p.tool >= 0 && !this.dug) { if (this.eat) this.queued = true; else this.scoop(false); } this.holdT = 0; this.dug = false; } };
  }
  get live() { return this.state === 'play' && !this.ending; }
  cycle(d) { if (this.p.tool < 0 || this.p.best < 1) return; this.setTool((this.p.tool + d + this.p.best + 1) % (this.p.best + 1)); this.ui.toast('', this.tool.name, 1); }
  setTool(i, quiet) { this.p.tool = i; this.p.best = Math.max(this.p.best, i); this.hands.setTool(i < 0 ? null : TOOLS[i].id); this.body.setTool?.(i < 0 ? null : this.hands.tools[TOOLS[i].id], TOOLS[i]?.id); if (!quiet) play.click(); }
  buy(id) { const p = this.p; if (p.points < 1 || p.up[id] >= MAX_LEVEL) return; p.points--; p.up[id]++; play.level(); this.ui.drawUpgrades(); this.hud(true); }

  // ---- Eating ------------------------------------------------------------------------------------------------
  scoopRadius(inside, dig) { const u = this.p.up; return BASE_R * Math.min(this.S, 1000) * this.tool.size * allMul(u.strength) * (inside ? softMul(u.softness) : skinMul(u.strength)) * (dig ? digMul(u.dig) : 1) * lerp(1, 0.5, this.inSpace ? 1 : smooth(120, 900, this.S)); } // planet-sized scoops shrink a little, so the last stretch is a meal and not a gulp
  scoop(dig) { if (this.eat) return; this.eat = { p: 0, dig, dur: (dig ? 1.6 : 1.4) / (this.tool.rate * armMul(this.p.up.arms)), got: false, color: COLORS[0], hit: false, kcal: 0 }; play.swing(); }
  /** What is in front of the crosshair, within reach. */
  target() {
    const h = this.aimAt(this.dir); if (h || this.pitch > (this.inSpace ? 2 : 0.25)) return h;
    // Aim help: if the crosshair is a little too high, scoop what is in front of your feet instead of thin air.
    const down = v4.copy(this.up).negate(); if (this.inSpace) { down.copy(this.pos).normalize().negate(); if (down.dot(this.dir) < 0.2 && this.planet.left > 0.3) return null; }
    for (const k of [0.3, 0.6, 1]) { const t = this.aimAt(aimDir.copy(this.dir).addScaledVector(down, k).normalize()); if (t) return t; }
    return null;
  }
  aimAt(d) {
    const S = this.S, o = this.eyePos, reach = (this.inSpace ? 3.2 : 2.3) * S;
    const a = this.objects.ray(o, d, reach), t = this.planet.left > 0.0005 ? this.planet.ray(o, d, a ? a.t : reach, S * 0.04) : -1;
    if (t > 0) return this.terrainHit(v1.copy(o).addScaledVector(d, t).clone());
    if (a) { const p = o.clone().addScaledVector(d, a.t), l = this.objects.toLocal(a.o, p, new THREE.Vector3()), inside = a.o.state === BITTEN && solidDist(a.o.t.solids, l.x, l.y, l.z) < -0.015 * S / a.o.scale; return { p, o: a.o, inside, f: FLAVOURS[a.o.flavour], name: a.o.t.name, t: a.t }; }
    if (this.inSpace && this.planet.left < 0.5) { // help with the last scraps
      const { sd, sh } = this.planet; const all = this.planet.left < 0.3; let best = all ? -9 : 0.8, k = -1; for (let i = 0; i < sh.length; i += 3) { if (sh[i] < 1) continue; v1.set(sd[i * 3], sd[i * 3 + 1], sd[i * 3 + 2]).multiplyScalar(sh[i]).sub(o); const l = v1.length(); if (l > reach * 1.3) continue; const c = v1.dot(d) / l - (l / reach) * 0.03; if (c > best) { best = c; k = i; } }
      if (k >= 0) return this.terrainHit(new THREE.Vector3(sd[k * 3], sd[k * 3 + 1], sd[k * 3 + 2]).multiplyScalar(sh[k]));
    }
    return null;
  }
  terrainHit(p) {
    const l = p.length() || 1, g = ground(p.x / l, p.y / l, p.z / l), depth = R + g.h - l, b = g.h < 0.1 ? 'sea' : g.mask > 0.5 ? 'town' : g.h < 5 ? 'sand' : g.h > 135 ? 'snow' : g.h > 80 ? 'rock' : 'grass', L = layerAt(Math.max(0, depth), b);
    return { p, o: null, inside: depth > 0.012 * this.S, f: L.f, name: depth > 0.012 * this.S ? L.label : { sea: 'Sea', sand: 'Beach', grass: 'Grass', town: 'Street', rock: 'Mountain', snow: 'Snow' }[b], depth };
  }
  bite() {
    const e = this.eat, h = this.target(); e.hit = true; if (!h) return;
    const S = this.S, r = this.scoopRadius(h.inside, e.dig), O = this.objects, up = v2.copy(h.p).normalize().clone();
    let vol = 0, kcal = 0, whole = 0; const c = h.p.clone();
    const take = (v, f) => { vol += v; kcal += v * KCAL * f.kcal; this.p.flavours[f.id] = (this.p.flavours[f.id] || 0) + v; if (f.kcal === 6) this.p.golden++; };
    if (h.o) { c.addScaledVector(this.dir, r * 0.1); const q = O.bite(h.o, c, r); take(q.vol, h.f); if (q.done) { whole++; this.crumble(h.o); } } else c.addScaledVector(up, r * (this.inSpace ? 0.12 : 0.24)).addScaledVector(this.dir, r * 0.06);
    // A scoop takes everything it touches.
    const extra = []; O.near(c, r, (o) => { if (o !== h.o) extra.push([o, o.mid.distanceTo(c)]); });
    extra.sort((a, b) => a[1] - b[1]); let part = 0;
    for (const [o, d] of extra) {
      if (d < r * 0.95 || o.radius < r * 0.3) { take(o.t.volume * o.scale ** 3 * (1 - o.eaten), FLAVOURS[o.flavour]); O.remove(o); whole++; }
      else if (part < 5 && o.radius > r * 0.3) { const l = O.toLocal(o, c, v1); if (O.dist(o, l) * o.scale < r * 0.7) { part++; const q = O.bite(o, c, r); take(q.vol, FLAVOURS[o.flavour]); if (q.done) whole++; } }
    }
    const surf = this.planet.surface(up.x, up.y, up.z);
    if (!h.o || c.length() - r < surf - r * 0.35) { const vv = this.planet.bite(c.x, c.y, c.z, r); const f = h.o ? this.terrainHit(v3.copy(up).multiplyScalar(surf - r * 0.4).clone()).f : h.f; take(vv, f); O.settle(c, r, this.planet); }
    this.p.objects += whole; this.p.scoops++;
    e.got = true; e.color = COLORS[h.f.id]; e.kcal = kcal; e.vol = vol; e.label = whole > 3 ? `${whole} things in one scoop` : h.f.name;
    play.squish(e.dig ? 1 : 0.2); ripple(c, r * 1.6, r * (e.dig ? 0.16 : 0.09)); this.trauma = Math.min(1, this.trauma + (e.dig ? 0.4 : 0.2)); this.gfx.bitePulse = e.dig ? 1 : 0.55;
    v3.copy(this.dir).negate().addScaledVector(up, 0.8).normalize(); this.particles.burst(h.p, v3, e.color, r * 0.2, S * 2.1, e.dig ? 34 : 18, 0.55);
    if (this.planet.left < 0.02) this.finale(e.color);
  }
  crumble(o) { this.particles.burst(o.mid, o.up, COLORS[o.flavour], Math.min(o.radius * 0.22, this.S * 0.12), this.S * 2, 26, 0.7); play.pop(); }
  gulp() {
    const e = this.eat, p = this.p; if (!e.got || e.done) return; e.done = true;
    p.cal += e.kcal; const cap = R * 2.6; p.S = Math.min(cap, p.S * Math.min(1.0125, growth(p.S, e.vol)));
    // In space you grow with the share of the planet inside you, so you always end up bigger than it was.
    if (this.inSpace) p.S = Math.max(p.S, Math.min(p.S * 1.1, SPACE_AT + (R * 2.15 - SPACE_AT) * Math.pow(1 - this.planet.left, 0.75))); play.gulp(); setSize(p.S);
    this.ui.pop(e.kcal, e.label, '#' + e.color.clone().lerp(WHITE, 0.45).getHexString());
    while (p.cal >= milestone(p.earned)) { p.earned++; p.points++; play.level(); }
    if (p.best + 1 < TOOLS.length && p.cal >= TOOLS[p.best + 1].at) { this.setTool(p.best + 1, true); play.tool(); this.ui.toast(this.tool.name, 'New tableware. Your scoops just got bigger.'); }
    const cmp = COMPARE.findIndex(([s]) => p.S < s); if (this.cmp !== undefined && cmp > this.cmp && cmp > 1) this.ui.toast('', COMPARE[cmp][1], 2.2); this.cmp = cmp;
    this.hud(true);
  }

  // ---- Punching (opening scene) --------------------------------------------------------------------------------
  punch() { if (this.punchT != null && this.punchT < 0.55) return; this.punchT = 0; this.punchHit = false; this.hands.punchSide *= -1; play.swing(); }

  // ---- Frame ---------------------------------------------------------------------------------------------------
  update(dt) {
    this.input.poll(dt); const S = (this.S = this.state === 'title' ? 1.8 : damp(this.S, this.p.S, 5, dt)); tickMusic(this.space > 0.5);
    if (this.fadeIn > 0) { this.fadeIn = Math.max(0, this.fadeIn - dt * 1.4); this.gfx.fade = this.fadeIn; }
    if (this.state === 'title') return this.titleView(dt);
    const live = this.live; if (live) { this.p.time += dt; this.saveT += dt; if (this.saveT > 15) { this.saveT = 0; this.save(); } }
    this.lookUpdate(live, dt);
    if (this.ending) return this.endView(dt);
    if (live) { this.inSpace ? this.moveSpace(dt) : this.moveGround(dt); this.actions(dt); }
    this.objects.update(dt, S);
    return this.view(dt);
  }
  lookUpdate(live, dt) {
    const I = this.input; let { dx, dy } = I; I.dx = I.dy = 0; if (!live) dx = dy = 0;
    if (settings.smoothLook > 0) { const k = 1 - Math.exp(-dt * lerp(60, 7, settings.smoothLook)); this.lx += dx; this.ly += dy; dx = this.lx * k; dy = this.ly * k; this.lx -= dx; this.ly -= dy; }
    this.dx = dx; this.dy = dy; const k = 0.0021 * (settings.fov / 80);
    if (!this.inSpace) this.up.copy(this.pos).normalize();
    this.fwd.addScaledVector(this.up, -this.fwd.dot(this.up)).normalize().applyAxisAngle(this.up, -dx * k); this.pitch = clamp(this.pitch - dy * k, -1.53, 1.53);
    this.dir.copy(this.fwd).multiplyScalar(Math.cos(this.pitch)).addScaledVector(this.up, Math.sin(this.pitch));
  }

  moveGround(dt) {
    const S = this.S, I = this.input, m = I.move(), up = this.up, right = v1.crossVectors(this.fwd, up);
    const run = settings.toggleRun ? this.runOn : I.key('run') || I.pad.run || (I.touch && Math.hypot(m.x, m.y) > 0.92); if (!settings.toggleSit) this.sitOn = I.key('sit');
    if (this.sitOn && (m.x || m.y) && settings.toggleSit && this.sit > 0.7) this.sitOn = false;
    this.sit = damp(this.sit, this.sitOn ? 1 : 0, 7, dt);
    const walk = pace(S), sp = walk * speedMul(this.p.up.speed) * (run ? 1.6 : 1) * (1 - this.sit * 0.8) * (this.held ? 0.12 : 1);
    const wish = v2.copy(this.fwd).multiplyScalar(m.y).addScaledVector(right, m.x).multiplyScalar(sp);
    this.vel.addScaledVector(up, -this.vel.dot(up)).lerp(wish, 1 - Math.exp(-dt * (this.grounded ? 9 : 2.5))); this.speed = damp(this.speed, this.vel.length() / S, 12, dt);
    this.wantJump = Math.max(0, (this.wantJump || 0) - dt); if (I.pad.touchUp) this.wantJump = 0.1;
    if (this.wantJump && this.grounded && !this.held) { this.vy = 3.3 * S * Math.sqrt(speedMul(this.p.up.speed * 0.6)); this.grounded = false; this.wantJump = 0; this.sitOn = false; }
    this.near.length = 0; this.objects.near(this.pos, S * 1.6, (o) => { if (o.height > S * 0.42) this.near.push(o); });
    const n = Math.min(5, Math.max(1, Math.ceil((this.vel.length() + Math.abs(this.vy)) * dt / (S * 0.12)))), h = dt / n;
    for (let i = 0; i < n; i++) {
      this.vy -= 8.5 * S * h; const old = this.pos.length();
      v3.copy(this.pos).normalize(); const before = this.planet.surface(v3.x, v3.y, v3.z);
      v4.copy(this.pos).addScaledVector(this.vel, h).normalize(); const ahead = this.planet.surface(v4.x, v4.y, v4.z), rise = (ahead - Math.max(old, before)) / (S * 0.02 + this.vel.length() * h);
      this.pos.addScaledVector(this.vel, h * (rise > 2.4 ? 0.4 : 1)).setLength(old + this.vy * h);
      v3.copy(this.pos).normalize(); const floor = this.planet.surface(v3.x, v3.y, v3.z); let len = this.pos.length();
      if (len <= floor + 1e-4) { const drop = -this.vy; len = Math.min(floor, Math.max(len, old) + 6 * S * h); if (drop > S * 3.6 && !this.grounded) this.land(drop / S); this.vy = 0; this.grounded = true; this.pos.setLength(len); }
      else if (this.grounded && this.vy < 0 && len - floor < S * 0.12) { this.pos.setLength(floor); this.vy = 0; } else this.grounded = false;
      if (this.near.length) for (const [y, r] of [[0.3, 0.17], [0.78, 0.15]]) {
        const c = v4.copy(this.pos).addScaledVector(v3, y * S), a = c.clone();
        if (this.objects.collide(c, r * S, S * 0.42, this.near)) { a.sub(c).negate(); const u = a.dot(v3); if (u > 0 && this.vy <= 0 && u > a.length() * 0.5) { this.vy = 0; this.grounded = true; } this.pos.add(a); }
      }
    }
    if (this.grounded && this.speed > 0.4) { this.stepD += this.speed * dt; if (this.stepD > (run ? 1.15 : 0.8)) { this.stepD = 0; play.step(run); if (S > 12) { ripple(this.pos, S * 0.5, S * 0.012); this.trauma = Math.min(1, this.trauma + 0.05); } } }
    // Too big for the ground, or so deep in your own hole that there is no planet left to stand on.
    if (S > SPACE_AT || this.planet.maxR < S * 1.2 || this.pos.length() < Math.max(R * 0.45, S * 1.1)) this.liftOff();
  }
  land(f) { play.boom(); ripple(this.pos, this.S * 0.6, this.S * 0.03 * Math.min(2, f / 3)); this.trauma = Math.min(1, this.trauma + 0.1 * f); this.particles.burst(this.pos, this.up, COLORS[4], this.S * 0.02, this.S, 8, 0); }
  liftOff() { this.inSpace = true; this.sitOn = false; this.sit = 0; this.pos.addScaledVector(this.up, this.S * 0.92); this.vel.copy(this.up).multiplyScalar(this.S * 0.5); this.lift = 3; play.tool(); this.ui.toast('You outgrew gravity', `Fly with ${['forward', 'left', 'back', 'right'].map((k) => keyName(settings.keys[k])).join('')}, ${keyName(settings.keys.jump)} up, ${keyName(settings.keys.sit)} down. Finish the planet.`, 6); }
  moveSpace(dt) {
    const S = this.S, I = this.input, m = I.move(), right = v1.crossVectors(this.fwd, this.up);
    const lift = (I.key('jump') || I.pad.up || I.pad.touchUp ? 1 : 0) - (I.key('sit') ? 1 : 0), sp = 420 * speedMul(this.p.up.speed) * (I.key('run') || I.pad.run ? 1.6 : 1);
    const wish = v2.copy(this.dir).multiplyScalar(m.y).addScaledVector(right, m.x).addScaledVector(this.up, lift).multiplyScalar(sp); this.vel.lerp(wish, 1 - Math.exp(-dt * 3.2)); this.speed = 0;
    if (this.lift > 0) { this.lift -= dt; this.pitch = damp(this.pitch, -0.9, 1.2, dt); this.vel.addScaledVector(v3.copy(this.pos).normalize(), S * 0.5 * dt); }
    this.pos.addScaledVector(this.vel, dt); const d = this.pos.length() || 1; v3.copy(this.pos).divideScalar(d); const min = this.planet.surface(v3.x, v3.y, v3.z) + S * 0.22, max = this.planet.maxR + S * 2.1;
    if (d < min) this.pos.setLength(damp(d, min, 9, dt)); else if (d > max) this.pos.setLength(damp(d, max, 4, dt));
  }

  actions(dt) {
    const I = this.input, p = this.p; this.eyePos ??= new THREE.Vector3();
    if (this.punchT != null) { this.punchT += dt * 2.1; if (this.punchT > 0.33 && !this.punchHit) { this.punchHit = true; this.intro?.punched(); } if (this.punchT >= 1) this.punchT = null; }
    this.intro?.update(dt); if (this.intro?.done) { this.intro.dispose(); this.intro = null; }
    if (p.tool < 0) return;
    if (this.eat) {
      const e = this.eat; e.p += dt / e.dur; if (!e.hit && e.p >= 0.32) this.bite(); if (e.p >= 0.78) this.gulp(); if (this.ending) return; if (e.p >= 1) { this.eat = null; if (this.queued) { this.queued = false; this.scoop(false); } }
    }
    let dig = 0;
    if (!this.eat) { if (I.fast) this.scoop(false); else if (this.holding) { this.holdT += dt; if (settings.hold === 'auto' && this.holdT > 0.16) { this.scoop(false); this.dug = true; } else { dig = clamp((this.holdT - 0.16) / (1.7 / Math.sqrt(this.tool.rate * armMul(p.up.arms)))); if (dig >= 1) { this.scoop(true); this.holdT = 0; this.dug = true; } } } }
    this.dig = dig; if (dig > 0) this.trauma = Math.max(this.trauma, dig * 0.16);
    if (this.tut > 0 && p.scoops > 2) { this.tut -= dt; if (this.tut <= 0) this.ui.goal(''); }
  }

  view(dt) {
    const S = this.S, up = this.up, gfx = this.gfx; this.space = damp(this.space, this.inSpace ? 1 : smooth(R * 0.12, R * 0.75, S) * 0.75, 1.6, dt);
    const speed = this.grounded ? Math.min(1.6, this.speed / 2.4) : 0; this.rush = damp(this.rush || 0, this.grounded && !this.inSpace && this.vel.length() > pace(S) * 1.35 ? 2.5 : 0, 5, dt); this.bobT += dt * (4 + speed * 5.5) * (speed > 0.05 ? 1 : 0);
    const eye = this.eyePos.copy(this.pos); if (!this.inSpace) eye.addScaledVector(up, S * (0.92 - this.sit * 0.5 + Math.sin(this.bobT * 2) * 0.013 * speed * settings.bob));
    this.trauma = Math.max(0, this.trauma - dt * 1.7); const q = this.trauma ** 2 * settings.shake, t = performance.now() * 0.03, right = v1.crossVectors(this.fwd, up);
    const look = v2.copy(this.dir).addScaledVector(right, Math.sin(t * 1.3) * q * 0.035).addScaledVector(up, Math.sin(t * 1.7 + 2) * q * 0.035).normalize();
    const cam = v3.copy(eye), bodyShown = this.third && !this.intro;
    if (bodyShown) { let L = 2.9 * S; cam.addScaledVector(up, S * 0.25).addScaledVector(right, S * 0.35); const back = v4.copy(look).negate(); const h = this.planet.ray(cam, back, L, S * 0.1); if (h >= 0) L = Math.max(S * 0.5, h - S * 0.12); const o = this.objects.ray(cam, back, L); if (o) L = Math.max(S * 0.5, o.t - S * 0.1); cam.addScaledVector(back, L); }
    // Body: your shadow in first person, all of you in third person.
    const feet = v4.copy(this.pos); if (this.inSpace) feet.addScaledVector(up, -S * 0.92);
    this.body.place(feet, up, this.fwd, S); this.body.shadowOnly = !bodyShown; this.body.animate(dt, this.inSpace ? 0.6 : this.speed * 2.6, { sit: this.sit, look: -this.pitch * 0.6, turn: 0, eat: this.eat ? this.eat.p : 0 }); this.body.sync(bodyShown, true);
    // Aim preview.
    if (this.live && this.p.tool >= 0) {
      const h = this.target(); this.ui.aim(h ? h.name : '', h ? h.f : {}); const show = h && settings.ring && !bodyShown; this.ring.visible = !!show;
      if (show) { const r = this.scoopRadius(h.inside, this.dig > 0) * lerp(1, 1.04, Math.sin(t * 0.2)); this.ring.position.copy(h.p).addScaledVector(this.dir, -r * 0.12); this.ring.scale.setScalar(r); this.ring.lookAt(cam); }
    } else { this.ring.visible = false; if (!this.intro) this.ui.aim('', {}); }
    this.ui.dig(this.dig || 0); this.hands.root.visible = !bodyShown && this.state !== 'end';
    this.hands.update(dt, S, { speed, bob: settings.bob, dx: this.dx, dy: this.dy, eat: this.eat, dig: this.dig || 0, punch: this.punchT });
    this.hud();
    const u = v1.copy(this.pos).normalize(), g = ground(u.x, u.y, u.z), planeH = R + g.h - (g.mask > 0.98 ? (Math.min(Math.abs((((g.tx / 60 + 1000.5) % 1) - 0.5) * 60), Math.abs((((g.tz / 60 + 1000.5) % 1) - 0.5) * 60)) > 5.1 ? 0.13 : 0) : 0);
    this.particles.update(dt, S, v4.copy(eye).addScaledVector(up, -S * 0.12).addScaledVector(this.dir, S * 0.08), cam, gfx.h);
    return { pos: cam.clone(), fwd: look.clone(), up, planetUp: u.clone(), S, focus: this.pos, space: this.space, planeH, fov: settings.fov + (this.dig || 0) * -4 + this.rush };
  }
  titleView(dt) {
    this.titleT += dt; const a = 0.72 + Math.sin(this.titleT * 0.05) * 0.16, wide = innerWidth > innerHeight; this.body.sync(false, false); this.particles.update(dt, 400, v1.set(0, 0, 0), v2.set(0, 1, 0), 0);
    const pos = new THREE.Vector3(Math.sin(a), 0.42 + Math.sin(this.titleT * 0.07) * 0.05, Math.cos(a)).normalize().multiplyScalar(R * (wide ? 2.75 : 3.6)), up = new THREE.Vector3(0.12, 1, 0).normalize(), f = pos.clone().negate().normalize(), r = new THREE.Vector3().crossVectors(f, up).normalize();
    const look = f.clone().addScaledVector(r, wide ? -0.24 : 0).addScaledVector(up, wide ? 0 : -0.1).normalize(); this.S = 420;
    return { pos, fwd: look, up, planetUp: new THREE.Vector3(0.3, 0.55, 0.75).normalize(), S: 420, detail: 3, focus: v3.set(0, 0, 0), space: 1, planeH: -1e6, fov: 46, near: 60 };
  }

  // ---- The last bite ---------------------------------------------------------------------------------------------
  finale(color) {
    this.eat.kcal *= 1.05; this.gulp(); this.eat = null; this.setTool(TOOLS.length - 1, true); this.ending = { t: 0, color, up: this.up.clone(), f: (() => { const s = this.gfx.sun(); s.addScaledVector(this.up, -s.dot(this.up)); return s.lengthSq() > 0.02 ? s.normalize() : this.fwd.clone(); })() }; this.input.active = false; this.input.release(); this.ui.goal(''); this.ui.aim('', {}); this.ring.visible = false; $('hud').classList.add('last'); this.ui.toast('The last bite', '', 3);
    this.planet.bite(0, 0.01, 0, R * 2); for (const o of this.objects.list) if (o.state !== EATEN) this.objects.remove(o); clearGame();
  }
  endView(dt) {
    const e = this.ending, S = this.S, up = e.up; e.t += dt; const t = e.t, B = this.body, f = v1.copy(e.f).addScaledVector(up, -e.f.dot(up)).normalize().clone(); this.pos.set(0, 0, 0); this.space = 1;
    B.place(v2.copy(up).multiplyScalar(-S * 0.5), up, f, S); B.shadowOnly = false; 
    B.animate(dt, 0.3, { look: -0.1 + (t > 4 && t < 5.6 ? -0.35 : 0), turn: 0 }); const m3 = smooth(1.2, 2.6, t), dn = smooth(3.6, 4.2, t), mix3 = (a, b, c) => a.map((v, i) => lerp(lerp(v, b[i], m3), c[i], dn)); B.feed(mix3([-0.42, 0.42, 0.3], [-0.37, 0.53, 0.48], [-0.34, 0.1, 0.22]), mix3([-0.3, 1.0, 0.5], [0, 0.675, 0.1], [-0.3, 0.3, 0.8]), B.held); B.blob(t < 3 ? 1 : 0, e.color); B.sync(true, true); this.hands.root.visible = false;
    if (!e.a && t > 3) { e.a = 1; play.gulp(); this.particles.burst(v3.copy(up).multiplyScalar(S * 0.42).addScaledVector(f, S * 0.1), f, e.color, S * 0.015, S * 0.4, 40, 0); } if (!e.b && t > 4.2) { e.b = 1; play.burp(); this.trauma = 1; }
    if (!e.c && t > 6) { e.c = 1; this.state = 'end'; this.input.unlock(); this.showEnd(); }
    this.trauma = Math.max(0, this.trauma - dt); const a = 0.55 + t * 0.045, r = v3.crossVectors(up, f), pos = f.clone().multiplyScalar(Math.cos(a)).addScaledVector(r, Math.sin(a)).multiplyScalar(S * lerp(1.25, 1.9, smooth(0, 7, t))).addScaledVector(up, S * 0.2);
    const look = pos.clone().negate().addScaledVector(up, S * 0.18).normalize(), side = new THREE.Vector3().crossVectors(look, up); look.addScaledVector(side, 0.16 * smooth(5, 7, t) * (innerWidth > innerHeight ? 1 : 0)).addScaledVector(up, Math.sin(t * 40) * 0.01 * this.trauma).normalize();
    this.particles.update(dt, S, v4.set(0, 0, 0), pos, this.gfx.h);
    return { pos, fwd: look, up, planetUp: up, S, focus: v4.set(0, 0, 0), space: 1, planeH: -1e6, fov: 55, near: S * 0.05 };
  }
  showEnd() {
    const p = this.p, fav = Object.entries(p.flavours).sort((a, b) => b[1] - a[1])[0]; this.ui.closeAll(); $('ending').hidden = false; $('e-line').textContent = `All of it. You are ${fmtLen(p.S)} tall, the planet was ${fmtLen(R * 2)} wide, and there is nowhere left to stand.`;
    $('e-stats').innerHTML = [['Calories', fmt(p.cal) + ' kcal'], ['Time', fmtTime(p.time)], ['Scoops', p.scoops], ['Swallowed whole', p.objects], ['Mostly', fav ? FLAVOURS[fav[0]].name : 'Jelly']].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join(''); $('b-again').focus();
  }

  hud(force) {
    if (!force && (this.hudT = (this.hudT || 0) + 1) % 6) return; const p = this.p, u = this.ui;
    u.text('h-size', fmtLen(this.S) + ' tall'); u.text('h-cmp', COMPARE.find(([s]) => this.S < s)?.[1] ?? 'Bigger than the Earth'); const eaten = (1 - this.planet.left) * 100;
    u.text('h-left', `Earth eaten: ${eaten < 0.0001 ? '0' : eaten < 0.1 ? eaten.toFixed(4) : eaten.toFixed(1)}%`); u.width('h-earth', eaten / 100); u.text('h-cal', fmt(p.cal));
    const a = p.earned ? milestone(p.earned - 1) : 0, b = this.nextMilestone; u.width('h-next', clamp((p.cal - a) / (b - a))); u.text('h-ntxt', `Upgrade point at ${fmt(b)}`);
    const n = TOOLS[p.best + 1]; u.text('h-tool', p.tool < 0 ? 'Bare hands' : this.tool.name); u.text('h-ttxt', p.tool < 0 ? '' : n ? `${n.name} at ${fmt(n.at)}` : 'The biggest there is'); u.width('h-tbar', n && p.best >= 0 ? (p.cal - TOOLS[p.best].at) / (n.at - TOOLS[p.best].at) : p.best < 0 ? 0 : 1);
    u.show('points', p.points > 0 && !this.intro); u.text('h-pts', String(p.points)); u.text('h-ptxt', p.points > 1 ? 'upgrade points' : 'upgrade point'); u.show('tool', !this.intro); u.show('kcal', !this.intro);
    if (settings.showFps) u.text('fps', `${Math.round(this.gfx.fpsAvg)} fps, ${this.objects.stats.shown} objects, ${this.objects.stats.occluded} cells hidden, ${Math.round(this.gfx.scale * 100)}%`);
  }
}
const WHITE = new THREE.Color(1, 1, 1);
export { TOWNS, saveSettings };
