import * as THREE from 'three'

/** Soft wide chromatic lens halo behind the astronaut before entering the matrix tunnel. */
export function createHalo() {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: true,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { uOpacity: { value: 1 }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv - 0.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      varying vec2 vUv; uniform float uOpacity, uTime;
      void main(){
        float r = length(vUv) * 2.0;
        float a = atan(vUv.y, vUv.x);
        float k = 0.68 + 0.015 * sin(a * 3.0 + uTime * 0.4);
        float d = (r - k) / 0.115;
        vec3 spec = 0.5 + 0.5 * cos(6.2831 * (vec3(0.0, 0.33, 0.67) + d * 0.38 + 0.45));
        float m = exp(-d * d * 1.1);
        float arc = 0.45 + 0.55 * sin(a * 2.0 - uTime * 0.25);
        vec3 col = (spec * m * arc * 0.16 + vec3(0.18, 0.32, 0.78) * exp(-d * d * 0.12) * 0.02) * uOpacity;
        float edge = 1.0 - smoothstep(0.90, 1.0, r);
        col *= edge;
        gl_FragColor = vec4(col, max(col.r, max(col.g, col.b)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat)
  mesh.renderOrder = -10
  mesh.frustumCulled = false
  return { mesh, mat }
}
