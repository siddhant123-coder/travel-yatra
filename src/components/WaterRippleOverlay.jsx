import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

const SIM_W = 192;
const SIM_H = 108;

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uWave;
  uniform vec2 uPointer;
  varying vec2 vUv;

  void main() {
    vec4 s = texture2D(uWave, vUv);
    vec2 grad = (s.rg - 0.5) * 2.0;
    float height = (s.b - 0.5) * 2.0;

    float slope = length(grad);
    if (slope < 0.008 && abs(height) < 0.01) {
      gl_FragColor = vec4(0.0);
      return;
    }

    vec3 N = normalize(vec3(-grad.x * 1.95, -grad.y * 1.95, 1.0));
    vec3 V = vec3(0.0, 0.0, 1.0);
    vec3 L1 = normalize(vec3(uPointer.x - vUv.x, uPointer.y - vUv.y, 0.8));
    vec3 H1 = normalize(L1 + V);
    float spec = pow(max(dot(N, H1), 0.0), 34.0);

    vec3 L2 = normalize(vec3(-0.35, 0.55, 0.85));
    vec3 H2 = normalize(L2 + V);
    float rimSpec = pow(max(dot(N, H2), 0.0), 48.0);

    // Subtle cool water glint + delicate champagne highlight along dense wave crests
    vec3 coolTint = vec3(0.68, 0.88, 1.0);
    vec3 warmTint = vec3(0.94, 0.84, 0.64);
    vec3 glint = coolTint * (slope * 0.68 + spec * 0.85) + warmTint * (rimSpec * 0.72 + max(height, 0.0) * 0.32);

    // Balanced medium alpha so dense ripples shimmer cleanly over dark and light sections
    float alpha = clamp(slope * 0.27 + spec * slope * 0.36 + abs(height) * 0.08, 0.0, 0.34);
    gl_FragColor = vec4(glint * alpha, alpha);
  }
`;

/**
 * Full-viewport subtle water ripple overlay.
 * Transparent when calm (zero idle RAF cost); glides gentle liquid wakes
 * under pointer and touch movement without blocking clicks or text legibility.
 */
export default function WaterRippleOverlay() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: false,
        alpha: true,
        premultipliedAlpha: true,
        powerPreference: 'low-power',
      });
    } catch {
      return;
    }

    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight, false);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const count = SIM_W * SIM_H;
    let curr = new Float32Array(count);
    let prev = new Float32Array(count);
    const bytes = new Uint8Array(count * 4);
    for (let i = 0; i < count; i++) {
      bytes[i * 4 + 0] = 128;
      bytes[i * 4 + 1] = 128;
      bytes[i * 4 + 2] = 128;
      bytes[i * 4 + 3] = 255;
    }

    const waveTex = new THREE.DataTexture(bytes, SIM_W, SIM_H, THREE.RGBAFormat);
    waveTex.minFilter = THREE.LinearFilter;
    waveTex.magFilter = THREE.LinearFilter;
    waveTex.needsUpdate = true;

    const uniforms = {
      uWave: { value: waveTex },
      uPointer: { value: new THREE.Vector2(0.5, 0.5) },
    };

    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const quadGeo = new THREE.PlaneGeometry(2, 2);
    const quad = new THREE.Mesh(quadGeo, material);
    scene.add(quad);

    let rafId = 0;
    let activeFrames = 0;

    const kick = () => {
      if (!rafId) rafId = requestAnimationFrame(tick);
    };

    const stampDrop = (nx, ny, radius = 2.6, strength = -0.14) => {
      const cx = nx * (SIM_W - 1);
      const cy = (1 - ny) * (SIM_H - 1);
      const rInt = Math.ceil(radius);
      const x0 = Math.max(1, Math.floor(cx - rInt));
      const x1 = Math.min(SIM_W - 2, Math.ceil(cx + rInt));
      const y0 = Math.max(1, Math.floor(cy - rInt));
      const y1 = Math.min(SIM_H - 2, Math.ceil(cy + rInt));

      for (let y = y0; y <= y1; y++) {
        const dy = y - cy;
        for (let x = x0; x <= x1; x++) {
          const dx = x - cx;
          const dist = Math.hypot(dx, dy);
          if (dist < radius) {
            const falloff = Math.cos((dist / radius) * Math.PI * 0.5);
            prev[y * SIM_W + x] += falloff * falloff * strength;
          }
        }
      }
      activeFrames = 135;
      kick();
    };

    const ptr = { prevX: null, prevY: null, down: false };

    const handlePointer = (e, burst = false) => {
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      const nx = Math.min(1, Math.max(0, e.clientX / w));
      const ny = Math.min(1, Math.max(0, e.clientY / h));
      uniforms.uPointer.value.set(nx, 1 - ny);

      if (burst) {
        stampDrop(nx, ny, 4.4, -0.52);
      } else if (ptr.prevX !== null) {
        const distCells = Math.hypot((nx - ptr.prevX) * SIM_W, (ny - ptr.prevY) * SIM_H);
        if (distCells < 0.08) return;
        const steps = Math.max(1, Math.min(14, Math.ceil(distCells * 0.95)));
        const strength = (ptr.down ? -0.26 : -0.155) * Math.min(1.5, 0.6 + distCells * 0.05);
        const radius = ptr.down ? 3.5 : 2.85;
        for (let s = 1; s <= steps; s++) {
          const t = s / steps;
          stampDrop(
            ptr.prevX + (nx - ptr.prevX) * t,
            ptr.prevY + (ny - ptr.prevY) * t,
            radius,
            strength / Math.sqrt(steps),
          );
        }
      } else {
        stampDrop(nx, ny, 2.9, -0.20);
      }
      ptr.prevX = nx;
      ptr.prevY = ny;
    };

    const onPointerMove = (e) => handlePointer(e, false);
    const onPointerDown = (e) => {
      ptr.down = true;
      handlePointer(e, true);
    };
    const onPointerUp = () => {
      ptr.down = false;
    };
    const onPointerOut = () => {
      ptr.prevX = null;
      ptr.prevY = null;
      ptr.down = false;
    };
    const onResize = () => {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(window.innerWidth, window.innerHeight, false);
      if (activeFrames > 0) kick();
    };

    function tick() {
      if (document.hidden || activeFrames <= 0) {
        rafId = 0;
        return;
      }

      let maxEnergy = 0;
      for (let y = 1; y < SIM_H - 1; y++) {
        const row = y * SIM_W;
        for (let x = 1; x < SIM_W - 1; x++) {
          const i = row + x;
          let nextVal = (curr[i - 1] + curr[i + 1] + curr[i - SIM_W] + curr[i + SIM_W]) * 0.5 - prev[i];
          nextVal *= 0.974;
          if (nextVal > 1.05) nextVal = 1.05;
          else if (nextVal < -1.05) nextVal = -1.05;
          prev[i] = nextVal;
          const a = nextVal < 0 ? -nextVal : nextVal;
          if (a > maxEnergy) maxEnergy = a;
        }
      }

      const tmp = curr;
      curr = prev;
      prev = tmp;

      for (let y = 1; y < SIM_H - 1; y++) {
        const row = y * SIM_W;
        for (let x = 1; x < SIM_W - 1; x++) {
          const i = row + x;
          const dx = curr[i + 1] - curr[i - 1];
          const dy = curr[i - SIM_W] - curr[i + SIM_W];
          const h = curr[i];
          const o = i * 4;
          bytes[o] = Math.max(0, Math.min(255, Math.round(128 + dx * 190)));
          bytes[o + 1] = Math.max(0, Math.min(255, Math.round(128 + dy * 190)));
          bytes[o + 2] = Math.max(0, Math.min(255, Math.round(128 + h * 110)));
        }
      }
      waveTex.needsUpdate = true;
      renderer.render(scene, camera);

      activeFrames = maxEnergy > 0.0018 ? activeFrames - 1 : 0;
      if (activeFrames > 0) {
        rafId = requestAnimationFrame(tick);
      } else {
        renderer.clear();
        rafId = 0;
      }
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('blur', onPointerOut);
    window.addEventListener('resize', onResize, { passive: true });

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('blur', onPointerOut);
      window.removeEventListener('resize', onResize);
      quadGeo.dispose();
      material.dispose();
      waveTex.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100vh',
        pointerEvents: 'none',
        zIndex: 48,
      }}
    />
  );
}
