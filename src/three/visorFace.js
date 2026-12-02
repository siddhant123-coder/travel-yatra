import * as THREE from 'three';

const W = 64;
const H = 32;

const HEART_7X7 = [
  '0110110',
  '1111111',
  '1111111',
  '1111111',
  '0111110',
  '0011100',
  '0001000',
];

function drawDot(ctx, gx, gy, color) {
  const px = (gx / W) * 256 + 2;
  const py = (gy / H) * 128 + 2;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(px, py, 1.55, 0, Math.PI * 2);
  ctx.fill();
}

function drawBitmap(ctx, rows, ox, oy, color) {
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      if (row[x] === '1') drawDot(ctx, ox + x, oy + y, color);
    }
  }
}

/**
 * 64x32 curved LED dot-matrix visor overlay mounted to the astronaut's head bone.
 * Moods: 'off' | 'loading' | 'hearts' | 'smile' | 'glitch'
 */
export function createVisorFace() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;

  // Curved spherical patch (~100 deg wide, ~60 deg tall) centered facing +Z
  const phiLength = THREE.MathUtils.degToRad(100);
  const phiStart = Math.PI / 2 - phiLength / 2;
  const thetaLength = THREE.MathUtils.degToRad(60);
  const thetaStart = Math.PI / 2 - thetaLength / 2;

  const geo = new THREE.SphereGeometry(0.34, 24, 16, phiStart, phiLength, thetaStart, thetaLength);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    color: new THREE.Color(2.5, 2.5, 2.5),
    toneMapped: false,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.scale.set(1.0, 0.8, 0.6);
  mesh.renderOrder = 10;
  mesh.frustumCulled = false;

  let lastMood = '';
  let lastDrawAt = -1;
  let glitchStep = 0;

  const renderMood = (mood, time) => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (mood === 'off') {
      tex.needsUpdate = true;
      return;
    }

    if (mood === 'loading') {
      const scanX = Math.floor(((Math.sin(time * 5.2) * 0.5 + 0.5) * 34) + 12);
      for (let x = 12; x <= 51; x++) {
        drawDot(ctx, x, 13, '#114466');
        drawDot(ctx, x, 18, '#114466');
      }
      for (let x = scanX; x < Math.min(52, scanX + 7); x++) {
        for (let y = 14; y <= 17; y++) {
          drawDot(ctx, x, y, x === scanX + 3 ? '#ffffff' : '#38bdf8');
        }
      }
    } else if (mood === 'hearts') {
      const pulse = Math.sin(time * 6.0) > 0 ? '#ff3b8d' : '#ff77b7';
      drawBitmap(ctx, HEART_7X7, 17, 10, pulse);
      drawBitmap(ctx, HEART_7X7, 40, 10, pulse);
      // Little happy mouth dots underneath
      for (let x = 28; x <= 35; x++) {
        const dy = Math.round(Math.pow((x - 31.5) / 3.8, 2) * 1.4);
        drawDot(ctx, x, 22 - dy, '#ffffff');
      }
    } else if (mood === 'glitch') {
      glitchStep += 1;
      const cols = ['#38bdf8', '#ff2e93', '#ffffff', '#22ffaa'];
      for (let i = 0; i < 65; i++) {
        const rx = Math.floor(Math.abs(Math.sin(i * 12.9898 + glitchStep * 1.7)) * W);
        const ry = Math.floor(Math.abs(Math.cos(i * 78.233 + glitchStep * 2.3)) * H);
        drawDot(ctx, rx, ry, cols[i % cols.length]);
      }
    } else if (mood === 'smile') {
      // Natural periodic blink every ~3.4s
      const blinkCycle = time % 3.4;
      const blinking = blinkCycle > 3.22;

      for (const ex of [20, 41]) {
        if (blinking) {
          for (let dx = -1; dx <= 2; dx++) drawDot(ctx, ex + dx, 12, '#38bdf8');
        } else {
          for (let dy = 0; dy < 4; dy++) {
            for (let dx = 0; dx < 3; dx++) {
              drawDot(ctx, ex + dx, 10 + dy, dy === 1 && dx === 1 ? '#ffffff' : '#38bdf8');
            }
          }
        }
      }

      // Rosy pixel cheeks + crisp LED smile arc
      drawDot(ctx, 16, 17, '#ff4f9a');
      drawDot(ctx, 17, 17, '#ff4f9a');
      drawDot(ctx, 46, 17, '#ff4f9a');
      drawDot(ctx, 47, 17, '#ff4f9a');

      for (let x = 23; x <= 40; x++) {
        const norm = (x - 31.5) / 8.5;
        const cy = Math.round(23 - norm * norm * 4.5);
        drawDot(ctx, x, cy, '#ffffff');
        drawDot(ctx, x, cy + 1, '#38bdf8');
      }
    }

    tex.needsUpdate = true;
  };

  renderMood('off', 0);

  return {
    mesh,
    update(time, mood = 'off', amount = 1) {
      const amt = Math.min(1, Math.max(0, amount));
      mat.opacity = mood === 'off' ? 0 : amt;
      mesh.visible = mat.opacity > 0.01;
      if (!mesh.visible) return;

      const animated = mood === 'loading' || mood === 'hearts' || mood === 'glitch' || mood === 'smile';
      if (mood !== lastMood || (animated && time - lastDrawAt >= 0.08)) {
        lastMood = mood;
        lastDrawAt = time;
        renderMood(mood, time);
      }
    },
    dispose() {
      geo.dispose();
      mat.dispose();
      tex.dispose();
    },
  };
}
