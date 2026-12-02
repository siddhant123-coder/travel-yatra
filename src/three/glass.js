import * as THREE from 'three';
import { Delaunay } from 'd3-delaunay';
import { clamp01, lerp, mulberry32, sstep } from './math.js';

const PANE_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vNormal;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const PANE_FRAG = /* glsl */ `
uniform float uOpacity;
uniform float uCrack;
uniform float uTime;
uniform vec2 uImpact;
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vNormal;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

// Radial spiderweb + Voronoi edge crack field around uImpact
float crackPattern(vec2 uv, vec2 imp, float k) {
  if (k <= 0.001) return 0.0;
  vec2 d = uv - imp;
  float r = length(d);
  float a = atan(d.y, d.x);

  // Voronoi cells in polar-warped space for sharp jagged fracture seams
  vec2 p = d * 11.0;
  vec2 ip = floor(p);
  vec2 fp = fract(p);
  float d1 = 8.0, d2 = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 rnd = vec2(hash21(ip + g), hash21(ip + g + 17.3));
      vec2 off = g + rnd * 0.85 - fp;
      float dist = length(off);
      if (dist < d1) { d2 = d1; d1 = dist; }
      else if (dist < d2) { d2 = dist; }
    }
  }
  float voronoiEdge = 1.0 - smoothstep(0.012, 0.045, d2 - d1);

  // Radial jagged rays from impact
  float raySeed = sin(a * 14.0 + r * 6.0) * sin(a * 7.0 - r * 3.0);
  float radial = smoothstep(0.92, 0.995, abs(raySeed)) * (1.0 - smoothstep(0.0, 0.95, r));

  // Propagation radius expands rapidly with uCrack
  float radiusMask = 1.0 - smoothstep(k * 0.95 - 0.12, k * 0.95 + 0.02, r);
  float coreImpact = 1.0 - smoothstep(0.0, 0.06 * k + 0.015, r);
  return clamp((voronoiEdge * 0.9 + radial * 0.85 + coreImpact * 1.4) * radiusMask, 0.0, 1.0);
}

void main() {
  vec3 V = normalize(cameraPosition - vWorld);
  float fres = pow(1.0 - abs(dot(normalize(vNormal), V)), 2.4);
  float sweep = exp(-pow((vUv.x + vUv.y * 0.6 - 0.85 + sin(uTime * 0.4) * 0.05) * 4.2, 2.0));
  float crack = crackPattern(vUv, uImpact, uCrack);

  vec3 glassCol = vec3(0.06, 0.14, 0.28) + vec3(0.32, 0.68, 1.0) * (fres * 0.85 + sweep * 0.22);
  vec3 crackCol = vec3(1.15, 1.35, 1.6);
  vec3 col = mix(glassCol, crackCol, crack);

  float edgeFrame = smoothstep(0.45, 0.5, max(abs(vUv.x - 0.5), abs(vUv.y - 0.5)));
  float alpha = clamp((0.24 + fres * 0.52 + sweep * 0.16 + crack * 0.88 + edgeFrame * 0.3) * uOpacity, 0.0, 1.0);
  gl_FragColor = vec4(col, alpha);
}`;

const SHARD_VERT = /* glsl */ `
attribute vec3 aCenter;
attribute vec3 aRandom;
uniform float uBreak;
varying float vFres;
varying vec3 vColorSeed;

mat3 rotAxis(vec3 axis, float angle) {
  vec3 a = normalize(axis);
  float s = sin(angle);
  float c = cos(angle);
  float oc = 1.0 - c;
  return mat3(
    oc * a.x * a.x + c,         oc * a.x * a.y - a.z * s, oc * a.z * a.x + a.y * s,
    oc * a.x * a.y + a.z * s,   oc * a.y * a.y + c,       oc * a.y * a.z - a.x * s,
    oc * a.z * a.x - a.y * s,   oc * a.y * a.z + a.x * s, oc * a.z * a.z + c
  );
}

void main() {
  vec3 localPos = position - aCenter;
  vec3 spinAxis = normalize(aRandom * 2.0 - 1.0 + vec3(0.1, 0.3, 0.2));
  float spinAng = uBreak * (4.0 + aRandom.z * 9.0);
  mat3 R = rotAxis(spinAxis, spinAng);

  vec3 spun = R * localPos;
  vec3 outwardDir = normalize(vec3(aCenter.xy * 1.1 + (aRandom.xy - 0.5) * 1.4, 2.2 + aRandom.z * 2.4));
  float burstDist = pow(uBreak, 0.82) * (10.0 + aRandom.x * 26.0);
  vec3 displaced = aCenter + spun + outwardDir * burstDist;

  vec3 nWorld = normalize(mat3(modelMatrix) * (R * normal));
  vec4 wp = modelMatrix * vec4(displaced, 1.0);
  vec3 V = normalize(cameraPosition - wp.xyz);
  vFres = pow(1.0 - abs(dot(nWorld, V)), 1.6);
  vColorSeed = aRandom;

  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const SHARD_FRAG = /* glsl */ `
uniform float uBreak;
varying float vFres;
varying vec3 vColorSeed;
void main() {
  float fade = 1.0 - smoothstep(0.68, 1.0, uBreak);
  vec3 tint = mix(vec3(0.48, 0.78, 1.25), vec3(1.15, 1.32, 1.55), vFres);
  float glint = 0.75 + 0.5 * vColorSeed.y;
  gl_FragColor = vec4(tint * glint, clamp((0.42 + vFres * 0.55) * fade, 0.0, 1.0));
}`;

function buildVoronoiShardsGeometry(shardCount, zPos) {
  const rand = mulberry32(4242);
  const R = (a, b) => a + (b - a) * rand();
  const HALF = 7.0;

  // Bias extra Voronoi seeds near center impact so shards look realistically finer at break point
  const pts = [];
  for (let i = 0; i < shardCount; i++) {
    const tight = i < shardCount * 0.45;
    const x = tight ? R(-2.8, 2.8) : R(-HALF, HALF);
    const y = tight ? R(-2.8, 2.8) : R(-HALF, HALF);
    pts.push([x, y]);
  }

  const voronoi = Delaunay.from(pts).voronoi([-HALF, -HALF, HALF, HALF]);
  const positions = [];
  const normals = [];
  const centers = [];
  const randoms = [];

  for (let i = 0; i < pts.length; i++) {
    const poly = voronoi.cellPolygon(i);
    if (!poly || poly.length < 4) continue; // closed polygon repeats first vertex

    const verts = poly.slice(0, -1);
    let cx = 0;
    let cy = 0;
    verts.forEach(([vx, vy]) => {
      cx += vx;
      cy += vy;
    });
    cx /= verts.length;
    cy /= verts.length;

    const rSeed = [rand(), rand(), rand()];
    const pushTri = (ax, ay, az, bx, by, bz, cx3, cy3, cz3, nx, ny, nz) => {
      positions.push(ax, ay, az, bx, by, bz, cx3, cy3, cz3);
      normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
      centers.push(cx, cy, zPos, cx, cy, zPos, cx, cy, zPos);
      randoms.push(...rSeed, ...rSeed, ...rSeed);
    };

    for (let j = 1; j < verts.length - 1; j++) {
      const [x0, y0] = verts[0];
      const [x1, y1] = verts[j];
      const [x2, y2] = verts[j + 1];
      // Front face & slightly offset back face for crisp double-sided glass sparkle
      pushTri(x0, y0, zPos, x1, y1, zPos, x2, y2, zPos, 0, 0, 1);
      pushTri(x0, y0, zPos - 0.04, x2, y2, zPos - 0.04, x1, y1, zPos - 0.04, 0, 0, -1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('aCenter', new THREE.Float32BufferAttribute(centers, 3));
  geo.setAttribute('aRandom', new THREE.Float32BufferAttribute(randoms, 3));
  return geo;
}

/**
 * Tunnel-end glass barrier: fades in (p 0.58-0.62), spiderweb cracks + shake (0.62-0.64),
 * one-draw-call Voronoi shatter explosion (0.64-0.68), and ambient floating room shards (0.68-0.88).
 */
export function createGlass({ shardCount = 96, fragmentCount = 200, endZ = -308 } = {}) {
  const group = new THREE.Group();

  // 1) Glass barrier pane
  const paneUniforms = {
    uOpacity: { value: 0 },
    uCrack: { value: 0 },
    uTime: { value: 0 },
    uImpact: { value: new THREE.Vector2(0.48, 0.52) },
  };
  const paneMat = new THREE.ShaderMaterial({
    uniforms: paneUniforms,
    vertexShader: PANE_VERT,
    fragmentShader: PANE_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const paneGeo = new THREE.PlaneGeometry(14.5, 14.5);
  const paneMesh = new THREE.Mesh(paneGeo, paneMat);
  paneMesh.position.set(0, 0, endZ);
  paneMesh.visible = false;
  paneMesh.frustumCulled = false;
  group.add(paneMesh);

  // 2) Single-draw-call Voronoi shatter burst mesh
  const shardUniforms = {
    uBreak: { value: 0 },
  };
  const shardMat = new THREE.ShaderMaterial({
    uniforms: shardUniforms,
    vertexShader: SHARD_VERT,
    fragmentShader: SHARD_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const shardGeo = buildVoronoiShardsGeometry(shardCount, endZ);
  const shardMesh = new THREE.Mesh(shardGeo, shardMat);
  shardMesh.visible = false;
  shardMesh.frustumCulled = false;
  group.add(shardMesh);

  // 3) Thin drifting glass triangles/slivers suspended inside the cobalt blue room
  const rand = mulberry32(991);
  const R = (a, b) => a + (b - a) * rand();
  const fragGeo = new THREE.BufferGeometry();
  fragGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([-0.14, -0.34, 0, 0.18, -0.26, 0, -0.02, 0.42, 0], 3)
  );
  fragGeo.computeVertexNormals();
  const fragMat = new THREE.MeshPhysicalMaterial({
    color: 0xcbe4ff,
    emissive: 0x3b82f6,
    emissiveIntensity: 0.45,
    metalness: 0.9,
    roughness: 0.08,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const fragMesh = new THREE.InstancedMesh(fragGeo, fragMat, fragmentCount);
  fragMesh.visible = false;
  fragMesh.frustumCulled = false;
  group.add(fragMesh);

  const fragSpecs = Array.from({ length: fragmentCount }, () => {
    const angle = R(0, Math.PI * 2);
    const rad = R(1.4, 6.2);
    return {
      x: Math.cos(angle) * rad,
      y: Math.sin(angle) * rad * 0.85,
      z: R(-334, -478),
      rx: R(0, 6.28),
      ry: R(0, 6.28),
      rz: R(0, 6.28),
      spin: R(0.25, 1.1),
      sx: R(0.22, 0.95),
      sy: R(0.45, 2.2),
      ph: R(0, 6.28),
    };
  });

  const dummy = new THREE.Object3D();
  const shakeOffset = { x: 0, y: 0 };

  return {
    group,
    shakeOffset,
    setWarmup(on) {
      group.visible = on;
      paneMesh.visible = on;
      shardMesh.visible = on;
      fragMesh.visible = on;
      fragMat.opacity = on ? 0.5 : 0;
      if (on) {
        paneUniforms.uOpacity.value = 0.5;
        paneUniforms.uCrack.value = 0.5;
        shardUniforms.uBreak.value = 0.25;
      }
    },
    update({ p, time, reduced = false }) {
      // Pane visible from 0.57 until shatter at 0.644
      const paneFadeIn = sstep(0.57, 0.605, p);
      const preBreak = p < 0.644;
      paneMesh.visible = paneFadeIn > 0.01 && preBreak;
      if (paneMesh.visible) {
        paneUniforms.uOpacity.value = paneFadeIn;
        paneUniforms.uCrack.value = reduced ? sstep(0.618, 0.642, p) * 0.5 : sstep(0.618, 0.642, p);
        paneUniforms.uTime.value = time;
      }

      // Impact tremble right during crack propagation (0.618..0.648)
      const crackShake = reduced ? 0 : sstep(0.618, 0.638, p) * (1 - sstep(0.638, 0.656, p));
      shakeOffset.x = Math.sin(time * 58.0) * 0.14 * crackShake;
      shakeOffset.y = Math.cos(time * 49.0) * 0.11 * crackShake;

      // Voronoi burst shatter: fires once at tunnel glass break (0.64..0.70), then re-fires cleanly at domain breakout (0.872..0.925)!
      const break1 = clamp01((p - 0.64) / 0.062);
      const break2 = clamp01((p - 0.872) / 0.055);
      const useBreak2 = p >= 0.87;
      const breakT = useBreak2 ? break2 : break1;
      shardMesh.position.z = useBreak2 ? -170 : 0; // second breakout happens near the cobalt domain camera (-480 - -308)
      shardMesh.visible = breakT > 0.001 && breakT < 1.0;
      if (shardMesh.visible) {
        shardUniforms.uBreak.value = breakT;
      }

      // Blue corridor drifting thin fragments (0.655..0.895)
      const fragOp = sstep(0.655, 0.695, p) * (1 - sstep(0.855, 0.895, p));
      fragMesh.visible = fragOp > 0.01;
      fragMat.opacity = fragOp * 0.72;
      if (fragMesh.visible) {
        for (let i = 0; i < fragmentCount; i++) {
          const f = fragSpecs[i];
          const bob = reduced ? 0 : Math.sin(time * 0.7 + f.ph) * 0.35;
          dummy.position.set(f.x, f.y + bob, f.z);
          if (reduced) {
            dummy.rotation.set(f.rx, f.ry, f.rz);
          } else {
            dummy.rotation.set(
              f.rx + time * f.spin * 0.4,
              f.ry + time * f.spin * 0.55,
              f.rz + time * f.spin * 0.3
            );
          }
          dummy.scale.set(f.sx, f.sy, 1);
          dummy.updateMatrix();
          fragMesh.setMatrixAt(i, dummy.matrix);
        }
        fragMesh.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() {
      paneGeo.dispose();
      paneMat.dispose();
      shardGeo.dispose();
      shardMat.dispose();
      fragGeo.dispose();
      fragMat.dispose();
    },
  };
}
