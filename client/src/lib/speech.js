// Turns the lesson on screen into short pieces of text to read aloud.
// It works on the rendered page, so it reads what the reader sees, in any language.
const SKIP = new Set(['IMG', 'VIDEO', 'IFRAME', 'BUTTON', 'MATH', 'SVG', 'STYLE', 'SCRIPT', 'INPUT']);
const BLOCK = new Set(['P', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'SUMMARY', 'DT', 'DD', 'BLOCKQUOTE', 'CENTER',
  'UL', 'OL', 'DL', 'DIV', 'DETAILS', 'TABLE', 'PRE', 'HR']);
const NOTICE = {
  en: { PRE: 'Code example, see the screen.', TABLE: 'Table, see the screen.' },
  bn: { PRE: 'কোডের উদাহরণ, স্ক্রিনে দেখুন।', TABLE: 'টেবিল, স্ক্রিনে দেখুন।' },
};
const SOFT_MAX = 350; // characters per piece: short enough to start quickly
const HARD_MAX = 600; // no piece is ever longer; the server refuses more than 700
const WIDGET = /<(button|input)\s+[a-z-]+\s*=/i; // raw HTML of a page widget, showing as text

const nameOf = (n) => n.nodeName.toUpperCase();

// The element's own words: everything inside it except nested blocks and skipped elements.
function ownText(el) {
  let out = '';
  for (const n of el.childNodes) {
    if (n.nodeType === 3) out += n.nodeValue;
    else if (n.nodeType === 1 && nameOf(n) === 'BR') out += ' ';
    else if (n.nodeType === 1 && !SKIP.has(nameOf(n)) && !BLOCK.has(nameOf(n))) out += ownText(n);
  }
  return out;
}

export function cleanText(raw) {
  return raw
    .normalize('NFC')
    .replace(/<pthe\b[^<>]*>/g, '') // a broken tag in front of some notes
    .replace(/https?:\/\/([^\s/)\]]+)[^\s)\]]*/g, '$1') // a full address: say only the site
    .replace(/[\u200B-\u200D\uFEFF](?![\u0980-\u09FF])/g, '')
    .replace(/[*_`|]{2,}|[-=_]{4,}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Cut long text at sentence ends (. ! ? and the Bangla danda). A very long sentence is cut at
// commas, then at spaces, so a normal sentence is never broken in the middle.
export function splitText(text) {
  const pack = (parts, max, next) => {
    const out = [];
    let cur = '';
    for (const part of parts) {
      if (cur && cur.length + part.length + 1 > max) { out.push(cur); cur = ''; }
      if (part.length > HARD_MAX) out.push(...(next ? next(part) : part.match(/[\s\S]{1,600}/g)));
      else cur = cur ? `${cur} ${part}` : part;
    }
    if (cur) out.push(cur);
    return out;
  };
  const byWord = (t) => pack(t.split(' '), HARD_MAX, null);
  const byComma = (t) => pack(t.split(/(?<=[,;:])\s+/), HARD_MAX, byWord);
  return pack(text.split(/(?<=[.!?।]["')\]]*)\s+/), SOFT_MAX, byComma);
}

/** [{ el, text }] in reading order. `el` is the element to highlight. */
export function speechPieces(root, { lang = 'en', titleEl = null } = {}) {
  const pieces = [];
  let lastNotice = '';
  const add = (el, raw) => {
    const text = cleanText(raw);
    if (!/[\p{L}\p{N}]/u.test(text)) return;
    lastNotice = '';
    for (const part of splitText(text)) pieces.push({ el, text: part });
  };
  const walk = (el) => {
    const name = nameOf(el);
    if (SKIP.has(name)) return;
    if (name === 'PRE' || name === 'TABLE') {
      // Several code blocks in a row get one notice.
      if (lastNotice !== name) pieces.push({ el, text: (NOTICE[lang] || NOTICE.en)[name] });
      lastNotice = name;
      return;
    }
    // Loose text directly in the lesson root or a <details> is leftover page code (CSS, scripts), not lesson text.
    if (el !== root && name !== 'DETAILS') {
      const own = ownText(el);
      // Only this box's own text is tested and dropped; the blocks inside it are still read.
      if (!((name === 'CENTER' || name === 'DIV') && WIDGET.test(own))) add(el, own);
    }
    const closed = name === 'DETAILS' && !el.open;
    for (const child of el.children) {
      if (closed && nameOf(child) !== 'SUMMARY') continue;
      if (BLOCK.has(nameOf(child))) walk(child);
      else if (el === root && !SKIP.has(nameOf(child))) add(child, ownText(child));
    }
  };
  if (titleEl) add(titleEl, titleEl.textContent);
  walk(root);
  return pieces;
}
