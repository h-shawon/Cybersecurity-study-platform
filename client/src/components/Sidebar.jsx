import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { api } from '../api/client.js';
import { pathLogo, categoryKey, moduleNumber, pathSlugOfModule } from '../lib/visuals.js';

const EXPANDED_KEY = 'cyberstudy-nav-expanded';
const COLLAPSED_KEY = 'cyberstudy-nav-collapsed';

function loadSet(key) {
  try { return new Set(JSON.parse(localStorage.getItem(key) || '[]')); } catch { return new Set(); }
}

// Left navigation, styled after the original library: main links, then collapsible
// "Module categories" and "Learning paths" groups. Paths expand to their module list.
export default function Sidebar({ open, onSignOut }) {
  const location = useLocation();
  const [paths, setPaths] = useState([]);
  const [expanded, setExpanded] = useState(() => loadSet(EXPANDED_KEY));
  const [collapsed, setCollapsed] = useState(() => loadSet(COLLAPSED_KEY));
  const [modulesByPath, setModulesByPath] = useState({});

  const [, section, rawSlug] = location.pathname.split('/');
  const slug = rawSlug ? decodeURIComponent(rawSlug) : null;
  const currentModule = section === 'module' ? slug : null;
  const currentPath = section === 'path' ? slug : section === 'module' ? pathSlugOfModule(slug) : null;

  useEffect(() => {
    api.get('/paths').then((r) => setPaths(r.paths)).catch(() => {});
  }, []);

  useEffect(() => { localStorage.setItem(EXPANDED_KEY, JSON.stringify([...expanded])); }, [expanded]);
  useEffect(() => { localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...collapsed])); }, [collapsed]);

  const loadModules = useCallback(async (pathSlug) => {
    try {
      const r = await api.get(`/paths/${pathSlug}`);
      setModulesByPath((m) => ({ ...m, [pathSlug]: r.modules }));
    } catch { /* ignore */ }
  }, []);

  // Re-fetch completion ticks after a module/path reset.
  const [progressTick, setProgressTick] = useState(0);
  useEffect(() => {
    const onProgress = () => setProgressTick((t) => t + 1);
    window.addEventListener('cyber-progress', onProgress);
    return () => window.removeEventListener('cyber-progress', onProgress);
  }, []);

  // Keep the current path open.
  useEffect(() => {
    if (!currentPath) return;
    setExpanded((prev) => (prev.has(currentPath) ? prev : new Set(prev).add(currentPath)));
  }, [currentPath]);

  // Progress is shared across paths (a module finished in one path is finished in
  // every path that contains it), so refresh the ticks of EVERY expanded path on
  // each navigation, not just the current one.
  const expandedKey = [...expanded].sort().join('|');
  useEffect(() => {
    for (const p of expanded) loadModules(p);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expandedKey, location.pathname, progressTick, loadModules]);

  const toggle = (pathSlug) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(pathSlug)) next.delete(pathSlug); else next.add(pathSlug);
      return next;
    });
  };

  const groups = [
    ['category', 'Module categories', paths.filter((p) => p.kind === 'category')],
    ['path', 'Learning paths', paths.filter((p) => p.kind !== 'category')],
  ];

  return (
    <aside className={`sidebar${open ? ' open' : ''}`} aria-label="Library navigation">
      <nav className="nav-main" aria-label="Main">
        <NavLink to="/" end className="nav-link"><span className="icon squares" aria-hidden="true" /> Overview</NavLink>
        <NavLink to="/settings" className="nav-link"><span className="nav-glyph" aria-hidden="true">⚙</span> Settings</NavLink>
        <button type="button" className="nav-link signout-side" onClick={onSignOut}>
          <span className="nav-glyph" aria-hidden="true">⎋</span> Sign out
        </button>
      </nav>

      {groups.map(([key, label, items]) => items.length > 0 && (
        <details
          key={key}
          className="nav-group"
          open={!collapsed.has(key)}
          onToggle={(e) => {
            const isOpen = e.currentTarget.open;
            setCollapsed((prev) => {
              const next = new Set(prev);
              if (isOpen) next.delete(key); else next.add(key);
              return next;
            });
          }}
        >
          <summary className="nav-heading">{label}</summary>

          {items.map((p) => {
            const active = currentPath === p.slug;
            if (key === 'category') {
              return (
                <Link key={p.slug} to={`/path/${p.slug}`} className={`nav-link${active ? ' active' : ''}`}>
                  <span className={`category-dot ${categoryKey(p.title)}`} aria-hidden="true" />
                  <span className="t">{p.title}</span>
                </Link>
              );
            }
            const logo = pathLogo(p.title);
            const isOpen = expanded.has(p.slug);
            const mods = modulesByPath[p.slug];
            return (
              <div key={p.slug}>
                <div className="nav-path-row">
                  <Link
                    to={`/path/${p.slug}`}
                    className={`nav-link${active ? ' active' : ''}`}
                    onClick={() => { if (!isOpen) toggle(p.slug); }}
                  >
                    {logo && <img className="nav-path-logo" src={logo} alt="" loading="lazy" decoding="async" />}
                    <span className="t">{p.title}</span>
                  </Link>
                  <button
                    type="button"
                    className="nav-toggle"
                    aria-expanded={isOpen}
                    aria-label={`${isOpen ? 'Hide' : 'Show'} modules in ${p.title}`}
                    title={`${p.moduleCount} modules`}
                    onClick={() => toggle(p.slug)}
                  />
                </div>
                {isOpen && (
                  <ul className="nav-modules">
                    {mods ? mods.map((m) => (
                      <li key={m.slug}>
                        <Link
                          to={`/module/${m.slug}`}
                          className={`${m.slug === currentModule ? 'active' : ''}${m.completed ? ' done' : ''}`}
                        >
                          <span className="nav-module-number" aria-hidden="true">{m.completed ? '✓' : moduleNumber(m.order)}</span>
                          {m.title}
                        </Link>
                      </li>
                    )) : <li className="loading-row">Loading…</li>}
                  </ul>
                )}
              </div>
            );
          })}
        </details>
      ))}
    </aside>
  );
}
