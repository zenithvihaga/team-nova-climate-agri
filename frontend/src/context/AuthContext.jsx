import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AUTH_CLEARED_EVENT, STORAGE_KEYS, clearStoredAuth } from '../api/client.js';

export const SUPPORTED_LANGS = ['si', 'ta', 'en'];
const DEFAULT_LANG = 'si';
const THEME_KEY = 'nova_theme';
const EMPTY_SESSION = { token: null, role: null, ds_id: null };

const AuthContext = createContext(null);

function readStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    if (value === null || value === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage unavailable: state still updates for this tab.
  }
}

function normalizeLang(value) {
  return SUPPORTED_LANGS.includes(value) ? value : DEFAULT_LANG;
}

function normalizeTheme(value) {
  return value === 'dark' ? 'dark' : 'light';
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(() => ({
    token: readStorage(STORAGE_KEYS.token),
    role: readStorage(STORAGE_KEYS.role),
    ds_id: readStorage(STORAGE_KEYS.ds_id),
  }));
  const [lang, setLangState] = useState(() => normalizeLang(readStorage(STORAGE_KEYS.lang)));
  const [theme, setThemeState] = useState(() => normalizeTheme(readStorage(THEME_KEY)));

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    const onCleared = () => setSession(EMPTY_SESSION);
    window.addEventListener(AUTH_CLEARED_EVENT, onCleared);
    return () => window.removeEventListener(AUTH_CLEARED_EVENT, onCleared);
  }, []);

  const setLang = useCallback((next) => {
    const value = normalizeLang(next);
    writeStorage(STORAGE_KEYS.lang, value);
    document.documentElement.lang = value;
    setLangState(value);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      writeStorage(THEME_KEY, next);
      document.documentElement.classList.toggle('dark', next === 'dark');
      return next;
    });
  }, []);

  const login = useCallback(
    ({ token, role, ds_id, lang: nextLang }) => {
      writeStorage(STORAGE_KEYS.token, token ?? null);
      writeStorage(STORAGE_KEYS.role, role ?? null);
      writeStorage(STORAGE_KEYS.ds_id, ds_id ?? null);
      setSession({ token: token ?? null, role: role ?? null, ds_id: ds_id ?? null });
      if (SUPPORTED_LANGS.includes(nextLang)) setLang(nextLang);
    },
    [setLang],
  );

  const logout = useCallback(() => {
    clearStoredAuth();
    setSession(EMPTY_SESSION);
  }, []);

  const value = useMemo(
    () => ({ ...session, lang, theme, login, logout, setLang, toggleTheme }),
    [session, lang, theme, login, logout, setLang, toggleTheme],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
