import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { clamp01, lerp, mulberry32, sstep } from './math.js';

function makeGhostMaterial(uTime, uOpacity, seedOffset) {
  const mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.18, 1.0, 0.72),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
    toneMapped: false,
  });

  mat.customProgramCacheKey = () => 'ghost-hologram-v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uGhostTime = uTime;
    shader.uniforms.uGhostOp = uOpacity;
    shader.uniforms.uGhostSeed = { value: seedOffset };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uGhostTime;
         uniform float uGhostSeed;
         varying vec3 vGhostWorld;
         varying vec3 vGhostNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float glitchTrig = step(0.92, sin(uGhostTime * 5.3 + uGhostSeed * 31.0));
         float sliceY = floor(transformed.y * 14.0 + uGhostTime * 4.0);
         float sliceJitter = sin(sliceY * 43.17 + uGhostTime * 19.0) * 0.18;
         transformed.x += sliceJitter * glitchTrig;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vec4 gWp = vec4(transformed, 1.0);
         #ifdef USE_SKINNING
           gWp = bindMatrixInverse * gWp;
           gWp = boneMatX * gWp * skinWeight.x + boneMatY * gWp * skinWeight.y + boneMatZ * gWp * skinWeight.z + boneMatW * gWp * skinWeight.w;
           gWp = bindMatrix * gWp;
         #endif
         vGhostWorld = (modelMatrix * gWp).xyz;
         vGhostNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uGhostTime;
         uniform float uGhostOp;
         uniform float uGhostSeed;
         varying vec3 vGhostWorld;
         varying vec3 vGhostNormal;`
      )
      .replace(
        '#include <dithering_fragment>',
        `vec3 viewDir = normalize(cameraPosition - vGhostWorld);
         float fresnel = pow(1.0 - abs(dot(normalize(vGhostNormal), viewDir)), 2.2);
         float scan = 0.58 + 0.42 * sin(vGhostWorld.y * 28.0 - uGhostTime * 9.5 + uGhostSeed * 6.28);
         float flicker = 0.72 + 0.28 * sin(uGhostTime * 17.0 + uGhostSeed * 19.3) * sin(uGhostTime * 7.1 + uGhostSeed);
         vec3 holoCol = mix(vec3(0.08, 0.92, 0.62), vec3(0.32, 1.15, 1.05), fresnel);
         float alpha = (0.16 + fresnel * 0.88) * scan * flicker * uGhostOp;
         gl_FragColor = vec4(holoCol * (0.85 + fresnel * 1.35) * alpha, clamp(alpha, 0.0, 1.0));
         #include <dithering_fragment>`
      );
  };

  return mat;
}

/**
 * Loads lightweight ghost.glb and creates translucent green hologram clones drifting through the tunnel.
 */
export async function createGhosts(url = '/models/ghost.glb', { count = 8 } = {}) {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(url);

  const rootGroup = new THREE.Group();
  rootGroup.visible = false;

  const uTime = { value: 0 };
  const rand = mulberry32(808);
  const R = (a, b) => a + (b - a) * rand();

  const clips = gltf.animations || [];
  const floatClip = THREE.AnimationClip.findByName(clips, 'floating') || clips[0];
  const idleClip = THREE.AnimationClip.findByName(clips, 'idle') || clips[0];

  const box = new THREE.Box3().setFromObject(gltf.scene);
  const center = box.getCenter(new THREE.Vector3());

  const ghosts = [];
  for (let i = 0; i < count; i++) {
    const clone = cloneSkeleton(gltf.scene);
    clone.position.set(-center.x, -center.y, -center.z);

    const holder = new THREE.Group();
    holder.add(clone);

    const uOpacity = { value: 0 };
    const mat = makeGhostMaterial(uTime, uOpacity, i * 1.37);
    const mats = [mat];

    clone.traverse((o) => {
      if (o.isMesh || o.isSkinnedMesh) {
        o.frustumCulled = false;
        o.material = mat;
      }
    });

    const mixer = new THREE.AnimationMixer(clone);
    const clip = i % 3 === 0 && idleClip ? idleClip : floatClip;
    if (clip) {
      const action = mixer.clipAction(clip);
      action.time = R(0, clip.duration || 3);
      action.timeScale = R(0.5, 1.3);
      action.play();
    }

    // Spawn staggered along the tunnel outside the center cylinder (r >= 1.65)
    const angle = (i / count) * Math.PI * 2 + R(-0.4, 0.4);
    const rad = R(1.75, 3.85);
    const bx = Math.cos(angle) * rad;
    const by = Math.sin(angle) * rad;
    const bz = i < 2 ? lerp(-95, -155, i) : lerp(-135, -296, (i - 2) / Math.max(1, count - 3));

    const startP = i === 0 ? 0.38 : i === 1 ? 0.40 : lerp(0.45, 0.54, (i - 2) / Math.max(1, count - 3));
    const dirWallX = Math.sign(bx || 1);
    const dirWallY = Math.sign(by || 1);

    holder.position.set(bx, by, bz);
    holder.scale.setScalar(R(0.82, 1.08));
    holder.rotation.set(R(-0.25, 0.25), R(-0.8, 0.8), R(-0.35, 0.35));
    rootGroup.add(holder);

    ghosts.push({
      holder,
      mixer,
      mat,
      mats,
      uOpacity,
      bx,
      by,
      bz,
      startP,
      dirWallX,
      dirWallY,
      phase: R(0, Math.PI * 2),
      yawTarget: Math.atan2(-bx, 6),
    });
  }

  return {
    group: rootGroup,
    setWarmup(on) {
      rootGroup.visible = on;
      for (let i = 0; i < ghosts.length; i++) {
        ghosts[i].holder.visible = on;
        ghosts[i].uOpacity.value = on ? 0.5 : 0;
      }
    },
    update({ time, dt, p, camZ, reduced = false }) {
      const active = p >= 0.375 && p <= 0.67;
      rootGroup.visible = active;
      if (!active) return;

      uTime.value = time;
      const stepDt = Math.min(0.05, Math.max(0.001, dt || 0.016));
      const pressGlass = sstep(0.57, 0.625, p);
      const endFade = 1 - sstep(0.635, 0.665, p);

      for (let i = 0; i < ghosts.length; i++) {
        const g = ghosts[i];
        const appear = sstep(g.startP, Math.min(0.58, g.startP + 0.055), p);
        const op = clamp01(appear * endFade) * (reduced ? 0.32 : 0.78);
        g.uOpacity.value = op;
        g.holder.visible = op > 0.01;
        if (!g.holder.visible) continue;

        if (!reduced) g.mixer.update(stepDt);

        const driftAge = Math.max(0, p - g.startP) / 0.22;
        const wallDriftX = g.bx + g.dirWallX * Math.min(1.6, driftAge * 1.4);
        const wallDriftY = g.by + g.dirWallY * Math.min(1.3, driftAge * 1.1);
        const reachZ = lerp(g.bz, -301 + (i % 3) * 2.2, pressGlass * 0.72) + (reduced ? 0 : driftAge * 14);

        const wobbleX = reduced ? 0 : Math.sin(time * 1.3 + g.phase) * 0.24;
        const wobbleY = reduced ? 0 : Math.cos(time * 1.1 + g.phase * 1.3) * 0.28;

        g.holder.position.set(
          THREE.MathUtils.clamp(wallDriftX + wobbleX, -4.6, 4.6),
          THREE.MathUtils.clamp(wallDriftY + wobbleY, -4.6, 4.6),
          Math.min(camZ - 4.5, reachZ)
        );
        g.holder.rotation.y = lerp(g.holder.rotation.y, g.yawTarget, 0.04);
      }
    },
    dispose() {
      rootGroup.traverse((o) => {
        o.geometry?.dispose?.();
      });
      ghosts.forEach((g) => g.mats.forEach((m) => m.dispose()));
    },
  };
}
