// Coordinates real preloading progress across Travel Yatra images, fonts, and the 3D WebGL astronaut scene

const SITE_IMAGE_URLS = [
  'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1400&q=82',
  'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1000&q=80',
  'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?auto=format&fit=crop&w=1000&q=80',
  'https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?auto=format&fit=crop&w=1000&q=80',
  'https://images.unsplash.com/photo-1531366936337-7c912a4589a7?auto=format&fit=crop&w=1000&q=80',
  'https://images.unsplash.com/photo-1516483638261-f4dbaf036963?auto=format&fit=crop&w=1000&q=80',
  'https://images.unsplash.com/photo-1514282401047-d79a71a590e8?auto=format&fit=crop&w=1000&q=80',
  'https://images.unsplash.com/photo-1533105079780-92b9be482077?auto=format&fit=crop&w=1000&q=80',
  'https://images.unsplash.com/photo-1531366936337-7c912a4589a7?auto=format&fit=crop&w=160&q=70',
  'https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?auto=format&fit=crop&w=160&q=70',
  'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?auto=format&fit=crop&w=160&q=70',
];

const state = {
  imgProgress: 0,
  imgDone: false,
  needs3D: false,
  threeProgress: 0,
  threeDone: false,
  loaderDismissed: false,
  started: false,
};

const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn(getLoadSnapshot()));

export function getLoadSnapshot() {
  const progress = state.needs3D
    ? (state.imgProgress * 0.3 + state.threeProgress * 0.7) * 100
    : state.imgProgress * 100;
  const active = state.needs3D ? !(state.imgDone && state.threeDone) : !state.imgDone;
  return {
    progress: Math.min(100, Math.max(0, progress)),
    active,
  };
}

export function subscribeLoad(fn) {
  listeners.add(fn);
  fn(getLoadSnapshot());
  return () => listeners.delete(fn);
}

export function register3DScene(active) {
  state.needs3D = active;
  if (!active) {
    state.threeProgress = 1;
    state.threeDone = true;
  }
  notify();
}

export function set3DProgress(fraction) {
  state.threeProgress = Math.max(state.threeProgress, Math.min(1, fraction || 0));
  notify();
}

export function mark3DReady() {
  state.threeProgress = 1;
  state.threeDone = true;
  notify();
}

export function markLoaderDismissed() {
  if (state.loaderDismissed) return;
  state.loaderDismissed = true;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('ty:loader-dismissed'));
  }
}

export function isLoaderDismissed() {
  return state.loaderDismissed;
}

export function startPreloadingResources() {
  if (state.started || typeof window === 'undefined') return;
  state.started = true;

  const total = SITE_IMAGE_URLS.length + 1;
  let loaded = 0;

  const bump = () => {
    loaded += 1;
    state.imgProgress = Math.min(1, loaded / total);
    if (loaded >= total) state.imgDone = true;
    notify();
  };

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(bump).catch(bump);
  } else {
    bump();
  }

  SITE_IMAGE_URLS.forEach((url) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {}).finally(bump);
      } else {
        bump();
      }
    };
    img.onload = finish;
    img.onerror = finish;
    img.src = url;
    if (img.complete) finish();
  });

  // Safety timeout so an unreachable external image CDN never freezes the UI
  setTimeout(() => {
    if (!state.imgDone) {
      state.imgProgress = 1;
      state.imgDone = true;
      notify();
    }
    if (state.needs3D && !state.threeDone) {
      state.threeProgress = 1;
      state.threeDone = true;
      notify();
    }
  }, 15000);
}
