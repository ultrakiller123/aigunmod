// Settings + save data, kept in localStorage (both are optional: the game works without storage).
const KEY = 'jelly-earth-settings-v1';
const SAVE = 'jelly-earth-save-v1';

export const PRESETS = {
  low: { res: 0.75, msaa: 0, shadows: 1, volumetric: 0, planar: 0, bloom: true, ao: false, tex: 256, lod: 0.65, particles: 0.4, alive: 0.6 },
  medium: { res: 0.9, msaa: 2, shadows: 2, volumetric: 1, planar: 0, bloom: true, ao: true, tex: 512, lod: 0.85, particles: 0.7, alive: 1 },
  high: { res: 1, msaa: 4, shadows: 3, volumetric: 2, planar: 1, bloom: true, ao: true, tex: 512, lod: 1, particles: 1, alive: 1 },
  ultra: { res: 1.25, msaa: 4, shadows: 4, volumetric: 3, planar: 2, bloom: true, ao: true, tex: 512, lod: 1.35, particles: 1.5, alive: 1 },
};

export const DEFAULT_KEYS = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', jump: 'Space', run: 'ShiftLeft', sit: 'KeyC',
  upgrades: 'Tab', use: 'KeyE', camera: 'KeyV', fullscreen: 'KeyF', nextTool: 'KeyQ',
};
export const KEY_LABELS = {
  forward: 'Move forward', back: 'Move back', left: 'Move left', right: 'Move right', jump: 'Jump / float up', run: 'Run', sit: 'Sit / float down',
  upgrades: 'Upgrade menu', use: 'Pick up', camera: 'First / third person', fullscreen: 'Fullscreen', nextTool: 'Swap tableware',
};

const DEFAULTS = {
  preset: 'high', ...PRESETS.high,
  autoRes: true, fps: 60, fov: 80, sun: 30, exposure: 1, volStrength: 1, occlusion: true, showFps: false,
  sensX: 1, sensY: 1, invertPitch: false, invertYaw: false, invertForward: false, invertStrafe: false, smoothLook: 0,
  toggleRun: false, toggleSit: true, hold: 'dig', shake: 1, bob: 1, keys: { ...DEFAULT_KEYS },
  master: 0.8, sfx: 0.9, music: 0.45, subtitles: true, numbers: true, uiScale: 1, ring: true,
};

function read(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function write(key, v) {
  try { localStorage.setItem(key, JSON.stringify(v)); return true; } catch { return false; }
}

const stored = read(KEY);
export const settings = { ...DEFAULTS, ...(stored || {}) };
settings.keys = { ...DEFAULT_KEYS, ...(stored?.keys || {}) };
export const firstRun = !stored;

export function saveSettings() { write(KEY, settings); }
export function applyPreset(name) {
  Object.assign(settings, PRESETS[name], { preset: name });
}
export function resetSettings() {
  Object.assign(settings, structuredClone(DEFAULTS));
}
export const loadGame = () => read(SAVE);
export const saveGame = (d) => write(SAVE, d);
export function clearGame() { try { localStorage.removeItem(SAVE); } catch { /* storage is off */ } }
