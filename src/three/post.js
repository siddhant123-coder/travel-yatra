import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'

/**
 * One fullscreen pass doing: velocity radial blur, radial chromatic aberration,
 * spectral lens ring, white-lavender flash, vignette and film grain.
 */
const FXShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 }, uAspect: { value: 1 },
    uBlur: { value: 0 }, uCA: { value: 0.002 },
    uRing: { value: 0 }, uRingR: { value: 0.62 }, uRingW: { value: 0.05 },
    uFlash: { value: 0 }, uFlashColor: { value: new THREE.Color(0.98, 0.99, 1.0) },
    uVig: { value: 0.35 }, uGrain: { value: 0.025 },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime, uAspect, uBlur, uCA, uRing, uRingR, uRingW, uFlash, uVig, uGrain;
    uniform vec3 uFlashColor;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    vec3 ca(vec2 uv, vec2 c, float amt){
      return vec3(texture2D(tDiffuse, uv + c * amt).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - c * amt).b);
    }
    void main(){
      vec2 c = vUv - 0.5;
      vec2 cc = c * vec2(uAspect, 1.0);
      float r = length(cc);
      float amt = uCA * (0.35 + r * r * 3.0);
      vec3 col;
      float blur = uBlur + uFlash * 0.35;
      if (blur > 0.002) {
        col = vec3(0.0);
        const int N = 9;
        for (int i = 0; i < N; i++) {
          float t = float(i) / float(N - 1);
          col += ca(vUv - c * t * blur, c, amt);
        }
        col /= float(N);
      } else {
        col = ca(vUv, c, amt);
      }
      // spectral lens ring: red outside -> violet inside, brighter on one side
      if (uRing > 0.001) {
        float d = (r - uRingR) / uRingW;
        float ang = atan(cc.y, cc.x);
        vec3 spec = 0.5 + 0.5 * cos(6.2831 * (vec3(0.0, 0.33, 0.67) + d * 0.42 + 0.5));
        float m = exp(-d * d * 1.4);
        float arc = 0.55 + 0.45 * sin(ang * 2.0 + uTime * 0.35) * sin(ang - uTime * 0.2);
        col += spec * m * arc * uRing * 0.9;
        col += vec3(0.35, 0.55, 1.0) * exp(-d * d * 0.12) * uRing * 0.05;
      }
      // flash: wash to lavender white with soft blobs
      if (uFlash > 0.001) {
        float n = 0.85 + 0.15 * sin(c.x * 9.0 + uTime * 2.0) * sin(c.y * 7.0 - uTime * 1.5);
        col = mix(col, uFlashColor * (1.2 + 0.4 * n), clamp(uFlash * 1.1, 0.0, 1.0));
      }
      col *= 1.0 - uVig * smoothstep(0.35, 0.95, r);
      col += (hash(vUv * 1024.0 + uTime) - 0.5) * uGrain;
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }`,
}

export function createPost(renderer, scene, camera, { samples = 4, bloomScale = 0.5 } = {}) {
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples })
  const composer = new EffectComposer(renderer, rt)
  composer.addPass(new RenderPass(scene, camera))

  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.8, 0.55, 1.0)
  const origSize = bloom.setSize.bind(bloom)
  bloom.setSize = (w, h) => origSize(Math.max(2, Math.ceil(w * bloomScale)), Math.max(2, Math.ceil(h * bloomScale)))
  composer.addPass(bloom)

  const fx = new ShaderPass(FXShader)
  composer.addPass(fx)
  composer.addPass(new OutputPass())

  return {
    composer, bloom, fx, u: fx.uniforms,
    setSize(w, h, dpr) {
      composer.setPixelRatio(dpr)
      composer.setSize(w, h)
      fx.uniforms.uAspect.value = w / h
    },
    render(dt, time) { fx.uniforms.uTime.value = time; composer.render(dt) },
    dispose() { composer.dispose?.(); rt.dispose() },
  }
}
