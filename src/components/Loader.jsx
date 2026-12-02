import { useEffect, useRef, useState } from "react";
import { getLoadSnapshot, markLoaderDismissed, startPreloadingResources, subscribeLoad } from "../preloadState";

/**
 * Minimal loading screen. Only animates transform + opacity (GPU-friendly),
 * preloads all page imagery, fonts, and 3D WebGL scene before revealing the site.
 */
export default function Loader() {
  const [loadState, setLoadState] = useState(() => getLoadSnapshot());
  const barRef = useRef(null);
  const textRef = useRef(null);
  const shown = useRef(0);
  const [done, setDone] = useState(false);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    startPreloadingResources();
    return subscribeLoad(setLoadState);
  }, []);

  useEffect(() => {
    if (done) return;
    const prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = prevOverflow;
    };
  }, [done]);

  // Smoothly chase the real progress value (no jumpy bar)
  useEffect(() => {
    let raf;
    let timerId;
    const tick = () => {
      const target = loadState.progress;
      shown.current += (target - shown.current) * 0.09;
      if (target >= 100 && shown.current > 99.4) shown.current = 100;
      if (barRef.current) barRef.current.style.transform = `scaleX(${shown.current / 100})`;
      if (textRef.current) textRef.current.textContent = `${Math.round(shown.current)}%`;
      if (shown.current >= 100 && !loadState.active) {
        timerId = setTimeout(() => {
          setDone(true);
          markLoaderDismissed();
        }, 250);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      if (timerId) clearTimeout(timerId);
    };
  }, [loadState.progress, loadState.active]);

  if (gone) return null;

  return (
    <div
      className={`ld-root ${done ? "ld-hide" : ""}`}
      onTransitionEnd={() => done && setGone(true)}
    >
      <style>{css}</style>

      <div className="ld-spinner" aria-hidden="true">
        {Array.from({ length: 12 }).map((_, i) => (
          <span key={i} style={{ "--i": i }} />
        ))}
      </div>

      <div className="ld-bar">
        <div className="ld-fill" ref={barRef} />
      </div>

      <div className="ld-label">
        Loading<span className="ld-dots"><i>.</i><i>.</i><i>.</i></span>
        <b ref={textRef}>0%</b>
      </div>
    </div>
  );
}

const css = `
.ld-root{
  position:fixed; inset:0; z-index:99999;
  display:flex; flex-direction:column; align-items:center; justify-content:center; gap:28px;
  background:#000; color:#fff;
  font-family: "DM Sans", Inter, system-ui, -apple-system, "Segoe UI", sans-serif;
  transition: opacity .7s ease, visibility .7s;
}
.ld-hide{ opacity:0; visibility:hidden; pointer-events:none; }

/* dotted ring: 12 dots, fading tail, rotated in 12 steps */
.ld-spinner{
  position:relative; width:84px; height:84px;
  animation: ld-spin 1s steps(12) infinite;
  will-change: transform;
}
.ld-spinner span{
  position:absolute; top:50%; left:50%;
  width:7px; height:7px; margin:-3.5px;
  border-radius:50%; background:#fff;
  transform: rotate(calc(var(--i) * 30deg)) translateY(-36px);
  opacity: calc(1 - var(--i) * 0.075);
}
@keyframes ld-spin{ to{ transform:rotate(360deg); } }

/* progress bar */
.ld-bar{
  width:min(420px, 70vw); height:14px; padding:3px;
  border:1.5px solid #fff; border-radius:999px;
}
.ld-fill{
  width:100%; height:100%; border-radius:999px; background:#fff;
  transform-origin:left center; transform:scaleX(0);
  will-change: transform;
}

/* label */
.ld-label{
  display:flex; align-items:baseline; gap:2px;
  font-size:15px; letter-spacing:.06em;
}
.ld-label b{ margin-left:14px; font-weight:400; opacity:.5; font-variant-numeric:tabular-nums; min-width:3ch; }
.ld-dots i{ font-style:normal; opacity:.2; animation: ld-dot 1.2s infinite; }
.ld-dots i:nth-child(2){ animation-delay:.2s; }
.ld-dots i:nth-child(3){ animation-delay:.4s; }
@keyframes ld-dot{ 0%,100%{opacity:.2} 40%{opacity:1} }

@media (prefers-reduced-motion: reduce){
  .ld-spinner{ animation-duration:2.4s; }
}
`;
