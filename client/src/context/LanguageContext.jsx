import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAuth } from './AuthContext.jsx';
import { api, getAccessToken } from '../api/client.js';
import { capturePlace, holdPlace } from '../lib/keepPlace.js';

const LanguageContext = createContext(null);
const LANG_KEY = 'cyberstudy-lang';
const valid = (l) => l === 'en' || l === 'bn';

export function LanguageProvider({ children }) {
  const { user } = useAuth();
  const [lang, setLang] = useState(() => {
    const saved = localStorage.getItem(LANG_KEY);
    return valid(saved) ? saved : 'bn';
  });
  const current = useRef(lang);
  const place = useRef(null);
  const stopHolding = useRef(null);

  // Change the lesson language, keeping the reader's place.
  const show = useCallback((next) => {
    if (!valid(next) || next === current.current) return false;
    current.current = next;
    stopHolding.current?.();
    place.current = capturePlace();
    setLang(next);
    return true;
  }, []);

  const switchLang = useCallback(
    (next) => {
      if (show(next) && getAccessToken()) {
        api.patch('/auth/preferences', { contentLang: next }).catch(() => {});
      }
    },
    [show]
  );

  // Adopt the account's saved language once the user loads.
  useEffect(() => {
    show(user?.preferences?.contentLang);
  }, [user, show]);

  // Runs after the new text is in the page and before it is painted.
  useLayoutEffect(() => {
    localStorage.setItem(LANG_KEY, lang);
    if (place.current) {
      stopHolding.current = holdPlace(place.current);
      place.current = null;
    }
  }, [lang]);

  return <LanguageContext.Provider value={{ lang, switchLang }}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used within LanguageProvider');
  return ctx;
}
