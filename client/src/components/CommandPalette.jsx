import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client.js';
import { useLanguage } from '../context/LanguageContext.jsx';

export default function CommandPalette({ open, onClose }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);
  const navigate = useNavigate();
  const { lang } = useLanguage();

  useEffect(() => {
    if (open) {
      setQ('');
      setResults([]);
      setActive(0);
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const t = setTimeout(async () => {
      if (q.trim().length < 2) {
        setResults([]);
        return;
      }
      try {
        const { results: r } = await api.get(`/search?q=${encodeURIComponent(q.trim())}&lang=${lang}`);
        setResults(r);
        setActive(0);
      } catch {
        setResults([]);
      }
    }, 180);
    return () => clearTimeout(t);
  }, [q, open, lang]);

  if (!open) return null;

  const go = (r) => {
    onClose();
    navigate(`/module/${r.slug}${r.sectionAnchor ? `#${r.sectionAnchor}` : ''}`);
  };

  const onKey = (e) => {
    if (e.key === 'Escape') onClose();
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === 'Enter' && results[active]) go(results[active]);
  };

  return (
    <div className="palette-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="palette">
        <div className="palette-input">
          <span className="icon magnify" aria-hidden="true" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
            placeholder="Search all module content…"
            aria-label="Search"
          />
          <kbd className="mono" style={{ fontSize: '.64rem' }}>Esc</kbd>
        </div>
        <div className="results">
          {results.map((r, i) => (
            <div
              key={`${r.slug}-${i}`}
              className={`res ${i === active ? 'active' : ''}`}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => { e.preventDefault(); go(r); }}
            >
              <div className="rtitle">
                {r.title}
                {r.sectionTitle && <> · <span lang={lang}>{r.sectionTitle[lang]}</span></>}
                {r.snippet && (
                  <span className="tag lang-tag" lang={r.snippetLang} title={r.snippetLang === 'bn' ? 'Snippet in Bangla' : 'Snippet in English'}>
                    {r.snippetLang === 'bn' ? 'বাং' : 'EN'}
                  </span>
                )}
              </div>
              {r.snippet && <div className="rsnip" lang={r.snippetLang}>…{r.snippet}…</div>}
            </div>
          ))}
          {q.trim().length >= 2 && results.length === 0 && (
            <div className="hint">No matches</div>
          )}
        </div>
      </div>
    </div>
  );
}
