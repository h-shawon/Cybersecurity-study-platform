// Smoothly scroll the window to `targetY` with an ease-in-out curve.
// Duration scales with distance (clamped), so short hops are quick and long
// pages still glide. Resolves when done; stops early if the user scrolls
// with the wheel/touch/keys. Honours prefers-reduced-motion.
export function smoothScrollTo(targetY = 0) {
  return new Promise((resolve) => {
    const startY = window.scrollY;
    const distance = targetY - startY;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (Math.abs(distance) < 4 || reduced) {
      window.scrollTo(0, targetY);
      resolve();
      return;
    }

    const duration = Math.min(900, Math.max(420, Math.abs(distance) * 0.35));
    const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2); // easeInOutCubic
    let start = null;
    let cancelled = false;

    const cancel = () => { cancelled = true; };
    const events = ['wheel', 'touchstart', 'keydown'];
    events.forEach((e) => window.addEventListener(e, cancel, { passive: true, once: true }));
    const cleanup = () => events.forEach((e) => window.removeEventListener(e, cancel));

    const step = (now) => {
      if (cancelled) { cleanup(); resolve(); return; }
      if (start === null) start = now;
      const t = Math.min(1, (now - start) / duration);
      window.scrollTo(0, startY + distance * ease(t));
      if (t < 1) requestAnimationFrame(step);
      else { cleanup(); resolve(); }
    };
    requestAnimationFrame(step);
  });
}
