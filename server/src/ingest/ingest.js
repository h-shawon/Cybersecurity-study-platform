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

async function readText(folderPath, lang) {
  const file = path.join(folderPath, `module.${lang}.md`);
  try {
    return await fs.readFile(file, 'utf8');
  } catch (err) {
    throw new Error(`cannot read ${file}: ${err.message}`);
  }
}

/** Pair the two languages' sections by position (tools/build_library.py checks the pairing). */
function pairSections(folderPath, en, bn) {
  if (en.length !== bn.length) {
    throw new Error(`${folderPath}: ${en.length} English sections but ${bn.length} Bangla sections`);
  }
  return en.map((e, i) => ({
    idx: i,
    anchor: e.anchor,
    // Kept even when equal to `anchor`: an import then knows the anchor proves nothing.
    aliases: [bn[i].anchor],
    title: { en: e.title, bn: bn[i].title },
    markdown: { en: e.markdown, bn: bn[i].markdown },
    wordCount: { en: e.wordCount, bn: bn[i].wordCount },
  }));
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
  const raw = { en: await readText(folderPath, 'en'), bn: await readText(folderPath, 'bn') };
  const numbered = folderName.match(NUMBERED);
  const meta = await readModuleMeta(folderPath);
  const title = meta.title || (numbered ? numbered[2].trim() : folderName);
  const sections = pairSections(folderPath, splitSections(raw.en), splitSections(raw.bn));
  const total = (lang) => sections.reduce((n, s) => n + s.wordCount[lang], 0) || countWords(raw[lang]);
  const wordCount = { en: total('en'), bn: total('bn') };
  const override = BASE_SLUG_OVERRIDES[`${path.basename(path.dirname(dir))}/${folderName}`];
  const baseSlug = override || slugify(title);

  return {
    slug: `${slug}--${baseSlug}`, // composite: unique per (path, module)
    baseSlug,
    title,
    course: extractCourseId(raw.bn) || extractCourseId(raw.en),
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
  const totalWords = { en: 0, bn: 0 };
  for (const mod of modules) {
    order += 1;
    totalWords.en += mod.wordCount.en;
    totalWords.bn += mod.wordCount.bn;
    await ModuleModel.findOneAndUpdate(
      { slug: mod.slug },
      { ...mod, path: pathDoc._id, order },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    console.log(`[ingest] ${String(order).padStart(2, '0')} ${mod.title} — ${mod.sectionCount} sections, ${mod.wordCount.en} + ${mod.wordCount.bn} words`);
  }

  // Remove modules that belong to this path but are no longer on disk.
  await ModuleModel.deleteMany({ path: pathDoc._id, slug: { $nin: [...bySlug.keys()] } });

  pathDoc.moduleCount = modules.length;
  pathDoc.totalWordCount = totalWords;
  await pathDoc.save();

  console.log(`[ingest] path "${title}" => ${modules.length} modules, ${totalWords.en} + ${totalWords.bn} words`);
  return pathDoc;
}
