import logos from '../pathLogos.json';

// Logo image for a learning path, as used by the original HTB Library UI.
export function pathLogo(title) {
  const file = logos[title];
  return file ? `/path-logos/${encodeURIComponent(file)}` : null;
}

// Category colour key (Defensive / General / Offensive / Purple).
export function categoryKey(title = '') {
  return title.toLowerCase().replace(/[^a-z]/g, '');
}

// "Module 01" style number badge.
export function moduleNumber(order) {
  return order == null ? '·' : String(order).padStart(2, '0');
}

// The path slug is the prefix of a per-path module slug: <pathSlug>--<baseSlug>.
export function pathSlugOfModule(moduleSlug = '') {
  const i = moduleSlug.indexOf('--');
  return i === -1 ? null : moduleSlug.slice(0, i);
}
