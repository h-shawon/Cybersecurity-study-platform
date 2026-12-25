// Keeps the reader's place while the lesson changes language. Both languages
// have the same blocks in the same order, so the block number identifies them.
const BLOCKS = ':is(p, h1, h2, h3, h4, h5, h6, pre, img, table)';
const HOLD_MS = 2000;

const lessonBlocks = () => [...document.querySelectorAll(`.reader-body .markdown ${BLOCKS}`)];

const scrollRange = () => Math.max(1, document.documentElement.scrollHeight - window.innerHeight);

/** Call before the switch: the last block whose top is above mid-screen. */
export function capturePlace() {
  const blocks = lessonBlocks();
  if (!blocks.length) return null;
  const middle = window.innerHeight / 2;
  let index = -1;
  let top = 0;
  blocks.forEach((el, i) => {
    if (!el.getClientRects().length) return; // hidden, e.g. inside a closed <details>
    const t = el.getBoundingClientRect().top;
    if (t < middle) { index = i; top = t; }
  });
  if (index === -1) return null; // still above the lesson: nothing to move
  return { index, top, count: blocks.length, pct: window.scrollY / scrollRange() };
}

/**
 * Call after the switch. Pictures and the Bangla font can still change heights,
 * so the place is put back again for a moment, until the reader moves.
 * Returns a function that stops doing that.
 */
export function holdPlace(place) {
  const apply = () => {
    const blocks = lessonBlocks();
    if (blocks.length === place.count) {
      const delta = blocks[place.index].getBoundingClientRect().top - place.top;
      if (Math.abs(delta) >= 1) window.scrollBy({ top: delta, behavior: 'instant' });
    } else {
      window.scrollTo({ top: place.pct * scrollRange(), behavior: 'instant' });
    }
  };
  apply();

  const observer = new ResizeObserver(apply);
  const body = document.querySelector('.reader-body');
  if (body) observer.observe(body);
  const events = ['wheel', 'touchstart', 'keydown', 'mousedown'];
  let timer = null;
  const stop = () => {
    observer.disconnect();
    clearTimeout(timer);
    events.forEach((e) => window.removeEventListener(e, stop));
  };
  events.forEach((e) => window.addEventListener(e, stop, { passive: true }));
  timer = setTimeout(stop, HOLD_MS);
  return stop;
}
