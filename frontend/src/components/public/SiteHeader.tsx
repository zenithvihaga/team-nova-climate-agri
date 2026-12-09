import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowRight, Menu, Sprout, X } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { HOME_COPY } from '../../i18n/home';
import { NOVA_SPRINGS } from '../../styles/designTokens';
import { LanguageSwitcher } from '../LanguageSwitcher';
import { ThemeSwitcher } from '../ThemeSwitcher';

export type NavTarget = 'capabilities' | 'portals' | 'crops' | 'purpose';

const LINKS: NavTarget[] = ['capabilities', 'portals', 'crops', 'purpose'];

export const SiteHeader: React.FC<{
  signedIn: boolean;
  onHome: () => void;
  onNavigate: (target: NavTarget) => void;
  onSignIn: () => void;
  onGetStarted: () => void;
  onDashboard: () => void;
}> = ({ signedIn, onHome, onNavigate, onSignIn, onGetStarted, onDashboard }) => {
  const { lang, t } = useLanguage();
  const copy = HOME_COPY[lang].nav;
  const reduced = useReducedMotion();
  const [drawer, setDrawer] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const headerRef = useRef<HTMLElement>(null);

  const label: Record<NavTarget, string> = {
    capabilities: copy.capabilities,
    portals: copy.portals,
    crops: copy.crops,
    purpose: copy.about,
  };

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Floating helpers step aside while the drawer covers the screen.
  useEffect(() => {
    document.documentElement.toggleAttribute('data-nova-drawer', drawer);
    return () => document.documentElement.removeAttribute('data-nova-drawer');
  }, [drawer]);

  useEffect(() => {
    if (!drawer) return;
    const key = (event: KeyboardEvent) => event.key === 'Escape' && setDrawer(false);
    const outside = (event: PointerEvent) => {
      if (!headerRef.current?.contains(event.target as Node)) setDrawer(false);
    };
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', outside);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', outside);
    };
  }, [drawer]);

  const go = (target: NavTarget) => {
    setDrawer(false);
    onNavigate(target);
  };

  const run = (action: () => void) => () => {
    setDrawer(false);
    action();
  };

  return (
    <header ref={headerRef} data-scrolled={scrolled} className="nova-site-header sticky top-0 z-40">
      <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={run(onHome)}
          aria-label={copy.home}
          className="flex min-h-12 min-w-0 items-center gap-2.5 rounded-xl pr-1 text-left"
        >
          <span className="nova-brand-mark flex h-9 w-9 shrink-0 items-center justify-center rounded-xl">
            <Sprout className="h-5 w-5 text-white" />
          </span>
          <span className="min-w-0 leading-tight">
            <span className="block truncate font-display text-[15px] font-bold tracking-tight sm:text-base">Growing Resilience</span>
            <span className="block truncate text-[11px] font-semibold uppercase tracking-[0.14em] opacity-70">
              Sri Lanka · {t('brand')}
            </span>
          </span>
        </button>

        <nav aria-label="Primary website navigation" className="hidden items-center gap-1 lg:flex">
          {LINKS.map((target) => (
            <button
              key={target}
              type="button"
              data-nav={target}
              onClick={() => go(target)}
              className="nova-nav-link min-h-12 whitespace-nowrap rounded-full px-4 text-[14px] font-medium"
            >
              {label[target]}
            </button>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <div className="hidden md:block"><LanguageSwitcher /></div>
          <div className="hidden xl:block"><ThemeSwitcher compact /></div>
          {signedIn ? (
            <button type="button" onClick={onDashboard} className="nova-btn-primary hidden min-h-12 whitespace-nowrap rounded-full px-5 text-sm font-semibold sm:inline-flex sm:items-center">
              {t('open_dashboard')}
            </button>
          ) : (
            <>
              <button type="button" onClick={onSignIn} className="nova-btn-ghost hidden min-h-12 whitespace-nowrap rounded-full px-4 text-sm font-semibold sm:inline-flex sm:items-center">
                {copy.signIn}
              </button>
              <button type="button" onClick={onGetStarted} className="nova-btn-primary hidden min-h-12 items-center gap-1.5 whitespace-nowrap rounded-full px-5 text-sm font-semibold sm:inline-flex">
                {copy.start}
                <ArrowRight className="h-4 w-4" />
              </button>
            </>
          )}
          <button
            type="button"
            aria-label={drawer ? copy.closeMenu : copy.menu}
            aria-expanded={drawer}
            onClick={() => setDrawer((v) => !v)}
            className="nova-btn-ghost flex h-12 w-12 items-center justify-center rounded-xl lg:hidden"
          >
            {drawer ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {drawer && (
          <motion.div
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
            transition={NOVA_SPRINGS.popover}
            data-testid="mobile-drawer"
            className="nova-menu nova-scroll absolute inset-x-3 top-[72px] max-h-[calc(100dvh-84px)] overflow-y-auto rounded-3xl p-3 lg:hidden"
          >
            <nav aria-label="Mobile website navigation" className="grid gap-1">
              {LINKS.map((target, idx) => (
                <motion.button
                  key={target}
                  initial={reduced ? false : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...NOVA_SPRINGS.crisp, delay: reduced ? 0 : Math.min(idx * 0.025, 0.14) }}
                  type="button"
                  onClick={() => go(target)}
                  className="nova-menu-item flex min-h-12 w-full items-center justify-between rounded-2xl px-4 text-left text-base font-semibold"
                >
                  {label[target]}
                  <ArrowRight className="h-4 w-4 opacity-60" />
                </motion.button>
              ))}
            </nav>
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-current/15 pt-3">
              <LanguageSwitcher />
              <ThemeSwitcher compact />
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {signedIn ? (
                <button type="button" onClick={run(onDashboard)} className="nova-btn-primary min-h-12 rounded-full px-5 text-sm font-semibold sm:col-span-2">
                  {t('open_dashboard')}
                </button>
              ) : (
                <>
                  <button type="button" onClick={run(onSignIn)} className="nova-btn-ghost min-h-12 rounded-full px-5 text-sm font-semibold">
                    {copy.signIn}
                  </button>
                  <button type="button" onClick={run(onGetStarted)} className="nova-btn-primary min-h-12 rounded-full px-5 text-sm font-semibold">
                    {copy.start}
                  </button>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
};
