import fs from 'fs/promises';
import path from 'path';
import LearningPath from '../models/LearningPath.js';
import ModuleModel from '../models/Module.js';
import { slugify } from '../utils/slug.js';
import { extractCourseId, splitSections, countWords } from '../utils/markdown.js';

const NUMBERED = /^(\d+)\s*-\s*(.+)$/;

// The HTB module "Windows Lateral Movement" and this OSEP chapter have the same
// title. Without its own base slug one overwrites the other in "Offensive" and
// they share progress. Keys are "<course folder>/<chapter folder>".
const BASE_SLUG_OVERRIDES = {
  'OffSec OSEP/17 - Windows Lateral Movement': 'windows-lateral-movement-osep',
};

async function findMarkdown(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const md = entries.find((e) => e.isFile() && e.name.toLowerCase().endsWith('.md'));
  return md ? path.join(dir, md.name) : null;
}

async function readModuleMeta(dir) {
  try {
    return JSON.parse(await fs.readFile(path.join(dir, 'module.json'), 'utf8'));
  } catch {
    return {}; // optional: HTB modules have none
  }
}

async function moduleFolders(absDir) {
  const entries = await fs.readdir(absDir, { withFileTypes: true });
  return entries
    .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

/** The module folders of one directory, in display order. */
export async function folderModules({ root, dir, mediaPrefix = '' }) {
  const folders = await moduleFolders(path.join(root, dir));
  return folders.map((folderName) => ({ root, dir: path.join(dir, folderName), mediaPrefix }));
}

async function readModule(slug, { root, dir, mediaPrefix = '' }) {
  const folderPath = path.join(root, dir);
  const folderName = path.basename(dir);
  const mdPath = await findMarkdown(folderPath);
  if (!mdPath) throw new Error(`no .md file in ${folderPath}`);

  const raw = await fs.readFile(mdPath, 'utf8');
  const numbered = folderName.match(NUMBERED);
  const meta = await readModuleMeta(folderPath);
  const title = meta.title || (numbered ? numbered[2].trim() : folderName);
  const sections = splitSections(raw);
  const wordCount = sections.reduce((n, s) => n + s.wordCount, 0) || countWords(raw);
  const override = BASE_SLUG_OVERRIDES[`${path.basename(path.dirname(dir))}/${folderName}`];
  const baseSlug = override || slugify(title);

  return {
    slug: `${slug}--${baseSlug}`, // composite: unique per (path, module)
    baseSlug,
    title,
    course: extractCourseId(raw),
    mediaPath: path.posix.join(...(mediaPrefix ? [mediaPrefix] : []), ...dir.split(path.sep)),
    wordCount,
    sectionCount: sections.length,
    sections,
  };
}

/**
 * Ingest one collection (path or category). `entries` lists its modules in
 * display order; each is { root, dir, mediaPrefix }: `dir` is the module folder
 * relative to `root`, and `mediaPrefix` selects the /media mount its images are
 * served from. Nothing is written if two modules would share a slug.
 */
export async function ingestPath({ title, kind, sourceDir, entries }) {
  if (!entries.length) throw new Error(`no modules for "${title}" (is the library mounted?)`);
  const slug = slugify(title);

  const modules = [];
  const bySlug = new Map();
  for (const entry of entries) {
    const mod = await readModule(slug, entry);
    if (bySlug.has(mod.slug)) {
      throw new Error(`duplicate slug "${mod.slug}" in "${title}": ${bySlug.get(mod.slug)} and ${mod.mediaPath}`);
    }
    bySlug.set(mod.slug, mod.mediaPath);
    modules.push(mod);
  }

  const pathDoc = await LearningPath.findOneAndUpdate(
    { slug },
    { slug, title, kind, sourceDir },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  let order = 0;
  let totalWords = 0;
  for (const mod of modules) {
    order += 1;
    totalWords += mod.wordCount;
    await ModuleModel.findOneAndUpdate(
      { slug: mod.slug },
      { ...mod, path: pathDoc._id, order },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    console.log(`[ingest] ${String(order).padStart(2, '0')} ${mod.title} — ${mod.sectionCount} sections, ${mod.wordCount} words`);
  }

  // Remove modules that belong to this path but are no longer on disk.
  await ModuleModel.deleteMany({ path: pathDoc._id, slug: { $nin: [...bySlug.keys()] } });

  pathDoc.moduleCount = modules.length;
  pathDoc.totalWordCount = totalWords;
  await pathDoc.save();

  console.log(`[ingest] path "${title}" => ${modules.length} modules, ${totalWords} words`);
  return pathDoc;
}
