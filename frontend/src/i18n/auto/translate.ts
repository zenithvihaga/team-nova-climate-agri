/**
 * Render-time translation for the portal screens. Only strings that exactly match a dictionary
 * entry change, so names, numbers and user-entered data are never rewritten.
 */
import type { LangCode } from '../translations';
import { FARMER_STRINGS } from './farmer';
import { OFFICER_STRINGS } from './officer';

const table = new Map<string, [string, string]>();
for (const [en, si, ta] of [...FARMER_STRINGS, ...OFFICER_STRINGS]) table.set(en, [si, ta]);

let current: LangCode = 'en';
export const setUiLanguage = (lang: LangCode) => {
  current = lang;
};

export function tr(text: string): string {
  if (current === 'en') return text;
  const key = text.replace(/\s+/g, ' ').trim();
  const entry = table.get(key);
  if (!entry) return text;
  const translated = entry[current === 'si' ? 0 : 1];
  // Keep the spacing that joins this fragment to its neighbours.
  return `${/^\s/.test(text) ? ' ' : ''}${translated}${/\s$/.test(text) ? ' ' : ''}`;
}

const TEXT_PROPS = ['placeholder', 'title', 'label', 'description'] as const;

export function translateProps(type: unknown, props: Record<string, unknown>) {
  if (current === 'en' || !props) return props;
  let next = props;
  const set = (name: string, value: unknown) => {
    if (next === props) next = { ...props };
    next[name] = value;
  };
  const { children } = props;
  // <option value> semantics rely on text, so form options keep their authored value.
  if (typeof children === 'string' && type !== 'option' && type !== 'textarea') {
    const value = tr(children);
    if (value !== children) set('children', value);
  } else if (Array.isArray(children) && children.some((c) => typeof c === 'string')) {
    set('children', children.map((c) => (typeof c === 'string' ? tr(c) : c)));
  }
  for (const name of TEXT_PROPS) {
    const value = props[name];
    if (typeof value === 'string') {
      const translated = tr(value);
      if (translated !== value) set(name, translated);
    }
  }
  return next;
}
