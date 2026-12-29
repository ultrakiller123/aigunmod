// Loads the sculpted models that tools/sculpt.mjs bakes into models.bin.gz (layout: tools/pack.mjs).
import file from './models.bin.gz';

let H = null, raw = null, base = 0;
export function openModels(bytes) { raw = bytes; const n = new DataView(raw.buffer, raw.byteOffset).getUint32(0, true); H = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + n))); base = 4 + n; return H; }
export async function loadModels() { openModels(new Uint8Array(await new Response(new Blob([file]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())); }
export const hasModel = (name) => !!H?.[name];
/** Calls fn with each part of a model: { mat, v, pos (0..65535), nor, ao, idx, min, k }. Position = pos * k + min. */
export function eachPart(name, fn) {
  const m = H[name]; if (!m) throw new Error('No model called ' + name);
  for (const { mat, v, t, o } of m.parts) {
    const B = raw.subarray(base + o, base + o + v * 10 + t * 2), pos = new Uint16Array(v * 3), nor = new Int8Array(v * 3), ao = new Uint8Array(v), idx = new Uint16Array(t);
    for (let c = 0; c < 3; c++) { let p = 0, n = 0; for (let i = 0; i < v; i++) { const d = B[v * c * 2 + i] | (B[v * (c * 2 + 1) + i] << 8); p += (d >> 1) ^ -(d & 1); pos[i * 3 + c] = p; n += B[v * (6 + c) + i]; nor[i * 3 + c] = n; } }
    let l = 0, hi = 0; for (let i = 0; i < v; i++) { l += B[v * 9 + i]; ao[i] = l; }
    for (let i = 0; i < t; i++) { const x = (hi - (B[v * 10 + i] | (B[v * 10 + t + i] << 8))) & 65535; idx[i] = x; if (x === hi) hi++; }
    fn({ mat, v, pos, nor, ao, idx, min: m.min, k: m.size / 65535 });
  }
}
