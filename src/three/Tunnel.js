import * as THREE from 'three'
import { mulberry32, clamp01, lerp } from './math.js'

/**
 * <Tunnel> - standalone, reusable WebGL component (vanilla three.js).
 *
 *   const tunnel = new Tunnel({ quality: 'high' })
 *   scene.add(tunnel.group, tunnel.lights)
 *   // every frame:
 *   tunnel.update({ time, camZ, roll, fogDensity })
 *   tunnel.setOpacity(0..1)
 *
 * Anatomy (all procedural, deterministic via `seed`):
 *   1. Girder lattice   - square corridor of lit metal beams, frames, braces, clutter
 *   2. Twisted web      - polygonal geodesic tube with glowing nodes (the pink/magenta end)
 *   3. Glow strips      - emissive cores on selected beams (palette driven, blink)
 *   4. Shards           - flickering glass plates (HDR so bloom picks them up)
 *   5. Particles        - additive dust
 *   6. Lights           - two palette-tinted point lights that ride with the camera
 * Colour = palette(depth along the tunnel): icy white -> green -> lime -> cyan -> violet -> magenta -> pink.
 */

const WHITE = new THREE.Color(1, 1, 1)
const CRIMSON = new THREE.Color(1.0, 0.14, 0.16)
export const DEFAULT_PALETTE = ['#e6f6ff', '#37ffb4', '#18e0ff', '#ff3b30', '#ff2442', '#ff2fb4', '#ff4f8a', '#ffd0ea']

const QUALITY = {
  low: { shards: 900, particles: 1500, clutter: 0.5, nodes: 0.5 },
  medium: { shards: 1800, particles: 3200, clutter: 0.8, nodes: 0.8 },
  high: { shards: 3000, particles: 5200, clutter: 1, nodes: 1 },
}

const GLOW_VERT = /* glsl */ `
attribute vec4 aSeed;
varying vec4 vSeed; varying vec2 vUv; varying vec3 vWorld; varying float vDepth;
void main(){
  vSeed = aSeed; vUv = uv;
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vec4 mv = viewMatrix * wp;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`

const PALETTE_GLSL = /* glsl */ `
uniform vec3 uPal[8];
vec3 palette(float t){
  float x = clamp(t, 0.0, 1.0) * 7.0;
  int i = int(min(floor(x), 6.0));
  return mix(uPal[i], uPal[i + 1], fract(x));
}`

const GLOW_FRAG = /* glsl */ `
uniform float uTime, uOpacity, uFogD, uZ0, uLen, uBlink, uRedBoost;
varying vec4 vSeed; varying vec2 vUv; varying vec3 vWorld; varying float vDepth;
${PALETTE_GLSL}
void main(){
  float t = (uZ0 - vWorld.z) / uLen;
  vec3 col = palette(t + 0.05 * sin(uTime * 0.35 + vSeed.x * 6.2831));
  vec3 crimsonTeal = mix(vec3(0.08, 0.95, 0.82), vec3(1.18, 0.14, 0.16), smoothstep(0.25, 0.78, fract(vSeed.x * 3.7)));
  col = mix(col, crimsonTeal, uRedBoost * 0.85);
  float wave = 0.5 + 0.5 * sin(uTime * vSeed.y + vSeed.x * 6.2831);
  float on = mix(1.0, smoothstep(0.5, 0.85, wave), uBlink * step(0.35, vSeed.w));
  vec2 e = abs(vUv - 0.5) * 2.0;
  float edge = max(e.x, e.y);
  float core = 1.0 - smoothstep(0.0, 0.9, edge);
  col = mix(col, vec3(1.0), 0.45 * core);          // hot white core, coloured rim
  col *= vSeed.z * (0.25 + 0.75 * on) * mix(0.55, 1.0, core);
  float fog = 1.0 - exp(-pow(uFogD * vDepth, 2.0));
  col *= (1.0 - fog) * uOpacity;
  gl_FragColor = vec4(col, 1.0);
}`

const POINT_VERT = /* glsl */ `
attribute vec2 aSeed;
uniform float uPx;
varying float vTw; varying vec3 vWorld; varying float vDepth;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vec4 mv = viewMatrix * wp;
  vDepth = -mv.z;
  vTw = aSeed.x;
  gl_PointSize = clamp(aSeed.y * uPx * (26.0 / max(0.5, -mv.z)), 1.0, 14.0 * uPx);
  gl_Position = projectionMatrix * mv;
}`
const POINT_FRAG = /* glsl */ `
uniform float uTime, uOpacity, uFogD, uZ0, uLen, uRedBoost;
varying float vTw; varying vec3 vWorld; varying float vDepth;
${PALETTE_GLSL}
void main(){
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d); a *= a;
  float t = (uZ0 - vWorld.z) / uLen;
  vec3 col = mix(palette(t + 0.08), vec3(1.0), 0.4);
  col = mix(col, vec3(1.1, 0.22, 0.2), uRedBoost * 0.65);
  float tw = 0.55 + 0.45 * sin(uTime * (1.0 + vTw * 3.0) + vTw * 40.0);
  float fog = 1.0 - exp(-pow(uFogD * vDepth, 2.0));
  gl_FragColor = vec4(col * a * tw * 2.2 * (1.0 - fog) * uOpacity, 1.0);
}`

export class Tunnel {
  constructor({
    quality = 'high',
    size = 6,               // half-width of the square corridor
    startZ = -10,
    endZ = -308,
    seed = 11,
    palette = DEFAULT_PALETTE,
    pixelRatio = Math.min(2, window.devicePixelRatio || 1),
  } = {}) {
    this.q = QUALITY[quality] || QUALITY.high
    this.S = size
    this.z0 = startZ
    this.z1 = endZ
    this.rand = mulberry32(seed)
    this.group = new THREE.Group()
    this.lights = new THREE.Group()
    this.opacity = 1
    this._disposables = []

    this.palette = []
    this.uniforms = {
      uTime: { value: 0 }, uOpacity: { value: 1 }, uFogD: { value: 0.014 },
      uZ0: { value: startZ }, uLen: { value: startZ - endZ }, uBlink: { value: 1 },
      uRedBoost: { value: 0 },
      uPx: { value: pixelRatio },
      uPal: { value: Array.from({ length: 8 }, () => new THREE.Vector3()) },
    }
    this.setPalette(palette)

    this._beams = []   // {a,b,t,glow}
    this._buildLattice()
    this._buildTwist()
    this._flushBeams()
    this._buildShards()
    this._buildParticles()
    this._buildLights()
  }

  /* ------------------------------------------------------------------ palette */
  setPalette(hexes) {
    const cols = hexes.map((h) => new THREE.Color(h))
    const out = []
    for (let i = 0; i < 8; i++) {
      const x = (i / 7) * (cols.length - 1)
      const a = cols[Math.floor(x)], b = cols[Math.min(cols.length - 1, Math.floor(x) + 1)]
      out.push(a.clone().lerp(b, x - Math.floor(x)))
    }
    this.palette = out
    out.forEach((c, i) => this.uniforms.uPal.value[i].set(c.r, c.g, c.b))
  }
  /** palette colour at t (0..1 along tunnel) */
  colorAt(t, target = new THREE.Color()) {
    const x = clamp01(t) * 7, i = Math.min(6, Math.floor(x))
    return target.copy(this.palette[i]).lerp(this.palette[i + 1], x - i)
  }

  /* ------------------------------------------------------------------ geometry */
  _beam(a, b, t, glow = 0) { this._beams.push({ a, b, t, glow }) }
  _v(x, y, z) { return new THREE.Vector3(x, y, z) }

  _buildLattice() {
    const { S, z0, rand, q } = this
    const zEnd = this.z1 + 60          // square lattice ends where the twisted web is fully in
    const L = z0 - zEnd
    const R = (a, b) => a + (b - a) * rand()
    const glowAt = (z, base) => rand() < base * (1 + 1.8 * clamp01((z0 - z) / (z0 - this.z1))) ? 1 : 0

    // corner girders (continuous, thick)
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) this._beam(this._v(sx * S, sy * S, z0), this._v(sx * S, sy * S, zEnd), 0.3, 1)

    // wall rails: broken runs on each wall
    const offs = [-4.2, -2.4, -0.8, 0.8, 2.4, 4.2]
    for (let wall = 0; wall < 4; wall++) for (const u of offs) {
      let z = z0 - R(0, 20)
      while (z > zEnd) {
        const len = R(14, 70) , gap = R(4, 26)
        const zb = Math.max(zEnd, z - len)
        if (rand() < 0.78 * q.clutter + 0.1) {
          const th = rand() < 0.2 ? 0.16 : 0.085
          this._beam(this._wallPt(wall, u, z), this._wallPt(wall, u, zb), th, glowAt(z, 0.09))
        }
        z = zb - gap
      }
    }

    // square frames
    for (let z = z0 - 2; z > zEnd; z -= R(3.4, 6.2)) {
      if (rand() > 0.9) continue
      const big = rand() < 0.2
      const th = big ? 0.3 : 0.13
      const g = glowAt(z, big ? 0.35 : 0.14)
      this._frame(S, z, th, g)
      if (rand() < 0.35) this._frame(S - R(0.5, 1.2), z - R(0.3, 0.9), 0.07, glowAt(z, 0.25))
    }

    // diagonal braces on walls
    const nBrace = Math.floor(70 * q.clutter * (L / 200))
    for (let i = 0; i < nBrace; i++) {
      const wall = Math.floor(rand() * 4), z = z0 - R(4, L - 4), dz = R(3, 9), u0 = R(-S, S), u1 = R(-S, S)
      this._beam(this._wallPt(wall, u0, z), this._wallPt(wall, u1, z - dz), R(0.06, 0.12), glowAt(z, 0.3))
    }

    // cross bridges (kept away from the flight line)
    const nBridge = Math.floor(90 * q.clutter * (L / 200))
    for (let i = 0; i < nBridge; i++) {
      const z = z0 - R(2, L - 2), horiz = rand() < 0.5, side = rand() < 0.5 ? -1 : 1
      const c = side * R(3.0, S - 0.4), th = R(0.05, 0.14)
      if (horiz) this._beam(this._v(-S, c, z), this._v(S, c, z), th, glowAt(z, 0.12))
      else this._beam(this._v(c, -S, z), this._v(c, S, z), th, glowAt(z, 0.12))
    }

    // inner clutter: small frames + posts hugging the walls for depth
    const nInner = Math.floor(120 * q.clutter * (L / 200))
    for (let i = 0; i < nInner; i++) {
      const z = z0 - R(2, L - 2), s = R(0.6, 1.8)
      const wall = Math.floor(rand() * 4)
      const u = R(-S + s, S - s)
      const inset = R(0.4, 2.4)
      const c = this._wallPt(wall, u, z)
      const inward = this._wallNormal(wall).multiplyScalar(inset + s)
      c.add(inward)
      this._boxFrame(c, s, R(0.8, 2.6), z, R(0.05, 0.1), glowAt(z, 0.3))
    }
  }

  _wallPt(wall, u, z) {
    const S = this.S
    return wall === 0 ? this._v(u, S, z) : wall === 1 ? this._v(u, -S, z) : wall === 2 ? this._v(S, u, z) : this._v(-S, u, z)
  }
  _wallNormal(wall) { return wall === 0 ? this._v(0, -1, 0) : wall === 1 ? this._v(0, 1, 0) : wall === 2 ? this._v(-1, 0, 0) : this._v(1, 0, 0) }
  _frame(S, z, th, g) {
    const c = [this._v(-S, -S, z), this._v(S, -S, z), this._v(S, S, z), this._v(-S, S, z)]
    for (let i = 0; i < 4; i++) this._beam(c[i], c[(i + 1) % 4], th, g)
  }
  _boxFrame(c, s, len, z, th, g) {
    // small square tube section hanging in the corridor, kept off the centre line
    if (Math.hypot(c.x, c.y) < 3.0) return
    const p = [[-s, -s], [s, -s], [s, s], [-s, s]].map(([x, y]) => this._v(c.x + x * 0.8, c.y + y * 0.8, z))
    const q = p.map((v) => v.clone().setZ(z - len))
    for (let i = 0; i < 4; i++) { this._beam(p[i], p[(i + 1) % 4], th, g); this._beam(q[i], q[(i + 1) % 4], th, g); this._beam(p[i], q[i], th, 0) }
  }

  _buildTwist() {
    const { rand, q } = this
    const zA = this.z1 + 140, zB = this.z1 - 4
    const N = 8, dz = 2.7
    const nodes = []
    let prev = null
    let k = 0
    for (let z = zA; z > zB; z -= dz, k++) {
      const twist = k * 0.2 + Math.sin(k * 0.17) * 0.5
      const r = 5.3 * (1 + 0.1 * Math.sin(k * 0.55)) * (1 - 0.1 * (z - zA) / (zB - zA) * -1)
      const ring = []
      for (let i = 0; i < N; i++) {
        const a = twist + (i / N) * Math.PI * 2
        ring.push(this._v(Math.cos(a) * r, Math.sin(a) * r, z))
      }
      for (let i = 0; i < N; i++) {
        this._beam(ring[i], ring[(i + 1) % N], 0.07, rand() < 0.75 ? 1 : 0)
        if (prev) {
          this._beam(ring[i], prev[i], 0.05, rand() < 0.55 ? 1 : 0)
          this._beam(ring[i], prev[(i + 1) % N], 0.045, rand() < 0.4 ? 1 : 0)
        }
        if (rand() < 0.8 * q.nodes) nodes.push(ring[i])
      }
      // thin inner hub ring for depth
      if (k % 3 === 0) {
        const r2 = r * 0.55, hub = []
        for (let i = 0; i < 6; i++) { const a = -twist * 1.3 + (i / 6) * Math.PI * 2; hub.push(this._v(Math.cos(a) * r2, Math.sin(a) * r2, z - dz * 0.5)) }
        for (let i = 0; i < 6; i++) this._beam(hub[i], hub[(i + 1) % 6], 0.04, 1)
      }
      prev = ring
    }
    this._twistNodes = nodes
  }

  _flushBeams() {
    const beams = this._beams
    // 1) lit metal beams
    const geo = new THREE.BoxGeometry(1, 1, 1)
    const mat = new THREE.MeshStandardMaterial({ color: 0x8d94a2, metalness: 0.88, roughness: 0.34, envMapIntensity: 0.55, transparent: true })
    const mesh = new THREE.InstancedMesh(geo, mat, beams.length)
    const glowBeams = beams.filter((b) => b.glow)
    const glowGeo = new THREE.BoxGeometry(1, 1, 1)
    const seed = new Float32Array(glowBeams.length * 4)
    const glowMat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    })
    const glowMesh = new THREE.InstancedMesh(glowGeo, glowMat, glowBeams.length)
    const m = new THREE.Matrix4(), qn = new THREE.Quaternion(), pos = new THREE.Vector3(), sc = new THREE.Vector3(), dir = new THREE.Vector3()
    const col = new THREE.Color()
    const place = (target, i, b, thick, grow = 0) => {
      dir.subVectors(b.b, b.a)
      const len = dir.length() + grow
      dir.normalize()
      qn.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir)
      pos.addVectors(b.a, b.b).multiplyScalar(0.5)
      sc.set(thick, thick, len)
      m.compose(pos, qn, sc)
      target.setMatrixAt(i, m)
    }
    beams.forEach((b, i) => {
      place(mesh, i, b, b.t)
      const v = 0.55 + this.rand() * 0.45
      mesh.setColorAt(i, col.setRGB(v, v, v * (0.95 + this.rand() * 0.1)))
    })
    glowBeams.forEach((b, i) => {
      place(glowMesh, i, b, Math.max(0.03, b.t * 0.42), 0.02)
      seed.set([this.rand(), 0.6 + this.rand() * 2.6, 1.0 + this.rand() * 2.2, this.rand()], i * 4)
    })
    glowGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4))
    mesh.instanceMatrix.needsUpdate = true
    glowMesh.instanceMatrix.needsUpdate = true
    mesh.frustumCulled = glowMesh.frustumCulled = false
    this.beamMat = mat
    this.group.add(mesh, glowMesh)
    this._disposables.push(geo, mat, glowGeo, glowMat)

    // 2) nodes of the twisted web (hot spheres)
    const nodes = this._twistNodes
    const ng = new THREE.IcosahedronGeometry(0.2, 1)
    const nseed = new Float32Array(nodes.length * 4)
    ng.setAttribute('aSeed', new THREE.InstancedBufferAttribute(nseed, 4))
    const nm = new THREE.InstancedMesh(ng, glowMat, nodes.length)
    nodes.forEach((p, i) => {
      m.compose(p, new THREE.Quaternion(), sc.setScalar(0.4 + this.rand() * 0.8))
      nm.setMatrixAt(i, m)
      nseed.set([this.rand(), 0.8 + this.rand() * 2, 1.3 + this.rand() * 2.2, this.rand()], i * 4)
    })
    nm.frustumCulled = false
    this.group.add(nm)
    this._disposables.push(ng)
  }

  _buildShards() {
    const { S, z0, z1, rand, q } = this
    const n = q.shards
    const geo = new THREE.BoxGeometry(1, 1, 1)
    const seed = new Float32Array(n * 4)
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    })
    const mesh = new THREE.InstancedMesh(geo, mat, n)
    const m = new THREE.Matrix4(), e = new THREE.Euler(), qn = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3()
    const R = (a, b) => a + (b - a) * rand()
    for (let i = 0; i < n; i++) {
      const z = z0 - Math.pow(rand(), 0.92) * (z0 - z1 + 6)
      // bias toward the walls, never in the central flight tube
      let x, y
      do {
        if (rand() < 0.7) { const w = rand() < 0.5; const c = (rand() < 0.5 ? -1 : 1) * R(S * 0.55, S - 0.2); x = w ? c : R(-S, S); y = w ? R(-S, S) : c }
        else { x = R(-S, S); y = R(-S, S) }
      } while (Math.hypot(x, y) < 2.8)
      const big = rand() < 0.08
      const w = big ? R(0.8, 2.0) : R(0.12, 0.7), h = big ? R(0.3, 0.9) : R(0.05, 0.3)
      const ax = Math.floor(rand() * 3)
      e.set(ax === 0 ? Math.PI / 2 : 0, ax === 1 ? Math.PI / 2 : 0, rand() < 0.3 ? R(-0.5, 0.5) : 0)
      qn.setFromEuler(e)
      m.compose(p.set(x, y, z), qn, s.set(w, h, 0.03))
      mesh.setMatrixAt(i, m)
      seed.set([rand(), R(0.4, 3.2), rand() < 0.1 ? R(4, 7) : R(1.1, 3.0), rand()], i * 4)
    }
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4))
    mesh.frustumCulled = false
    this.group.add(mesh)
    this._disposables.push(geo, mat)
  }

  _buildParticles() {
    const { S, z0, z1, rand, q } = this
    const n = q.particles
    const pos = new Float32Array(n * 3), seed = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) {
      pos.set([(rand() * 2 - 1) * S, (rand() * 2 - 1) * S, z0 - rand() * (z0 - z1)], i * 3)
      seed.set([rand(), 0.6 + rand() * 1.4], i * 2)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 2))
    const m = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: POINT_VERT, fragmentShader: POINT_FRAG,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    })
    const pts = new THREE.Points(g, m)
    pts.frustumCulled = false
    this.group.add(pts)
    this._disposables.push(g, m)
  }

  _buildLights() {
    this.l1 = new THREE.PointLight(0xffffff, 120, 40, 2)
    this.l2 = new THREE.PointLight(0xffffff, 80, 50, 2)
    this.l3 = new THREE.PointLight(0xffffff, 55, 26, 2)
    this.lights.add(this.l1, this.l2, this.l3)
  }

  /* ------------------------------------------------------------------ runtime */
  setOpacity(o) {
    this.opacity = o
    this.uniforms.uOpacity.value = o
    this.beamMat.opacity = o
    this.group.visible = o > 0.003
    this.lights.visible = this.group.visible
    const k = o
    this.l1.intensity = 120 * k; this.l2.intensity = 80 * k; this.l3.intensity = 55 * k
  }

  /**
   * @param {object} s
   * @param {number} s.time      seconds
   * @param {number} s.camZ      camera z, used to follow lights + tint by depth
   * @param {number} [s.roll]    rotation about the tunnel axis (rad)
   * @param {number} [s.fogDensity] must match scene.fog density
   * @param {boolean} [s.reduced] disable blinking for reduced-motion
   */
  update({ time, camZ, roll = 0, fogDensity, reduced = false, redBoost = 0 }) {
    const u = this.uniforms
    u.uTime.value = time
    u.uBlink.value = reduced ? 0 : 1
    u.uRedBoost.value = redBoost
    if (fogDensity != null) u.uFogD.value = fogDensity
    this.group.rotation.z = roll
    const t = clamp01((this.z0 - camZ) / (this.z0 - this.z1))
    this.lights.position.set(0, 0, camZ)
    const tw = 0.88 + 0.12 * Math.sin(time * 9.1) * (reduced ? 0 : 1)
    this.colorAt(t + 0.01, this.l1.color).lerp(WHITE, 0.55)
    this.colorAt(t + 0.05, this.l2.color).lerp(CRIMSON, redBoost * 0.78)
    this.colorAt(t + 0.1, this.l3.color)
    this.l1.position.set(Math.sin(time * 0.7) * 2.5, Math.cos(time * 0.5) * 2, -4)
    this.l2.position.set(-3.5, 3, -20)
    this.l3.position.set(3.5, -3, -12)
    const k = this.opacity * tw
    this.l1.intensity = 120 * k; this.l2.intensity = 80 * this.opacity; this.l3.intensity = 55 * this.opacity
  }

  dispose() {
    this._disposables.forEach((d) => d.dispose?.())
    this.group.traverse((o) => o.isInstancedMesh && o.dispose?.())
  }
}
