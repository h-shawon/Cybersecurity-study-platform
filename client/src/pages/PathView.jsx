import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api/client.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import { pathLogo, categoryKey, moduleNumber } from '../lib/visuals.js';
import { useLanguage } from '../context/LanguageContext.jsx';

function statusOf(m, locked) {
  if (locked) return <span className="tag lock">🔒 Locked</span>;
  if (m.completed) return 'Completed';
  if (m.pct > 0) return <span className="tag ok">{m.pct}%</span>;
  return null;
}

export default function PathView() {
  const { slug } = useParams();
  const { lang } = useLanguage();
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [toast, setToast] = useState('');
  const loadedSlug = useRef(null);

  useEffect(() => {
    // New path: clear the old one. Same path (refetch after a reset): keep it on screen.
    if (loadedSlug.current !== slug) setData(null);
    loadedSlug.current = slug;
    (async () => {
      try {
        setData(await api.get(`/paths/${slug}`));
      } catch (e) {
        setErr(e.message);
      }
    })();
  }, [slug, reloadKey]);

  const doReset = async () => {
    setResetting(true);
    try {
      await api.post(`/paths/${slug}/reset`);
      setConfirmReset(false);
      setReloadKey((k) => k + 1);
      window.dispatchEvent(new Event('cyber-progress'));
      setToast('Path progress reset');
    } catch {
      setToast('Could not reset');
    } finally {
      setResetting(false);
      setTimeout(() => setToast(''), 1800);
    }
  };

  if (err) return <p className="state-message error">{err}</p>;
  if (!data) return <div className="loading"><span className="spin" /></div>;

  const { path, modules } = data;
  const isCategory = path.kind === 'category';
  const logo = isCategory ? null : pathLogo(path.title);
  const isLocked = (m) => !m.unlocked && !m.read && m.sectionsDone === 0;
  const started = modules.find((m) => m.pct > 0 && !m.completed);
  const next = started || modules.find((m) => !m.completed && !isLocked(m));
  const hasProgress = modules.some((m) => m.completed || m.read || m.sectionsDone > 0);

  return (
    <>
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/">Library</Link>
        <span aria-hidden="true">/</span>
        <span>{path.title}</span>
      </nav>

      <section className="path-head">
        <div>
          <span className={`category${isCategory ? ` ${categoryKey(path.title)}` : ''}`}>
            {isCategory ? 'Module category' : 'Learning path'}
          </span>
          <h1>{path.title}</h1>
          <p>{path.moduleCount} modules · {path.completedModules} completed · {path.pct}%</p>
          <div className="progress" role="progressbar" aria-valuenow={path.pct} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${path.pct}%` }} />
          </div>
        </div>
        {logo
          ? <img className="path-head-logo" src={logo} alt="" />
          : isCategory && <span className={`category-dot path-head-dot ${categoryKey(path.title)}`} aria-hidden="true" />}
      </section>

      <div className="section-bar">
        <h2>Modules</h2>
        <div className="section-bar-actions">
          {hasProgress && (
            <button type="button" className="reset-btn" onClick={() => setConfirmReset(true)} title="Reset your progress in this path">
              ↺ Reset path
            </button>
          )}
          {next && (
            <Link className="button primary" to={`/module/${next.slug}`}>
              {started ? 'Continue reading' : 'Start reading'}
            </Link>
          )}
        </div>
      </div>

      <div className="module-list">
        {modules.map((m) => {
          const locked = isLocked(m);
          const inner = (
            <>
              <span className="module-number" aria-hidden="true">{m.completed ? '✓' : moduleNumber(m.order)}</span>
              <span className="module-name">
                {m.title}
                <small>
                  <span>{m.sectionCount} sections</span>
                  <span>{((m.wordCount?.[lang] || 0) / 1000).toFixed(1)}k words</span>
                </small>
              </span>
              <span className={`status-tag${m.completed ? ' read' : ''}`}>{statusOf(m, locked)}</span>
            </>
          );
          return locked ? (
            <div key={m.slug} className="module-row locked" title="Finish the previous module to unlock">{inner}</div>
          ) : (
            <Link key={m.slug} to={`/module/${m.slug}`} className={`module-row${m.completed ? ' completed' : ''}`}>{inner}</Link>
          );
        })}
      </div>

      <ConfirmDialog
        open={confirmReset}
        title={path.title}
        subtitle={`${path.completedModules} of ${path.moduleCount} modules completed`}
        confirmLabel="Reset path"
        busy={resetting}
        onConfirm={doReset}
        onCancel={() => setConfirmReset(false)}
        cleared={[
          `Progress in all ${path.moduleCount} modules`,
          'Module unlock order',
        ]}
        kept={['Progress in other paths', 'Your notes', 'Bookmarks', 'Activity & streak']}
      >
        <strong>Only this path is reset.</strong> Modules you completed stay completed in every
        other path that contains them.
      </ConfirmDialog>

      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
