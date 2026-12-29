// Everything you hear is synthesised: squelches, gulps, punches, footsteps and a small generative tune.
import { settings } from './settings.js';
let ctx, master, sfx, music, noise, next = 0, step = 0, size = 1;

export function initAudio() {
  if (ctx) { ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  try { ctx = new AC(); } catch { return; }
  master = ctx.createGain(); sfx = ctx.createGain(); music = ctx.createGain();
  const comp = ctx.createDynamicsCompressor(); sfx.connect(master); music.connect(master); master.connect(comp); comp.connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  volumes();
}
export function volumes() { if (!ctx) return; master.gain.value = settings.master; sfx.gain.value = settings.sfx; music.gain.value = settings.music * 0.5; }
export const setSize = (S) => { size = 1 / Math.pow(Math.max(1, S / 1.8), 0.13); }; // giants sound deeper
const rnd = (a, b) => a + Math.random() * (b - a);

function tone(type, f0, f1, t, len, vol, out = sfx) {
  const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.012, len * 0.2)); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + len + 0.02);
}
function hiss(f0, f1, q, t, len, vol, type = 'bandpass') {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noise; s.loop = true; f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + len);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + len * 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  s.connect(f); f.connect(g); g.connect(sfx); s.start(t, Math.random()); s.stop(t + len + 0.02);
}
export const play = {
  swing() { if (!ctx) return; hiss(500 * size, 1500 * size, 1.2, ctx.currentTime, 0.16, 0.12); },
  squish(big = 0) { if (!ctx) return; const t = ctx.currentTime, k = size * (1 - big * 0.3); hiss(rnd(900, 1500) * k, 240 * k, 5, t, 0.2 + big * 0.15, 0.75); tone('sine', rnd(260, 330) * k, 90 * k, t, 0.18 + big * 0.2, 0.42); tone('sine', rnd(500, 720) * k, 1000 * k, t + 0.05, 0.08, 0.13); hiss(2600 * k, 700 * k, 8, t + 0.06, 0.12, 0.35); },
  gulp() { if (!ctx) return; const t = ctx.currentTime; tone('sine', 190 * size, 420 * size, t, 0.09, 0.3); tone('sine', 330 * size, 120 * size, t + 0.09, 0.13, 0.36); },
  punch() { if (!ctx) return; const t = ctx.currentTime; tone('triangle', 190, 42, t, 0.24, 0.95); hiss(1800, 160, 0.9, t, 0.14, 1.0); this.squish(0.5); },
  boom() { if (!ctx) return; const t = ctx.currentTime; tone('sine', 90 * size, 28, t, 0.7, 0.8); hiss(320, 60, 0.8, t, 0.55, 0.6, 'lowpass'); },
  step(run) { if (!ctx) return; const t = ctx.currentTime; hiss(rnd(420, 600) * size, 160 * size, 2.5, t, 0.09, run ? 0.24 : 0.15); tone('sine', rnd(120, 150) * size, 60 * size, t, 0.08, 0.16); if (size < 0.75) tone('sine', 60, 28, t, 0.4, 0.4); },
  wobble() { if (!ctx) return; const t = ctx.currentTime; for (let i = 0; i < 5; i++) tone('sine', (230 - i * 14) * size, (160 - i * 12) * size, t + i * 0.085, 0.1, 0.22 / (i + 1)); },
  pop() { if (!ctx) return; const t = ctx.currentTime; tone('sine', 420, 1150, t, 0.07, 0.25); },
  level() { if (!ctx) return; const t = ctx.currentTime; [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, t + i * 0.075, 0.24, 0.2)); },
  tool() { if (!ctx) return; const t = ctx.currentTime; [392, 523, 659, 784, 1047, 1319].forEach((f, i) => { tone('triangle', f, f, t + i * 0.09, 0.5, 0.2); tone('sine', f * 2, f * 2, t + i * 0.09, 0.3, 0.07); }); },
  voice(pitch = 1) { if (!ctx) return; const t = ctx.currentTime; for (let i = 0; i < 6; i++) tone('sawtooth', rnd(95, 150) * pitch, rnd(85, 130) * pitch, t + i * 0.085, 0.07, 0.05); },
  burp() { if (!ctx) return; const t = ctx.currentTime; for (let i = 0; i < 26; i++) tone('sawtooth', rnd(52, 74) - i * 0.6, 36, t + i * 0.055, 0.07, 0.32); hiss(260, 110, 2, t, 1.5, 0.5); },
  click() { if (!ctx) return; tone('sine', 700, 950, ctx.currentTime, 0.045, 0.12); },
};
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16], CH = [0, -5, -3, -7];
/** Call every frame: schedules soft marimba notes a little ahead of time. */
export function tickMusic(space) {
  if (!ctx || settings.music <= 0 || ctx.state !== 'running') return;
  if (next < ctx.currentTime) next = ctx.currentTime + 0.05;
  while (next < ctx.currentTime + 0.25) {
    const bar = Math.floor(step / 16) % 4, s = step % 16, root = 220 * Math.pow(2, CH[bar] / 12) * (space ? 0.5 : 1);
    if (s % 8 === 0) tone('sine', root / 2, root / 2, next, 0.9, 0.3, music);
    if (s % 8 === 6) tone('sine', root * 0.75, root * 0.75, next, 0.3, 0.16, music);
    if (Math.random() < (s % 2 ? 0.22 : 0.55)) { const f = root * Math.pow(2, SCALE[(Math.random() * SCALE.length) | 0] / 12); tone('sine', f * 1.01, f, next, 0.45, 0.17, music); tone('sine', f * 4, f * 4, next, 0.08, 0.045, music); }
    if (s % 4 === 2) tone('triangle', root * 1.5, root * 1.5, next, 0.12, 0.06, music);
    next += 0.155; step++;
  }
}
