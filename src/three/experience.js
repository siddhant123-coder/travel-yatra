import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { clamp01, lerp, sstep, rangeT, damp } from './math.js'
import { TL, WORLD, stretchP, camZ as camZAt, tunnelRoll, flashAmount, astroAt } from './timeline.js'
import { detectQuality } from './quality.js'
import { loadAstronaut } from './astronaut.js'
import { createLimp, findBone, tumble } from './limp.js'
import { createGhosts } from './ghosts.js'
import { createGlass } from './glass.js'
import { createVisorFace } from './visorFace.js'
import { Tunnel } from './Tunnel.js'
import { createBlueRoom } from './blueRoom.js'
import { createStickers } from './stickers.js'
import { createHalo } from './halo.js'
import { createPost } from './post.js'

const POSE_Y = [-0.62, 0.12, 0.12, 0.16]

function createEarthHorizon() {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uOpacity: { value: 1 },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uOpacity;
      uniform float uTime;
      void main() {
        // Curved sunlit Earth horizon across the lower third (matches tablet intro frame)
        vec2 c = vUv - vec2(0.5, -1.24);
        float dist = length(c);
        float radius = 1.62;
        float rim = dist - radius;

        float limb = exp(-pow(rim / 0.035, 2.0));
        float upperGlow = exp(-max(0.0, rim) * 11.0) * step(0.0, rim);
        float belowPlanet = 1.0 - smoothstep(-0.012, 0.012, rim);
        float cloudBand = 0.5 + 0.5 * sin(vUv.x * 14.0 + uTime * 0.15) * cos(vUv.y * 22.0);

        // Starburst solar flare behind helmet in tablet view
        vec2 sunVec = (vUv - vec2(0.5, 0.54)) * vec2(1.0, 1.65);
        float sun = exp(-length(sunVec) * 5.0);
        float rays = exp(-abs(sunVec.y) * 28.0) * exp(-abs(sunVec.x) * 4.5) * 0.45;

        vec3 spaceCol = vec3(0.004, 0.006, 0.014);
        vec3 atmoCol = vec3(0.14, 0.52, 1.0) * upperGlow * 1.15 + vec3(0.68, 0.94, 1.0) * limb * 1.45;
        vec3 planetBody = mix(vec3(0.015, 0.06, 0.18), vec3(0.08, 0.34, 0.72), exp(rim * 4.5) * (0.65 + 0.35 * cloudBand));
        vec3 sunCol = vec3(0.75, 0.9, 1.0) * (sun * 0.36 + rays);

        vec3 col = mix(spaceCol + atmoCol + sunCol, planetBody + atmoCol * 0.55, belowPlanet);
        gl_FragColor = vec4(col * uOpacity, uOpacity);
      }
    `,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(24, 15), mat)
  mesh.position.set(0, -0.4, -13)
  mesh.renderOrder = -20
  mesh.frustumCulled = false
  return { mesh, mat }
}

/**
 * createExperience(canvas, opts)
 */
export function createExperience(canvas, opts = {}) {
  const Q = detectQuality()
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance', stencil: false })
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.toneMappingExposure = 1.0
  renderer.setClearColor(0x000000, 0)

  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.fog = new THREE.FogExp2(0x000000, 0.02)

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 900)
  scene.add(camera)

  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(3, 4, 5)
  const rim = new THREE.DirectionalLight(0x8fb0ff, 1.6); rim.position.set(-4, 2, -3)
  const fill = new THREE.AmbientLight(0xffffff, 0.15)
  const blueFill = new THREE.DirectionalLight(0x3550ff, 0); blueFill.position.set(0, -3, 2)
  camera.add(key, rim, fill, blueFill)

  const earth = createEarthHorizon()
  camera.add(earth.mesh)

  const rig = new THREE.Group()
  camera.add(rig)
  let astro = null
  let limp = null
  let ghosts = null
  let visorFace = null
  let visorAnchor = null

  const halo = createHalo()
  camera.add(halo.mesh)

  const tunnel = new Tunnel({ quality: Q.tunnel, pixelRatio: Math.min(window.devicePixelRatio || 1, Q.maxDpr) })
  scene.add(tunnel.group, tunnel.lights)

  const glass = createGlass({
    shardCount: Q.shardCount,
    fragmentCount: Q.fragmentCount,
    endZ: WORLD.tunnelEndZ,
  })
  scene.add(glass.group)

  const room = createBlueRoom()
  scene.add(room.group, room.lights)

  const stickers = createStickers()
  camera.add(stickers.group)

  const post = createPost(renderer, scene, camera, { samples: Q.samples, bloomScale: Q.bloomScale })

  const bgColor = new THREE.Color(0x000000)
  const cBlack = new THREE.Color(0x000000), cBlue = new THREE.Color(0x1a30ff)
  const cLavenderFlash = new THREE.Color(0.86, 0.85, 1.0)
  const cWhiteFlash = new THREE.Color(1.0, 1.0, 1.0)

  let dpr = Math.min(window.devicePixelRatio || 1, Q.maxDpr)
  let width = 1, height = 1
  function resize() {
    width = Math.max(2, window.innerWidth)
    height = Math.max(2, window.innerHeight)
    const aspect = width / height
    const fov = Math.min(78, (2 * Math.atan(Math.tan((40 * Math.PI) / 360) * Math.max(1, 1.12 / aspect)) * 180) / Math.PI)
    camera.fov = fov; camera.aspect = aspect; camera.updateProjectionMatrix()
    renderer.setPixelRatio(dpr)
    renderer.setSize(width, height, false)
    post.setSize(width, height, dpr)
    stickers.layout(aspect, fov)
  }
  resize()
  const onResize = () => resize()
  window.addEventListener('resize', onResize)

  const pointer = { x: 0, y: 0, tx: 0, ty: 0 }
  const onPointer = (e) => { pointer.tx = (e.clientX / window.innerWidth) * 2 - 1; pointer.ty = -((e.clientY / window.innerHeight) * 2 - 1) }
  window.addEventListener('pointermove', onPointer, { passive: true })

  let disposed = false

  Promise.all([
    loadAstronaut(opts.modelUrl || '/models/astronaut.glb', (f) => opts.onProgress?.(f * 0.72)),
    createGhosts(opts.ghostUrl || '/models/ghost.glb', { count: Q.ghostCount }).catch((err) => {
      console.warn('Ghost model failed to load, continuing without ghosts:', err)
      return null
    }),
  ]).then(([a, g]) => {
    if (disposed) {
      a.dispose()
      g?.dispose()
      return
    }
    astro = a
    rig.add(a.root)
    limp = createLimp(a.model)

    visorFace = createVisorFace()
    visorAnchor = new THREE.Group()
    const headBone = findBone(a.model, 'head') || findBone(a.model, 'Head')
    if (headBone) {
      visorAnchor.position.set(0, 10.6, 4.2)
      visorAnchor.scale.setScalar(38)
      visorAnchor.add(visorFace.mesh)
      headBone.add(visorAnchor)
    } else {
      visorAnchor.position.set(0, 0.75, 0.14)
      visorAnchor.add(visorFace.mesh)
      a.root.add(visorAnchor)
    }

    if (g) {
      ghosts = g
      scene.add(ghosts.group)
    }

    try {
      // Temporarily mark every phase visible behind Loader so renderer.compile() builds ALL GPU shaders upfront
      tunnel.setOpacity(1)
      room.update({ camZ: WORLD.roomStartZ, visible: true, light: 1 })
      ghosts?.setWarmup(true)
      glass.setWarmup(true)
      stickers.group.visible = true
      visorFace.mesh.visible = true
      halo.mesh.visible = true
      earth.mesh.visible = true

      renderer.compile(scene, camera)
      post.render(0.016, 0)

      ghosts?.setWarmup(false)
      glass.setWarmup(false)
      stickers.group.visible = false
      visorFace.mesh.visible = false
      tunnel.setOpacity(0)
      room.update({ camZ: 0, visible: false, light: 0 })
      frame(performance.now())
    } catch {}

    opts.onProgress?.(1)
    opts.onReady?.()
  }).catch((err) => {
    console.error('Astronaut failed to load', err)
    opts.onError?.(err)
  })

  let raf = 0, last = performance.now(), time = 0
  let p = opts.forceP ?? 0, pPrev = p, vel = 0
  let slow = 0, frames = 0, govCool = 0
  let active = opts.forceP != null

  function frame(now) {
    if (!opts.manual && active) raf = requestAnimationFrame(frame)
    else raf = 0
    const dt = Math.min(0.05, Math.max(0.0005, (now - last) / 1000)); last = now; time += dt
    const reduced = Q.reduced

    const target = opts.forceP ?? stretchP(opts.getScroll?.() ?? 0)
    p = opts.forceP != null || reduced ? target : damp(p, target, 16, dt)
    vel = damp(vel, Math.abs(p - pPrev) / dt, 6, dt); pPrev = p
    pointer.x = damp(pointer.x, pointer.tx, 4, dt); pointer.y = damp(pointer.y, pointer.ty, 4, dt)
    const sway = reduced ? 0 : 1

    /* ---- astronaut + limp + leg-folding leaps out of tablet box & matrix domain */
    const [s, x, y, d, yaw, pitch, w0, w1, w2, w3] = astroAt(p)
    const tun = sstep(0.28, 0.34, p) * (1 - sstep(0.62, 0.7, p))
    const limpAmt = reduced ? 0 : sstep(0.28, 0.305, p) * (1 - sstep(0.64, 0.7, p))
    const reachPush = sstep(0.58, 0.625, p) * (1 - sstep(0.64, 0.67, p))

    // Real knee/thigh folding when jumping out of tablet box (0.02..0.14), glass barrier (0.62..0.67), and domain frame (0.855..0.925)!
    const leapWindow = sstep(0.015, 0.06, p) * (1 - sstep(0.095, 0.16, p))
    const leapGlass = sstep(0.615, 0.64, p) * (1 - sstep(0.655, 0.695, p))
    const leapDomain = sstep(0.855, 0.885, p) * (1 - sstep(0.905, 0.935, p))
    const jumpAmt = reduced ? 0 : Math.max(leapWindow, leapGlass, leapDomain)

    if (astro) {
      astro.update(dt, [w0, w1, w2, w3], 1)
      limp?.update(dt, limpAmt, reachPush, jumpAmt)
      const poseY = (w0 * POSE_Y[0] + w1 * POSE_Y[1] + w2 * POSE_Y[2] + w3 * POSE_Y[3]) / Math.max(1e-3, w0 + w1 + w2 + w3)
      astro.holder.position.y = poseY
    }

    const bob = Math.sin(time * 1.2) * 0.09 * sway * (1 - tun * 0.6)
    rig.position.set(x + pointer.x * 0.12, y + bob + pointer.y * 0.06, -d)
    rig.scale.setScalar(s)

    if (limpAmt > 0.01) {
      tumble(rig, time, limpAmt)
    } else {
      const idleYaw = Math.sin(time * 0.5) * 0.28 * (1 - sstep(0.15, 0.3, p)) * sway
      const leapPitch = leapWindow * 0.22 + leapDomain * 0.18
      rig.rotation.set(
        pitch + leapPitch - pointer.y * 0.08,
        yaw + idleYaw + pointer.x * 0.22,
        Math.sin(time * 0.8) * 0.04 * sway,
      )
    }

    /* ---- Earth horizon stays inside tablet box -> sweeps away cleanly BEFORE "STEP INTO A NEW WORLD" (0.145) */
    const earthVis = 1 - sstep(0.06, 0.14)
    earth.mesh.visible = earthVis > 0.01
    if (earth.mesh.visible) {
      earth.mat.uniforms.uOpacity.value = earthVis
      earth.mat.uniforms.uTime.value = time
      earth.mesh.position.y = lerp(-0.35, -4.6, sstep(0.03, 0.14, p))
    }

    /* ---- visor pixel LED face (off < 0.68, loading 0.68..0.72, hearts 0.72..0.86, glitch 0.86..0.90, smile >= 0.90) */
    if (visorFace) {
      let mood = 'off'
      let faceAmt = 0
      if (p >= 0.68 && p < 0.72) {
        mood = 'loading'
        faceAmt = sstep(0.68, 0.695, p)
      } else if (p >= 0.72 && p < 0.86) {
        mood = 'hearts'
        faceAmt = 1
      } else if (p >= 0.86 && p < 0.90) {
        mood = 'glitch'
        faceAmt = 1
      } else if (p >= 0.90) {
        mood = 'smile'
        faceAmt = sstep(0.90, 0.925, p)
      }
      visorFace.update(time, mood, faceAmt)
    }

    /* ---- camera path + glass impact shake */
    const z = camZAt(p)
    glass.update({ p, camZ: z, time, reduced })
    ghosts?.update({ time, dt, p, camZ: z, reduced })

    const moving = sstep(0.3, 0.4, p) * (1 - sstep(0.86, 0.91, p))
    camera.position.set(
      Math.sin(time * 0.6) * 0.25 * moving * sway + pointer.x * 0.3 * moving + glass.shakeOffset.x,
      Math.cos(time * 0.5) * 0.18 * moving * sway + pointer.y * 0.2 * moving + glass.shakeOffset.y,
      z,
    )
    const inBlueRoll = sstep(0.66, 0.72, p) * (1 - sstep(0.84, 0.9, p))
    camera.rotation.z = (0.07 + Math.sin(time * 0.3) * 0.025 * sway) * inBlueRoll

    /* ---- phases */
    const tunnelO = sstep(TL.tunnelFade[0], TL.tunnelFade[1], p) * (1 - sstep(0.642, 0.675, p))
    const inBlue = sstep(0.655, 0.685, p) * (1 - sstep(0.892, 0.906, p))
    const roomVisible = p > 0.64 && p < 0.903
    const finalK = rangeT(0.9, 0.935, p)
    const redBoost = sstep(0.47, 0.51, p) * (1 - sstep(0.61, 0.65, p))

    bgColor.copy(cBlack).lerp(cBlue, inBlue)
    scene.fog.color.copy(bgColor)
    scene.fog.density = lerp(0.02, 0.0105, inBlue)
    const usePost = p >= TL.postOn
    scene.background = usePost ? bgColor : null

    tunnel.setOpacity(tunnelO)
    if (tunnelO > 0.003) {
      tunnel.update({ time, camZ: z, roll: tunnelRoll(p) * sway, fogDensity: scene.fog.density, reduced, redBoost })
    }
    room.group.rotation.z = 0
    room.update({ camZ: z, visible: roomVisible, light: lerp(0.5, 1, inBlue) })
    stickers.update(time, dt, rangeT(0.895, 0.95, p), pointer, reduced)

    scene.environmentIntensity = lerp(lerp(0.95, 0.24, tun), 0.42, inBlue) * (1 + finalK * 0.5)
    key.intensity = lerp(2.4, 1.3, tun) * lerp(1, 0.4, inBlue) * lerp(1, 0.8, finalK)
    rim.intensity = lerp(1.6, 1.0, tun) * lerp(1, 0.35, inBlue)
    blueFill.intensity = inBlue * 0.7

    /* ---- halo (fades in after leaving tablet horizon) */
    {
      const dist = d + 1.6
      const halfH = dist * Math.tan((camera.fov * Math.PI) / 360)
      const grow = 1 + sstep(0.18, 0.34, p) * 1.6
      halo.mesh.position.set(x * 0.45, y * 0.45, -dist)
      halo.mesh.scale.setScalar(halfH * 2.9 * grow)
      halo.mat.uniforms.uOpacity.value = sstep(0.08, 0.15, p) * (1 - sstep(0.26, 0.33, p))
      halo.mat.uniforms.uTime.value = time
      halo.mesh.visible = halo.mat.uniforms.uOpacity.value > 0.004 && !usePost
    }

    /* ---- post uniforms */
    const u = post.u
    const postK = sstep(TL.postOn, 0.34, p)
    const flashMask = p >= 0.615 && p <= 0.715
    const domainBurstFlash = sstep(0.868, 0.884, p) * (1 - sstep(0.892, 0.918, p)) * 0.78
    const flash = (flashMask ? flashAmount(p) : 0) + domainBurstFlash
    const ghostCA = sstep(0.38, 0.48, p) * (1 - sstep(0.62, 0.67, p)) * 0.0032
    u.uFlashColor.value.copy(flashMask || domainBurstFlash > 0.01 ? cWhiteFlash : cLavenderFlash)

    post.bloom.strength = lerp(0.0, 0.55, postK) * lerp(1, 0.55, finalK) * lerp(1, 0.6, inBlue) + flash * 1.2
    post.bloom.radius = 0.55
    post.bloom.threshold = lerp(lerp(1.0, 2.4, inBlue), 1.5, finalK)
    u.uBlur.value = Math.min(0.42, (0.03 * tun + 0.012 * inBlue + vel * 0.45) * postK)
    u.uCA.value = (0.0016 + 0.0035 * tun + ghostCA + 0.0012 * inBlue + vel * 0.012) * (0.2 + 0.8 * postK)
    u.uRing.value = sstep(0.27, 0.34, p) * (1 - sstep(0.5, 0.63, p)) * 0.42
    u.uRingW.value = 0.03
    u.uRingR.value = 0.62 + Math.sin(time * 0.5) * 0.02 * sway
    u.uFlash.value = flash
    u.uVig.value = lerp(0.3, 0.5, tun) * (1 - inBlue * 0.5)
    u.uGrain.value = 0.022

    if (usePost) post.render(dt, time)
    else renderer.render(scene, camera)

    frames++
    if (frames > 90) {
      slow = damp(slow, dt * 1000, 1.2, dt)
      govCool -= dt
      if (slow > 27 && dpr > 1 && govCool <= 0) { dpr = Math.max(1, dpr - 0.25); govCool = 3; resize() }
    }

    opts.onFrame?.({ p, vel, time, tun, inBlue, finalK })
  }
  if (!opts.manual && active) raf = requestAnimationFrame(frame)

  const api = {
    renderer, scene, camera, tunnel, room, stickers, post, glass,
    get ghosts() { return ghosts },
    get astronaut() { return astro },
    get visorAnchor() { return visorAnchor },
    setP(v) { opts.forceP = v },
    setActive(next) {
      const want = opts.forceP != null ? true : Boolean(next)
      if (want === active) return
      active = want
      if (active && !opts.manual && !raf) {
        last = performance.now()
        raf = requestAnimationFrame(frame)
      } else if (!active && raf) {
        cancelAnimationFrame(raf)
        raf = 0
      }
    },
    step(n = 1, dtMs = 33) { for (let i = 0; i < n; i++) { last += 0; frame(last + dtMs) } },
    dispose() {
      disposed = true
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('pointermove', onPointer)
      astro?.dispose(); ghosts?.dispose(); glass.dispose(); visorFace?.dispose()
      earth.mesh.geometry.dispose(); earth.mat.dispose()
      tunnel.dispose(); room.dispose(); stickers.dispose(); post.dispose()
      pmrem.dispose(); renderer.dispose()
    },
  }
  if (opts.debug) window.__astro = api
  return api
}
