import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import CommandPalette from './CommandPalette.jsx';
import ImageViewer from './ImageViewer.jsx';
import Sidebar from './Sidebar.jsx';
import LangSwitch from './LangSwitch.jsx';

export default function Layout() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  // Close the mobile drawer on navigation.
  useEffect(() => { setMenuOpen(false); }, [location.pathname]);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const doLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="app">
      <header className="topbar">
        <button
          type="button"
          className="icon-button mobile-menu"
          aria-label="Toggle navigation"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((o) => !o)}
        >
          <span className="icon menu" aria-hidden="true" />
        </button>

        <Link to="/" className="brand" aria-label="CyberStudy home">
          <img className="brand-logo" src="/brand-logo.png" alt="" />
          <span>CyberStudy<small>English · <span lang="bn">বাংলা</span></small></span>
        </Link>

        <button type="button" className="search" onClick={() => setPaletteOpen(true)} aria-label="Search module content">
          <span className="icon magnify" aria-hidden="true" />
          <span className="label">Search modules and content</span>
          <kbd>Ctrl K</kbd>
        </button>

        <div className="top-actions">
          <span className="user-chip" title={user?.email}><span className="dot" aria-hidden="true" />{user?.displayName}</span>
          <LangSwitch />
          <button type="button" className="icon-button" title="Toggle theme" aria-label="Toggle theme" onClick={toggleTheme}>
            {theme === 'dark' ? '☀' : '☾'}
          </button>
          <button type="button" className="small signout-top" onClick={doLogout}>Sign out</button>
        </div>
      </header>

      <div className="shell">
        <Sidebar open={menuOpen} onSignOut={doLogout} />
        <main id="content" className="content">
          <Outlet />
        </main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <ImageViewer />
    </div>
  );
}
