import LearningPath from '../models/LearningPath.js';
import ModuleModel from '../models/Module.js';
import Progress from '../models/Progress.js';
import { progressByBaseForPath } from '../utils/progressScope.js';

function progressSummary(p, moduleDoc) {
  const total = moduleDoc.sectionCount || (moduleDoc.sections ? moduleDoc.sections.length : 0);
  const done = p ? p.sectionsCompleted.length : 0;
  return {
    sectionsDone: done,
    sectionsTotal: total,
    pct: total ? Math.round((done / total) * 100) : 0,
    read: p ? p.read : false,
    completed: p ? p.completed : false,
    bookmarked: p ? p.bookmarked : false,
    lastSectionAnchor: p ? p.lastSectionAnchor : '',
  };
}

export async function listPaths(req, res) {
  const paths = await LearningPath.find().sort({ order: 1, title: 1 }).lean();
  const result = [];
  for (const path of paths) {
    const modules = await ModuleModel.find({ path: path._id }).select('_id baseSlug').lean();
    const baseSlugs = modules.map((m) => m.baseSlug);
    const byBase = await progressByBaseForPath(req.user.id, path._id, baseSlugs);
    const completed = modules.filter((m) => byBase.get(m.baseSlug)?.completed).length;
    result.push({
      slug: path.slug,
      title: path.title,
      kind: path.kind,
      moduleCount: path.moduleCount,
      totalWordCount: path.totalWordCount,
      completedModules: completed,
      pct: path.moduleCount ? Math.round((completed / path.moduleCount) * 100) : 0,
    });
  }
  res.json({ paths: result });
}

export async function getPath(req, res) {
  const path = await LearningPath.findOne({ slug: req.params.slug }).lean();
  if (!path) return res.status(404).json({ error: 'path not found' });

  const modules = await ModuleModel.find({ path: path._id })
    .select('-sections.markdown')
    .sort({ order: 1 })
    .lean();

  const byBase = await progressByBaseForPath(req.user.id, path._id, modules.map((m) => m.baseSlug));

  let prevRead = true; // first module is always unlocked
  const outModules = modules.map((m) => {
    const p = byBase.get(m.baseSlug);
    const summary = progressSummary(p, m);
    const unlocked = prevRead;
    prevRead = summary.read; // next unlocks once this one is fully read
    return {
      slug: m.slug,
      title: m.title,
      order: m.order,
      course: m.course,
      wordCount: m.wordCount,
      sectionCount: m.sectionCount,
      unlocked,
      ...summary,
    };
  });

  const completed = outModules.filter((m) => m.completed).length;
  res.json({
    path: {
      slug: path.slug,
      title: path.title,
      kind: path.kind,
      moduleCount: path.moduleCount,
      totalWordCount: path.totalWordCount,
      completedModules: completed,
      pct: path.moduleCount ? Math.round((completed / path.moduleCount) * 100) : 0,
    },
    modules: outModules,
  });
}

export async function getModule(req, res) {
  const moduleDoc = await ModuleModel.findOne({ slug: req.params.slug }).lean();
  if (!moduleDoc) return res.status(404).json({ error: 'module not found' });

  const path = await LearningPath.findById(moduleDoc.path).lean();
  const siblings = await ModuleModel.find({ path: moduleDoc.path })
    .select('slug title order')
    .sort({ order: 1 })
    .lean();
  const idx = siblings.findIndex((s) => s.slug === moduleDoc.slug);

  // Effective progress for this path (a path reset gives it its own copy);
  // notes and bookmarks always come from the shared record.
  const byBase = await progressByBaseForPath(req.user.id, moduleDoc.path, [moduleDoc.baseSlug]);
  const p = byBase.get(moduleDoc.baseSlug) || null;
  const sharedP = p && p.scope
    ? await Progress.findOne({ user: req.user.id, baseSlug: moduleDoc.baseSlug, scope: null }).lean()
    : p;

  res.json({
    module: {
      slug: moduleDoc.slug,
      title: moduleDoc.title,
      course: moduleDoc.course,
      order: moduleDoc.order,
      mediaPath: moduleDoc.mediaPath,
      wordCount: moduleDoc.wordCount,
      sectionCount: moduleDoc.sectionCount,
      sections: moduleDoc.sections,
    },
    path: path ? { slug: path.slug, title: path.title } : null,
    nav: {
      prev: idx > 0 ? siblings[idx - 1] : null,
      next: idx >= 0 && idx < siblings.length - 1 ? siblings[idx + 1] : null,
      index: idx,
      total: siblings.length,
    },
    progress: {
      ...progressSummary(p, moduleDoc),
      bookmarked: sharedP ? sharedP.bookmarked : false,
      pathReset: !!(p && p.scope),
      sectionsCompleted: p ? p.sectionsCompleted : [],
      scrollPct: p ? p.scrollPct : 0,
    },
    note: sharedP ? sharedP.note : '',
  });
}

export async function search(req, res) {
  // The module text is NFC; Bangla keyboards type য়, ড় and ঢ় as one character.
  const q = (req.query.q || '').toString().normalize('NFC').trim();
  if (q.length < 2) return res.json({ results: [] });

  const fields = { title: 1, slug: 1, baseSlug: 1, sections: 1, course: 1 };
  let docs = await ModuleModel.find(
    { $text: { $search: q } },
    { score: { $meta: 'textScore' }, ...fields }
  )
    .sort({ score: { $meta: 'textScore' } })
    .limit(60)
    .lean();

  // The text index only matches whole words, so fall back to a substring search.
  if (!docs.length) {
    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    docs = await ModuleModel.find(
      { $or: [{ title: rx }, { 'sections.title': rx }, { 'sections.markdown': rx }] },
      fields
    )
      .limit(60)
      .lean();
  }

  // The same module exists once per path/category; collapse to the best-scoring instance.
  const seen = new Set();
  const deduped = [];
  for (const m of docs) {
    const key = m.baseSlug || m.slug;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(m);
    if (deduped.length >= 20) break;
  }

  const needle = q.toLowerCase();
  const results = deduped.map((m) => {
    let snippet = '';
    let sectionAnchor = '';
    let sectionTitle = '';
    for (const s of m.sections || []) {
      const pos = s.markdown.toLowerCase().indexOf(needle);
      if (pos !== -1) {
        const start = Math.max(0, pos - 60);
        snippet = s.markdown.slice(start, pos + 120).replace(/\s+/g, ' ').trim();
        sectionAnchor = s.anchor;
        sectionTitle = s.title;
        break;
      }
    }
    return { slug: m.slug, title: m.title, course: m.course, snippet, sectionAnchor, sectionTitle };
  });
  res.json({ results });
}
