export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
export const clamp01 = (v) => clamp(v, 0, 1)
export const lerp = (a, b, t) => a + (b - a) * t
export const rangeT = (a, b, v) => clamp01((v - a) / (b - a))
export const sstep = (a, b, v) => { const t = rangeT(a, b, v); return t * t * (3 - 2 * t) }
export const damp = (cur, target, lambda, dt) => lerp(cur, target, 1 - Math.exp(-lambda * dt))
export const easeOutBack = (t, s = 1.7) => { const c = t - 1; return 1 + c * c * ((s + 1) * c + s) }

// Deterministic RNG so the tunnel / stickers look identical on every load.
export function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
