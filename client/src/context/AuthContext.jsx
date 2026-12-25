import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api, setAccessToken, setAuthLostHandler } from '../api/client.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const applyAuth = useCallback((data) => {
    if (data?.accessToken) setAccessToken(data.accessToken);
    if (data?.user) setUser(data.user);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      /* ignore */
    }
    setAccessToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    setAuthLostHandler(() => {
      setAccessToken(null);
      setUser(null);
    });
    // Restore session from the httpOnly refresh cookie on first load.
    (async () => {
      const ok = await api.refresh();
      if (ok) {
        try {
          const { user: u } = await api.get('/auth/me');
          setUser(u);
        } catch {
          /* ignore */
        }
      }
      setLoading(false);
    })();
  }, []);

  const login = useCallback(
    async (username) => {
      const data = await api.post('/auth/login', { username });
      applyAuth(data);
      return data.user;
    },
    [applyAuth]
  );

  const signup = useCallback(
    async (email, username) => {
      const data = await api.post('/auth/signup', { email, username });
      applyAuth(data);
      return data.user;
    },
    [applyAuth]
  );

  const updatePreferences = useCallback(async (prefs) => {
    const data = await api.patch('/auth/preferences', prefs);
    setUser(data.user);
    return data.user;
  }, []);

  const value = { user, loading, login, signup, logout, updatePreferences, setUser };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
