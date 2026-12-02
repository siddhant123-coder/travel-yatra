import * as THREE from 'three';

const ARM_NAMES = ['L_Clevicle', 'L_Arm', 'L_Elbow', 'L_Wrist', 'R_Clevicle', 'R_Arm', 'R_Elbow', 'R_Wrist'];
const BODY_NAMES = ['Spine_1', 'Spine_2', 'Spine_3', 'L_Thigh', 'L_Knee', 'L_Ankle', 'R_Thigh', 'R_Knee', 'R_Ankle'];
const HEAD_NAMES = ['neck', 'head'];

/** Resolve GLB bone by exact name or stripped numeric suffix (e.g. "head" matches "head.42"). */
export function findBone(root, baseName) {
  const exact = root.getObjectByName(baseName);
  if (exact) return exact;
  let found = null;
  root.traverse((obj) => {
    if (found) return;
    if (obj.name && obj.name.replace(/[._]\d+$/, '') === baseName) {
      found = obj;
    }
  });
  return found;
}

/**
 * Secondary weightless limb ragdoll + natural knee/hip folding during window/domain leaps.
 * Verified bone axes in astronaut.glb:
 * - Thighs & Knees run along +X: rotation.z > 0 lifts thigh forward (+Z), rotation.z < 0 folds knee back (-Z).
 */
export function createLimp(model) {
  const tracked = [];
  let randSeed = 17.3;
  const nextRand = () => {
    randSeed = (randSeed * 9301 + 49297) % 233280;
    return randSeed / 233280;
  };

  const registerGroup = (names, amp) => {
    for (const name of names) {
      const bone = findBone(model, name);
      if (!bone) continue;
      tracked.push({
        bone,
        name,
        amp,
        prevAnimX: bone.rotation.x,
        prevAnimY: bone.rotation.y,
        prevAnimZ: bone.rotation.z,
        lagX: 0,
        lagY: 0,
        lagZ: 0,
        velX: 0,
        velY: 0,
        velZ: 0,
        p0: nextRand() * Math.PI * 2,
        p1: nextRand() * Math.PI * 2,
        p2: nextRand() * Math.PI * 2,
        f0: 0.55 + nextRand() * 0.45,
        f1: 1.05 + nextRand() * 0.65,
        f2: 1.75 + nextRand() * 0.85,
      });
    }
  };

  registerGroup(ARM_NAMES, 0.5);
  registerGroup(BODY_NAMES, 0.35);
  registerGroup(HEAD_NAMES, 0.4);

  let clock = 0;

  return {
    /**
     * @param {number} dt frame delta seconds
     * @param {number} limpAmt 0..1 weightless ragdoll flail inside tunnel
     * @param {number} reachPush 0..1 arm brace before glass impact
     * @param {number} jumpAmt 0..1 natural asymmetric knee-tuck leap out of windows / domains
     */
    update(dt, limpAmt = 0, reachPush = 0, jumpAmt = 0) {
      const amt = Number.isFinite(limpAmt) ? Math.min(1, Math.max(0, limpAmt)) : 0;
      const jmp = Number.isFinite(jumpAmt) ? Math.min(1, Math.max(0, jumpAmt)) : 0;
      const stepDt = Math.min(0.05, Math.max(0.0005, dt || 0.016));
      clock += stepDt;

      const stiffness = 26;
      const damping = 7.2;

      for (let i = 0; i < tracked.length; i++) {
        const b = tracked[i];
        const ax = b.bone.rotation.x;
        const ay = b.bone.rotation.y;
        const az = b.bone.rotation.z;

        const dx = ax - b.prevAnimX;
        const dy = ay - b.prevAnimY;
        const dz = az - b.prevAnimZ;
        b.prevAnimX = ax;
        b.prevAnimY = ay;
        b.prevAnimZ = az;

        let offX = 0;
        let offY = 0;
        let offZ = 0;

        if (amt > 1e-4) {
          b.lagX -= dx;
          b.lagY -= dy;
          b.lagZ -= dz;

          const springStep = (lag, vel) => {
            const force = -stiffness * lag - damping * vel;
            const nextVel = vel + force * stepDt;
            const nextLag = THREE.MathUtils.clamp(lag + nextVel * stepDt, -0.45, 0.45);
            return [nextLag, nextVel];
          };

          [b.lagX, b.velX] = springStep(b.lagX, b.velX);
          [b.lagY, b.velY] = springStep(b.lagY, b.velY);
          [b.lagZ, b.velZ] = springStep(b.lagZ, b.velZ);

          const nX =
            (Math.sin(clock * b.f0 + b.p0) * 0.5 +
              Math.sin(clock * b.f1 + b.p1) * 0.32 +
              Math.sin(clock * b.f2 + b.p2) * 0.18) *
            b.amp;
          const nY =
            (Math.cos(clock * b.f0 * 0.87 + b.p1) * 0.48 +
              Math.sin(clock * b.f1 * 1.13 + b.p2) * 0.34 +
              Math.cos(clock * b.f2 * 0.79 + b.p0) * 0.18) *
            b.amp *
            0.75;
          const nZ =
            (Math.sin(clock * b.f0 * 1.07 + b.p2) * 0.5 +
              Math.cos(clock * b.f1 * 0.91 + b.p0) * 0.32 +
              Math.sin(clock * b.f2 * 1.19 + b.p1) * 0.18) *
            b.amp *
            0.85;

          const isArmReach = b.name === 'L_Arm' || b.name === 'R_Arm';
          const isLeft = b.name.startsWith('L_');
          const braceX = isArmReach ? -0.48 * reachPush : 0;
          const braceZ = isArmReach ? (isLeft ? -0.25 : 0.25) * reachPush : 0;

          offX += (b.lagX * 0.65 + nX + braceX) * amt;
          offY += (b.lagY * 0.65 + nY) * amt;
          offZ += (b.lagZ * 0.65 + nZ + braceZ) * amt;
        } else {
          b.lagX = b.lagY = b.lagZ = 0;
          b.velX = b.velY = b.velZ = 0;
        }

        // Real anatomical leg-folding & leap crouch (also keeps legs slightly organic in tunnel float)
        const tuck = Math.max(jmp, amt * 0.42);
        if (tuck > 1e-4) {
          if (b.name === 'L_Thigh') offZ += 0.62 * tuck;
          else if (b.name === 'R_Thigh') offZ += 0.38 * tuck;
          else if (b.name === 'L_Knee') offZ -= 0.98 * tuck;
          else if (b.name === 'R_Knee') offZ -= 0.72 * tuck;
          else if (b.name === 'L_Ankle') offZ += 0.26 * tuck;
          else if (b.name === 'R_Ankle') offZ += 0.2 * tuck;
          else if (b.name === 'Spine_1' || b.name === 'Spine_2') offX += 0.12 * jmp;
        }

        if (amt > 1e-4 || tuck > 1e-4) {
          b.bone.rotation.set(ax + offX, ay + offY, az + offZ);
        }
      }
    },
  };
}

/**
 * Uncontrolled 3-axis zero-gravity rig spin with organically varying angular speed.
 */
export function tumble(rig, time, amount) {
  const amt = Number.isFinite(amount) ? Math.min(1, Math.max(0, amount)) : 0;
  if (amt <= 1e-4) return;
  const rx = (0.34 * time + 0.45 * Math.sin(time * 0.42) + 0.22 * Math.cos(time * 0.77)) * amt;
  const ry = (0.48 * time + 0.62 * Math.sin(time * 0.31 + 1.1) + 0.26 * Math.sin(time * 0.63)) * amt;
  const rz = (0.28 * time + 0.4 * Math.cos(time * 0.39 + 2.3) + 0.18 * Math.sin(time * 0.85)) * amt;
  rig.rotation.set(rx, ry, rz);
}
