import { lerp, sstep, rangeT, clamp01 } from './math.js'

/**
 * SINGLE SOURCE OF TRUTH for the long scroll sequence. p = 0..1 across the pinned section.
 * p 0.00..0.11  Astronaut inside tilted tablet box -> leaps out into cosmos!
 * p 0.11..0.28  Giant headline "STEP INTO A NEW WORLD..." zooms behind him
 * p 0.28..0.67  Long tunnel flight -> limp ragdoll -> ghosts -> red/teal -> glass crack & shatter
 * p 0.67..0.855 Blue arch domain with floating shards & robot visor hearts
 * p 0.855..0.92 Jumps OUT of the cobalt domain frame large onto the screen + glitch->smile
 * p 0.92..1.00  Large waving finale + stickers + "Let's travel together!"
 */
export const TL = {
  portalOut: [0.015, 0.11],   // tilted tablet expands to fullscreen as astronaut jumps out
  textIn: [0.125, 0.17],      // headline fades in right over pitch-black space + half-body large astronaut
  textSpread: [0.17, 0.235],  // subtle scale expansion
  textZoom: [0.22, 0.285],    // zooms past camera right into tunnel
  postOn: 0.28,               // below this the canvas renders pure alpha / rainbow halo
  tunnel: [0.29, 0.66],
  tunnelFade: [0.26, 0.33],
  glassIn: [0.57, 0.615],
  crack: [0.618, 0.642],
  breakGlass: [0.64, 0.69],
  flash: [0.636, 0.652, 0.668, 0.708],
  blue: [0.695, 0.865],
  frameDip: [0.848, 0.908],
  final: [0.905, 1.0],
  finalText: [0.915, 0.96],
}

// Long scroll path remap: raw 0.12..0.76 maps cleanly to p 0.29..0.67 so tunnel/ghosts/glass own most of the scroll
export const STRETCH = [[0, 0], [0.12, 0.29], [0.76, 0.67], [1, 1]]
export function stretchP(raw) {
  for (let i = 0; i < STRETCH.length - 1; i++) {
    const [r0, p0] = STRETCH[i], [r1, p1] = STRETCH[i + 1]
    if (raw <= r1) return lerp(p0, p1, (raw - r0) / (r1 - r0))
  }
  return 1
}

export const WORLD = { camStartZ: 10, tunnelEndZ: -308, roomStartZ: -330, roomEndZ: -560 }

export function camZ(p) {
  const [t0, t1] = TL.tunnel
  if (p <= t0) return WORLD.camStartZ
  if (p <= t1) {
    const t = rangeT(t0, t1, p)
    const e = t * (0.62 + 0.38 * t)
    return lerp(WORLD.camStartZ, WORLD.tunnelEndZ, e)
  }
  if (p <= TL.blue[0]) return lerp(WORLD.tunnelEndZ, -334, rangeT(t1, TL.blue[0], p))
  if (p <= TL.blue[1]) return lerp(-334, -478, rangeT(TL.blue[0], TL.blue[1], p))
  return lerp(-478, -490, rangeT(TL.blue[1], 1, p))
}

export const tunnelRoll = (p) => { const t = rangeT(TL.tunnel[0], TL.tunnel[1], p); return 0.95 * t + 2.25 * t * t * t }

export const flashAmount = (p) => {
  const f = TL.flash
  return sstep(f[0], f[1], p) * (1 - sstep(f[2], f[3], p))
}

// Astronaut keyframes (rig is parented to the camera).
// [p, scale, x, y, dist, yaw, pitch, wFloat, wIdle, wWave, wMoonwalk]
export const KF = [
  [0.0,   1.68,  0.0,  -0.96, 4.35, 0.0,  0.0,  1, 0, 0, 0], // inside tablet box: upper-body large above Earth
  [0.08,  1.76,  0.0,  -1.08, 4.35, -0.08, 0.1,  1, 0, 0, 0], // emerges half-body large out of window
  [0.20,  1.72,  0.0,  -1.15, 4.45, -0.14, 0.04, 1, 0, 0, 0], // large waist-up right behind headline (matches ref frame 3!)
  [0.29,  0.55,  0.25, -0.18, 9.0,  0.2,  0.0,  1, 0, 0, 0], // diving into matrix tunnel
  [0.34,  0.46,  0.0,  -0.1,  9.6, 0.0,  0.0,   1, 0, 0, 0],
  [0.62,  0.50,  0.0,  -0.08, 9.0, 0.45, 0.0,   1, 0, 0, 0], // reaching toward tunnel glass barrier
  [0.7,   0.98,  0.0,  -0.82, 7.2, 0.0,  0.0,   0.2, 0, 0, 0.8], // surging in cobalt domain
  [0.85,  1.05,  0.0,  -0.78, 6.8, 0.0,  0.0,   0.2, 0, 0, 0.8],
  [0.915, 1.56,  0.0,  -1.15, 5.2, 0.0,  0.0,   0, 0.1, 0.9, 0], // JUMPS OUT LARGE ON SCREEN waving bye!
  [1.0,   1.56,  0.0,  -1.15, 5.2, 0.0,  0.0,   0, 0.1, 0.9, 0],
]
export function astroAt(p) {
  for (let i = 0; i < KF.length - 1; i++) {
    const a = KF[i], b = KF[i + 1]
    if (p <= b[0]) {
      const t = sstep(a[0], b[0], p)
      return a.slice(1).map((v, j) => lerp(v, b[j + 1], t))
    }
  }
  return KF[KF.length - 1].slice(1)
}
export { clamp01 }
