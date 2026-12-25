import ModuleModel from '../models/Module.js';
import Progress from '../models/Progress.js';
import ActivityLog from '../models/ActivityLog.js';
import LearningPath from '../models/LearningPath.js';
import { getOrCreateProgress, getOrCreateShared } from '../utils/progressScope.js';
import {
  OSEP_BASE_SLUG,
  resolveAnchor,
  detectSource,
  translateEntry,
  mergeNotes,
  mergeDay,
  dayTotal,
} from '../utils/importRules.js';

function todayUTC() {
  return new Date().toISOString().slice(0, 10);
}

async function bumpActivity(userId, { sections = 0 }) {
  await ActivityLog.findOneAndUpdate(
    { user: userId, date: todayUTC() },
    { $inc: { sections } },
    { upsert: true, setDefaultsOnInsert: true }
  );
}

function recompute(p, moduleDoc) {
  const total = moduleDoc.sectionCount || moduleDoc.sections.length;
  p.read = total > 0 && p.sectionsCompleted.length >= total;
  // Completed = every section finished (the reader's "Complete module").
  p.completed = p.read;
  p.completedAt = p.completed ? p.completedAt || new Date() : null;
}

export async function toggleSection(req, res) {
  const { anchor: requested, done } = req.body || {};
  if (!requested) return res.status(400).json({ error: 'anchor is required' });

  const moduleDoc = await ModuleModel.findOne({ slug: req.params.slug });
  if (!moduleDoc) return res.status(404).json({ error: 'module not found' });
  const anchor = resolveAnchor(moduleDoc.sections, requested);
  if (!anchor) return res.status(400).json({ error: 'unknown section anchor' });

  const p = await getOrCreateProgress(req.user.id, moduleDoc);
  const had = p.sectionsCompleted.includes(anchor);
  const want = done !== false;

  if (want && !had) {
    p.sectionsCompleted.push(anchor);
    await bumpActivity(req.user.id, { sections: 1 });
  } else if (!want && had) {
    p.sectionsCompleted = p.sectionsCompleted.filter((a) => a !== anchor);
  }
  p.lastSectionAnchor = anchor;
  recompute(p, moduleDoc);
  await p.save();

  // Work done inside a reset path still counts everywhere else: add new
  // completions to the shared record too (never remove from it).
  if (p.scope && want && !had) {
    const shared = await getOrCreateShared(req.user.id, moduleDoc);
    if (!shared.sectionsCompleted.includes(anchor)) {
      shared.sectionsCompleted.push(anchor);
      recompute(shared, moduleDoc);
      await shared.save();
    }
  }

  res.json({
    sectionsDone: p.sectionsCompleted.length,
    sectionsTotal: moduleDoc.sectionCount,
    read: p.read,
    completed: p.completed,
  });
}

export async function setPosition(req, res) {
  const { anchor: requested, scrollPct } = req.body || {};
  const moduleDoc = await ModuleModel.findOne({ slug: req.params.slug });
  if (!moduleDoc) return res.status(404).json({ error: 'module not found' });
  const anchor = resolveAnchor(moduleDoc.sections, requested);
  const p = await getOrCreateProgress(req.user.id, moduleDoc);
  if (anchor) p.lastSectionAnchor = anchor;
  if (typeof scrollPct === 'number') p.scrollPct = Math.min(100, Math.max(0, scrollPct));
  await p.save();
  res.json({ ok: true });
}

export async function toggleBookmark(req, res) {
  const moduleDoc = await ModuleModel.findOne({ slug: req.params.slug });
  if (!moduleDoc) return res.status(404).json({ error: 'module not found' });
  const p = await getOrCreateShared(req.user.id, moduleDoc);
  p.bookmarked = !p.bookmarked;
  await p.save();
  res.json({ bookmarked: p.bookmarked });
}

export async function saveNote(req, res) {
  const { note } = req.body || {};
  const moduleDoc = await ModuleModel.findOne({ slug: req.params.slug });
  if (!moduleDoc) return res.status(404).json({ error: 'module not found' });
  const p = await getOrCreateShared(req.user.id, moduleDoc);
  p.note = String(note || '').slice(0, 20000);
  await p.save();
  res.json({ ok: true });
}

function computeStreak(dates) {
  const set = new Set(dates);
  let streak = 0;
  const d = new Date();
  // Allow today or yesterday to start the streak.
  if (!set.has(d.toISOString().slice(0, 10))) d.setUTCDate(d.getUTCDate() - 1);
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const key = d.toISOString().slice(0, 10);
    if (set.has(key)) {
      streak += 1;
      d.setUTCDate(d.getUTCDate() - 1);
    } else break;
  }
  return streak;
}

export async function dashboard(req, res) {
  const userId = req.user.id;

  const allProgress = await Progress.find({ user: userId })
    .populate('module', 'slug title path sectionCount wordCount order')
    .populate('path', 'slug title')
    .lean();

  // Totals come from the shared records (one per module); path-reset copies only
  // affect how a single path looks.
  const shared = allProgress.filter((p) => !p.scope);
  const modulesStarted = shared.filter((p) => p.sectionsCompleted.length > 0 || p.read).length;
  const modulesCompleted = shared.filter((p) => p.completed).length;
  const sectionsCompleted = shared.reduce((n, p) => n + p.sectionsCompleted.length, 0);

  // Continue learning: most recently touched, not-yet-completed module.
  const continueCandidates = allProgress
    // lastSectionAnchor is set once a module is actually opened (resets clear it).
    .filter((p) => p.module && !p.completed && p.lastSectionAnchor)
    .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  const cont = continueCandidates[0];

  const activity = await ActivityLog.find({ user: userId }).sort({ date: 1 }).lean();
  const streak = computeStreak(activity.filter((a) => dayTotal(a) > 0).map((a) => a.date));
  const todaySections = dayTotal(activity.find((a) => a.date === todayUTC()));

  const bookmarks = shared
    .filter((p) => p.bookmarked && p.module)
    .map((p) => ({ slug: p.module.slug, title: p.module.title }));

  res.json({
    stats: {
      modulesStarted,
      modulesCompleted,
      sectionsCompleted,
      streak,
      todaySections,
      dailyGoal: req.userDailyGoal || undefined,
    },
    continueLearning: cont
      ? {
          slug: cont.module.slug,
          title: cont.module.title,
          pct: cont.module.sectionCount
            ? Math.round((cont.sectionsCompleted.length / cont.module.sectionCount) * 100)
            : 0,
          lastSectionAnchor: cont.lastSectionAnchor,
          path: cont.path ? { slug: cont.path.slug, title: cont.path.title } : null,
        }
      : null,
    bookmarks,
    heatmap: activity.map((a) => ({ date: a.date, sections: dayTotal(a) })),
  });
}

export async function exportProgress(req, res) {
  const userId = req.user.id;
  const progress = await Progress.find({ user: userId, scope: null })
    .populate('module', 'slug')
    .populate('path', 'slug')
    .lean();
  const activity = await ActivityLog.find({ user: userId }).lean();

  res.json({
    version: 2,
    site: 'bilingual',
    exportedAt: new Date().toISOString(),
    progress: progress
      .filter((p) => p.module)
      .map((p) => ({
        moduleSlug: p.module.slug,
        pathSlug: p.path ? p.path.slug : null,
        sectionsCompleted: p.sectionsCompleted,
        read: p.read,
        completed: p.completed,
        bookmarked: p.bookmarked,
        note: p.note,
        lastSectionAnchor: p.lastSectionAnchor,
      })),
    activity: activity.map((a) => ({
      date: a.date,
      sections: a.sections || 0,
      imported: { en: a.imported?.en || 0, bn: a.imported?.bn || 0 },
    })),
  });
}

// Add one translated entry to the shared record. Writes nothing when it is already there.
async function applyEntry(userId, item) {
  const p = await getOrCreateShared(userId, item.module);
  const added = item.sectionsCompleted.filter((a) => !p.sectionsCompleted.includes(a));
  if (added.length) {
    p.sectionsCompleted.push(...added);
    recompute(p, item.module);
  }
  if (item.bookmarked && !p.bookmarked) p.bookmarked = true;
  if (item.lastSectionAnchor && !p.lastSectionAnchor) p.lastSectionAnchor = item.lastSectionAnchor;
  const { note, tooLong } = mergeNotes(p.note, item.note);
  if (note !== p.note) p.note = note;
  if (p.isModified()) await p.save();
  return tooLong;
}

export async function importProgress(req, res) {
  const data = req.body || {};
  if (!Array.isArray(data.progress)) {
    return res.status(400).json({ error: 'invalid import payload: progress[] required' });
  }

  // Look everything up first: nothing is written until the source site is known.
  const fields = 'slug baseSlug path title sectionCount sections.anchor sections.aliases';
  const pairs = [];
  for (const entry of data.progress) {
    if (typeof entry?.moduleSlug !== 'string') continue;
    const module = await ModuleModel.findOne({ slug: entry.moduleSlug }).select(fields);
    if (module) pairs.push({ entry, module });
  }
  const osep =
    (await ModuleModel.findOne({ slug: `offensive--${OSEP_BASE_SLUG}` }).select(fields)) ||
    (await ModuleModel.findOne({ baseSlug: OSEP_BASE_SLUG }).select(fields));

  let source = detectSource(data, pairs, osep);
  if (!source && ['en', 'bn'].includes(data.source)) source = data.source;
  if (!source) {
    return res.status(409).json({ error: 'which site is this file from?', needsSource: true });
  }

  const longNotes = new Set();
  for (const { entry, module } of pairs) {
    const item = translateEntry(entry, module, osep, source, data.version);
    if (await applyEntry(req.user.id, item)) longNotes.add(item.module.title);
  }

  for (const day of Array.isArray(data.activity) ? data.activity : []) {
    if (typeof day?.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day.date)) continue;
    const key = { user: req.user.id, date: day.date };
    const change = mergeDay(await ActivityLog.findOne(key).lean(), day, source);
    if (change) await ActivityLog.findOneAndUpdate(key, { $set: change }, { upsert: true, setDefaultsOnInsert: true });
  }
  res.json({ ok: true, applied: pairs.length, source, notesNotMerged: [...longNotes] });
}

// Fields that make up learning progress (notes and bookmarks are kept).
function clearProgress(p) {
  p.sectionsCompleted = [];
  p.read = false;
  p.completed = false;
  p.completedAt = null;
  p.lastSectionAnchor = '';
  p.scrollPct = 0;
}

// Reset one module everywhere: progress is shared, so the module starts over in
// every path that contains it (path-reset copies of it are removed too).
export async function resetModule(req, res) {
  const moduleDoc = await ModuleModel.findOne({ slug: req.params.slug }).select('_id baseSlug path');
  if (!moduleDoc) return res.status(404).json({ error: 'module not found' });
  await Progress.deleteMany({ user: req.user.id, baseSlug: moduleDoc.baseSlug, scope: { $ne: null } });
  const shared = await Progress.findOne({ user: req.user.id, baseSlug: moduleDoc.baseSlug, scope: null });
  if (shared) {
    clearProgress(shared);
    await shared.save();
  }
  res.json({ ok: true });
}

// Reset a whole path: every module in it starts over IN THIS PATH ONLY. A fresh
// path-scoped record shadows the shared one, so other paths keep their progress.
export async function resetPath(req, res) {
  const path = await LearningPath.findOne({ slug: req.params.slug }).select('_id');
  if (!path) return res.status(404).json({ error: 'path not found' });
  const modules = await ModuleModel.find({ path: path._id }).select('_id baseSlug').lean();
  const ops = modules.map((m) => ({
    updateOne: {
      filter: { user: req.user.id, baseSlug: m.baseSlug, scope: path._id },
      update: {
        $set: {
          module: m._id,
          path: path._id,
          sectionsCompleted: [],
          read: false,
          completed: false,
          completedAt: null,
          lastSectionAnchor: '',
          scrollPct: 0,
          startedAt: new Date(),
        },
      },
      upsert: true,
    },
  }));
  if (ops.length) await Progress.bulkWrite(ops);
  res.json({ ok: true, modules: ops.length });
}
