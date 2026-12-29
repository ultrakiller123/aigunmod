// Keyboard, mouse (pointer lock with a drag-to-look fallback), gamepad and touch, all remappable.
import { settings } from './settings.js';

export class Input {
  constructor(canvas) {
    this.canvas = canvas; this.down = new Set(); this.dx = this.dy = 0; this.locked = false; this.drag = false; this.active = false;
    this.fire = false; this.fast = false; this.on = {}; this.pad = { x: 0, y: 0, run: false, up: false, prev: [] }; this.stick = null; this.touch = matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches;
    addEventListener('keydown', (e) => {
      if (this.capture) { e.preventDefault(); const c = this.capture; this.capture = null; c(e.code); return; }
      if (e.target.matches?.('input, select')) { if (e.code !== 'Escape' && e.code !== 'Tab') return; }
      const a = this.action(e.code);
      if (e.repeat) { if (this.active || a === 'upgrades') e.preventDefault(); return; }
      this.down.add(e.code);
      if (e.code === 'Escape') this.on.escape?.();
      if (a && this.on[a]) { this.on[a](); }
      if (/^Digit[1-5]$/.test(e.code)) this.on.digit?.(+e.code[5]);
      if (this.active && (a || /^(Space|Arrow|Tab)/.test(e.code)) || a === 'upgrades') e.preventDefault();
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => { this.down.clear(); this.release(); });
    document.addEventListener('pointerlockchange', () => { const was = this.locked; this.locked = document.pointerLockElement === canvas; if (was && !this.locked) { this.release(); this.on.unlock?.(); } });
    canvas.addEventListener('mousedown', (e) => { if (!this.active) return; if (!this.locked && !this.drag) { this.lock(); return; } if (this.drag) this.dragging = true; if (e.button === 0) { this.fire = true; this.on.fire?.(); } else if (e.button === 2) { this.fast = true; this.on.fire?.(); } });
    addEventListener('mouseup', (e) => { this.dragging = false; if (e.button === 0) { this.fire = false; this.on.fireUp?.(); } else if (e.button === 2) this.fast = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => { if (!this.active) return; if (this.locked || (this.drag && this.dragging)) { if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return; this.look(e.movementX, e.movementY); } });
    canvas.addEventListener('wheel', (e) => { if (this.active) { e.preventDefault(); this.on.wheel?.(Math.sign(e.deltaY)); } }, { passive: false });
    this.initTouch();
  }
  action(code) { for (const k in settings.keys) if (settings.keys[k] === code) return k; return null; }
  key(a) { return this.down.has(settings.keys[a]); }
  look(x, y) { this.dx += x * settings.sensX * (settings.invertYaw ? -1 : 1); this.dy += y * settings.sensY * (settings.invertPitch ? -1 : 1); }
  release() { this.fire = this.fast = this.dragging = false; this.on.fireUp?.(); }
  lock() {
    if (this.touch || this.drag) return;
    let p; try { p = this.canvas.requestPointerLock({ unadjustedMovement: false }); } catch { this.failLock(); return; }
    p?.catch?.((e) => { if (e?.name === 'SecurityError' || e?.name === 'NotSupportedError') this.failLock(); });
  }
  failLock() { this.drag = true; this.on.dragMode?.(); }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }
  /** Movement on the ground plane, -1..1. */
  move() {
    let x = (this.key('right') || this.down.has('ArrowRight') ? 1 : 0) - (this.key('left') || this.down.has('ArrowLeft') ? 1 : 0) + this.pad.x, y = (this.key('forward') || this.down.has('ArrowUp') ? 1 : 0) - (this.key('back') || this.down.has('ArrowDown') ? 1 : 0) + this.pad.y;
    if (this.stick) { x += this.stick.x; y += this.stick.y; }
    if (settings.invertStrafe) x = -x; if (settings.invertForward) y = -y;
    const l = Math.hypot(x, y); return l > 1 ? { x: x / l, y: y / l } : { x, y };
  }
  poll(dt) {
    const g = [...(navigator.getGamepads?.() || [])].find((p) => p?.connected), P = this.pad;
    if (!g) { P.x = P.y = 0; P.run = P.up = false; return; }
    const z = (v) => (Math.abs(v) < 0.14 ? 0 : v); P.x = z(g.axes[0]); P.y = -z(g.axes[1]);
    if (this.active) this.look(z(g.axes[2]) * 1300 * dt, z(g.axes[3]) * 900 * dt);
    const b = g.buttons.map((q) => q.pressed), hit = (i) => b[i] && !P.prev[i]; P.run = b[10] || b[4]; P.up = b[0];
    if (this.active) { if (hit(7)) { this.fire = true; this.on.fire?.(); } if (!b[7] && P.prev[7]) { this.fire = false; this.on.fireUp?.(); } this.fast = b[6] || (this.fast && !P.prev[6]); if (hit(6)) this.on.fire?.(); if (hit(0)) this.on.jump?.(); if (hit(1)) this.on.sit?.(); if (hit(2)) this.on.use?.(); if (hit(5)) this.on.nextTool?.(); if (hit(11)) this.on.camera?.(); }
    if (hit(3)) this.on.upgrades?.(); if (hit(9)) this.on.escape?.(); P.prev = b;
  }
  initTouch() {
    const pad = document.getElementById('stick'), nub = pad.firstElementChild; let id = null, cx = 0, cy = 0, look = null;
    pad.addEventListener('pointerdown', (e) => { id = e.pointerId; pad.setPointerCapture(id); const r = pad.getBoundingClientRect(); cx = r.x + r.width / 2; cy = r.y + r.height / 2; mv(e); });
    const mv = (e) => { if (e.pointerId !== id) return; let x = (e.clientX - cx) / 50, y = (e.clientY - cy) / 50; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } this.stick = { x, y: -y }; nub.style.transform = `translate(${x * 38}px,${y * 38}px)`; };
    pad.addEventListener('pointermove', mv); const end = (e) => { if (e.pointerId === id) { id = null; this.stick = null; nub.style.transform = ''; } }; pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end);
    this.canvas.addEventListener('touchstart', (e) => { this.touch = true; document.body.classList.add('touch'); if (!look) { const t = e.changedTouches[0]; look = { id: t.identifier, x: t.clientX, y: t.clientY }; } e.preventDefault(); }, { passive: false });
    this.canvas.addEventListener('touchmove', (e) => { for (const t of e.changedTouches) if (look && t.identifier === look.id) { if (this.active) this.look((t.clientX - look.x) * 2.2, (t.clientY - look.y) * 2.2); look.x = t.clientX; look.y = t.clientY; } e.preventDefault(); }, { passive: false });
    const te = (e) => { for (const t of e.changedTouches) if (look?.id === t.identifier) look = null; }; this.canvas.addEventListener('touchend', te); this.canvas.addEventListener('touchcancel', te);
    const hold = (el, a, b) => { el = document.getElementById(el); el.addEventListener('pointerdown', (e) => { e.preventDefault(); a(); }); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(n, () => b?.()); };
    hold('t-eat', () => { this.fire = true; this.on.fire?.(); }, () => { if (this.fire) { this.fire = false; this.on.fireUp?.(); } }); hold('t-jump', () => { this.on.jump?.(); this.pad.touchUp = true; }, () => { this.pad.touchUp = false; }); hold('t-sit', () => this.on.sit?.()); hold('t-use', () => this.on.use?.());
    if (this.touch) document.body.classList.add('touch');
  }
}
