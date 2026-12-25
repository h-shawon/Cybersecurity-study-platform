import fs from 'fs/promises';
import path from 'path';
import mongoose from 'mongoose';
import env from '../config/env.js';
import { connectDB } from '../config/db.js';
import { ingestPath, folderModules } from './ingest.js';

// The four top-level content categories (each holds every module once).
const CATEGORIES = ['Defensive', 'General', 'Offensive', 'Purple'];
// Parent folder containing every curated learning path.
const PATHS_PARENT = 'Job Role & Skill Learning Paths';

// URL prefix under /media for images of modules from CONTENT_ROOT.
export const CONTENT_MEDIA_PREFIX = '_content';

async function listDirs(abs) {
  try {
    const entries = await fs.readdir(abs, { withFileTypes: true });
    return entries
      .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  } catch (err) {
    console.warn(`[ingest:all] folder not found (${abs}): ${err.message}`);
    return [];
  }
}

async function readJson(file) {
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

/**
 * Ingest the ENTIRE library: the four categories, the learning paths listed in
 * paths.json (their modules are the category folders, so files are stored once),
 * and the extra courses in CONTENT_ROOT. A course's `path.json` may list
 * categories (e.g. ["Offensive"]) its modules also join. Each module is stored
 * once per collection it belongs to (composite slug), so no path "steals" shared
 * modules. Idempotent: safe to run repeatedly (upsert by slug).
 * Any failed collection makes the whole run fail.
 */
export async function ingestAll() {
  const failed = [];
  let paths = 0;

  const collections = [];
  const extraByCategory = new Map();
  const courses = [];
  for (const name of await listDirs(path.join(env.contentRoot, PATHS_PARENT))) {
    const dir = path.join(PATHS_PARENT, name);
    const source = { root: env.contentRoot, dir, mediaPrefix: CONTENT_MEDIA_PREFIX };
    const meta = await readJson(path.join(env.contentRoot, dir, 'path.json'));
    for (const cat of meta.categories || []) {
      extraByCategory.set(cat, [...(extraByCategory.get(cat) || []), source]);
    }
    courses.push({ title: name, kind: 'path', sourceDir: dir, entries: () => folderModules(source) });
  }

  for (const name of CATEGORIES) {
    const sources = [{ root: env.modulesRoot, dir: name }, ...(extraByCategory.get(name) || [])];
    collections.push({
      title: name,
      kind: 'category',
      sourceDir: name,
      entries: async () => (await Promise.all(sources.map(folderModules))).flat(),
    });
  }

  const listed = (await readJson(env.pathsFile)).map((p) => ({
    title: p.title,
    kind: 'path',
    sourceDir: path.join(PATHS_PARENT, p.title),
    entries: async () =>
      p.modules.map((m) => ({ root: env.modulesRoot, dir: path.join(m.category, m.module), mediaPrefix: '' })),
  }));
  collections.push(
    ...[...listed, ...courses].sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }))
  );

  for (const { entries, ...collection } of collections) {
    try {
      const doc = await ingestPath({ ...collection, entries: await entries() });
      paths += 1;
      console.log(`[ingest:all] ${doc.kind} "${doc.title}" => ${doc.moduleCount} modules`);
    } catch (err) {
      failed.push(collection.title);
      console.error(`[ingest:all] ${collection.kind} "${collection.title}" FAILED: ${err.message}`);
    }
  }

  if (failed.length) throw new Error(`ingest failed for: ${failed.join(', ')}`);
  console.log(`[ingest:all] done — ${paths} collections`);
  return { paths };
}

const isMain = process.argv[1] && process.argv[1].endsWith('ingestAll.js');
if (isMain) {
  connectDB()
    .then(ingestAll)
    .then(() => mongoose.connection.close())
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[ingest:all] failed:', err);
      process.exit(1);
    });
}
