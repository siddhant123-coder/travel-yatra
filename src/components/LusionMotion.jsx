import React, { useEffect, useRef } from 'react';
import { isLoaderDismissed } from '../preloadState';
import './LusionMotion.css';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothEase = (x) => {
  const t = clamp(x);
  return 1 - Math.pow(1 - t, 3.2);
};

function splitWords(el, baseDelayMs = 0) {
  const origHtml = el.innerHTML;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
  const textNodes = [];
  let node;
  while ((node = walker.nextNode())) {
    if (node.nodeValue && node.nodeValue.trim().length > 0) {
      textNodes.push(node);
    }
  }

  let wordIdx = 0;
  textNodes.forEach((tn) => {
    const tokens = tn.nodeValue.split(/(\s+)/);
    const frag = document.createDocumentFragment();
    tokens.forEach((tok) => {
      if (!tok) return;
      if (/^\s+$/.test(tok)) {
        frag.appendChild(document.createTextNode(tok));
      } else {
        const mask = document.createElement('span');
        mask.className = 'lm-mask';
        const inner = document.createElement('span');
        inner.className = 'lm-w';
        inner.style.setProperty('--lm-w-delay', `${baseDelayMs + wordIdx * 34}ms`);
        inner.textContent = tok;
        mask.appendChild(inner);
        frag.appendChild(mask);
        wordIdx += 1;
      }
    });
    tn.parentNode.replaceChild(frag, tn);
  });

  return () => {
    el.innerHTML = origHtml;
  };
}

const FLAG_SPECS = [
  { selector: '.hero-art', origin: 'right center', side: 1, wavePhase: 0.2 },
  { selector: '.product-frame', origin: 'left center', side: -1, wavePhase: 1.1 },
  { selector: '.floating-chat', origin: 'right center', side: 1, wavePhase: 2.3 },
  { selector: '.feature-card:nth-child(1)', origin: 'left center', side: -1, wavePhase: 0.7 },
  { selector: '.feature-card:nth-child(2)', origin: 'left center', side: -1, wavePhase: 1.9 },
  { selector: '.feature-card:nth-child(3)', origin: 'right center', side: 1, wavePhase: 3.1 },
  { selector: '.destination:nth-child(1)', origin: 'left center', side: -1, wavePhase: 0.4 },
  { selector: '.destination:nth-child(2)', origin: 'left center', side: -1, wavePhase: 1.6 },
  { selector: '.destination:nth-child(3)', origin: 'right center', side: 1, wavePhase: 2.8 },
  { selector: '.ty-place-card:nth-child(odd)', origin: 'left center', side: -1, wavePhase: 0.5 },
  { selector: '.ty-place-card:nth-child(even)', origin: 'right center', side: 1, wavePhase: 2.1 },
  { selector: '.package-card:nth-child(1)', origin: 'left center', side: -1, wavePhase: 0.9 },
  { selector: '.package-card:nth-child(2)', origin: 'left center', side: -1, wavePhase: 2.1 },
  { selector: '.package-card:nth-child(3)', origin: 'right center', side: 1, wavePhase: 3.3 },
  { selector: '.request-card', origin: 'right center', side: 1, wavePhase: 1.4 },
  { selector: '.itinerary-card', origin: 'right center', side: 1, wavePhase: 2.6 },
  { selector: '.booking-preview', origin: 'right center', side: 1, wavePhase: 0.8 },
];

const TEXT_WORD_GROUPS = [
  [
    { sel: '.hero-copy h1', delay: 60 },
    { sel: '.hero-copy > p', delay: 200 },
  ],
  [
    { sel: '.intro-band .section-kicker', delay: 0 },
    { sel: '.intro-grid h2', delay: 70 },
    { sel: '.intro-grid p', delay: 190 },
  ],
  [
    { sel: '.features .section-kicker', delay: 0 },
    { sel: '.features .section-head h2', delay: 70 },
    { sel: '.features .section-head > p', delay: 180 },
  ],
  [
    { sel: '.destinations .section-kicker', delay: 0 },
    { sel: '.destinations .section-head h2', delay: 70 },
  ],
  [
    { sel: '.packages .section-kicker', delay: 0 },
    { sel: '.packages .section-head h2', delay: 70 },
    { sel: '.packages .section-head > p', delay: 180 },
  ],
  [
    { sel: '.custom-copy .section-kicker', delay: 0 },
    { sel: '.custom-copy h2', delay: 70 },
    { sel: '.custom-copy > p', delay: 180 },
  ],
  [
    { sel: '.itinerary-copy .section-kicker', delay: 0 },
    { sel: '.itinerary-copy h2', delay: 70 },
    { sel: '.itinerary-copy > p', delay: 180 },
  ],
  [
    { sel: '.booking-strip > div:first-child .section-kicker', delay: 0 },
    { sel: '.booking-strip h2', delay: 70 },
    { sel: '.booking-strip > div:first-child > p', delay: 180 },
  ],
];

const BLOCK_SELECTORS = [
  { sel: '.hero-copy .eyebrow', delay: 0, isHero: true },
  { sel: '.hero-ctas', delay: 320, isHero: true },
  { sel: '.trust-row', delay: 420, isHero: true },
  { sel: '.destinations .section-head > a', delay: 180 },
  { sel: '.collection-bottom', delay: 120 },
  { sel: '.custom-note', delay: 280 },
  { sel: '.itinerary-copy .primary-btn', delay: 280 },
];

export default function LusionMotion() {
  const ribbonWrapRef = useRef(null);
  const ribbonPathRef = useRef(null);

  useEffect(() => {
    const rootEl = document.querySelector('.travel-yatra-app');
    if (!rootEl) return;

    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const restores = [];
    const wordTargets = [];
    const blockTargets = [];

    TEXT_WORD_GROUPS.forEach((group, gIdx) => {
      group.forEach(({ sel, delay }) => {
        const el = rootEl.querySelector(sel);
        if (!el) return;
        if (!reduced) restores.push(splitWords(el, delay));
        el.setAttribute('data-lm-text', reduced ? 'revealed' : 'pending');
        wordTargets.push({ el, isHero: gIdx === 0, rect: null });
      });
    });

    BLOCK_SELECTORS.forEach(({ sel, delay, isHero }) => {
      const el = rootEl.querySelector(sel);
      if (!el) return;
      el.style.setProperty('--lm-delay', `${delay}ms`);
      el.setAttribute('data-lm-block', reduced ? 'revealed' : 'pending');
      blockTargets.push({ el, isHero: Boolean(isHero), rect: null });
    });

    const flagItems = [];
    FLAG_SPECS.forEach((spec, idx) => {
      const el = rootEl.querySelector(spec.selector);
      if (!el) return;
      el.classList.add('lm-flag-ready');
      el.style.transformOrigin = spec.origin;
      flagItems.push({
        el,
        spec,
        isHero: idx === 0,
        targetP: reduced ? 1 : 0,
        curP: reduced ? 1 : 0,
        rect: null,
        wcActive: false,
      });
    });

    if (ribbonPathRef.current) {
      const totalLen = ribbonPathRef.current.getTotalLength();
      ribbonPathRef.current.style.strokeDasharray = `${totalLen}`;
      ribbonPathRef.current.dataset.len = String(totalLen);
    }

    let raf = 0;
    let time = 0;
    let lastScrollY = -1;

    const computeScrollVisibility = (rect, vh, isHero, loaderDone) => {
      if (isHero) {
        if (!loaderDone) return 0;
        return clamp((rect.bottom - vh * 0.04) / (vh * 0.36));
      }
      const enterBottom = clamp((vh * 0.96 - rect.top) / (vh * 0.42));
      const exitTop = clamp((rect.bottom + vh * 0.04) / (vh * 0.28));
      return Math.min(enterBottom, exitTop);
    };

    const paint = () => {
      time += 0.016;
      const vh = window.innerHeight || 800;
      const scrollY = window.scrollY || 0;
      const loaderDone = isLoaderDismissed();

      // ============================================================
      // PASS 1: BATCHED DOM READS (Zero Layout Thrashing / Reflows)
      // ============================================================
      const bridgeEl = rootEl.querySelector('.ty-blend-bridge');
      const outroTopDocY = bridgeEl ? bridgeEl.getBoundingClientRect().top + scrollY : 4400;

      if (!reduced) {
        for (let i = 0; i < wordTargets.length; i++) {
          wordTargets[i].rect = wordTargets[i].el.getBoundingClientRect();
        }
        for (let i = 0; i < blockTargets.length; i++) {
          blockTargets[i].rect = blockTargets[i].el.getBoundingClientRect();
        }
        for (let i = 0; i < flagItems.length; i++) {
          flagItems[i].rect = flagItems[i].el.getBoundingClientRect();
        }
      }

      // ============================================================
      // PASS 2: BATCHED DOM WRITES (100% Compositor-Only Styles)
      // ============================================================
      if (!reduced) {
        for (let i = 0; i < wordTargets.length; i++) {
          const { el, isHero, rect } = wordTargets[i];
          const inView = isHero
            ? loaderDone && rect.bottom > vh * 0.05
            : rect.top < vh * 0.92 && rect.bottom > vh * 0.05;
          const next = inView ? 'revealed' : 'pending';
          if (el.getAttribute('data-lm-text') !== next) {
            el.setAttribute('data-lm-text', next);
          }
        }

        for (let i = 0; i < blockTargets.length; i++) {
          const { el, isHero, rect } = blockTargets[i];
          const inView = isHero
            ? loaderDone && rect.bottom > vh * 0.05
            : rect.top < vh * 0.94 && rect.bottom > vh * 0.05;
          const next = inView ? 'revealed' : 'pending';
          if (el.getAttribute('data-lm-block') !== next) {
            el.setAttribute('data-lm-block', next);
          }
        }
      }

      let needsMoreFrames = false;

      for (let i = 0; i < flagItems.length; i++) {
        const item = flagItems[i];
        const { el, spec, rect } = item;

        item.targetP = reduced ? 1 : computeScrollVisibility(rect, vh, item.isHero, loaderDone);

        const prevP = item.curP;
        item.curP = reduced ? 1 : lerp(item.curP, item.targetP, 0.095);
        if (Math.abs(item.targetP - item.curP) < 0.0012) {
          item.curP = item.targetP;
        } else {
          needsMoreFrames = true;
        }

        if (item.curP >= 0.999) {
          if (prevP < 0.999 || item.wcActive) {
            el.style.opacity = '1';
            el.style.transform = 'none';
            if (item.wcActive) {
              el.style.willChange = 'auto';
              item.wcActive = false;
            }
          }
          continue;
        }

        if (item.curP <= 0.001) {
          if (prevP > 0.001 || item.wcActive) {
            el.style.opacity = '0';
            el.style.transform = `perspective(1200px) translate3d(${(spec.side * 48).toFixed(1)}px, 20px, 0) scale(0.55, 0.85) rotateY(${(-spec.side * 22).toFixed(1)}deg)`;
            if (item.wcActive) {
              el.style.willChange = 'auto';
              item.wcActive = false;
            }
          }
          continue;
        }

        if (!item.wcActive) {
          el.style.willChange = 'transform, opacity';
          item.wcActive = true;
        }
        needsMoreFrames = true;

        const e = smoothEase(item.curP);
        const inv = 1 - e;

        const windRipple = Math.sin(time * 2.5 + spec.wavePhase) * 2.5 * inv;
        const flagFlutter = Math.cos(time * 3.1 + spec.wavePhase * 1.4) * 1.5 * inv;

        const scaleX = lerp(0.52, 1.0, e);
        const scaleY = lerp(0.84, 1.0, e);
        const tx = spec.side * 48 * inv;
        const ty = 20 * inv;
        const skewY = spec.side * 6.2 * inv + windRipple;
        const skewX = -spec.side * 2.2 * inv + flagFlutter * 0.5;
        const rotY = -spec.side * 22 * inv + windRipple * 1.6;
        const rotZ = spec.side * 2.1 * inv + flagFlutter * 0.35;

        el.style.opacity = String(clamp(e * 1.45, 0, 1).toFixed(3));
        el.style.transform = `perspective(1200px) translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${scaleX.toFixed(4)}, ${scaleY.toFixed(4)}) skew(${skewX.toFixed(2)}deg, ${skewY.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) rotateZ(${rotZ.toFixed(2)}deg)`;
      }

      if (ribbonPathRef.current && ribbonWrapRef.current && (scrollY !== lastScrollY || !loaderDone)) {
        lastScrollY = scrollY;
        const span = Math.max(1, outroTopDocY - vh * 0.25);
        const ribP = clamp(scrollY / span);
        const len = parseFloat(ribbonPathRef.current.dataset.len || '3200');
        ribbonPathRef.current.style.strokeDashoffset = String((len * (1 - ribP)).toFixed(1));
        const fadeOut = 1 - clamp((scrollY + vh * 0.55 - outroTopDocY) / (vh * 0.45));
        const visOp = loaderDone ? 0.34 * fadeOut : 0;
        ribbonWrapRef.current.style.opacity = String(clamp(visOp, 0, 0.34).toFixed(3));
      }

      if (needsMoreFrames || !loaderDone) {
        raf = requestAnimationFrame(paint);
      } else {
        raf = 0;
      }
    };

    const kick = () => {
      if (!raf) raf = requestAnimationFrame(paint);
    };

    raf = requestAnimationFrame(paint);
    window.addEventListener('scroll', kick, { passive: true });
    window.addEventListener('resize', kick, { passive: true });
    window.addEventListener('ty:loader-dismissed', kick, { once: true });

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', kick);
      window.removeEventListener('resize', kick);
      window.removeEventListener('ty:loader-dismissed', kick);
      wordTargets.forEach(({ el }) => el.removeAttribute('data-lm-text'));
      restores.forEach((fn) => fn());
      blockTargets.forEach(({ el }) => {
        el.removeAttribute('data-lm-block');
        el.style.removeProperty('--lm-delay');
      });
      flagItems.forEach(({ el }) => {
        el.classList.remove('lm-flag-ready');
        el.style.willChange = '';
        el.style.transform = '';
        el.style.transformOrigin = '';
        el.style.opacity = '';
      });
    };
  }, []);

  return (
    <div ref={ribbonWrapRef} className="lm-ribbon-layer" aria-hidden="true">
      <svg viewBox="0 0 1440 900" preserveAspectRatio="none" className="lm-ribbon-svg">
        <defs>
          <linearGradient id="tyLusionRibbon" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#d9bd83" stopOpacity="0.48" />
            <stop offset="50%" stopColor="#76f7eb" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.52" />
          </linearGradient>
        </defs>
        <path
          ref={ribbonPathRef}
          d="M -140 160 C 260 40, 520 500, 960 210 C 1280 20, 1520 560, 1020 740 C 560 900, 160 610, -140 840"
          fill="none"
          stroke="url(#tyLusionRibbon)"
          strokeWidth="36"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
