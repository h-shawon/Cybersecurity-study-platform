import Progress from '../models/Progress.js';

/*
 * Progress records come in two kinds:
 *  - shared  (scope: null)   one per (user, module identity/baseSlug). Used by every
 *                            path that contains the module, so finishing it once
 *                            completes it everywhere.
 *  - scoped  (scope: pathId) created by a *path reset*. It shadows the shared record
 *                            for that one path only, so the path starts from zero
 *                            while other paths keep their progress.
 * Notes and bookmarks always live on the shared record.
 */

// The record that applies to this module instance (scoped if the path was reset).
export async function findProgress(userId, moduleDoc) {
  if (moduleDoc.path) {
    const scoped = await Progress.findOne({ user: userId, baseSlug: moduleDoc.baseSlug, scope: moduleDoc.path });
    if (scoped) return scoped;
  }
  return Progress.findOne({ user: userId, baseSlug: moduleDoc.baseSlug, scope: null });
}

export async function getOrCreateShared(userId, moduleDoc) {
  let p = await Progress.findOne({ user: userId, baseSlug: moduleDoc.baseSlug, scope: null });
  if (!p) {
    p = await Progress.create({
      user: userId,
      baseSlug: moduleDoc.baseSlug,
      scope: null,
      module: moduleDoc._id,
      path: moduleDoc.path,
    });
  }
  return p;
}

// Record to read/write learning progress for this module instance.
export async function getOrCreateProgress(userId, moduleDoc) {
  return (await findProgress(userId, moduleDoc)) || getOrCreateShared(userId, moduleDoc);
}

// Map baseSlug -> effective progress (lean) for the modules of one path.
export async function progressByBaseForPath(userId, pathId, baseSlugs) {
  const docs = await Progress.find({
    user: userId,
    baseSlug: { $in: baseSlugs },
    scope: { $in: [null, pathId] },
  }).lean();
  const map = new Map();
  for (const d of docs) {
    const isScoped = d.scope && String(d.scope) === String(pathId);
    if (isScoped || !map.has(d.baseSlug)) map.set(d.baseSlug, d);
  }
  return map;
}
