// Makes technical text speakable. Runs on the server, before the voice engine.
import fs from 'node:fs';

const load = (lang) => {
  try { return JSON.parse(fs.readFileSync(new URL(`./pronounce.${lang}.json`, import.meta.url), 'utf8')); } catch { return {}; }
};
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Whole words only, and exact upper/lower case: "SOC" changes, "social" does not. Longest first.
const compile = (list) => Object.entries(list)
  .sort((a, b) => b[0].length - a[0].length)
  .map(([from, to]) => [new RegExp(`(?<![\\p{L}\\p{N}_])${esc(from)}(?![\\p{L}\\p{N}_])`, 'gu'), to]);
const RULES = { en: compile(load('en')) };

const english = (text) => {
  let t = text.replace(/([A-Z]{2,})-(?=\d)/g, '$1 '); // AES-256
  for (const [re, to] of RULES.en) t = t.replace(re, () => to);
  return t
    .replace(/\bCVE[- ](\d{4})-(\d+)/g, (_, y, n) => `C V E ${y}, ${n.split('').join(' ')}`)
    .replace(/\band\/or\b/g, 'and or')
    .replace(/\bTCP\/IP\b/g, 'TCP IP')
    .replace(/\b(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:\/(\d{1,2}))?\b/g,
      (_, a, b, c, d, m) => `${a} dot ${b} dot ${c} dot ${d}${m ? ` slash ${m}` : ''}`)
    .replace(/(^|[\s("'])--(?=[A-Za-z])/g, '$1dash dash ')
    .replace(/(^|[\s("'])-(?=[A-Za-z])/g, '$1dash ')
    .replace(/\b([A-Za-z]):\\/g, '$1 drive, ')
    .replace(/(?<=[\p{L}\p{N}_$%)])\\(?=[\p{L}\p{N}_$%(])/gu, ' backslash ')
    .replace(/(^|[\s("'])\/(?=[A-Za-z])/g, '$1slash ')
    .replace(/(?<=slash [\w.-]+(?:\/[\w.-]+)*)\/(?=[\w.])/g, ' slash ')
    .replace(/(?<=[A-Za-z0-9])\.(?=[a-z]{2,5}[0-9]?\b)/g, ' dot ')
    .replace(/(^|[\s("'])\.(?=[A-Za-z])/g, '$1dot ')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

export const prepare = (text, lang) => (lang === 'en' ? english(text) : text);
