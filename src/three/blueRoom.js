import * as THREE from 'three'
import { mulberry32 } from './math.js'
import { WORLD } from './timeline.js'

const HX = 7.2      // half width
const FLOOR = -6, CEIL = 7.5
const BAY = 16

function archShape(w, springY, bottomY) {
  const r = w / 2
  const s = new THREE.Shape()
  s.moveTo(-r, bottomY)
  s.lineTo(-r, springY)
  s.absarc(0, springY, r, Math.PI, 0, true)
  s.lineTo(r, bottomY)
  s.closePath()
  return s
}

/** Saturated blue corridor with a white colonnade, glowing windows and big flat white decals. */
export function createBlueRoom() {
  const rand = mulberry32(5)
  const R = (a, b) => a + (b - a) * rand()
  const g = new THREE.Group()
  const z0 = WORLD.roomStartZ, z1 = WORLD.roomEndZ, L = z0 - z1, zc = (z0 + z1) / 2

  const blueWall = new THREE.MeshStandardMaterial({ color: 0x0a18b8, emissive: 0x1830ff, emissiveIntensity: 0.62, roughness: 0.9 })
  const blueFloor = new THREE.MeshStandardMaterial({ color: 0x0e20c8, emissive: 0x2038ff, emissiveIntensity: 0.6, roughness: 0.42, metalness: 0.05 })
  const white = new THREE.MeshStandardMaterial({ color: 0xe2e6ff, emissive: 0xb4c0ff, emissiveIntensity: 0.4, roughness: 0.7, side: THREE.DoubleSide })
  const decal = new THREE.MeshStandardMaterial({ color: 0xe2e6ff, emissive: 0xb4c0ff, emissiveIntensity: 0.42, roughness: 0.85, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.62, 0.78, 1.0).multiplyScalar(3.2), toneMapped: false, side: THREE.DoubleSide })

  const add = (geo, mat, pos, rot = [0, 0, 0], scale) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(...pos); m.rotation.set(...rot)
    if (scale) m.scale.set(...scale)
    g.add(m); return m
  }

  // shell
  const W = HX * 2, H = CEIL - FLOOR
  add(new THREE.PlaneGeometry(W, L), blueFloor, [0, FLOOR, zc], [-Math.PI / 2, 0, 0])
  add(new THREE.PlaneGeometry(W, L), blueWall, [0, CEIL, zc], [Math.PI / 2, 0, 0])
  add(new THREE.PlaneGeometry(L, H), blueWall, [-HX, (CEIL + FLOOR) / 2, zc], [0, Math.PI / 2, 0])
  add(new THREE.PlaneGeometry(L, H), blueWall, [HX, (CEIL + FLOOR) / 2, zc], [0, -Math.PI / 2, 0])

  // colonnade
  const bays = Math.floor(L / BAY)
  const archOuter = archShape(BAY - 2.4, 2.6, FLOOR)
  archOuter.holes.push(new THREE.Path(archShape(BAY - 5.2, 2.6, FLOOR).getPoints(24).reverse()))
  const archGeo = new THREE.ExtrudeGeometry(archOuter, { depth: 1.1, bevelEnabled: false, curveSegments: 28 })
  const holeShape = archShape(BAY - 5.2, 2.6, FLOOR)
  const windowGeo = new THREE.ShapeGeometry(holeShape, 28)
  const pillarGeo = new THREE.BoxGeometry(1.5, H, 1.7)
  const capGeo = new THREE.BoxGeometry(2.0, 0.5, 2.1)

  for (let i = 0; i <= bays; i++) {
    const zb = z0 - i * BAY
    for (const s of [-1, 1]) {
      add(pillarGeo, white, [s * (HX - 0.75), (CEIL + FLOOR) / 2, zb])
      if (i < bays) {
        const zm = zb - BAY / 2
        const a = add(archGeo, white, [s * (HX - 1.1) * 1 + (s < 0 ? 0 : 0), 0, zm], [0, s < 0 ? Math.PI / 2 : -Math.PI / 2, 0])
        a.position.x = s * (HX - 1.1)
        if (rand() < 0.62) {
          const wdw = add(windowGeo, glow, [s * (HX - 0.02), 0, zm], [0, s < 0 ? Math.PI / 2 : -Math.PI / 2, 0])
          wdw.position.x = s * (HX - 0.02)
        }
      }
    }
    // ceiling beam across each bay boundary
    add(new THREE.BoxGeometry(W, 0.9, 1.3), white, [0, CEIL - 0.45, zb])
  }

  // flat decals: rings, discs, "8" loops, bubbles
  const ringGeo = (r, w) => new THREE.RingGeometry(r - w, r, 72)
  const place = (obj, y, rotX, x, z, sx = 1, sz = 1) => { obj.position.set(x, y, z); obj.rotation.x = rotX; obj.scale.set(sx, sz, 1); g.add(obj) }
  const makeDecal = () => {
    const grp = new THREE.Group()
    const kind = Math.floor(rand() * 5), r = R(1.4, 4.2)
    const m = (geo, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, decal); o.position.set(x, y, z); grp.add(o) }
    if (kind === 0) m(ringGeo(r, r * R(0.22, 0.4)))
    else if (kind === 1) m(new THREE.CircleGeometry(r * 0.8, 64))
    else if (kind === 2) { m(ringGeo(r * 0.8, r * 0.28), -r * 0.62, 0, 0); m(ringGeo(r * 0.8, r * 0.28), r * 0.62, 0, 0.002) }
    else if (kind === 3) { m(new THREE.CircleGeometry(r * 0.7, 64), -r * 0.4, 0, 0); m(ringGeo(r * 0.55, r * 0.2), r * 0.55, r * 0.15, 0.002); m(new THREE.CircleGeometry(r * 0.25, 40), r * 0.1, -r * 0.7, 0.003) }
    else { m(ringGeo(r, r * 0.3)); m(new THREE.CircleGeometry(r * 0.38, 48), 0, 0, 0.002) }
    return grp
  }
  for (let i = 0; i < bays; i++) {
    const zb = z0 - i * BAY
    for (let k = 0; k < 2; k++) place(makeDecal(), FLOOR + 0.02, -Math.PI / 2, R(-HX + 3, HX - 3), zb - R(1, BAY - 1), R(0.8, 1.5), R(1, 2.6))
    for (let k = 0; k < 2; k++) place(makeDecal(), CEIL - 0.02, Math.PI / 2, R(-HX + 3, HX - 3), zb - R(1, BAY - 1), R(0.8, 1.4), R(1, 2.2))
  }

  // lighting: two cool-white points ride with the camera
  const lights = new THREE.Group()
  const l1 = new THREE.PointLight(0xcfd8ff, 38, 80, 1.6); l1.position.set(0, 1, -6)
  const l2 = new THREE.PointLight(0x5e78ff, 22, 90, 1.6); l2.position.set(0, -1, -34)
  lights.add(l1, l2)

  return {
    group: g, lights,
    update({ camZ, visible, light = 1 }) {
      g.visible = visible
      lights.visible = visible
      lights.position.set(0, 0, camZ)
      l1.intensity = 38 * light; l2.intensity = 22 * light
    },
    dispose() { g.traverse((o) => o.geometry?.dispose?.()) },
  }
}
