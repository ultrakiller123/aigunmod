// Menus, HUD and settings screens.
import { settings, saveSettings, applyPreset, resetSettings, KEY_LABELS, DEFAULT_KEYS } from './settings.js';
import { UPGRADES, MAX_LEVEL, TOOLS, fmt } from './data.js';
import { play, initAudio } from './audio.js';

export const $ = (id) => document.getElementById(id);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
export const keyName = (c) => ({ Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'Right Shift', ControlLeft: 'Ctrl', Tab: 'Tab', AltLeft: 'Alt' }[c] ?? c.replace(/^Key|^Digit/, '').replace('Arrow', ''));

const TABS = {
  Graphics: [
    ['preset', 'Quality', 'select', { low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra', custom: 'Custom' }],
    ['autoRes', 'Automatic resolution', 'check', 'Lowers the resolution, then the extras, when the frame rate drops'],
    ['fps', 'Target frame rate', 'select', { 30: '30', 60: '60', 90: '90', 120: '120', 144: '144' }],
    ['res', 'Resolution scale', 'range', [0.4, 1.5, 0.05], (v) => Math.round(v * 100) + '%'],
    ['msaa', 'Edge smoothing', 'select', { 0: 'FXAA', 2: 'MSAA 2x', 4: 'MSAA 4x' }],
    ['shadows', 'Soft shadows', 'select', { 0: 'Off', 1: 'Low', 2: 'Medium', 3: 'High', 4: 'Ultra' }],
    ['volumetric', 'Volumetric light', 'select', { 0: 'Off', 1: 'Low', 2: 'Medium', 3: 'High' }],
    ['volStrength', 'Light shaft strength', 'range', [0, 2.5, 0.1], (v) => Math.round(v * 100) + '%'],
    ['planar', 'Planar reflections', 'select', { 0: 'Off (sky only)', 1: 'On', 2: 'Sharp' }],
    ['ao', 'Ambient occlusion', 'check'], ['bloom', 'Bloom', 'check'],
    ['alive', 'Living textures', 'range', [0, 2, 0.1], (v) => Math.round(v * 100) + '%', 'How much surfaces breathe and shimmer'],
    ['particles', 'Particles', 'range', [0, 2, 0.1], (v) => Math.round(v * 100) + '%'],
    ['lod', 'Detail distance', 'range', [0.5, 1.6, 0.05], (v) => Math.round(v * 100) + '%'],
    ['occlusion', 'Occlusion culling', 'check', 'Skips everything hidden behind buildings'],
    ['tex', 'Texture size', 'select', { 256: '256', 512: '512' }, null, 'Changes after a reload'],
    ['sun', 'Sun height', 'range', [6, 80, 1], (v) => v + '°'], ['exposure', 'Brightness', 'range', [0.5, 1.8, 0.05], (v) => Math.round(v * 100) + '%'],
    ['showFps', 'Show frame rate', 'check'],
  ],
  Controls: [
    ['sensX', 'Horizontal sensitivity', 'range', [0.05, 5, 0.05], (v) => (+v).toFixed(2)], ['sensY', 'Vertical sensitivity', 'range', [0.05, 5, 0.05], (v) => (+v).toFixed(2)],
    ['smoothLook', 'Mouse smoothing', 'range', [0, 1, 0.05], (v) => Math.round(v * 100) + '%'],
    ['invertPitch', 'Invert look up / down (pitch)', 'check'], ['invertYaw', 'Invert look left / right (yaw)', 'check'],
    ['invertForward', 'Invert forward / back movement', 'check'], ['invertStrafe', 'Invert left / right movement', 'check'],
    ['hold', 'Holding the left button', 'select', { dig: 'Digs one big slow scoop', auto: 'Keeps taking normal scoops' }, null, 'The right button always keeps scooping'],
    ['toggleRun', 'Run key toggles', 'check'], ['toggleSit', 'Sit key toggles', 'check'], ['keys'],
  ],
  Audio: [['master', 'Overall volume', 'range', [0, 1, 0.05], (v) => Math.round(v * 100) + '%'], ['sfx', 'Squelches and punches', 'range', [0, 1, 0.05], (v) => Math.round(v * 100) + '%'], ['music', 'Music', 'range', [0, 1, 0.05], (v) => Math.round(v * 100) + '%']],
  Game: [
    ['fov', 'Field of view', 'range', [55, 115, 1], (v) => v + '°'], ['shake', 'Screen shake', 'range', [0, 1.5, 0.1], (v) => Math.round(v * 100) + '%'], ['bob', 'Head and hand bob', 'range', [0, 1.5, 0.1], (v) => Math.round(v * 100) + '%'],
    ['uiScale', 'Interface size', 'range', [0.7, 1.5, 0.05], (v) => Math.round(v * 100) + '%'], ['subtitles', 'Subtitles', 'check'], ['numbers', 'Calorie pop-ups', 'check'], ['ring', 'Show scoop size on the target', 'check'], ['reset'],
  ],
};

export class UI {
  constructor(game) {
    this.g = game; this.tab = 'Graphics'; this.stack = []; this.cache = {};
    const click = (id, fn) => $(id).addEventListener('click', () => { initAudio(); play.click(); fn(); });
    for (const b of ['b-fs', 'b-fs2', 'b-fs3']) click(b, () => this.fullscreen());
    click('b-menu', () => game.pause()); click('b-resume', () => game.resume()); click('b-up2', () => this.openUpgrades()); click('points', () => game.toggleUpgrades());
    click('b-set1', () => this.open('settings')); click('b-set2', () => this.open('settings')); click('b-quit', () => game.quit()); click('b-play', () => game.start(false)); click('b-continue', () => game.start(true)); click('b-again', () => game.again()); click('b-stay', () => game.stay());
    $('click').style.pointerEvents = 'auto'; $('click').addEventListener('click', () => { initAudio(); game.resume(); });
    document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => { play.click(); this.back(); }));
    for (const e of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(e, () => { const on = !!(document.fullscreenElement || document.webkitFullscreenElement); $('b-fs').firstChild.data = on ? 'Exit fullscreen ' : 'Fullscreen '; $('b-fs2').textContent = $('b-fs3').textContent = on ? 'Exit fullscreen' : 'Fullscreen'; });
    this.applyScale();
  }
  applyScale() { document.documentElement.style.setProperty('--ui', settings.uiScale); $('fps').hidden = !settings.showFps; $('h-pkey').textContent = keyName(settings.keys.upgrades); }
  fullscreen() {
    const d = document, r = d.documentElement;
    try {
      if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
      else { const p = (r.requestFullscreen || r.webkitRequestFullscreen).call(r, { navigationUI: 'hide' }); p?.catch?.(() => this.toast('Fullscreen is blocked here', 'Open the page in its own tab')); }
    } catch { this.toast('Fullscreen is blocked here', 'Open the page in its own tab'); }
  }
  text(id, t) { if (this.cache[id] !== t) { this.cache[id] = t; $(id).textContent = t; } }
  width(id, f) { const w = (Math.max(0, Math.min(1, f)) * 100).toFixed(1) + '%'; if (this.cache['w' + id] !== w) { this.cache['w' + id] = w; $(id).style.width = w; } }
  show(id, on) { if (this.cache['v' + id] !== on) { this.cache['v' + id] = on; $(id).hidden = !on; } }

  open(id) { for (const s of document.querySelectorAll('.screen:not(#load)')) if (!s.hidden) { this.stack.push(s.id); s.hidden = true; } if (id === 'settings') this.drawSettings(); $(id).hidden = false; $(id).querySelector('button')?.focus({ preventScroll: true }); }
  back() { for (const s of document.querySelectorAll('.screen:not(#load)')) s.hidden = true; this.g.input.capture = null; const p = this.stack.pop(); if (p) $(p).hidden = false; else this.g.resume(); }
  closeAll() { this.stack = []; for (const s of document.querySelectorAll('.screen:not(#load)')) s.hidden = true; }
  get openScreen() { return [...document.querySelectorAll('.screen:not(#load)')].find((s) => !s.hidden)?.id; }

  openUpgrades() { this.drawUpgrades(); this.open('upgrades'); }
  drawUpgrades() {
    const g = this.g, p = g.p; $('u-pts').textContent = p.points; $('u-next').textContent = `Next one at ${fmt(g.nextMilestone)} kcal.`;
    const box = $('u-list'), focus = document.activeElement?.dataset?.u; box.replaceChildren();
    for (const u of UPGRADES) {
      const l = p.up[u.id], d = el('div', 'up', `<div><strong>${u.name}</strong><p>${u.text}</p><div class="pips">${Array.from({ length: MAX_LEVEL }, (_, i) => `<i class="${i < l ? 'on' : ''}"></i>`).join('')}</div><em>${u.stat(l)}${l < MAX_LEVEL ? ' → ' + u.stat(l + 1).split(' ').pop() : ''}</em></div>`);
      d.style.setProperty('--c', u.color); const b = el('button', '', l >= MAX_LEVEL ? 'Maxed' : `Upgrade <kbd>${u.key}</kbd>`); b.dataset.u = u.id; b.disabled = l >= MAX_LEVEL || p.points < 1; b.onclick = () => g.buy(u.id); d.append(b); box.append(d); if (focus === u.id) b.focus();
    }
    const t = $('u-tools'); t.replaceChildren();
    TOOLS.forEach((q, i) => { const have = i <= p.best, b = el('button', '', `<b>${q.name}</b><span>${have ? 'Scoop ' + Math.round(q.size * 100) + '%' : fmt(q.at) + ' kcal'}</span>`); b.disabled = !have; b.setAttribute('aria-pressed', i === p.tool); b.onclick = () => { g.setTool(i); this.drawUpgrades(); }; t.append(b); });
  }

  drawSettings() {
    const tabs = $('s-tabs'), body = $('s-body'), top = body.parentElement.scrollTop; tabs.replaceChildren(); body.replaceChildren();
    for (const t in TABS) { const b = el('button', '', t); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', t === this.tab); b.onclick = () => { this.tab = t; play.click(); this.drawSettings(); }; tabs.append(b); }
    for (const [id, label, type, opt, f, note] of TABS[this.tab]) {
      if (id === 'keys') { this.drawKeys(body); continue; }
      if (id === 'reset') {
        for (const [txt, note2, fn] of [['Reset all settings', '', () => { resetSettings(); this.changed('all'); this.drawSettings(); }], ['Delete saved planet', 'Starts the whole Earth again', () => { this.g.wipe(); }]]) { const r = el('div', 'row', `<span>${txt}${note2 ? `<small>${note2}</small>` : ''}</span>`), b = el('button', '', 'Reset'); let sure = false; b.onclick = () => { if (!sure) { sure = true; b.textContent = 'Really?'; setTimeout(() => { sure = false; b.textContent = 'Reset'; }, 2500); return; } sure = false; fn(); b.textContent = 'Done'; }; r.append(b); body.append(r); }
        continue;
      }
      const n = type === 'check' ? opt : note, r = el('div', 'row'), lid = 's-' + id; r.append(el('label', '', label + (typeof n === 'string' ? `<small>${n}</small>` : ''))); r.firstChild.htmlFor = lid;
      if (type === 'check') { const c = el('input'); c.type = 'checkbox'; c.id = lid; c.checked = settings[id]; c.onchange = () => { settings[id] = c.checked; this.changed(id); }; r.append(c); }
      else if (type === 'select') { const s = el('select'); s.id = lid; for (const k in opt) { const o = el('option', '', opt[k]); o.value = k; s.append(o); } s.value = settings[id]; s.onchange = () => { const v = s.value; if (id === 'preset') { if (v !== 'custom') applyPreset(v); settings.preset = v; this.changed('all'); this.drawSettings(); } else { settings[id] = isNaN(+v) ? v : +v; this.changed(id); } }; r.append(s); }
      else { const w = el('label', 'sl'), i = el('input'), o = el('output', '', f(settings[id])); i.type = 'range'; i.id = lid; [i.min, i.max, i.step] = opt; i.value = settings[id]; i.oninput = () => { settings[id] = +i.value; o.textContent = f(settings[id]); this.changed(id, true); }; i.onchange = () => this.changed(id); w.append(i, o); r.append(w); }
      body.append(r);
    }
    body.parentElement.scrollTop = top;
  }
  drawKeys(body) {
    body.append(el('h3', '', 'Keys'));
    for (const k in KEY_LABELS) {
      const r = el('div', 'row', `<span>${KEY_LABELS[k]}</span>`), b = el('button', '', keyName(settings.keys[k]));
      b.onclick = () => { b.textContent = 'Press a key'; this.g.input.capture = (c) => { if (c !== 'Escape') { const other = Object.keys(settings.keys).find((q) => settings.keys[q] === c && q !== k); if (other) settings.keys[other] = settings.keys[k]; settings.keys[k] = c; this.changed('keys'); } this.drawSettings(); }; };
      r.append(b); body.append(r);
    }
    const r = el('div', 'row', '<span>Default keys</span>'), b = el('button', '', 'Restore'); b.onclick = () => { settings.keys = { ...DEFAULT_KEYS }; this.changed('keys'); this.drawSettings(); }; r.append(b); body.append(r);
  }
  changed(id, live) {
    if (['res', 'msaa', 'shadows', 'volumetric', 'planar', 'ao', 'bloom', 'alive', 'particles', 'lod', 'tex'].includes(id) && settings.preset !== 'custom') { settings.preset = 'custom'; const p = $('s-preset'); if (p) p.value = 'custom'; }
    this.applyScale(); this.g.settingChanged(id, live); saveSettings();
  }

  // ---- HUD -------------------------------------------------------------------------------------------------
  sub(who, t, secs = 3.5) { clearTimeout(this.st); const s = $('sub'); if (!t || !settings.subtitles) { s.textContent = ''; return; } s.innerHTML = '<span></span>'; if (who) { const b = el('b'); b.textContent = who + ': '; s.firstChild.append(b); } s.firstChild.append(t); if (secs) this.st = setTimeout(() => { s.textContent = ''; }, secs * 1000); }
  goal(t) { if (this.cache.goal === t) return; this.cache.goal = t; $('g-text').innerHTML = t || ''; }
  toast(t, small = '', secs = 2.6) { const e = $('toast'); e.textContent = t; if (small) { const s = el('small'); s.textContent = small; e.append(s); } e.classList.add('on'); clearTimeout(this.tt); this.tt = setTimeout(() => e.classList.remove('on'), secs * 1000); }
  pop(kcal, label, color) {
    if (!settings.numbers) return; const box = $('pops'); while (box.childElementCount > 7) box.firstChild.remove();
    const p = el('div', 'pop'); p.textContent = '+' + fmt(kcal) + ' kcal'; const s = el('small'); s.textContent = label; p.append(s); p.style.color = color; p.style.setProperty('--x', (Math.random() * 220 - 110).toFixed(0) + 'px'); p.addEventListener('animationend', () => p.remove()); box.append(p);
  }
  aim(name, flavour) {
    const k = name ? name + flavour.name : ''; if (this.cache.aim === k) return; this.cache.aim = k; const a = $('aim'); a.textContent = ''; $('cross').classList.toggle('hit', !!name);
    if (name) { a.append(name); if (flavour.name) { const b = el('b'); b.textContent = ' ' + flavour.name; a.append(b); a.style.setProperty('--c', `color-mix(in oklab, ${flavour.color} 55%, #fff)`); } }
  }
  dig(f) { const d = $('dig'), v = f > 0.01 ? 1 : 0; d.style.opacity = v; if (v) d.style.strokeDashoffset = 113.1 * (1 - f); }
  marker(p, text) { const m = $('marker'); if (!p) { if (!m.hidden) m.hidden = true; return; } m.hidden = false; m.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`; if (m.lastChild.textContent !== text) m.lastChild.textContent = text; }
}
