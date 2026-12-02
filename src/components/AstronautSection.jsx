import React, { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { createExperience } from '../three/experience.js';
import { TL } from '../three/timeline.js';
import { clamp01, sstep, lerp } from '../three/math.js';
import { mark3DReady, register3DScene, set3DProgress } from '../preloadState';
import './AstronautSection.css';

export default function AstronautSection({
  lines = ['STEP INTO A NEW WORLD', 'AND LET YOUR', 'JOURNEY RUN WILD'],
  finalTitle = "Let's travel together!",
  kicker = 'IS YOUR NEXT JOURNEY READY TO LAUNCH?',
  lengthVh = 2600,
  modelUrl = '/models/astronaut.glb',
  ghostUrl = '/models/ghost.glb',
}) {
  const navigate = useNavigate();
  const wrap = useRef(null);
  const stickRef = useRef(null);
  const lightPortalRef = useRef(null);
  const lightTitleRef = useRef(null);
  const lightCopyRef = useRef(null);
  const tabletSlotRef = useRef(null);
  const frame = useRef(null);
  const canvas = useRef(null);
  const spread = useRef(null);
  const fin = useRef(null);

  useEffect(() => {
    register3DScene(true);

    const qs = new URLSearchParams(window.location.search);
    const forced = qs.has('p') ? parseFloat(qs.get('p')) : null;
    const debug = qs.has('debug') || forced != null;
    const scroll = { target: 0 };

    // Measure where the tilted tablet rectangle sits inside .astro-stick
    let slot = { left: 60, top: 320, width: 520, height: 325, stickW: 1280, stickH: 720 };
    const measureSlot = () => {
      if (!stickRef.current || !tabletSlotRef.current) return;
      const st = stickRef.current.getBoundingClientRect();
      const sl = tabletSlotRef.current.getBoundingClientRect();
      slot = {
        left: sl.left - st.left,
        top: sl.top - st.top,
        width: Math.max(120, sl.width),
        height: Math.max(90, sl.height),
        stickW: Math.max(2, st.width),
        stickH: Math.max(2, st.height),
      };
    };

    const onScroll = () => {
      if (!wrap.current) return;
      const r = wrap.current.getBoundingClientRect();
      scroll.target = clamp01(-r.top / Math.max(1, r.height - window.innerHeight));
    };

    const onResize = () => {
      measureSlot();
      onScroll();
    };

    measureSlot();
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);

    const finEls = {
      kicker: fin.current?.querySelector('.astro-kicker'),
      h: fin.current?.querySelector('h2'),
      pillRow: fin.current?.querySelector('.astro-pill-row'),
    };
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const exp = createExperience(canvas.current, {
      modelUrl,
      ghostUrl,
      debug,
      manual: qs.has('manual'),
      forceP: forced,
      getScroll: () => scroll.target,
      onProgress: (f) => set3DProgress(f),
      onReady: () => mark3DReady(),
      onError: () => mark3DReady(),
      onFrame: ({ p }) => {
        // 1) Light Lusion editorial intro card (visible p = 0..0.11 behind tilted tablet frame)
        const portalT = sstep(...TL.portalOut, p); // 0 inside tablet -> 1 fullscreen cosmos
        if (lightPortalRef.current) {
          const lightOp = 1 - sstep(0.03, 0.105, p);
          lightPortalRef.current.style.opacity = String(lightOp.toFixed(3));
          lightPortalRef.current.style.visibility = lightOp > 0.01 ? 'visible' : 'hidden';
        }
        if (lightTitleRef.current) {
          lightTitleRef.current.style.transform = `translate3d(0, ${(-portalT * 55).toFixed(1)}px, 0)`;
        }
        if (lightCopyRef.current) {
          lightCopyRef.current.style.transform = `translate3d(${(portalT * 45).toFixed(1)}px, 0, 0)`;
        }

        // 2) Live 3D frame: starts INSIDE tilted tablet slot -> expands fullscreen -> dips into cobalt domain box & bursts open!
        if (frame.current && canvas.current) {
          const [d0, d1] = TL.frameDip;
          const m = (d0 + d1) / 2;
          const dip = reduce ? 0 : sstep(d0, m, p) * (1 - sstep(m, d1, p));

          if (portalT < 0.999) {
            const boxL = lerp(slot.left, 0, portalT);
            const boxT = lerp(slot.top, 0, portalT);
            const boxW = lerp(slot.width, slot.stickW, portalT);
            const boxH = lerp(slot.height, slot.stickH, portalT);
            const tilt = (window.innerWidth < 840 ? 0 : -4.2) * (1 - portalT);
            const br = lerp(window.innerWidth < 840 ? 18 : 26, 0, portalT);
            const bw = lerp(window.innerWidth < 840 ? 8 : 13, 0, portalT);

            frame.current.style.left = `${boxL.toFixed(1)}px`;
            frame.current.style.top = `${boxT.toFixed(1)}px`;
            frame.current.style.width = `${boxW.toFixed(1)}px`;
            frame.current.style.height = `${boxH.toFixed(1)}px`;
            frame.current.style.borderRadius = `${br.toFixed(1)}px`;
            frame.current.style.borderWidth = `${bw.toFixed(1)}px`;
            frame.current.style.borderColor = '#13151d';
            frame.current.style.boxShadow = portalT < 0.95 ? `0 36px 90px rgba(10, 16, 40, ${(0.38 * (1 - portalT)).toFixed(3)})` : 'none';
            frame.current.style.transform = `rotate(${tilt.toFixed(2)}deg)`;

            // Zoom inner canvas smoothly from tablet framing -> full scene
            const innerScale = lerp(Math.max(slot.width / slot.stickW, 0.56), 1.0, portalT);
            canvas.current.style.transform = `translate(-50%, -50%) scale(${innerScale.toFixed(4)})`;
          } else {
            frame.current.style.left = '0px';
            frame.current.style.top = '0px';
            frame.current.style.width = '100%';
            frame.current.style.height = '100%';
            frame.current.style.borderRadius = `${(dip * 22).toFixed(1)}px`;
            frame.current.style.borderWidth = `${(dip * 8).toFixed(1)}px`;
            frame.current.style.borderColor = 'rgba(180, 215, 255, 0.35)';
            frame.current.style.boxShadow = dip > 0.01 ? '0 30px 100px rgba(15, 45, 160, 0.55)' : 'none';
            frame.current.style.transform = `scale(${(1 - dip * 0.13).toFixed(4)}) rotate(${(-dip * 2.4).toFixed(2)}deg)`;
            canvas.current.style.transform = 'translate(-50%, -50%) scale(1)';
          }
        }

        // 3) Giant headline over half-body astronaut
        if (spread.current) {
          const fadeIn = sstep(...TL.textIn, p);
          const sp = sstep(...TL.textSpread, p);
          const zoom = sstep(...TL.textZoom, p);
          const out = 1 - sstep(TL.textZoom[0] + 0.05, TL.textZoom[1], p);
          spread.current.style.opacity = String(fadeIn * out);
          const baseScale = lerp(0.88, 1.24, sp) + zoom * zoom * 7.5;
          spread.current.style.transform = `translate3d(0, ${lerp(18, 0, fadeIn)}px, 0) scale(${baseScale})`;
        }

        // 4) Closing large waving finale + CTA
        const b = sstep(...TL.finalText, p);
        if (fin.current) {
          fin.current.style.pointerEvents = b > 0.35 ? 'auto' : 'none';
        }
        if (finEls.h) {
          finEls.h.style.opacity = String(b);
          finEls.h.style.transform = `translateY(${(1 - b) * 40}px)`;
        }
        if (finEls.kicker) {
          finEls.kicker.style.opacity = String(b);
        }
        if (finEls.pillRow) {
          const pillOp = sstep(0.94, 0.98, p);
          finEls.pillRow.style.opacity = String(pillOp);
          finEls.pillRow.style.pointerEvents = pillOp > 0.3 ? 'auto' : 'none';
        }
      },
    });

    let io = null;
    if (wrap.current && typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(
        ([entry]) => exp.setActive(entry.isIntersecting),
        { rootMargin: '550px' }
      );
      io.observe(wrap.current);
    } else {
      exp.setActive(true);
    }

    return () => {
      if (io) io.disconnect();
      exp.dispose();
      register3DScene(false);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
    };
  }, [modelUrl, ghostUrl]);

  return (
    <div className="ty-astro-outro">
      {/* Smooth Black (#090a0c) -> Ice Light (#eef1fc) Gradient Blend */}
      <div className="ty-blend-bridge" aria-hidden="true" />

      {/* Long Pinned Sequence: Tablet Box Launch -> Space Headline -> Tunnel/Ghosts -> Glass Break -> Domain Jump-Out -> Large Waving Finale */}
      <section ref={wrap} className="astro-wrap" style={{ height: `${lengthVh}vh` }}>
        <div ref={stickRef} className="astro-stick">
          {/* Light Lusion Studio Intro sitting behind the live tilted 3D tablet window at p = 0 */}
          <div ref={lightPortalRef} className="ty-light-portal">
            <svg viewBox="0 0 800 700" className="ty-light-ribbon" aria-hidden="true">
              <path
                d="M60 -40 C160 220, 420 200, 480 90 C540 -10, 420 420, 560 490 C680 550, 780 420, 840 390"
                fill="none"
                stroke="#76f7eb"
                strokeWidth="44"
                strokeLinecap="round"
              />
            </svg>

            <div className="ty-light-inner">
              <h2 ref={lightTitleRef} className="ty-light-title">
                Where Travel Dreams
                <br />
                Become Immersive
                <br />
                Experiences
              </h2>

              <div className="ty-light-grid">
                <div ref={tabletSlotRef} className="ty-tablet-slot" aria-hidden="true" />

                <div ref={lightCopyRef} className="ty-light-copy">
                  <p>
                    We do not chase generic itineraries or tours that look like everyone else. We
                    focus on crafting distinctive journeys that reflect your curiosity, engage your
                    senses, and make every horizon unforgettable.
                  </p>
                  <p>
                    Scroll down — the astronaut launches straight out of Orbit Horizon into zero
                    gravity.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div ref={spread} className="astro-spread" aria-hidden="true">
            {lines.map((l, i) => (
              <div key={i} className="astro-line">
                {l.split(' ').map((w, j) => (
                  <span key={j}>{w}</span>
                ))}
              </div>
            ))}
          </div>

          <div ref={frame} className="astro-frame">
            <canvas ref={canvas} className="astro-canvas" />
          </div>

          <div ref={fin} className="astro-final">
            <p className="astro-kicker">
              <i>+</i>
              {kicker}
              <i>+</i>
            </p>
            <h2>
              <button
                type="button"
                className="astro-final-cta"
                onClick={() => navigate('/custom-trip')}
              >
                {finalTitle}
              </button>
            </h2>
            <div className="astro-pill-row">
              <button
                type="button"
                className="astro-pill"
                onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              >
                ↑ Back to top ↑
              </button>
              <button
                type="button"
                className="astro-pill outline"
                onClick={() => navigate('/packages')}
              >
                Explore packages ↗
              </button>
            </div>
          </div>
        </div>
      </section>

      <div className="astro-space-to-footer" aria-hidden="true" />
    </div>
  );
}
