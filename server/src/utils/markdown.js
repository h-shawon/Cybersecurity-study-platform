import { uniqueAnchor } from './slug.js';

const MARKER = /^<!--\s*htb-academy-module:\s*([0-9]+)\s*-->/;

export function extractCourseId(raw) {
  const firstLine = raw.split('\n', 1)[0] || '';
  const m = firstLine.match(MARKER);
  return m ? m[1] : '';
}

export function stripMarker(raw) {
  const lines = raw.split('\n');
  if (MARKER.test(lines[0] || '')) lines.shift();
  return lines.join('\n').replace(/^\s+/, '');
}

export function countWords(text) {
  // Code blocks do not count. A fence is only a fence at the start of a line.
  const t = text.replace(/^(`{3,}|~{3,})[\s\S]*?^\1/gm, ' ').replace(/[#>*`_\-|]/g, ' ');
  const words = t.split(/\s+/).filter(Boolean);
  return words.length;
}

/**
 * Split a module's markdown into H1 sections, ignoring "#" that appear
 * inside fenced code blocks (``` or ~~~). HTB modules use one H1 per page.
 */
export function splitSections(raw) {
  const body = stripMarker(raw);
  const lines = body.split('\n');
  const seen = new Set();
  const sections = [];
  let current = null;
  let preamble = [];
  let fence = null; // active fence marker when inside a code block

  const pushCurrent = () => {
    if (current) {
      current.markdown = current.lines.join('\n').trim();
      current.wordCount = countWords(current.markdown);
      delete current.lines;
      sections.push(current);
    }
  };

  for (const line of lines) {
    const fenceMatch = line.match(/^\s*(```+|~~~+)/);
    if (fenceMatch) {
      const marker = fenceMatch[1][0].repeat(3);
      if (!fence) fence = marker;
      else if (line.trim().startsWith(fence)) fence = null;
    }

    const h1 = !fence && /^#\s+\S/.test(line);
    if (h1) {
      pushCurrent();
      const title = line.replace(/^#\s+/, '').trim();
      current = {
        idx: sections.length,
        anchor: uniqueAnchor(title, seen),
        title,
        lines: [],
      };
    } else if (current) {
      current.lines.push(line);
    } else {
      preamble.push(line);
    }
  }
  pushCurrent();

  // Attach any preamble (text before the first H1) to the first section,
  // or make it an "Overview" section if the module has no H1 at all.
  const preText = preamble.join('\n').trim();
  if (preText) {
    if (sections.length) {
      sections[0].markdown = `${preText}\n\n${sections[0].markdown}`.trim();
      sections[0].wordCount = countWords(sections[0].markdown);
    } else {
      sections.push({
        idx: 0,
        anchor: uniqueAnchor('overview', seen),
        title: 'Overview',
        markdown: preText,
        wordCount: countWords(preText),
      });
    }
  }

  // Re-index after possible preamble merge.
  sections.forEach((s, i) => { s.idx = i; });
  return sections;
}
