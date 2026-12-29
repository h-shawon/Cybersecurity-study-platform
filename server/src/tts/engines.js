// One entry per language. A language is available only if its URL is set.
import env from '../config/env.js';

const TIMEOUT_MS = 120000;

async function kokoro(url, text, voice) {
  const res = await fetch(`${url}/v1/audio/speech`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    body: JSON.stringify({
      model: 'kokoro', input: text, voice, response_format: 'mp3', speed: 1, stream: false,
      // Off, or names like LDAP are read as words.
      normalization_options: { caps_normalization: false },
    }),
  });
  if (!res.ok || !/^audio\//.test(res.headers.get('content-type') || '')) {
    throw new Error(`voice service answered ${res.status}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

const ENGINES = {
  en: {
    version: 'kokoro-fastapi-0.11.0', // part of the saved file's name
    url: env.ttsEnUrl,
    default: 'am_fenrir',
    voices: [
      { id: 'am_fenrir', label: 'Fenrir (US, man)' },
      { id: 'am_michael', label: 'Michael (US, man)' },
      { id: 'af_heart', label: 'Heart (US, woman)' },
      { id: 'am_puck', label: 'Puck (US, man)' },
      { id: 'bf_emma', label: 'Emma (UK, woman)' },
      { id: 'bm_george', label: 'George (UK, man)' },
      { id: 'bm_fable', label: 'Fable (UK, man)' },
    ],
    speak(text, voice) { return kokoro(this.url, text, voice); },
  },
};

export const availableEngines = () => Object.fromEntries(Object.entries(ENGINES).filter(([, e]) => e.url));
