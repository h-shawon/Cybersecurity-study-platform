import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import Heatmap from '../components/Heatmap.jsx';
import { rankFor } from '../components/RankBadge.jsx';
import { pathLogo, categoryKey } from '../lib/visuals.js';

const FILTERS = [
  ['all', 'All'],
  ['progress', 'In progress'],
  ['new', 'Not started'],
  ['done', 'Completed'],
];

function PathCard({ p }) {
  const isCategory = p.kind === 'category';
  const logo = isCategory ? null : pathLogo(p.title);
  return (
    <Link className="path-card" to={`/path/${p.slug}`}>
      <div className="card-top">
        {isCategory ? (
          <div className="category-card-title">
            <span className={`category-dot ${categoryKey(p.title)}`} aria-hidden="true" />
            <h3>{p.title}</h3>
          </div>
        ) : (
          <div>
            <span className="category">Learning path</span>
            <h3>{p.title}</h3>
          </div>
        )}
        {logo && <img className="card-path-logo" src={logo} alt="" loading="lazy" decoding="async" />}
      </div>
      <div className="card-footer">
        <div className="card-meta">
          <span>{p.moduleCount} modules</span>
          <span className={p.completedModules ? 'done-label' : ''}>{p.completedModules}/{p.moduleCount} completed</span>
        </div>
        <div className="progress" role="progressbar" aria-valuenow={p.pct} aria-valuemin={0} aria-valuemax={100}>
          <span style={{ width: `${p.pct}%` }} />
        </div>
      </div>
    </Link>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const [dash, setDash] = useState(null);
  const [paths, setPaths] = useState([]);
  const [filter, setFilter] = useState('all');
  const [err, setErr] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const [d, p] = await Promise.all([api.get('/me/dashboard'), api.get('/paths')]);
        setDash(d);
        setPaths(p.paths);
      } catch (e) {
        setErr(e.message);
      }
    })();
  }, []);

  if (err) return <p className="state-message error">{err}</p>;
  if (!dash) return <div className="loading"><span className="spin" /></div>;

  const s = dash.stats;
  const goal = user?.dailyGoalSections || 5;
  const cont = dash.continueLearning;
  const rolePaths = paths.filter((p) => p.kind !== 'category');
  const categories = paths.filter((p) => p.kind === 'category');
  const shownPaths = rolePaths.filter((p) => {
    if (filter === 'progress') return p.completedModules > 0 && p.completedModules < p.moduleCount;
    if (filter === 'new') return p.completedModules === 0;
    if (filter === 'done') return p.moduleCount > 0 && p.completedModules === p.moduleCount;
    return true;
  });
  const contHref = cont
    ? `/module/${cont.slug}${cont.lastSectionAnchor ? `/section/${cont.lastSectionAnchor}` : ''}`
    : null;

  return (
    <>
      <section className="hero" aria-labelledby="home-title">
        <div className="hero-art" aria-hidden="true" />
        <div className="hero-copy">
          <div className="hero-kicker">HTB Academy · {rankFor(s.modulesCompleted)}</div>
          <h1 id="home-title">Study library</h1>
          <p>
            Welcome back, {user?.displayName}. Read every module section by section and keep your
            streak alive.
          </p>
          <div className="hero-actions">
            {cont ? (
              <Link className="button primary" to={contHref}>Continue reading</Link>
            ) : (
              <button
                type="button"
                className="primary"
                onClick={() => document.getElementById('learning-paths')?.scrollIntoView({ behavior: 'smooth' })}
              >
                Browse paths
              </button>
            )}
          </div>
          {cont && (
            <div className="hero-continue">
              Up next: <strong>{cont.title}</strong> · {cont.pct}% read{cont.path ? ` · ${cont.path.title}` : ''}
            </div>
          )}
        </div>
      </section>

      <div className="stats">
        <div className="stat"><strong>{rolePaths.length}</strong><span>Learning paths</span></div>
        <div className="stat highlight"><strong>{s.modulesCompleted}<small> / {s.modulesStarted}</small></strong><span>Modules completed / started</span></div>
        <div className="stat"><strong>{s.sectionsCompleted}</strong><span>Sections read</span></div>
        <div className="stat"><strong>{s.streak}</strong><span>Day streak</span></div>
        <div className="stat"><strong>{s.todaySections}<small> / {goal}</small></strong><span>Today&apos;s goal</span></div>
      </div>

      {categories.length > 0 && (
        <section className="home-section" aria-labelledby="categories-title">
          <div className="section-bar">
            <h2 id="categories-title">Module categories</h2>
          </div>
          <div className="category-grid">
            {categories.map((p) => <PathCard key={p.slug} p={p} />)}
          </div>
        </section>
      )}

      {rolePaths.length > 0 && (
        <section id="learning-paths" className="home-section" aria-labelledby="paths-title">
          <div className="section-bar">
            <h2 id="paths-title">Learning paths<small>{shownPaths.length} of {rolePaths.length}</small></h2>
            <div className="filters" role="group" aria-label="Filter paths">
              {FILTERS.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className="filter"
                  aria-pressed={filter === key}
                  onClick={() => setFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {shownPaths.length > 0 ? (
            <div className="path-grid">
              {shownPaths.map((p) => <PathCard key={p.slug} p={p} />)}
            </div>
          ) : (
            <p className="state-message">No paths match this filter yet.</p>
          )}
        </section>
      )}

      <div className="home-columns">
        <div className="panel">
          <div className="panel-title"><h3>Activity</h3><span className="faint" style={{ fontSize: '.74rem' }}>Last 16 weeks</span></div>
          <Heatmap data={dash.heatmap} />
        </div>
        <div className="panel">
          <div className="panel-title"><h3>Bookmarks</h3><span className="faint" style={{ fontSize: '.74rem' }}>{dash.bookmarks.length}</span></div>
          {dash.bookmarks.length > 0 ? (
            <ul className="link-list">
              {dash.bookmarks.map((b) => (
                <li key={b.slug}><Link to={`/module/${b.slug}`}><span>{b.title}</span><span aria-hidden="true">›</span></Link></li>
              ))}
            </ul>
          ) : (
            <p className="empty-note">Bookmark a module from the reader to pin it here.</p>
          )}
        </div>
      </div>
    </>
  );
}
