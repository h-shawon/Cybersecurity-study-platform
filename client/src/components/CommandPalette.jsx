import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client.js';
import { useLanguage } from '../context/LanguageContext.jsx';

// A little longer than the .2s closing animation in app.css, so it is never cut short.
const FADE_MS = 300;

export default function CommandPalette({ open, onClose }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [active, setActive] = useState(0);
  const [searched, setSearched] = useState(''); // the query `results` answers
  const listRef = useRef(null);
  const listHeight = useRef(null);
  const inputRef = useRef(null);
  const navigate = useNavigate();
  const { lang } = useLanguage();

  // The box stays on screen after `open` turns false, while it fades out.
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);

  const clear = () => {
    setQ('');
    setResults([]);
    setSearched('');
    setActive(0);
  };

  useLayoutEffect(() => {
    if (open) {
      clear(); // also when reopened before the last fade finished
      const focus = setTimeout(() => inputRef.current?.focus(), 30);
      return () => clearTimeout(focus);
    }
    inputRef.current?.blur();
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Contents are cleared only once the box is gone, so it fades out as it was.
    const gone = setTimeout(() => { setMounted(false); clear(); }, still ? 0 : FADE_MS);
    return () => clearTimeout(gone);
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
      setSearched(q.trim());
    }, 180);
    return () => clearTimeout(t);
  }, [q, open, lang]);

  const noMatches = q.trim().length >= 2 && searched === q.trim() && results.length === 0;

  // The list drops open (and closes up) smoothly when its contents change.
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) {
      listHeight.current = null;
      return;
    }
    const running = el.getAnimations();
    const from = running.length ? el.offsetHeight : listHeight.current;
    running.forEach((a) => a.cancel());
    const to = el.offsetHeight;
    listHeight.current = to;
    if (from === null || from === to || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.animate(
      [{ height: `${from}px`, overflow: 'hidden' }, { height: `${to}px`, overflow: 'hidden' }],
      { duration: 320, easing: 'cubic-bezier(.4, 0, .2, 1)' }
    );
  }, [mounted, results, noMatches]);

  if (!mounted) return null;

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
    <div className={`palette-backdrop${open ? '' : ' closing'}`} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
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
        <div className="results" ref={listRef}>
          {results.map((r, i) => (
            <div
              key={`${r.slug}-${i}`}
              className={`res ${i === active ? 'active' : ''}`}
              style={{ '--i': Math.min(i, 8) }}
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
          {noMatches && (
            <div className="hint">No matches</div>
          )}
        </div>
      </div>
    </div>
  );
}
