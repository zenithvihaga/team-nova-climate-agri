import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Bot, ChevronDown, CloudRain, Compass, Cpu, History, LayoutGrid, Menu, Mountain, ShieldCheck, Sprout, Target, Users, X,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { chrome } from '../../i18n/chrome';
import { HOME_COPY } from '../../i18n/home';
import { NOVA_SPRINGS } from '../../styles/designTokens';
import { LanguageSwitcher } from '../LanguageSwitcher';
import { ThemeSwitcher } from '../ThemeSwitcher';

export type NavTarget =
  | 'farmer' | 'officer' | 'capabilities' | 'ai' | 'purpose' | 'direction' | 'team' | 'history'
  | 'heritage' | 'climate' | 'technology' | 'crops';

type MenuId = 'platform' | 'about' | 'explore';

const MENUS: Record<MenuId, NavTarget[]> = {
  platform: ['farmer', 'officer', 'capabilities', 'ai'],
  about: ['purpose', 'direction', 'team', 'history'],
  explore: ['heritage', 'climate', 'technology', 'crops'],
};

const ICONS: Record<NavTarget, React.ElementType> = {
  farmer: Sprout, officer: ShieldCheck, capabilities: LayoutGrid, ai: Bot, purpose: Compass, direction: Target,
  team: Users, history: History, heritage: Mountain, climate: CloudRain, technology: Cpu, crops: Sprout,
};

const PANEL_WIDTH = 760;

export const SiteHeader: React.FC<{
  signedIn: boolean;
  onHome: () => void;
  onNavigate: (target: NavTarget) => void;
  onSignIn: () => void;
  onGetStarted: () => void;
  onDashboard: () => void;
}> = ({ signedIn, onHome, onNavigate, onSignIn, onGetStarted, onDashboard }) => {
  const { lang, t } = useLanguage();
  const copy = chrome(lang);
  const reduced = useReducedMotion();
  const [open, setOpen] = useState<MenuId | null>(null);
  const [left, setLeft] = useState(0);
  const [drawer, setDrawer] = useState(false);
  const [expanded, setExpanded] = useState<MenuId>('platform');
  const [scrolled, setScrolled] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const triggers = useRef<Partial<Record<MenuId, HTMLButtonElement | null>>>({});
  const closeTimer = useRef<number>(0);
  const hoverOpenedAt = useRef(0);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const show = useCallback((id: MenuId) => {
    window.clearTimeout(closeTimer.current);
    const rect = triggers.current[id]?.getBoundingClientRect();
    if (rect) {
      const width = Math.min(PANEL_WIDTH, window.innerWidth - 24);
      setLeft(Math.min(Math.max(12, rect.left + rect.width / 2 - width / 2), window.innerWidth - width - 12));
    }
    setOpen(id);
  }, []);

  // A short grace period lets the pointer travel from the trigger into the panel without flicker.
  const scheduleClose = () => {
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setOpen(null), 240);
  };
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  // Floating helpers step aside while the drawer covers the screen.
  useEffect(() => {
    document.documentElement.toggleAttribute('data-nova-drawer', drawer);
    return () => document.documentElement.removeAttribute('data-nova-drawer');
  }, [drawer]);

  useEffect(() => {
    if (!open && !drawer) return;
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (open) triggers.current[open]?.focus();
      setOpen(null);
      setDrawer(false);
    };
    const outside = (event: PointerEvent) => {
      if (!headerRef.current?.contains(event.target as Node)) {
        setOpen(null);
        setDrawer(false);
      }
    };
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', outside);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', outside);
    };
  }, [open, drawer]);

  const go = (target: NavTarget) => {
    setOpen(null);
    setDrawer(false);
    onNavigate(target);
  };

  const item = (target: NavTarget) => {
    const Icon = ICONS[target];
    const [title, description] = copy.items[target];
    return (
      <button key={target} type="button" onClick={() => go(target)} data-nav={target}
        className="nova-menu-item group flex w-full items-start gap-3 rounded-2xl p-3 text-left">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#168B61]/20 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:scale-105">
          <Icon className="h-5 w-5" />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-semibold">{title}</span>
          <span className="mt-0.5 block text-[13px] leading-snug opacity-75">{description}</span>
        </span>
      </button>
    );
  };

  const primary = signedIn ? (
    <button type="button" onClick={onDashboard} className="nova-magnet min-h-11 whitespace-nowrap rounded-full bg-[#168B61] px-5 text-sm font-semibold text-white">
      {t('open_dashboard')}
    </button>
  ) : (
    <>
      <button type="button" onClick={onSignIn} className="nova-chip min-h-11 whitespace-nowrap rounded-full px-4 text-sm font-semibold">
        {HOME_COPY[lang].nav.signIn}
      </button>
      <button type="button" onClick={onGetStarted} className="nova-magnet hidden min-h-11 whitespace-nowrap rounded-full bg-[#168B61] px-5 text-sm font-semibold text-white sm:block">
        {HOME_COPY[lang].nav.start}
      </button>
    </>
  );

  return (
    <header ref={headerRef} data-scrolled={scrolled} className="nova-site-header sticky top-0 z-40">
      <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between gap-2 px-3 sm:px-6">
        <button type="button" onClick={() => { setOpen(null); setDrawer(false); onHome(); }} aria-label={copy.home} className="min-w-0 rounded-xl px-1 text-left">
          <span className="flex items-center gap-2">
            <Sprout className="h-6 w-6 shrink-0 text-[#83B85C]" />
            <span className="font-display text-lg font-bold leading-none">{t('brand')}</span>
          </span>
        </button>

        <nav aria-label="Primary website navigation" className="hidden items-center gap-1 lg:flex" onPointerLeave={scheduleClose}>
          {(Object.keys(MENUS) as MenuId[]).map((id) => (
            <button
              key={id}
              ref={(el) => { triggers.current[id] = el; }}
              type="button"
              data-menu={id}
              aria-haspopup="true"
              aria-expanded={open === id}
              onPointerEnter={(e) => {
                if (e.pointerType !== 'mouse') return;
                if (open !== id) hoverOpenedAt.current = performance.now();
                show(id);
              }}
              onClick={() => {
                // A click that immediately follows the hover must not close what hover just opened.
                if (open === id && performance.now() - hoverOpenedAt.current > 600) setOpen(null);
                else show(id);
              }}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowDown') return;
                e.preventDefault();
                show(id);
                window.setTimeout(() => headerRef.current?.querySelector<HTMLButtonElement>('[data-nav]')?.focus(), 60);
              }}
              className={`inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-[15px] font-medium transition ${open === id ? 'nova-nav-active' : 'opacity-90 hover:opacity-100'}`}
            >
              {copy.menus[id].label}
              <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-300 ${open === id ? 'rotate-180' : ''}`} />
            </button>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <div className="hidden sm:block"><LanguageSwitcher /></div>
          <div className="hidden xl:block"><ThemeSwitcher compact /></div>
          {primary}
          <button type="button" aria-label={drawer ? copy.closeMenu : copy.menu} aria-expanded={drawer} onClick={() => setDrawer((v) => !v)}
            className="nova-chip flex h-11 w-11 items-center justify-center rounded-xl xl:hidden">
            {drawer ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            key="mega"
            role="region"
            aria-label={copy.menus[open].label}
            initial={reduced ? { opacity: 0, x: left } : { opacity: 0, y: -12, scale: 0.97, x: left }}
            animate={{ opacity: 1, y: 0, scale: 1, x: left }}
            exit={{ opacity: 0, ...(reduced ? {} : { y: -8, scale: 0.98 }), transition: { duration: 0.15 } }}
            transition={NOVA_SPRINGS.popover}
            onPointerEnter={() => window.clearTimeout(closeTimer.current)}
            onPointerLeave={scheduleClose}
            style={{ width: `min(${PANEL_WIDTH}px, calc(100vw - 24px))`, transformOrigin: 'top center' }}
            className="nova-menu absolute left-0 top-[62px] hidden overflow-hidden rounded-3xl p-3 lg:block"
          >
            <motion.div key={open} initial={reduced ? false : { opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} transition={NOVA_SPRINGS.crisp} className="grid grid-cols-[180px_1fr] gap-3">
              <p className="p-3 font-display text-xl font-semibold leading-snug">{copy.menus[open].intro}</p>
              <div className="grid grid-cols-2 gap-1">{MENUS[open].map(item)}</div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {drawer && (
          <motion.div
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: -14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -10 }}
            transition={NOVA_SPRINGS.popover}
            data-testid="mobile-drawer"
            className="nova-menu nova-scroll absolute inset-x-2 top-[66px] max-h-[calc(100dvh-80px)] overflow-y-auto rounded-3xl p-3 xl:hidden"
          >
            <div className="lg:hidden">
              {(Object.keys(MENUS) as MenuId[]).map((id) => (
                <div key={id}>
                  <button type="button" aria-expanded={expanded === id} onClick={() => setExpanded((v) => (v === id ? v : id))}
                    className="flex min-h-12 w-full items-center justify-between rounded-xl px-3 text-base font-semibold">
                    {copy.menus[id].label}
                    <ChevronDown className={`h-4 w-4 transition-transform ${expanded === id ? 'rotate-180' : ''}`} />
                  </button>
                  <AnimatePresence initial={false}>
                    {expanded === id && (
                      <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: reduced ? 0 : 0.24 }} className="overflow-hidden">
                        <div className="grid gap-1 pb-2 sm:grid-cols-2">{MENUS[id].map(item)}</div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-current/15 pt-3 lg:border-t-0 lg:pt-0">
              <LanguageSwitcher />
              <ThemeSwitcher compact />
              {!signedIn && (
                <button type="button" onClick={() => { setDrawer(false); onGetStarted(); }} className="min-h-11 rounded-full bg-[#168B61] px-5 text-sm font-semibold text-white">
                  {HOME_COPY[lang].nav.start}
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
};
