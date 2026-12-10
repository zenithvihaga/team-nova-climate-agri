import { useCallback } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import si from './si.json';
import ta from './ta.json';
import en from './en.json';

const DICTIONARIES = { si, ta, en };
export const DEFAULT_LANG = 'si';

function lookup(dict, key) {
  const value = key
    .split('.')
    .reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), dict);
  return typeof value === 'string' || Array.isArray(value) ? value : undefined;
}

function interpolate(text, vars) {
  if (!vars || typeof text !== 'string') return text;
  return text.replace(/\{(\w+)\}/g, (match, name) =>
    Object.hasOwn(vars, name) ? String(vars[name]) : match,
  );
}

/** Lookup order: current language → English → the key itself. */
export function translate(lang, key, vars) {
  const text = lookup(DICTIONARIES[lang] ?? DICTIONARIES[DEFAULT_LANG], key) ?? lookup(en, key) ?? key;
  return interpolate(text, vars);
}

export function useT() {
  const { lang } = useAuth();
  return useCallback((key, vars) => translate(lang, key, vars), [lang]);
}
