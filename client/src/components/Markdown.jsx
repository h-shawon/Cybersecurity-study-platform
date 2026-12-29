import { memo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import { rehypeEscapeUnknownTags, rehypeEmbeds, schema } from '../lib/safeHtml.js';
import { API_BASE } from '../api/client.js';

function buildImageUrl(mediaPath, src) {
  if (!src) return src;
  if (/^(https?:)?\/\//.test(src) || src.startsWith('data:')) return src;
  const rel = `${mediaPath}/${src}`.replace(/\/+/g, '/');
  // Encode each part: encodeURI would leave "#" ("Introduction to C#") as is.
  return `${API_BASE}/media/${rel.split('/').map(encodeURIComponent).join('/')}`;
}

function CodeBlock({ children }) {
  const ref = useRef(null);
  const [copied, setCopied] = useState(false);
  const copy = () => {
    const text = ref.current?.innerText || '';
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    });
  };
  return (
    <pre ref={ref}>
      <button className="copybtn" type="button" onClick={copy}>
        {copied ? 'copied' : 'copy'}
      </button>
      {children}
    </pre>
  );
}

function Markdown({ text, mediaPath = '' }) {
  const openImage = (src) =>
    window.dispatchEvent(new CustomEvent('cyber-image', { detail: src }));

  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[
          rehypeEscapeUnknownTags,
          rehypeRaw,
          rehypeEmbeds,
          [rehypeSanitize, schema],
          [rehypeHighlight, { detect: true, ignoreMissing: true }],
        ]}
        components={{
          img({ src, alt }) {
            const url = buildImageUrl(mediaPath, src);
            // Large animated GIFs are converted to MP4; play them like a GIF.
            if (/\.(mp4|webm)$/i.test(src || '')) {
              return <video className="md-anim" src={url} title={alt || ''} autoPlay loop muted playsInline />;
            }
            return (
              <img
                src={url}
                alt={alt || ''}
                loading="lazy"
                onClick={() => openImage(url)}
              />
            );
          },
          pre({ children }) {
            return <CodeBlock>{children}</CodeBlock>;
          },
          a({ href, children }) {
            const external = href && /^https?:\/\//.test(href);
            // Lesson videos (e.g. converted OffSec chapters) play inline; the
            // link stays as a fallback when the video host is unreachable.
            if (external && /\.(mp4|webm)(\?|#|$)/i.test(href)) {
              return (
                <span className="md-video">
                  <video controls preload="none" src={href} />
                  <a href={href} target="_blank" rel="noreferrer">{children}</a>
                </span>
              );
            }
            return (
              <a href={href} target={external ? '_blank' : undefined} rel={external ? 'noreferrer' : undefined}>
                {children}
              </a>
            );
          },
        }}
      >
        {text || ''}
      </ReactMarkdown>
    </div>
  );
}

// Memoised: the page around the lesson changes often (notes, messages) and the
// Listen highlight must stay on the same elements.
export default memo(Markdown);
