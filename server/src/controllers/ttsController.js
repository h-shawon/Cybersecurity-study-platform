// Speech for the Listen button: saved MP3s, made one at a time by the voice service.
// Lesson text is never logged here.
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

import env from '../config/env.js';
import { availableEngines } from '../tts/engines.js';
import { prepare } from '../tts/prepare.js';

const MAX_CHARS = 700;
const NOT_READY = 'The voice service is not ready. Try again in a minute.';

export function voices(req, res) {
  res.json(Object.fromEntries(Object.entries(availableEngines())
    .map(([lang, e]) => [lang, { default: e.default, voices: e.voices }])));
}

// ---- One piece is made at a time; two requests for the same piece share it. ----
const jobs = new Map();
const queue = [];
let busy = false;

function join(key, make) {
  let job = jobs.get(key);
  if (!job) {
    job = { key, make, waiters: 0 };
    job.promise = new Promise((resolve, reject) => Object.assign(job, { resolve, reject }));
    jobs.set(key, job);
    queue.push(job);
  }
  job.waiters += 1;
  pump();
  return job;
}

// A piece nobody waits for any more is dropped, unless it has already started.
function leave(job) {
  job.waiters -= 1;
  const at = queue.indexOf(job);
  if (job.waiters === 0 && at !== -1) {
    queue.splice(at, 1);
    jobs.delete(job.key);
    job.resolve(null);
  }
}

async function pump() {
  if (busy) return;
  busy = true;
  while (queue.length) {
    const job = queue.shift();
    try {
      job.resolve(await job.make());
    } catch (err) {
      job.reject(err);
    } finally {
      jobs.delete(job.key);
    }
  }
  busy = false;
}

// ---- Saved files ----
let total = null; // bytes saved; counted on first use
let trimming = false;

async function savedFiles() {
  const out = [];
  for (const dir of await fs.readdir(env.ttsCacheDir, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const full = path.join(env.ttsCacheDir, dir.name);
    for (const name of await fs.readdir(full)) {
      const file = path.join(full, name);
      const st = await fs.stat(file).catch(() => null);
      if (st?.isFile()) out.push({ file, size: st.size, used: st.mtimeMs });
    }
  }
  return out;
}

// Over the limit: delete the files not played for the longest time, down to 90%.
async function trim(added) {
  if (trimming) return;
  trimming = true;
  try {
    const limit = env.ttsCacheMb * 1024 * 1024;
    if (total !== null) total += added;
    if (total !== null && total <= limit) return;
    const files = await savedFiles();
    total = files.reduce((sum, f) => sum + f.size, 0);
    if (total <= limit) return;
    for (const f of files.sort((a, b) => a.used - b.used)) {
      if (total <= limit * 0.9) break;
      await fs.rm(f.file, { force: true });
      total -= f.size;
    }
  } finally {
    trimming = false;
  }
}

async function readSaved(file) {
  try {
    const audio = await fs.readFile(file);
    if (!audio.length) return null;
    const now = new Date();
    fs.utimes(file, now, now).catch(() => {});
    return audio;
  } catch {
    return null;
  }
}

async function makeAndSave(engine, text, voice, file) {
  const audio = await engine.speak(text, voice);
  if (!audio.length) throw new Error('voice service sent an empty answer');
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(temp, audio);
    await fs.rename(temp, file);
    trim(audio.length).catch((err) => console.error('[tts] clean-up failed:', err.message));
  } catch (err) {
    await fs.rm(temp, { force: true }).catch(() => {});
    console.error('[tts] could not save:', err.message); // still play it
  }
  return audio;
}

export async function speech(req, res) {
  const { text, lang, voice } = req.body || {};
  if (typeof text !== 'string' || !text.trim() || text.length > MAX_CHARS) {
    return res.status(400).json({ error: `text must be 1 to ${MAX_CHARS} characters` });
  }
  const engines = availableEngines();
  if (typeof lang !== 'string' || !Object.hasOwn(engines, lang)) {
    return res.status(400).json({ error: 'unknown language' });
  }
  const engine = engines[lang];
  if (!engine.voices.some((v) => v.id === voice)) return res.status(400).json({ error: 'unknown voice' });
  const spoken = prepare(text, lang);
  if (!spoken) return res.status(400).json({ error: 'nothing to read' });

  // The file's name comes only from the hash, never from what the browser sent.
  const key = createHash('sha256').update(JSON.stringify([engine.version, lang, voice, spoken])).digest('hex');
  const file = path.join(env.ttsCacheDir, key.slice(0, 2), `${key}.mp3`);

  let audio = await readSaved(file);
  if (res.destroyed) return undefined;
  if (!audio) {
    const job = join(key, () => makeAndSave(engine, spoken, voice, file));
    const gone = () => { if (!res.writableEnded) leave(job); };
    res.once('close', gone);
    try {
      audio = await job.promise;
    } catch (err) {
      console.error('[tts]', err.message);
      return res.status(503).json({ error: NOT_READY });
    } finally {
      res.off('close', gone);
    }
  }
  if (!audio || res.destroyed) return undefined;
  return res.type('audio/mpeg').send(audio);
}
