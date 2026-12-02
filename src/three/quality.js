/** Picks sane defaults per device; the experience then auto-lowers DPR if frames run long. */
export function detectQuality() {
  const small = Math.min(window.innerWidth, window.innerHeight) < 700
  const weak = (navigator.hardwareConcurrency || 4) <= 4
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const tier = small ? 'low' : weak ? 'medium' : 'high'
  return {
    tier,
    reduced: !!reduced,
    maxDpr: small ? 1.5 : 1.75,
    samples: small ? 2 : 4,
    bloomScale: small ? 0.35 : 0.5,
    tunnel: small ? 'medium' : weak ? 'medium' : 'high',
    ghostCount: small ? 4 : weak ? 5 : 8,
    shardCount: small ? 48 : weak ? 72 : 96,
    fragmentCount: small ? 80 : weak ? 140 : 200,
  }
}
