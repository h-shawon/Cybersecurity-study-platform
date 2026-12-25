import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { useAuth } from './AuthContext.jsx';
import { api, getAccessToken } from '../api/client.js';

const ThemeContext = createContext(null);
const THEME_KEY = 'cyberstudy-theme';
const WIDTH_KEY = 'cyberstudy-width';
const SCALE_KEY = 'cyberstudy-fontscale';

function widthPx(w) {
  // Width of the reader panel (text column + padding), like the original library reader.
  return w === 'narrow' ? '780px' : w === 'wide' ? '1180px' : '940px';
}

export function ThemeProvider({ children }) {
  const { user } = useAuth();
  const [theme, setTheme] = useState(() => localStorage.getItem(THEME_KEY) || 'dark');
  const [readingWidth, setReadingWidth] = useState(() => localStorage.getItem(WIDTH_KEY) || 'normal');
  const [fontScale, setFontScale] = useState(() => Number(localStorage.getItem(SCALE_KEY)) || 1);

  // Adopt the account's saved preferences once the user loads.
  useEffect(() => {
    const p = user?.preferences;
    if (!p) return;
    if (p.theme) setTheme(p.theme);
    if (p.readingWidth) setReadingWidth(p.readingWidth);
    if (p.fontScale) setFontScale(Number(p.fontScale));
  }, [user]);

  // Apply + persist each preference globally whenever it changes.
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.style.setProperty('--maxread', widthPx(readingWidth));
    localStorage.setItem(WIDTH_KEY, readingWidth);
  }, [readingWidth]);

  useEffect(() => {
    const s = Number(fontScale) || 1;
    document.documentElement.style.setProperty('--font-scale', String(s));
    localStorage.setItem(SCALE_KEY, String(s));
  }, [fontScale]);

  const toggleTheme = useCallback(() => {
    setTheme((t) => {
      const next = t === 'dark' ? 'light' : 'dark';
      if (getAccessToken()) {
        api.patch('/auth/preferences', { theme: next }).catch(() => {});
      }
      return next;
    });
  }, []);

  return (
    <ThemeContext.Provider
      value={{ theme, setTheme, toggleTheme, readingWidth, setReadingWidth, fontScale, setFontScale }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
