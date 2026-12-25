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

// Four modules were split differently on the old sites, so one old section held
// several lessons. `marks`: old mark -> sections (from 0) it covers. `both`: the
// section between them, done only when both marks are present. `gone`: old
// anchors that no longer exist -> where "last read" goes instead.
const BOTH_SITES = ['en', 'bn'];
const SPLIT_MODULES = {
  'web-service-and-api-attacks': {
    sites: BOTH_SITES,
    marks: {
      'web-services-description-language-wsdl': [1, 6],
      'the-following-lines-are-desirable-for-ipv6-capable-hosts': [8, 11],
    },
    both: 7,
    gone: { 'the-following-lines-are-desirable-for-ipv6-capable-hosts': 7 },
  },
  'using-the-metasploit-framework': {
    sites: BOTH_SITES,
    marks: { 'introduction-to-msfconsole': [2, 10], 'puts-e-message': [12, 14] },
    both: 11,
    gone: { 'puts-e-message': 11 },
  },
  'attacking-corporate-wi-fi-networks': {
    sites: ['en'],
    marks: { 'lateral-movement': [14, 17] },
    gone: {},
  },
  'pivoting-tunneling-and-port-forwarding': {
    sites: ['en'],
    marks: { 'dns-tunneling-with-dnscat2': [11, 11], 'socks4-127-0-0-1-9050-2': [13, 17] },
    both: 12,
    gone: { 'socks4-127-0-0-1-9050-2': 12 },
  },
};

/**
 * The module an entry applies to, with its anchors turned into real ones.
 * `version` is the export's; the split-module table is only for version 1.
 */
export function translateEntry(entry, own, osep, source, version) {
  const module = source === 'en' && belongsToOsep(entry, own, osep) ? osep : own;
  const first = source === 'bn' ? 'alias' : 'anchor';
  const map = (a) => resolveAnchor(module.sections, a, first);
  const done = Array.isArray(entry.sectionsCompleted) ? entry.sectionsCompleted : [];
  const completed = done.map(map);
  let last = map(entry.lastSectionAnchor);

  const split = version === 1 ? SPLIT_MODULES[module.baseSlug] : undefined;
  if (split?.sites.includes(source)) {
    // Some old anchors no longer exist, so compare before unknown ones are dropped.
    const old = new Set(done.map((a) => map(a) || a));
    const at = (i) => module.sections[i]?.anchor;
    const rows = Object.entries(split.marks);
    for (const [mark, [from, to]] of rows) {
      if (old.has(mark)) for (let i = from; i <= to; i += 1) completed.push(at(i));
    }
    if (split.both !== undefined && rows.every(([mark]) => old.has(mark))) completed.push(at(split.both));
    const moved = split.gone[entry.lastSectionAnchor];
    if (moved !== undefined) last = at(moved);
  }

  return {
    module,
    sectionsCompleted: [...new Set(completed.filter(Boolean))],
    lastSectionAnchor: last || '',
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
