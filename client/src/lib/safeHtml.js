import { defaultSchema } from 'rehype-sanitize';

const MATH = ['math', 'semantics', 'annotation', 'mrow', 'mi', 'mo', 'mn', 'mtext', 'mspace', 'ms',
  'msub', 'msup', 'msubsup', 'munder', 'mover', 'munderover', 'mfrac', 'msqrt', 'mroot', 'mstyle',
  'mtable', 'mtr', 'mtd', 'mpadded', 'mphantom', 'menclose'];
const HTML = ['div', 'span', 'p', 'br', 'hr', 'b', 'strong', 'i', 'em', 'u', 's', 'small', 'code', 'pre', 'kbd',
  'a', 'img', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'sub', 'sup', 'center',
  'details', 'summary', 'blockquote', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'iframe'];
const ALLOWED = new Set([...MATH, ...HTML]);

function walk(node, fn) {
  if (!node.children) return;
  node.children.forEach((child, i) => { fn(child, i, node); walk(child, fn); });
}

// Runs BEFORE rehype-raw. Any "<tag" that is not on the list is lesson text such as
// <username> or <script>, so escape it: it must stay visible and never become HTML.
export function rehypeEscapeUnknownTags() {
  return (tree) => walk(tree, (node) => {
    if (node.type !== 'raw') return;
    node.value = node.value.replace(/<(?!!--)(\/?)([a-zA-Z][^\s/>]*)?/g, (m, slash, name) =>
      (name && ALLOWED.has(name.toLowerCase()) ? m : `&lt;${m.slice(1)}`));
  });
}

// Runs AFTER rehype-raw. YouTube stays a player; every other embed becomes a link.
export function rehypeEmbeds() {
  return (tree) => walk(tree, (node, i, parent) => {
    if (node.tagName !== 'iframe') return;
    const src = String(node.properties?.src || '');
    if (/^https:\/\/(www\.)?youtube(-nocookie)?\.com\/embed\//.test(src)) return;
    const label = /\/quiz\//.test(src) ? 'Open quiz ↗' : 'Open embedded content ↗';
    parent.children[i] = /^https?:\/\//.test(src)
      ? { type: 'element', tagName: 'a', properties: { href: src }, children: [{ type: 'text', value: label }] }
      : { type: 'text', value: '' };
  });
}

const A = defaultSchema.attributes;
export const schema = {
  ...defaultSchema,
  tagNames: [...new Set([...defaultSchema.tagNames, ...HTML, ...MATH])],
  attributes: {
    ...A,
    ...Object.fromEntries(MATH.map((t) => [t, ['display', 'mathvariant', 'stretchy', 'form', 'fence', 'separator',
      'accent', 'accentunder', 'width', 'lspace', 'rspace', 'encoding', 'columnalign', 'linethickness', 'displaystyle', 'scriptlevel']])),
    div: [...(A.div || []), 'className'],
    p: ['className'],
    span: [...(A.span || []), ['style', /^color:\s*[#\w]+;?$/]],
    iframe: ['src', 'title', 'allowFullScreen'],
  },
};
