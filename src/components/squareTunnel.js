import * as THREE from 'three';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

/**
 * Square neon lattice matching the Lusion scroll tunnel:
 * thin metal bays, a mirrored floor, and two light colors that
 * shift from cyan to green to red as the camera flies forward.
 * Postprocessing (bloom, radial blur, RGB shift) lives in LusionOutro.
 */
export function createSquareTunnel() {
  const SEG = 52;
  const GAP = 4.4;
  const H = 5.35;
  const LOOP = SEG * GAP;

  const beams = [];
  const lights = [];

  const addBeam = (x, y, z, sx, sy, sz) => {
    beams.push({ x, y, z, sx, sy, sz });
  };
  const addLight = (x, y, z, sx, sy, sz) => {
    lights.push({ x, y, z, sx, sy, sz });
  };

  const TH = 0.062;
  const RING = 0.09;

  // Outer square ring at the front of the bay
  addBeam(0, -H, 0, H * 2, RING, RING);
  addBeam(0, H, 0, H * 2, RING, RING);
  addBeam(-H, 0, 0, RING, H * 2, RING);
  addBeam(H, 0, 0, RING, H * 2, RING);

  // Nested inner square, set back half a bay, reads as a second truss
  const Hi = H * 0.58;
  addBeam(0, -Hi, -GAP * 0.5, Hi * 2, TH * 0.85, TH * 0.85);
  addBeam(0, Hi, -GAP * 0.5, Hi * 2, TH * 0.85, TH * 0.85);
  addBeam(-Hi, 0, -GAP * 0.5, TH * 0.85, Hi * 2, TH * 0.85);
  addBeam(Hi, 0, -GAP * 0.5, TH * 0.85, Hi * 2, TH * 0.85);

  // Braces from the outer corners into the inner square
  const brace = (x1, y1, x2, y2) => {
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    const ang = Math.atan2(dy, dx);
    beams.push({
      x: mx,
      y: my,
      z: -GAP * 0.25,
      sx: len,
      sy: TH * 0.7,
      sz: TH * 0.7,
      ang,
    });
  };
  brace(-H, -H, -Hi, -Hi);
  brace(H, -H, Hi, -Hi);
  brace(H, H, Hi, Hi);
  brace(-H, H, -Hi, Hi);

  // Window grid: lines running down the corridor and one cross rail per wall
  const stops = [-H, -H / 2, 0, H / 2, H];
  for (let i = 0; i < stops.length; i++) {
    const t = stops[i];
    const th = i === 0 || i === stops.length - 1 ? RING * 0.75 : TH;
    addBeam(t, -H, -GAP / 2, th, th, GAP);
    addBeam(t, H, -GAP / 2, th, th, GAP);
    addBeam(-H, t, -GAP / 2, th, th, GAP);
    addBeam(H, t, -GAP / 2, th, th, GAP);
  }
  addBeam(0, -H, -GAP / 2, H * 2, TH, TH);
  addBeam(0, H, -GAP / 2, H * 2, TH, TH);
  addBeam(-H, 0, -GAP / 2, TH, H * 2, TH);
  addBeam(H, 0, -GAP / 2, TH, H * 2, TH);

  // Neon tubes sitting on the rails
  const glow = 0.2;
  for (const y of [-H, H]) {
    for (const x of [-H * 0.5, H * 0.5]) {
      addLight(x, y * 0.98, -GAP * 0.33, glow, glow, 1.35);
    }
  }
  for (const x of [-H, H]) {
    addLight(x * 0.98, 0, -GAP * 0.66, glow, 1.15, glow);
  }

  const beamGeo = new THREE.BoxGeometry(1, 1, 1);
  const beamMat = new THREE.MeshStandardMaterial({
    color: 0x9aa3b2,
    metalness: 0.94,
    roughness: 0.22,
    emissive: 0x071018,
    emissiveIntensity: 0.45,
    envMapIntensity: 1.4,
  });
  const beamMesh = new THREE.InstancedMesh(beamGeo, beamMat, SEG * beams.length);
  beamMesh.frustumCulled = false;

  const reflMat = new THREE.MeshStandardMaterial({
    color: 0x9aa3b2,
    metalness: 0.94,
    roughness: 0.22,
    emissive: 0x071018,
    emissiveIntensity: 0.35,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const reflMesh = new THREE.InstancedMesh(beamGeo, reflMat, SEG * beams.length);
  reflMesh.frustumCulled = false;

  const lightGeo = new THREE.BoxGeometry(1, 1, 1);
  const lightMatA = new THREE.MeshBasicMaterial({
    color: 0x9af6ff,
    toneMapped: false,
    transparent: true,
  });
  const lightMatB = new THREE.MeshBasicMaterial({
    color: 0xff3355,
    toneMapped: false,
    transparent: true,
  });
  const half = Math.ceil(lights.length / 2);
  const countA = SEG * half;
  const countB = SEG * (lights.length - half);
  const lightA = new THREE.InstancedMesh(lightGeo, lightMatA, countA);
  const lightB = new THREE.InstancedMesh(lightGeo, lightMatB, Math.max(1, countB));
  lightA.frustumCulled = false;
  lightB.frustumCulled = false;

  const group = new THREE.Group();
  group.add(beamMesh, reflMesh, lightA, lightB);

  // Rushing dust caught in the lights
  const DUST = 1600;
  const dustGeo = new THREE.BufferGeometry();
  const dustPos = new Float32Array(DUST * 3);
  for (let i = 0; i < DUST; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * H * 1.7;
    dustPos[i * 3 + 1] = (Math.random() - 0.5) * H * 1.7;
    dustPos[i * 3 + 2] = -Math.random() * LOOP;
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({
    size: 0.045,
    color: 0xb6fff2,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  group.add(dust);

  // Dark glass floor so the lattice reads as a reflective corridor
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(H * 2.02, LOOP + GAP),
    new THREE.MeshPhysicalMaterial({
      color: 0x07090e,
      metalness: 1,
      roughness: 0.08,
      clearcoat: 1,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.6,
    })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, -H - 0.04, -LOOP / 2);
  group.add(floor);

  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(H * 2.02, LOOP + GAP),
    new THREE.MeshStandardMaterial({
      color: 0x05060a,
      metalness: 0.86,
      roughness: 0.42,
      envMapIntensity: 0.6,
    })
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, H + 0.04, -LOOP / 2);
  group.add(ceiling);

  const dummy = new THREE.Object3D();
  const colA = new THREE.Color();
  const colB = new THREE.Color();
  const colMetal = new THREE.Color();
  const colEm = new THREE.Color();

  function palette(p) {
    const u = clamp((p - 0.23) / 0.46);
    if (u < 0.32) {
      const t = u / 0.32;
      return {
        a: colA.setHex(0xd7f7ff).lerp(colB.setHex(0x7ef0ff), t),
        b: colB.setHex(0xff4d6a).clone().lerp(colA, 0.85),
        metal: colMetal.setHex(0xb7c0cc),
        em: colEm.setHex(0x123044),
        chaos: t * 0.18,
        spin: t * 0.15,
        lightMix: 0.08,
      };
    }
    if (u < 0.68) {
      const t = (u - 0.32) / 0.36;
      return {
        a: colA.setHex(0x7ef0ff).lerp(colB.setHex(0x5dff78), t),
        b: colB.setHex(0xc6ff6a).clone(),
        metal: colMetal.setHex(0x8ea08a),
        em: colEm.setHex(0x0c2a16),
        chaos: 0.18 + t * 0.72,
        spin: 0.15 + t * 1.35,
        lightMix: 0.15 + t * 0.35,
      };
    }
    const t = (u - 0.68) / 0.32;
    return {
      a: colA.setHex(0x5dff78).lerp(colB.setHex(0xff3358), t),
      b: colB.setHex(0x3dfff0).clone(),
      metal: colMetal.setHex(0x9a8088),
      em: colEm.setHex(0x2a0c14),
      chaos: 0.9 + t * 0.35,
      spin: 1.5 + t * 1.1,
      lightMix: 0.55 + t * 0.4,
    };
  }

  function writeBay(mesh, refl, list, seg, z, ang, idxStart) {
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    let idx = idxStart;
    for (let j = 0; j < list.length; j++) {
      const b = list[j];
      const lx = b.x;
      const ly = b.y;
      const x = lx * c - ly * s;
      const y = lx * s + ly * c;
      const spin = ang + (b.ang || 0);
      dummy.position.set(x, y, b.z + z);
      dummy.rotation.set(0, 0, spin);
      dummy.scale.set(b.sx, b.sy, b.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);

      if (refl) {
        dummy.position.set(x, -2 * H - y, b.z + z);
        dummy.rotation.set(0, 0, -spin);
        dummy.scale.set(b.sx, b.sy, b.sz);
        dummy.updateMatrix();
        refl.setMatrixAt(idx, dummy.matrix);
      }
      idx++;
    }
    return idx;
  }

  function update(p, time, travel) {
    const pal = palette(p);
    const speed = travel * LOOP * 1.15 + time * 0.65;
    let bIdx = 0;
    let aIdx = 0;
    let bLight = 0;
    const lightsA = [];
    const lightsB = [];
    lights.forEach((l, i) => (i < half ? lightsA : lightsB).push(l));

    for (let i = 0; i < SEG; i++) {
      let z = -i * GAP + (speed % LOOP);
      if (z > 10) z -= LOOP;
      const wobble =
        Math.sin(i * 0.85 + time * 0.35) * pal.chaos * 0.42 +
        pal.spin * 0.08;
      bIdx = writeBay(beamMesh, reflMesh, beams, i, z, wobble, bIdx);
      aIdx = writeBay(lightA, null, lightsA, i, z, wobble, aIdx);
      bLight = writeBay(lightB, null, lightsB, i, z, wobble + pal.chaos * 0.2, bLight);
    }

    beamMesh.instanceMatrix.needsUpdate = true;
    reflMesh.instanceMatrix.needsUpdate = true;
    lightA.instanceMatrix.needsUpdate = true;
    lightB.instanceMatrix.needsUpdate = true;

    beamMat.color.copy(pal.metal);
    beamMat.emissive.copy(pal.em);
    reflMat.color.copy(pal.metal);
    lightMatA.color.copy(pal.a);
    lightMatB.color.copy(pal.b);
    lightMatB.opacity = 0.25 + pal.lightMix;
    dustMat.color.copy(pal.a);

    const dustArr = dustGeo.attributes.position.array;
    const drift = 0.85 + travel * 6;
    for (let i = 0; i < DUST; i++) {
      let z = dustArr[i * 3 + 2] + drift;
      if (z > 6) z -= LOOP;
      dustArr[i * 3 + 2] = z;
    }
    dustGeo.attributes.position.needsUpdate = true;

    return pal;
  }

  function dispose() {
    beamGeo.dispose();
    beamMat.dispose();
    reflMat.dispose();
    lightGeo.dispose();
    lightMatA.dispose();
    lightMatB.dispose();
    dustGeo.dispose();
    dustMat.dispose();
    floor.geometry.dispose();
    floor.material.dispose();
    ceiling.geometry.dispose();
    ceiling.material.dispose();
  }

  return { group, update, dispose, H };
}
