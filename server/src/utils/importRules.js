// Rules for reading progress exports. No database access, so they can be tested alone.

export const OSEP_BASE_SLUG = 'windows-lateral-movement-osep';
const MIXED_UP_BASE_SLUG = 'windows-lateral-movement';
export const NOTE_LIMIT = 20000;

/**
 * The real anchor for `anchor`, or null if the module does not know it.
 * `first` says where to look first: 'anchor' (English and this site) or
 * 'alias' (the Bangla site).
 */
export function resolveAnchor(sections, anchor, first = 'anchor') {
  if (typeof anchor !== 'string' || !anchor) return null;
  const real = () => sections.find((s) => s.anchor === anchor);
  const alias = () => sections.find((s) => (s.aliases || []).includes(anchor));
  const found = first === 'alias' ? alias() || real() : real() || alias();
  return found ? found.anchor : null;
}

const anchorsOf = (entry) =>
  [...(Array.isArray(entry.sectionsCompleted) ? entry.sectionsCompleted : []), entry.lastSectionAnchor]
    .filter((a) => typeof a === 'string' && a);

const isReal = (m, a) => m.sections.some((s) => s.anchor === a);
const isAlias = (m, a) => m.sections.some((s) => (s.aliases || []).includes(a));

/**
 * The English site stored OSEP chapter 17 under the HTB module with the same
 * title. True when the entry's anchors belong to that chapter and not to its
 * own module.
 */
function belongsToOsep(entry, own, osep) {
  if (!osep || own.baseSlug !== MIXED_UP_BASE_SLUG) return false;
  const anchors = anchorsOf(entry);
  return !anchors.some((a) => isReal(own, a) || isAlias(own, a)) && anchors.some((a) => isReal(osep, a));
}

/** 'self' for this site's own export, otherwise 'en', 'bn' or null (unclear). */
export function detectSource(data, pairs, osep) {
  if (data.version === 2 && data.site === 'bilingual') return 'self';
  const proof = new Set();
  for (const { entry, module } of pairs) {
    const m = belongsToOsep(entry, module, osep) ? osep : module;
    for (const a of anchorsOf(entry)) {
      const real = isReal(m, a);
      const alias = isAlias(m, a);
      if (real && !alias) proof.add('en');
      if (alias && !real) proof.add('bn');
    }
  }
  return proof.size === 1 ? [...proof][0] : null;
}

/** The module an entry applies to, with its anchors turned into real ones. */
export function translateEntry(entry, own, osep, source) {
  const module = source === 'en' && belongsToOsep(entry, own, osep) ? osep : own;
  const first = source === 'bn' ? 'alias' : 'anchor';
  const map = (a) => resolveAnchor(module.sections, a, first);
  const done = Array.isArray(entry.sectionsCompleted) ? entry.sectionsCompleted : [];
  return {
    module,
    sectionsCompleted: [...new Set(done.map(map).filter(Boolean))],
    lastSectionAnchor: map(entry.lastSectionAnchor) || '',
    bookmarked: !!entry.bookmarked,
    note: typeof entry.note === 'string' ? entry.note : '',
  };
}

/** Keep both notes, each once. `tooLong` means the existing note was kept. */
export function mergeNotes(existing, imported) {
  const have = (existing || '').trim();
  const add = (imported || '').trim();
  if (!add || have.includes(add)) return { note: existing || '', tooLong: false };
  const note = !have || add.includes(have) ? add : `${existing}\n\n${add}`;
  return note.length > NOTE_LIMIT ? { note: existing || '', tooLong: true } : { note, tooLong: false };
}

const count = (n) => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

/** The new counters for one day, or null when nothing would change. */
export function mergeDay(stored, day, source) {
  const now = {
    sections: count(stored?.sections),
    en: count(stored?.imported?.en),
    bn: count(stored?.imported?.bn),
  };
  const next = { ...now };
  if (source === 'self') {
    next.sections = Math.max(now.sections, count(day.sections));
    next.en = Math.max(now.en, count(day.imported?.en));
    next.bn = Math.max(now.bn, count(day.imported?.bn));
  } else {
    next[source] = Math.max(now[source], count(day.sections));
  }
  const changed = next.sections !== now.sections || next.en !== now.en || next.bn !== now.bn;
  return changed ? { sections: next.sections, imported: { en: next.en, bn: next.bn } } : null;
}

export const dayTotal = (a) => count(a?.sections) + count(a?.imported?.en) + count(a?.imported?.bn);
