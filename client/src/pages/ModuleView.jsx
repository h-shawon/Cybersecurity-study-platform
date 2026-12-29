import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api/client.js';
import Markdown from '../components/Markdown.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import ListenPlayer from '../components/ListenPlayer.jsx';
import { moduleNumber } from '../lib/visuals.js';
import { smoothScrollTo } from '../lib/scroll.js';
import LangSwitch from '../components/LangSwitch.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';

// The section a URL anchor means: its own anchor first, then an old alias.
const findAnchor = (sections, a) =>
  (sections.find((s) => s.anchor === a) || sections.find((s) => (s.aliases || []).includes(a)))?.anchor;

export default function ModuleView() {
  const { slug, anchor: routeAnchor } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { lang } = useLanguage();

  const [data, setData] = useState(null);
  const [done, setDone] = useState(new Set());
  const [read, setRead] = useState(false);
  const [bookmarked, setBookmarked] = useState(false);
  const [note, setNote] = useState('');
  const [toast, setToast] = useState('');
  const [reloadKey, setReloadKey] = useState(0); // bump to refetch after a reset
  const loadedSlug = useRef(null);
  const [leaving, setLeaving] = useState(false); // old section fading out while we scroll up
  const switching = useRef(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [err, setErr] = useState('');
  const noteTimer = useRef(null);
  const [tocOpen] = useState(() => window.matchMedia('(min-width: 1281px)').matches);

  const showToast = (m) => { setToast(m); setTimeout(() => setToast(''), 1600); };

  // Load the module once.
  useEffect(() => {
    // Drop the previous module's data first, so its section anchors are never
    // applied to (and saved as the resume position of) the newly opened module.
    // New module: clear the old one. Same module (refetch after a reset): keep it on screen.
    if (loadedSlug.current !== slug) setData(null);
    loadedSlug.current = slug;
    setErr('');
    (async () => {
      try {
        const d = await api.get(`/modules/${slug}`);
        setData(d);
        setDone(new Set(d.progress.sectionsCompleted || []));
        setRead(d.progress.read);
        setBookmarked(d.progress.bookmarked);
        setNote(d.note || '');
      } catch (e) {
        setErr(e.message);
      }
    })();
  }, [slug, reloadKey]);

  // Resolve which section to show; if none in the URL, jump to the resume point.
  useEffect(() => {
    if (!data) return;
    const sections = data.module.sections;
    if (!sections.length) return;
    const valid = sections.some((s) => s.anchor === routeAnchor);
    if (!valid) {
      const resume =
        findAnchor(sections, routeAnchor) ||
        findAnchor(sections, location.hash.replace('#', '')) ||
        findAnchor(sections, data.progress.lastSectionAnchor) ||
        sections[0].anchor;
      navigate(`/module/${slug}/section/${resume}`, { replace: true });
    }
  }, [data, routeAnchor, slug, location.hash, navigate]);

  // Save reading position + scroll to top whenever the active section changes.
  useEffect(() => {
    if (!data || !data.module.sections.some((s) => s.anchor === routeAnchor)) return;
    // Normally we are already at the top (goTo glides there first); this covers
    // other arrivals such as the browser back button.
    if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'auto' });
    api.post(`/modules/${slug}/position`, { anchor: routeAnchor, scrollPct: 0 }).catch(() => {});
  }, [routeAnchor, data, slug]);

  const markSection = useCallback(
    async (anchorToMark, want = true) => {
      try {
        const r = await api.post(`/modules/${slug}/section`, { anchor: anchorToMark, done: want });
        setDone((prev) => {
          const next = new Set(prev);
          if (want) next.add(anchorToMark); else next.delete(anchorToMark);
          return next;
        });
        setRead(r.read);
        return r;
      } catch {
        showToast('Could not save');
        return null;
      }
    },
    [slug]
  );

  const toggleBookmark = async () => {
    const r = await api.post(`/modules/${slug}/bookmark`);
    setBookmarked(r.bookmarked);
  };

  const onNote = (v) => {
    setNote(v);
    clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => {
      api.put(`/modules/${slug}/note`, { note: v }).catch(() => {});
    }, 700);
  };

  if (err) return <p className="state-message error">{err}</p>;
  if (!data) return <div className="loading"><span className="spin" /></div>;

  const { module, path } = data;
  const sections = module.sections;
  const idx = sections.findIndex((s) => s.anchor === routeAnchor);
  if (idx === -1) return <div className="loading"><span className="spin" /></div>;

  const section = sections[idx];
  const isLast = idx === sections.length - 1;
  const prev = idx > 0 ? sections[idx - 1] : null;
  const next = !isLast ? sections[idx + 1] : null;
  const sectionDone = done.has(section.anchor);
  const doneCount = sections.filter((s) => done.has(s.anchor)).length;
  const pct = sections.length ? Math.round((doneCount / sections.length) * 100) : 0;
  // Complete module is only allowed once every OTHER section is already done
  // (finishing the current last section then makes the whole module complete).
  const otherSectionsDone = sections.every((s) => s.anchor === section.anchor || done.has(s.anchor));

  // Switch sections: glide the window up to the top while the current section
  // fades out, then show the next one (which rises in via .section-enter).
  const goTo = async (a) => {
    if (switching.current || a === routeAnchor) return;
    switching.current = true;
    if (window.scrollY > 4) {
      setLeaving(true);
      await smoothScrollTo(0);
    }
    navigate(`/module/${slug}/section/${a}`);
    setLeaving(false);
    switching.current = false;
  };
  const hasProgress = doneCount > 0;

  const doReset = async () => {
    setResetting(true);
    try {
      await api.post(`/modules/${slug}/reset`);
      setDone(new Set());
      setRead(false);
      setConfirmReset(false);
      setReloadKey((k) => k + 1);
      window.dispatchEvent(new Event('cyber-progress'));
      goTo(sections[0].anchor);
      showToast('Module progress reset');
    } catch {
      showToast('Could not reset');
    } finally {
      setResetting(false);
    }
  };

  const onMarkComplete = async () => {
    if (!sectionDone) await markSection(section.anchor, true);
    if (next) {
      goTo(next.anchor);
    } else {
      showToast('Module complete ✓');
      setTimeout(() => navigate(path ? `/path/${path.slug}` : '/'), 700);
    }
  };

  return (
    <>
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/">Library</Link>
        <span aria-hidden="true">/</span>
        {path && (
          <>
            <Link to={`/path/${path.slug}`}>{path.title}</Link>
            <span aria-hidden="true">/</span>
          </>
        )}
        <span>{module.title}</span>
      </nav>

      <div className="reader-grid">
        <section className="reader">
          <header className="reader-title">
            <div>
              <span className="category">Module {moduleNumber(module.order)}{path ? ` · ${path.title}` : ''}</span>
              <h1>{module.title}</h1>
              <div className="reader-meta">
                <span>{doneCount}/{sections.length} sections complete</span>
                {read && <span className="tag ok">Read</span>}
              </div>
            </div>
            <div className="reader-title-actions">
              <LangSwitch />
              {hasProgress && (
                <button type="button" className="reset-btn" onClick={() => setConfirmReset(true)} title="Reset your progress in this module">
                  ↺ Reset module
                </button>
              )}
              <button type="button" className={bookmarked ? 'done' : ''} onClick={toggleBookmark} aria-pressed={bookmarked}>
                {bookmarked ? '★ Bookmarked' : '☆ Bookmark'}
              </button>
            </div>
          </header>

          {/* Keyed by section so the enter animation replays on every section switch. */}
          <div className={`reader-body ${leaving ? 'section-leaving' : 'section-enter'}`} key={section.anchor} lang={lang}>
            <div className="section-title">
              <h2>{section.title[lang]}</h2>
              <div className="section-tools">
                <span className="count">Section {idx + 1} / {sections.length}</span>
                {/* A new key stops the player: other section, language, module or a reset. */}
                <ListenPlayer key={`${slug}:${section.anchor}:${lang}:${reloadKey}`} lang={lang} leaving={leaving} />
              </div>
            </div>
            <Markdown text={section.markdown[lang]} mediaPath={module.mediaPath} />
          </div>

          <nav className="reader-actions" aria-label="Section navigation">
            <div className="reader-actions-row">
              {prev ? (
                <button type="button" onClick={() => goTo(prev.anchor)}>← Previous section</button>
              ) : (
                path && <Link className="button" to={`/path/${path.slug}`}>← All modules</Link>
              )}
              <div className="reader-actions-next">
                {sectionDone && <span className="tag ok">Section complete</span>}
                {!isLast ? (
                  <button
                    type="button"
                    className="primary"
                    onClick={onMarkComplete}
                    disabled={leaving}
                  >
                    <span className="read-icon" aria-hidden="true" />
                    {sectionDone ? 'Next section →' : 'Mark complete →'}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="primary"
                    onClick={onMarkComplete}
                    disabled={leaving || !otherSectionsDone}
                  >
                    <span className="read-icon" aria-hidden="true" />
                    Complete module ✓
                  </button>
                )}
              </div>
            </div>
            {isLast && !otherSectionsDone && (
              <div className="reader-hint">
                Complete all {sections.length} sections first — {doneCount}/{sections.length} done. Finish the remaining sections, then complete the module here.
              </div>
            )}
          </nav>

          <details className="reader-notes">
            <summary>Your notes</summary>
            <textarea
              rows={4}
              value={note}
              onChange={(e) => onNote(e.target.value)}
              placeholder="Jot down key commands, payloads, or takeaways… (saved automatically, shared across this module)"
            />
          </details>
        </section>

        <details className="toc" open={tocOpen} lang={lang}>
          <summary lang="en">Sections · {doneCount}/{sections.length}</summary>
          <div className="progress toc-progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${pct}%` }} />
          </div>
          {sections.map((s, i) => (
            <a
              key={s.anchor}
              href={`/module/${slug}/section/${s.anchor}`}
              className={`${s.anchor === routeAnchor ? 'active' : ''}${done.has(s.anchor) ? ' done' : ''}`}
              aria-current={s.anchor === routeAnchor ? 'page' : undefined}
              onClick={(e) => { e.preventDefault(); goTo(s.anchor); }}
            >
              <span className="toc-num">{String(i + 1).padStart(2, '0')}</span>
              <span>{s.title[lang]}</span>
              {done.has(s.anchor) && <span className="toc-check" aria-label="complete">✓</span>}
            </a>
          ))}
        </details>
      </div>

      <ConfirmDialog
        open={confirmReset}
        title={module.title}
        subtitle={`${doneCount} of ${sections.length} sections completed`}
        confirmLabel="Reset module"
        busy={resetting}
        onConfirm={doReset}
        onCancel={() => setConfirmReset(false)}
        cleared={[
          `${doneCount} “Mark complete” check${doneCount === 1 ? '' : 's'}`,
          'Reading position',
        ]}
        kept={['Your notes', 'Bookmark', 'Activity & streak']}
      >
        <strong>Applies in every path.</strong> This module&apos;s progress is shared, so it starts over
        everywhere it appears.
      </ConfirmDialog>

      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
