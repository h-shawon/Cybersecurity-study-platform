export function slugify(text) {
  return String(text)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 120) || 'section';
}

// Deterministic unique anchor within a module (dedupes repeated headings).
export function uniqueAnchor(base, seen) {
  let slug = slugify(base);
  let candidate = slug;
  let n = 2;
  while (seen.has(candidate)) {
    candidate = `${slug}-${n}`;
    n += 1;
  }
  seen.add(candidate);
  return candidate;
}
