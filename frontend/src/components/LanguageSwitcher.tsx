import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, ChevronDown, Globe } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { LangCode } from '../i18n/translations';
import { NOVA_SPRINGS } from '../styles/designTokens';

const OPTIONS: Array<{ code: LangCode; label: string; name: string }> = [
  { code: 'en', label: 'English', name: 'English' },
  { code: 'si', label: 'සිංහල', name: 'Sinhala' },
  { code: 'ta', label: 'தமிழ்', name: 'Tamil' },
];

/** Compact glass drawer. Choosing a language only changes copy: routes, forms and settings stay put. */
export const LanguageSwitcher: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { lang, setLang } = useLanguage();
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [alignRight, setAlignRight] = useState(true);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const current = OPTIONS.find((o) => o.code === lang)!;

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const buttons = [...(rootRef.current?.querySelectorAll<HTMLButtonElement>('[data-option]') ?? [])];
        const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next = (at + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
        buttons[next]?.focus();
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  const toggle = () => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) setAlignRight(rect.right > 190);
    setOpen((v) => !v);
  };

  return (
    <div ref={rootRef} role="group" aria-label="Language selection" className={`relative inline-block ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        data-testid="language-trigger"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={toggle}
        className="nova-chip inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-sm font-semibold"
      >
        <Globe className="h-4 w-4 opacity-80" />
        <span className="relative block overflow-hidden">
          <motion.span
            key={lang}
            initial={reduced ? false : { y: 14, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={NOVA_SPRINGS.crisp}
            className="block"
          >
            {current.label}
          </motion.span>
        </span>
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.96 }}
            transition={NOVA_SPRINGS.popover}
            style={{ transformOrigin: alignRight ? 'top right' : 'top left' }}
            className={`nova-menu absolute top-full z-[70] mt-2 w-44 rounded-2xl p-1.5 ${alignRight ? 'right-0' : 'left-0'}`}
          >
            {OPTIONS.map((option, idx) => (
              <motion.button
                key={option.code}
                // GlassDropdown option reveal: short crisp spring, staggered and capped.
                initial={reduced ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...NOVA_SPRINGS.crisp, delay: reduced ? 0 : Math.min(idx * 0.025, 0.14) }}
                type="button"
                data-option
                title={option.name}
                lang={option.code}
                aria-pressed={lang === option.code}
                onClick={() => {
                  setLang(option.code);
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
                className="nova-menu-item flex min-h-11 w-full items-center justify-between rounded-xl px-3 text-left text-sm font-medium"
              >
                {option.label}
                {lang === option.code && <Check className="h-4 w-4" />}
              </motion.button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
