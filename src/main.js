import * as THREE from 'three';
import { U } from './materials.js';
import { makeTextures, makeNoise3D } from './textures.js';
import { Planet } from './planet.js';
import { Objects } from './objects.js';
import { Gfx } from './gfx.js';
import { Hands, Humanoid, paintWhite, TIP } from './tools.js';
import { Particles } from './particles.js';
import { Input } from './input.js';
import { Game } from './game.js';
import { loadModels } from './models.js';
import { settings, applyPreset, firstRun, saveSettings } from './settings.js';
import { makeMaterial } from './materials.js';

const $ = (id) => document.getElementById(id), tick = () => new Promise((r) => setTimeout(r));
const progress = async (f, t) => { $('l-bar').style.width = f * 100 + '%'; if (t) $('l-text').textContent = t; await tick(); };
const Q = new URLSearchParams(location.search);

/** Pick a sensible starting quality from what the browser tells us about the GPU. */
function guessPreset(gl) {
  const e = gl.getExtension('WEBGL_debug_renderer_info'), n = String(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)), mobile = matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches;
  if (/swiftshader|llvmpipe|software|basic render/i.test(n) || mobile) return 'low';
  if (/RTX|RX [679]\d{3}|M[1-9] (Pro|Max|Ultra)|Arc/i.test(n)) return 'high';
  if (/Intel|UHD|Iris|Mali|Adreno/i.test(n)) return 'low';
  return 'medium';
}

async function boot() {
  await progress(0.02, 'Setting the planet');
  const canvas = $('view'); let gfx;
  try { gfx = new Gfx(canvas); } catch (e) { console.error(e); $('l-text').textContent = 'This game needs WebGL 2. Turn on hardware acceleration in your browser settings, then reload.'; return; }
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); $('load').hidden = false; $('load').classList.remove('out'); $('l-text').textContent = 'The graphics driver reset. Reload the page: your planet is saved.'; });
  if (firstRun) { applyPreset(guessPreset(gfx.gl)); saveSettings(); }
  if (Q.has('preset')) applyPreset(Q.get('preset'));
  U.uNoise.value = makeNoise3D();
  const tex = await makeTextures(settings.tex, (f) => progress(0.05 + f * 0.45, 'Whisking textures'));
  U.uAlbedo.value = tex.albedo; U.uNra.value = tex.nra;
  await progress(0.5, 'Unmoulding the models'); await loadModels();
  await progress(0.52, 'Pouring the continents');
  const planet = new Planet(gfx.scene, gfx.shadowScene);
  await progress(0.62, 'Building seven towns');
  const objects = new Objects(gfx.scene, gfx.shadowScene); planet.lod = objects.lod = settings.lod; objects.occlusion = settings.occlusion;
  await progress(0.8, 'Polishing the cutlery');
  const hands = new Hands(gfx), particles = new Particles(gfx.scene, planet), body = new Humanoid(gfx.scene, gfx.shadowScene, { top: '#ff7a1a', legs: '#2f4a7a', shoes: '#f2f2f2', hood: 1 });
  // The tableware in your body's hand, for third person and the ending.
  const held = new THREE.Mesh(hands.tools.fork.geometry, body.mat); held.frustumCulled = false; held.visible = false; held.position.set(0, -0.335, 0.012); held.rotation.set(0.35, Math.PI, 0); held.scale.setScalar(1.3); body.arms[0].f.add(held);
  const bg = new THREE.IcosahedronGeometry(1, 4); paintWhite(bg); const lump = new THREE.Mesh(bg, makeMaterial({ JELLY: '.1' })); lump.visible = false; lump.frustumCulled = false; held.add(lump);
  body.held = held;
  body.setTool = (t, id) => { held.visible = !!t; if (t) { held.geometry = t.geometry; const [x, y, z, r] = TIP[id]; lump.position.set(x, y + r * 0.35, z); lump.scale.set(r, r * 0.85, r); } }; body.blob = (k, c) => { lump.visible = k > 0; if (c) lump.material.uniforms.uTint.value.copy(c); };
  const input = new Input(canvas); gfx.apply();
  const game = new Game(gfx, planet, objects, hands, body, input, particles);
  /** Build all the terrain for the current view before showing it. */
  const fill = () => { const v = game.update(0.0001); for (let i = 0; i < 40; i++) { gfx.cam.position.copy(v.pos); if (!planet.update(v.pos, v.S, FR, 1e4, v.detail)) break; } return v; };
  const FR = new THREE.Frustum(); game.warm = fill;
  await progress(0.86, 'Compiling the wobble');
  gfx.resize(true);
  game.toTitle(); gfx.render(fill(), planet, objects, 0.001, 50);
  await progress(0.97);
  // Draw one of everything once, so nothing stutters the first time it appears.
  gfx.r.compile(gfx.scene, gfx.cam); await progress(1, 'Dinner is served');
  let last = performance.now(), hidden = false;
  const frame = (t) => {
    requestAnimationFrame(frame); let dt = (t - last) / 1000; last = t; if (dt <= 0) return;
    if (document.hidden) return; gfx.autoRes(dt); dt = Math.min(dt, 0.05);
    const v = game.update(dt); if (game.state === 'pause') { game.pauseSkip = !game.pauseSkip; if (game.pauseSkip) return; }
    gfx.render(v, planet, objects, dt, 4.5);
    if (!hidden) { hidden = true; $('load').classList.add('out'); setTimeout(() => ($('load').hidden = true), 700); }
  };
  if (Q.has('debug')) { window.G = { game, gfx, planet, objects, settings, fill, THREE, U }; }
  if (!Q.has('manual')) requestAnimationFrame(frame); else $('load').hidden = true;
  addEventListener('pagehide', () => game.save()); document.addEventListener('visibilitychange', () => { if (document.hidden) { game.pause(); } last = performance.now(); });
}
boot().catch((e) => { console.error(e); $('l-text').textContent = 'Something went wrong while loading: ' + e.message; });
