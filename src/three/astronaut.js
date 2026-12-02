import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { damp } from './math.js'

const CLIPS = ['floating', 'idle', 'wave', 'moon_walk']

/**
 * Loads the rigged astronaut GLB and exposes a weight-blended pose API.
 * Clips in the file: floating / idle / wave / moon_walk (all loop, no root motion).
 */
export async function loadAstronaut(url, onProgress) {
  const loader = new GLTFLoader()
  loader.setMeshoptDecoder(MeshoptDecoder)
  const gltf = await loader.loadAsync(url, (e) => e.lengthComputable && onProgress?.(e.loaded / e.total))

  const model = gltf.scene
  model.traverse((o) => {
    if (o.isMesh || o.isSkinnedMesh) {
      o.frustumCulled = false            // bounds come from the bind pose, animation leaves them
      const mats = Array.isArray(o.material) ? o.material : [o.material]
      mats.forEach((m) => { m.envMapIntensity = 1; m.side = THREE.FrontSide; darkVisor(m) })
    }
  })

  // centre the model on its own origin so scale/rotation pivot about the torso
  const box = new THREE.Box3().setFromObject(model)
  const c = box.getCenter(new THREE.Vector3())
  const holder = new THREE.Group()
  model.position.set(-c.x, -c.y, -c.z)
  holder.add(model)
  const root = new THREE.Group()
  root.add(holder)

  const mixer = new THREE.AnimationMixer(model)
  const actions = {}
  for (const name of CLIPS) {
    const clip = THREE.AnimationClip.findByName(gltf.animations, name)
    if (!clip) continue
    const a = mixer.clipAction(clip)
    a.setEffectiveWeight(0).play()
    actions[name] = a
  }
  const w = { floating: 1, idle: 0, wave: 0, moon_walk: 0 }

  return {
    root, holder, model, height: box.max.y - box.min.y,
    /** target = [float, idle, wave, moonwalk] weights */
    update(dt, target, speed = 1) {
      const t = { floating: target[0], idle: target[1], wave: target[2], moon_walk: target[3] }
      let sum = 0
      for (const k in w) { w[k] = damp(w[k], t[k], 7, dt); sum += w[k] }
      for (const k in w) actions[k]?.setEffectiveWeight(sum > 1e-4 ? w[k] / sum : k === 'floating' ? 1 : 0)
      mixer.update(dt * speed)
    },
    setEnvIntensity(v) { model.traverse((o) => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => (m.envMapIntensity = v)) }) },
    dispose() { model.traverse((o) => { o.geometry?.dispose?.(); const m = o.material; Array.isArray(m) ? m.forEach((x) => x.dispose()) : m?.dispose?.() }) },
  }
}

/**
 * The source model's visor is a copper mirror: black base, near-zero roughness and a warm brown
 * specular colour (see the helmet material's specular-colour map). Detect exactly that combination
 * (suit stripes have coloured *bases*, rubber parts have neutral specular) and swap in dark blue glass.
 */
function darkVisor(mat) {
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_physical_fragment>',
      `#include <lights_physical_fragment>
       #if defined( IOR ) && defined( USE_SPECULAR )
       {
         float mx = max(specularColorFactor.r, max(specularColorFactor.g, specularColorFactor.b));
         float mn = min(specularColorFactor.r, min(specularColorFactor.g, specularColorFactor.b));
         float warm = smoothstep(1.12, 1.4, specularColorFactor.r / max(specularColorFactor.b, 1e-3)) * smoothstep(0.12, 0.3, (mx - mn) / max(mx, 1e-3));
         float dark = 1.0 - smoothstep(0.03, 0.12, max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)));
         float smooth_ = 1.0 - smoothstep(0.1, 0.3, roughnessFactor);
         float vis = warm * dark * smooth_;
         material.specularColor = mix(material.specularColor, vec3(0.1, 0.12, 0.2), vis);
         material.roughness = mix(material.roughness, 0.06, vis);
       }
       #endif`,
    )
  }
  mat.customProgramCacheKey = () => 'astro-visor-v4'
}
