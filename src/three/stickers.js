import * as THREE from 'three'
import { mulberry32, sstep, easeOutBack } from './math.js'

const T = Math.PI
const gloss = (c, extra = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.06, metalness: 0, ...extra })
const whiteMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.12 })
const ink = new THREE.MeshBasicMaterial({ color: 0x14141c })
const FRONT = 0.176

function stickerFrom(shape, faces, extras = []) {
  const g = new THREE.Group()
  const back = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: true, bevelSize: 0.085, bevelThickness: 0.07, bevelSegments: 3, curveSegments: 30 }), whiteMat)
  g.add(back)
  faces.forEach(([geo, mat]) => {
    const m = new THREE.Mesh(geo, mat); m.position.z = FRONT; g.add(m)
    const b = new THREE.Mesh(geo, mat); b.position.z = -0.076; b.rotation.y = Math.PI; g.add(b)   // back side coloured too
  })
  extras.forEach(([geo, mat, x, y, z = 0.004, sx = 1, sy = 1, rot = 0]) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, FRONT + z); m.scale.set(sx, sy, 1); m.rotation.z = rot; g.add(m) })
  return g
}
const SG = (s) => new THREE.ShapeGeometry(s, 30)
const poly = (pts) => { const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); return s }
const star = (n, ro, ri) => poly(Array.from({ length: n * 2 }, (_, i) => { const r = i % 2 ? ri : ro, a = (i / (n * 2)) * T * 2 + T / 2; return [Math.cos(a) * r, Math.sin(a) * r] }))
const disc = (r, seg = 40) => new THREE.CircleGeometry(r, seg)

function heart() {
  const s = new THREE.Shape()
  s.moveTo(0, -0.68); s.bezierCurveTo(-0.2, -0.46, -0.78, -0.1, -0.78, 0.26); s.bezierCurveTo(-0.78, 0.64, -0.22, 0.74, 0, 0.36)
  s.bezierCurveTo(0.22, 0.74, 0.78, 0.64, 0.78, 0.26); s.bezierCurveTo(0.78, -0.1, 0.2, -0.46, 0, -0.68)
  return stickerFrom(s, [[SG(s), gloss(0xff2e63)]], [[disc(0.1, 20), new THREE.MeshBasicMaterial({ color: 0xffd0dc }), -0.34, 0.3, 0.004, 1.6, 0.8, 0.6]])
}
function lips() {
  const s = new THREE.Shape()
  s.moveTo(-0.85, 0); s.bezierCurveTo(-0.55, 0.16, -0.42, 0.44, -0.16, 0.42); s.bezierCurveTo(-0.08, 0.4, -0.03, 0.31, 0, 0.31)
  s.bezierCurveTo(0.03, 0.31, 0.08, 0.4, 0.16, 0.42); s.bezierCurveTo(0.42, 0.44, 0.55, 0.16, 0.85, 0)
  s.bezierCurveTo(0.58, -0.52, 0.2, -0.56, 0, -0.56); s.bezierCurveTo(-0.2, -0.56, -0.58, -0.52, -0.85, 0)
  return stickerFrom(s, [[SG(s), gloss(0xff1f4b)]], [
    [disc(0.5, 30), new THREE.MeshBasicMaterial({ color: 0x8a0620 }), 0, -0.01, 0.004, 1.5, 0.045],
    [disc(0.1, 20), new THREE.MeshBasicMaterial({ color: 0xffb0c0 }), -0.3, -0.27, 0.006, 2, 0.5, 0.2],
  ])
}
function smiley() {
  const s = new THREE.Shape(); s.absarc(0, 0, 0.64, 0, T * 2, false)
  return stickerFrom(s, [[SG(s), gloss(0xffd91a)]], [
    [disc(0.1), ink, -0.22, 0.14, 0.004, 0.8, 1.5], [disc(0.1), ink, 0.22, 0.14, 0.004, 0.8, 1.5],
    [new THREE.RingGeometry(0.3, 0.37, 30, 1, T * 1.16, T * 0.68), ink, 0, 0.02, 0.004],
  ])
}
function pill() {
  const w = 1.7, r = 0.38
  const full = new THREE.Shape(); full.moveTo(-w / 2 + r, -r); full.lineTo(w / 2 - r, -r); full.absarc(w / 2 - r, 0, r, -T / 2, T / 2, false); full.lineTo(-w / 2 + r, r); full.absarc(-w / 2 + r, 0, r, T / 2, T * 1.5, false)
  const left = new THREE.Shape(); left.moveTo(0, -r); left.lineTo(-w / 2 + r, -r); left.absarc(-w / 2 + r, 0, r, -T / 2, -T * 1.5, true); left.lineTo(0, r)
  const right = new THREE.Shape(); right.moveTo(0, -r); right.lineTo(w / 2 - r, -r); right.absarc(w / 2 - r, 0, r, -T / 2, T / 2, false); right.lineTo(0, r)
  const g = stickerFrom(full, [[SG(left), gloss(0xff2a3d)], [SG(right), gloss(0x2d46ff)]], [[disc(0.1, 16), new THREE.MeshBasicMaterial({ color: 0xffffff }), -0.55, 0.2, 0.006, 3, 0.45]])
  g.rotation.z = 0.7
  const wrap = new THREE.Group(); wrap.add(g); return wrap
}
function mushroom() {
  const cap = new THREE.Shape(); cap.moveTo(-0.82, -0.08); cap.absarc(0, -0.08, 0.82, T, 0, true); cap.lineTo(-0.82, -0.08)
  const stem = new THREE.Shape(); stem.moveTo(-0.26, -0.08); stem.lineTo(-0.3, -0.62); stem.quadraticCurveTo(0, -0.74, 0.3, -0.62); stem.lineTo(0.26, -0.08)
  const g = new THREE.Group()
  const a = stickerFrom(cap, [[SG(cap), gloss(0xff2a1f)]], [[disc(0.14), new THREE.MeshBasicMaterial({ color: 0xfff6e8 }), -0.36, 0.16], [disc(0.18), new THREE.MeshBasicMaterial({ color: 0xfff6e8 }), 0.2, 0.34], [disc(0.1), new THREE.MeshBasicMaterial({ color: 0xfff6e8 }), 0.52, 0.04]])
  const b = stickerFrom(stem, [[SG(stem), gloss(0xfff0d6)]]); b.position.z = -0.002
  g.add(b, a); return g
}
function flower() {
  const s = poly(Array.from({ length: 80 }, (_, i) => { const a = (i / 80) * T * 2, r = 0.62 * (1 + 0.3 * Math.cos(a * 6)) * 0.85; return [Math.cos(a) * r, Math.sin(a) * r] }))
  return stickerFrom(s, [[SG(s), gloss(0xc84dff)]], [[disc(0.24), gloss(0xffe033), 0, 0, 0.006]])
}
function eye() {
  const s = new THREE.Shape(); s.moveTo(-0.9, 0); s.quadraticCurveTo(0, 0.95, 0.9, 0); s.quadraticCurveTo(0, -0.95, -0.9, 0)
  return stickerFrom(s, [[SG(s), gloss(0xffffff)]], [[disc(0.34), gloss(0x1fa7ff), 0.05, 0, 0.004], [disc(0.15), ink, 0.05, 0, 0.008], [disc(0.06, 14), new THREE.MeshBasicMaterial({ color: 0xffffff }), 0.14, 0.1, 0.012]])
}
function bolt() { const s = poly([[-0.1, 0.85], [-0.55, -0.05], [-0.1, -0.05], [-0.3, -0.85], [0.55, 0.14], [0.08, 0.14], [0.42, 0.85]]); return stickerFrom(s, [[SG(s), gloss(0xffe400)]]) }
function starSticker() { const s = star(5, 0.78, 0.36); return stickerFrom(s, [[SG(s), gloss(0xffcf1f)]]) }
function twinkle() { const s = star(4, 0.8, 0.2); return stickerFrom(s, [[SG(s), gloss(0x39e6c8)]]) }
function donut() {
  const g = new THREE.Group()
  g.add(new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.23, 20, 40), gloss(0xe9a65c, { roughness: 0.5 })))
  const ic = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.245, 20, 40), gloss(0xff6ec7)); ic.scale.z = 0.62; ic.position.z = 0.07; g.add(ic)
  const cols = [0xffffff, 0x2d46ff, 0xffe400, 0x14d1b0]
  for (let i = 0; i < 12; i++) { const a = i * 0.9, sp = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.07, 3, 6), gloss(cols[i % 4])); sp.position.set(Math.cos(a) * 0.46, Math.sin(a) * 0.46, 0.2); sp.rotation.z = a * 3; g.add(sp) }
  return g
}

const MAKERS = [lips, pill, smiley, starSticker, heart, mushroom, flower, eye, bolt, twinkle, donut]

function sparkleTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128
  const x = c.getContext('2d')
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.12, 'rgba(255,255,255,.85)'); g.addColorStop(0.4, 'rgba(180,210,255,.18)'); g.addColorStop(1, 'rgba(0,0,0,0)')
  x.fillStyle = g; x.fillRect(0, 0, 128, 128)
  x.globalCompositeOperation = 'lighter'
  for (const [w, h] of [[128, 3], [3, 128]]) { const l = x.createLinearGradient(0, 0, w > h ? 128 : 0, w > h ? 0 : 128); l.addColorStop(0, 'rgba(255,255,255,0)'); l.addColorStop(0.5, 'rgba(255,255,255,1)'); l.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = l; x.fillRect(64 - w / 2, 64 - h / 2, w, h) }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t
}

function gemGeometry() {
  const pts = [[0, -0.95], [0.34, -0.5], [0.66, 0.02], [0.66, 0.1], [0.38, 0.46], [0, 0.46]].map(([x, y]) => new THREE.Vector2(x, y))
  const g = new THREE.LatheGeometry(pts, 8).toNonIndexed(); g.computeVertexNormals(); return g
}

/** Camera-attached sticker cloud. Normalised layout so it adapts to any aspect ratio. */
export function createStickers({ count = 24, gems = 34 } = {}) {
  const rand = mulberry32(21)
  const R = (a, b) => a + (b - a) * rand()
  const group = new THREE.Group()
  const items = []
  const gemGeo = gemGeometry()
  const gemMat = new THREE.MeshPhysicalMaterial({ color: 0xe4ecff, metalness: 1, roughness: 0.05, flatShading: true, envMapIntensity: 2.4, iridescence: 0.5, iridescenceIOR: 1.6 })
  const tex = sparkleTexture()

  const place = (obj, i, total, isGem) => {
    const a = i * 2.39996 + R(-0.2, 0.2)
    const rr = Math.sqrt((i + 1.5) / (total + 1)) * (isGem ? 1.12 : 1.02)
    const nx = Math.cos(a) * rr, ny = Math.sin(a) * rr * 0.95
    const z = -R(isGem ? 4 : 4.4, isGem ? 11 : 10.5)
    obj.userData = { nx: Math.abs(nx) < 0.1 && Math.abs(ny) < 0.18 ? nx * 2.4 : nx, ny, z, ph: R(0, 6.28), sp: new THREE.Vector3(R(-1, 1), R(-1, 1), R(-1, 1)).multiplyScalar(isGem ? 0.9 : 0.55), sc: isGem ? R(0.14, 0.3) : R(0.3, 0.52), delay: R(0, 1), isGem }
    obj.rotation.set(R(0, 6), R(0, 6), R(0, 6)); obj.userData.rz = R(-0.9, 0.9)
    group.add(obj); items.push(obj)
  }
  for (let i = 0; i < count; i++) place(MAKERS[i % MAKERS.length](), i, count, false)
  const sparkles = []
  for (let i = 0; i < gems; i++) {
    const m = new THREE.Mesh(gemGeo, gemMat); place(m, i, gems, true)
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false, color: new THREE.Color(1.6, 1.8, 2.2) }))
    sp.userData = { ph: R(0, 6), rate: R(0.8, 2.2), host: m }
    group.add(sp); sparkles.push(sp)
  }

  let hy = 0.364, hx = 0.364 * 1.78
  return {
    group,
    layout(aspect, fov) { hy = Math.tan((fov * Math.PI) / 360); hx = hy * aspect },
    /** reveal 0..1 drives the pop-in; pointer is -1..1 */
    update(time, dt, reveal, pointer, reduced) {
      group.visible = reveal > 0.001
      if (!group.visible) return
      items.forEach((o, i) => {
        const u = o.userData
        const t = sstep(0.0, 1, Math.min(1, Math.max(0, (reveal - u.delay * 0.45) / 0.55)))
        const k = easeOutBack(t)
        const z = u.z
        const px = u.nx * hx * Math.abs(z) * (1 + (1 - t) * 0.7) + pointer.x * 0.25 * (u.isGem ? 0.6 : 1) * (-z / 6)
        const py = u.ny * hy * Math.abs(z) * (1 + (1 - t) * 0.7) + pointer.y * 0.2 * (-z / 6) + (reduced ? 0 : Math.sin(time * 0.8 + u.ph) * 0.18)
        o.position.set(px, py, z)
        o.scale.setScalar(Math.max(0.0001, u.sc * k))
        if (!reduced) {
          if (u.isGem) { o.rotation.x += u.sp.x * dt; o.rotation.y += u.sp.y * dt; o.rotation.z += u.sp.z * dt * 0.5 }
          else { o.rotation.x = Math.sin(time * 0.6 * u.sp.x + u.ph) * 0.7; o.rotation.y = Math.sin(time * 0.5 * u.sp.y + u.ph * 2) * 1.0; o.rotation.z = u.rz + time * 0.15 * u.sp.z }
        }
      })
      sparkles.forEach((s) => {
        const u = s.userData, h = u.host
        s.position.copy(h.position).add(new THREE.Vector3(0.04, 0.05, 0.12))
        const tw = Math.pow(Math.max(0, Math.sin(time * u.rate + u.ph)), 10)
        s.scale.setScalar(h.scale.x * 3.2 * tw * (reveal > 0.8 ? 1 : 0))
      })
    },
    dispose() { group.traverse((o) => { o.geometry?.dispose?.() }); tex.dispose() },
  }
}
