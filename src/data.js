// Game data: jelly flavours, tableware, upgrades and the Earth's layers.
import { rng } from './noise.js';

/** kcal is a multiplier on the volume you scoop. */
export const FLAVOURS = [
  { name: 'Strawberry', color: '#ff2d55', kcal: 1.0 },
  { name: 'Lime', color: '#6ee61e', kcal: 0.8 },
  { name: 'Orange', color: '#ff7a00', kcal: 1.1 },
  { name: 'Blue Raspberry', color: '#1595ff', kcal: 1.2 },
  { name: 'Grape', color: '#8a2be2', kcal: 1.3 },
  { name: 'Lemon', color: '#ffe11a', kcal: 0.7 },
  { name: 'Cherry', color: '#d3002f', kcal: 1.4 },
  { name: 'Mango', color: '#ffa51f', kcal: 1.6 },
  { name: 'Watermelon', color: '#ff4f6d', kcal: 0.6 },
  { name: 'Peach', color: '#ff9a76', kcal: 1.0 },
  { name: 'Blackcurrant', color: '#5a1a6e', kcal: 1.5 },
  { name: 'Cola', color: '#6b2a10', kcal: 2.0 },
  { name: 'Green Apple', color: '#a4f03a', kcal: 0.9 },
  { name: 'Pineapple', color: '#ffd23f', kcal: 1.1 },
  { name: 'Bubblegum', color: '#ff6fc8', kcal: 2.2 },
  { name: 'Coconut Milk', color: '#f4efe2', kcal: 2.6 },
  { name: 'Coffee', color: '#4a2412', kcal: 0.4 },
  { name: 'Matcha', color: '#7fae3c', kcal: 0.5 },
  { name: 'Lychee', color: '#ffc2d4', kcal: 0.9 },
  { name: 'Blueberry', color: '#3646d9', kcal: 1.0 },
  { name: 'Passionfruit', color: '#ff8f1f', kcal: 1.3 },
  { name: 'Honey', color: '#ffb000', kcal: 3.0 },
  { name: 'Mint', color: '#2fe0ae', kcal: 0.7 },
  { name: 'Golden Champagne', color: '#ffdf7a', kcal: 6.0 },
];
const F = Object.fromEntries(FLAVOURS.map((f, i) => [f.name, i]));
FLAVOURS.forEach((f, i) => (f.id = i));

/** Every object rolls its own flavour; the golden one is rare. */
export function rollFlavour(seed) {
  const r = rng(seed * 7919 + 13);
  if (r() < 0.02) return F['Golden Champagne'];
  return (r() * (FLAVOURS.length - 1)) | 0;
}

// Surface jelly by biome, then ever deeper layers. `to` = depth in metres where the layer ends.
export const SURFACE = {
  sea: F['Blue Raspberry'], sand: F.Pineapple, grass: F.Lime, town: F.Grape, rock: F.Cola, snow: F['Coconut Milk'],
};
export const LAYERS = [
  { to: 0.9, f: -1, label: 'Topsoil' },
  { to: 3, f: F.Strawberry, label: 'Subsoil' },
  { to: 10, f: F.Orange, label: 'Clay' },
  { to: 32, f: F.Mint, label: 'Bedrock' },
  { to: 100, f: F.Blueberry, label: 'Deep crust' },
  { to: 300, f: F.Bubblegum, label: 'Crust root' },
  { to: 800, f: F.Mango, label: 'Mantle' },
  { to: 1400, f: F.Cherry, label: 'Outer core' },
  { to: 1e9, f: F.Honey, label: 'Inner core' },
];
export function layerAt(depth, biome) {
  for (const l of LAYERS) if (depth < l.to) return { f: FLAVOURS[l.f < 0 ? SURFACE[biome] : l.f], label: l.label };
}

/** at = lifetime kcal needed. size = scoop multiplier, rate = swing speed multiplier. */
export const TOOLS = [
  { id: 'fork', name: 'Fork', at: 0, size: 1.0, rate: 1.0 },
  { id: 'spoon', name: 'Spoon', at: 400, size: 1.14, rate: 1.0 },
  { id: 'spork', name: 'Spork', at: 3e3, size: 1.28, rate: 1.05 },
  { id: 'scoop', name: 'Ice cream scoop', at: 3e4, size: 1.45, rate: 1.0 },
  { id: 'ladle', name: 'Soup ladle', at: 4e5, size: 1.62, rate: 1.0 },
  { id: 'server', name: 'Cake server', at: 8e6, size: 1.8, rate: 1.1 },
  { id: 'cleaver', name: 'Jelly cleaver', at: 2e8, size: 1.98, rate: 1.05 },
  { id: 'trident', name: 'Carving fork', at: 6e9, size: 2.15, rate: 1.1 },
  { id: 'bowl', name: 'Punch bowl', at: 1.5e11, size: 2.35, rate: 1.0 },
  { id: 'world', name: 'The World Spoon', at: 2e12, size: 2.6, rate: 1.1 },
];

export const MAX_LEVEL = 12;
export const UPGRADES = [
  { id: 'strength', name: 'Strength', key: '1', color: '#ff2d55', text: 'Break the skin with a bigger first scoop, and scoop a bit more everywhere.', stat: (l) => `Skin scoop ${pct(skinMul(l))}` },
  { id: 'softness', name: 'Softness', key: '2', color: '#ff6fc8', text: 'Bigger scoops once the skin is broken and the jelly inside is showing.', stat: (l) => `Inside scoop ${pct(softMul(l))}` },
  { id: 'arms', name: 'Arms', key: '3', color: '#ff9417', text: 'Scoop, chew and swallow faster.', stat: (l) => `Eating speed ${pct(armMul(l))}` },
  { id: 'dig', name: 'Dig', key: '4', color: '#34c71a', text: 'Hold the button instead of clicking for one slow, much bigger scoop.', stat: (l) => `Held scoop ${pct(digMul(l))}` },
  { id: 'speed', name: 'Speed', key: '5', color: '#1595ff', text: 'Walk, run and jump faster.', stat: (l) => `Move speed ${pct(speedMul(l))}` },
];
const pct = (x) => Math.round(x * 100) + '%';
export const skinMul = (l) => 0.6 + 0.1 * l;
export const allMul = (l) => 1 + 0.02 * l;
export const softMul = (l) => 1 + 0.075 * l;
export const armMul = (l) => 1 + 0.14 * l;
export const digMul = (l) => 1.35 + 0.085 * l;
export const speedMul = (l) => 1 + 0.12 * l;

export const milestone = (n) => 60 * Math.pow(1.62, n);

const UNITS = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi'];
export function fmt(n) {
  if (n < 1000) return !n ? '0' : n < 10 ? n.toFixed(1) : Math.round(n).toString();
  const e = Math.min(UNITS.length - 1, Math.floor(Math.log10(n) / 3));
  const v = n / Math.pow(1000, e);
  return (v < 10 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : v.toFixed(0)) + UNITS[e];
}
export const fmtLen = (m) => (m < 100 ? m.toFixed(2) + ' m' : m < 1000 ? m.toFixed(0) + ' m' : (m / 1000).toFixed(2) + ' km');
export const fmtTime = (s) => `${Math.floor(s / 60)} min ${Math.floor(s % 60)} s`;

export const COMPARE = [
  [1.9, 'Normal human'], [2.4, 'Taller than a door'], [3.2, 'Taller than a van'], [5, 'Giraffe height'], [8, 'Taller than the houses'],
  [14, 'Taller than the shops'], [26, 'Taller than the church'], [50, 'Lighthouses are toothpicks'], [110, 'Skyscraper height'],
  [190, 'Taller than every tower'], [330, 'Mountains are bumps'], [600, 'Clouds tickle your chin'], [1100, 'Visible from space'],
  [2000, 'Wider than a continent'], [4000, 'Bigger than the Earth'],
];
