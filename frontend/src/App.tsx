import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { ArrowLeft, Home } from 'lucide-react';
import { CompetitionDemoBar } from './components/CompetitionDemoBar';
import { EnvironmentControlsBar } from './components/EnvironmentControlsBar';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GeminiAssistantWidget } from './components/GeminiAssistantWidget';
import { LivingEnvironmentBackdrop } from './components/LivingEnvironmentBackdrop';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OnboardingTour } from './components/OnboardingTour';
import { CropExplorerView } from './components/farmer/CropExplorerView';
import { EnvironmentProvider, useEnvironment } from './context/EnvironmentContext';
import { PlaybackProvider } from './environment/playback';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { ThemeProvider } from './context/ThemeContext';
import { apiRequest, getAuthToken, setAuthToken } from './lib/apiClient';
import { AuthPage } from './pages/AuthPage';
import { FarmerPortal, FarmerTab } from './pages/FarmerPortal';
import { LandingPage, PublicSection } from './pages/LandingPage';
import { OfficerPortal, OfficerTab } from './pages/OfficerPortal';
import { AuthUser, CropCatalogItem } from './types/app';

type AppView = 'landing' | 'auth' | 'farmer' | 'officer' | 'public_explorer';

interface NavSnapshot {
  view: AppView;
  publicSection?: PublicSection;
  authMode?: 'signin' | 'signup';
  farmerTab?: FarmerTab;
  officerTab?: OfficerTab;
}

const TOUR_STORAGE_PREFIX = 'team_nova_tour_done_';

function parsePathToSnapshot(): NavSnapshot {
  if (typeof window === 'undefined') return { view: 'landing', publicSection: 'home' };
  const path = window.location.pathname.toLowerCase();
  const portal = /^\/(farmer|officer)(?:\/([a-z_-]+))?/.exec(path);
  if (portal) {
    return portal[1] === 'farmer'
      ? { view: 'farmer', farmerTab: (portal[2] || 'home') as FarmerTab }
      : { view: 'officer', officerTab: (portal[2] || 'overview') as OfficerTab };
  }
  if (path === '/signin') return { view: 'auth', authMode: 'signin' };
  if (path === '/signup') return { view: 'auth', authMode: 'signup' };
  if (path === '/crops') return { view: 'public_explorer' };
  if (path === '/purpose') return { view: 'landing', publicSection: 'purpose' };
  if (path === '/team-nova') return { view: 'landing', publicSection: 'team' };
  if (path === '/history') return { view: 'landing', publicSection: 'history' };
  if (path === '/technology') return { view: 'landing', publicSection: 'technology' };
  return { view: 'landing', publicSection: 'home' };
}

function snapshotToPath(s: NavSnapshot): string {
  if (s.view === 'auth') return s.authMode === 'signup' ? '/signup' : '/signin';
  if (s.view === 'public_explorer') return '/crops';
  if (s.view === 'farmer') return `/farmer/${s.farmerTab || 'home'}`;
  if (s.view === 'officer') return `/officer/${s.officerTab || 'overview'}`;
  if (s.publicSection === 'purpose') return '/purpose';
  if (s.publicSection === 'team') return '/team-nova';
  if (s.publicSection === 'history') return '/history';
  if (s.publicSection === 'technology') return '/technology';
  return '/';
}

const AppContent: React.FC = () => {
  const { setLang } = useLanguage();
  const { motionMode, demoMode, setDemoMode, exitDemoEnvironment } = useEnvironment();
  const initialSnap = parsePathToSnapshot();
  const [view, setView] = useState<AppView>(initialSnap.view);
  const [publicSection, setPublicSection] = useState<PublicSection>(
    initialSnap.publicSection || 'home'
  );
  const [authRole, setAuthRole] = useState<'farmer' | 'officer'>('farmer');
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>(
    initialSnap.authMode || 'signin'
  );
  const [user, setUser] = useState<AuthUser | null>(null);
  const [farmerTab, setFarmerTab] = useState<FarmerTab>(initialSnap.farmerTab || 'home');
  const [officerTab, setOfficerTab] = useState<OfficerTab>(initialSnap.officerTab || 'overview');
  const [restoring, setRestoring] = useState(() => Boolean(getAuthToken()));
  const [publicCrops, setPublicCrops] = useState<CropCatalogItem[]>([]);
  const [historyStack, setHistoryStack] = useState<NavSnapshot[]>([initialSnap]);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [isNewSession, setIsNewSession] = useState(false);

  // Restore the demo session after a refresh and honour portal deep links.
  useEffect(() => {
    let active = true;
    const requirePortalLogin = () => {
      setView((current) => (current === 'farmer' || current === 'officer' ? 'auth' : current));
    };
    if (!getAuthToken()) {
      requirePortalLogin();
      return;
    }
    apiRequest<{ user: AuthUser }>('/api/auth/me')
      .then(({ user: restored }) => {
        if (!active) return;
        setUser(restored);
        setView((current) => (current === 'farmer' || current === 'officer' ? restored.role : current));
      })
      .catch(() => {
        if (!active) return;
        setAuthToken(null);
        requirePortalLogin();
      })
      .finally(() => active && setRestoring(false));
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    apiRequest<{ crops: CropCatalogItem[] }>('/api/crops')
      .then((res) => setPublicCrops(res.crops))
      .catch(() => {
        // ignore if offline
      });
  }, []);

  const syncBrowserUrl = useCallback((snap: NavSnapshot, replace = false) => {
    if (typeof window === 'undefined') return;
    const nextPath = snapshotToPath(snap);
    if (window.location.pathname !== nextPath) {
      if (replace) {
        window.history.replaceState(snap, '', nextPath);
      } else {
        window.history.pushState(snap, '', nextPath);
      }
    }
  }, []);

  useEffect(() => {
    const onPopState = (e: PopStateEvent) => {
      const state = e.state as NavSnapshot | null;
      const target = state || parsePathToSnapshot();
      if ((target.view === 'farmer' || target.view === 'officer') && !user) {
        setView('landing');
        setPublicSection('home');
        window.history.replaceState({ view: 'landing', publicSection: 'home' }, '', '/');
        return;
      }
      setView(target.view);
      if (target.publicSection) setPublicSection(target.publicSection);
      if (target.authMode) setAuthMode(target.authMode);
      if (target.farmerTab) setFarmerTab(target.farmerTab);
      if (target.officerTab) setOfficerTab(target.officerTab);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [user]);

  const pushSnapshot = useCallback(
    (next: NavSnapshot) => {
      syncBrowserUrl(next);
      setHistoryStack((prev) => {
        const top = prev[prev.length - 1];
        if (
          top &&
          top.view === next.view &&
          top.publicSection === next.publicSection &&
          top.authMode === next.authMode &&
          top.farmerTab === next.farmerTab &&
          top.officerTab === next.officerTab
        ) {
          return prev;
        }
        return [...prev.slice(-24), next];
      });
    },
    [syncBrowserUrl]
  );

  const navigateView = useCallback(
    (
      nextView: AppView,
      nextFarmerTab?: FarmerTab,
      nextOfficerTab?: OfficerTab,
      nextAuthMode?: 'signin' | 'signup',
      nextPublicSection?: PublicSection
    ) => {
      setView(nextView);
      if (nextPublicSection) setPublicSection(nextPublicSection);
      if (nextAuthMode) setAuthMode(nextAuthMode);
      if (nextFarmerTab) setFarmerTab(nextFarmerTab);
      if (nextOfficerTab) setOfficerTab(nextOfficerTab);
      pushSnapshot({
        view: nextView,
        publicSection: nextPublicSection,
        authMode: nextAuthMode,
        farmerTab: nextFarmerTab,
        officerTab: nextOfficerTab,
      });
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: motionMode === 'essential' ? 'auto' : 'smooth' });
      }
    },
    [pushSnapshot, motionMode]
  );

  const handlePublicSectionChange = useCallback(
    (sec: PublicSection) => {
      navigateView('landing', undefined, undefined, undefined, sec);
    },
    [navigateView]
  );

  const handleFarmerTabChange = useCallback(
    (tab: FarmerTab) => {
      setFarmerTab(tab);
      pushSnapshot({ view: 'farmer', farmerTab: tab });
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: motionMode === 'essential' ? 'auto' : 'smooth' });
      }
    },
    [pushSnapshot, motionMode]
  );

  const handleOfficerTabChange = useCallback(
    (tab: OfficerTab) => {
      setOfficerTab(tab);
      pushSnapshot({ view: 'officer', officerTab: tab });
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: motionMode === 'essential' ? 'auto' : 'smooth' });
      }
    },
    [pushSnapshot, motionMode]
  );

  const goBack = useCallback(() => {
    setHistoryStack((prev) => {
      if (prev.length <= 1) {
        setView('landing');
        setPublicSection('home');
        syncBrowserUrl({ view: 'landing', publicSection: 'home' }, true);
        return [{ view: 'landing', publicSection: 'home' }];
      }
      const nextStack = prev.slice(0, -1);
      const target = nextStack[nextStack.length - 1];
      if ((target.view === 'farmer' || target.view === 'officer') && !user) {
        setView('landing');
        setPublicSection('home');
        syncBrowserUrl({ view: 'landing', publicSection: 'home' }, true);
        return [{ view: 'landing', publicSection: 'home' }];
      }
      setView(target.view);
      if (target.publicSection) setPublicSection(target.publicSection);
      if (target.authMode) setAuthMode(target.authMode);
      if (target.farmerTab) setFarmerTab(target.farmerTab);
      if (target.officerTab) setOfficerTab(target.officerTab);
      syncBrowserUrl(target, true);
      return nextStack;
    });
  }, [user, syncBrowserUrl]);

  const goHome = useCallback(() => {
    navigateView('landing', undefined, undefined, undefined, 'home');
  }, [navigateView]);

  const handleAuthenticated = (u: AuthUser, isNewRegistration = false) => {
    setUser(u);
    setIsNewSession(isNewRegistration);
    if (isNewRegistration) {
      try {
        const done = window.localStorage.getItem(`${TOUR_STORAGE_PREFIX}${u.reference_id}`);
        if (!done) setShowOnboarding(true);
      } catch {
        setShowOnboarding(true);
      }
    } else {
      setShowOnboarding(false);
    }

    if (u.role === 'officer') {
      navigateView('officer', undefined, 'overview');
    } else {
      navigateView('farmer', 'home', undefined);
    }
  };

  const handleSignOut = () => {
    apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    setAuthToken(null);
    setUser(null);
    setIsNewSession(false);
    setShowOnboarding(false);
    setFarmerTab('home');
    setOfficerTab('overview');
    exitDemoEnvironment();
    setHistoryStack([{ view: 'landing', publicSection: 'home' }]);
    setView('landing');
    setPublicSection('home');
    syncBrowserUrl({ view: 'landing', publicSection: 'home' }, true);
  };

  const dismissOnboarding = () => {
    setShowOnboarding(false);
    if (user) {
      try {
        window.localStorage.setItem(`${TOUR_STORAGE_PREFIX}${user.reference_id}`, '1');
      } catch {
        // ignore storage failure
      }
    }
  };

  const handleDemoNavigate = async (target: {
    persona?: 'demo_farmer_kalutara' | 'demo_officer_kalutara';
    farmerTab?: FarmerTab;
    officerTab?: OfficerTab;
  }) => {
    let activeRole = user?.role;
    if (target.persona) {
      const res = await apiRequest<{ user: AuthUser; token: string }>('/api/auth/demo-login', {
        method: 'POST',
        body: JSON.stringify({ persona_id: target.persona }),
      });
      setAuthToken(res.token);
      setLang(res.user.preferred_language);
      setUser(res.user);
      setShowOnboarding(false);
      activeRole = res.user.role;
      if (res.user.role === 'officer') {
        navigateView('officer', undefined, target.officerTab || 'overview');
      } else {
        navigateView('farmer', target.farmerTab || 'home', undefined);
      }
      return;
    }
    if (target.farmerTab && activeRole === 'farmer') {
      handleFarmerTabChange(target.farmerTab);
    }
    if (target.officerTab && activeRole === 'officer') {
      handleOfficerTabChange(target.officerTab);
    }
  };

  const startCompetitionDemo = async () => {
    setDemoMode(true);
    if (!user) {
      await handleDemoNavigate({ persona: 'demo_farmer_kalutara', farmerTab: 'home' });
    }
  };

  // Deeper views slide in from the right; going back slides in from the left.
  const depth = { landing: 0, public_explorer: 1, auth: 1, farmer: 2, officer: 2 }[view];
  const depthRef = useRef({ depth, direction: 1 });
  if (depthRef.current.depth !== depth) {
    depthRef.current = { depth, direction: depth > depthRef.current.depth ? 1 : -1 };
  }
  const direction = depthRef.current.direction;

  const canGoBack = historyStack.length > 1;
  const minimalMotion = motionMode === 'essential';

  return (
    <MotionConfig reducedMotion={minimalMotion ? 'always' : 'user'}>
      <div className="nova-light-adapt relative min-h-screen selection:bg-[#168B61] selection:text-white">
        <LivingEnvironmentBackdrop
          intensity={view === 'landing' || view === 'public_explorer' ? 'full' : view === 'auth' ? 'calm' : 'portal'}
          accent={view === 'officer' ? 'officer' : view === 'farmer' ? 'farmer' : undefined}
        />

        {/* Competition Demo Bar renders ONLY when Demo Mode is explicitly active */}
        <CompetitionDemoBar
          visible={demoMode}
          onExitDemo={() => exitDemoEnvironment()}
          onDemoNavigate={handleDemoNavigate}
          onResetComplete={() => {
            setFarmerTab('home');
            setOfficerTab('overview');
          }}
        />

        <AnimatePresence mode="wait" initial={false} custom={direction}>
          <motion.div
            key={view}
            custom={direction}
            variants={{
              enter: (d: number) => (minimalMotion ? { opacity: 0 } : { opacity: 0, x: 34 * d }),
              show: minimalMotion
                ? { opacity: 1, transition: { duration: 0.08 } }
                : { opacity: 1, x: 0, transition: { x: { type: 'spring', stiffness: 380, damping: 30 }, opacity: { duration: 0.2 } }, transitionEnd: { x: 0 } },
              leave: (d: number) => (minimalMotion ? { opacity: 0, transition: { duration: 0.06 } } : { opacity: 0, x: -24 * d, transition: { duration: 0.13 } }),
            }}
            initial="enter"
            animate="show"
            exit="leave"
          >
            {view === 'landing' && (
              <LandingPage
                activeUser={user}
                section={publicSection}
                onSelectSection={handlePublicSectionChange}
                onResumePortal={() => {
                  if (user?.role === 'officer') navigateView('officer', undefined, officerTab);
                  else if (user) navigateView('farmer', farmerTab, undefined);
                }}
                onOpenAuth={(r = 'farmer', initialModeArg = 'signin') => {
                  setAuthRole(r);
                  navigateView('auth', undefined, undefined, initialModeArg);
                }}
                onStartDemo={startCompetitionDemo}
                onOpenExplorer={() => navigateView('public_explorer')}
              />
            )}

            {view === 'auth' && (
              <AuthPage
                initialRole={authRole}
                initialMode={authMode}
                canGoBack={canGoBack}
                onBack={goBack}
                onHome={goHome}
                onAuthenticated={handleAuthenticated}
              />
            )}

            {view === 'public_explorer' && (
              <div className="nova-light-adapt relative z-10 mx-auto min-h-screen max-w-7xl px-4 py-6 text-[#F4F2E8] sm:px-6 md:py-8">
                <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={canGoBack ? goBack : goHome}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 text-xs font-medium transition hover:-translate-y-0.5 hover:bg-white/20"
                    >
                      <ArrowLeft className="h-4 w-4" />
                      <span>Back</span>
                    </button>
                    <button
                      type="button"
                      onClick={goHome}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/15 bg-white/6 px-3.5 text-xs font-medium transition hover:-translate-y-0.5 hover:bg-white/15"
                    >
                      <Home className="h-4 w-4" />
                      <span>Home</span>
                    </button>
                    <span className="hidden sm:inline text-xs text-[#F4F2E8]/60">
                      Home / Crop Explorer
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigateView('auth', undefined, undefined, 'signin')}
                    className="min-h-11 rounded-xl bg-[#168B61] px-5 text-sm font-semibold text-white transition hover:-translate-y-0.5 hover:bg-[#199e6f]"
                  >
                    Sign In
                  </button>
                </div>
                <CropExplorerView crops={publicCrops} />
              </div>
            )}

            {view === 'farmer' && user && (
              <FarmerPortal
                user={user}
                activeTab={farmerTab}
                canGoBack={canGoBack}
                isNewlyRegistered={isNewSession}
                onBack={goBack}
                onHome={goHome}
                onTabChange={handleFarmerTabChange}
                onUserUpdated={setUser}
                onSignOut={handleSignOut}
                onReplayTour={() => setShowOnboarding(true)}
                onEnterDemoMode={() => setDemoMode(true)}
              />
            )}

            {view === 'officer' && user && (
              <OfficerPortal
                user={user}
                activeTab={officerTab}
                canGoBack={canGoBack}
                isNewlyRegistered={isNewSession}
                onBack={goBack}
                onHome={goHome}
                onTabChange={handleOfficerTabChange}
                onSignOut={handleSignOut}
                onUserUpdated={setUser}
                onReplayTour={() => setShowOnboarding(true)}
                onEnterDemoMode={() => setDemoMode(true)}
              />
            )}
          </motion.div>
        </AnimatePresence>

        {user && (view === 'farmer' || view === 'officer') && (
          <OnboardingTour
            user={user}
            visible={showOnboarding}
            onNavigateTab={(tab) => {
              if (user.role === 'officer') {
                handleOfficerTabChange(tab as OfficerTab);
              } else {
                handleFarmerTabChange(tab as FarmerTab);
              }
            }}
            onDismiss={dismissOnboarding}
          />
        )}

        {/* The homepage has its own landscape toolbar; portals keep the collapsed toolkit. */}
        {(view === 'farmer' || view === 'officer') && !demoMode && (
          <EnvironmentControlsBar variant="edge" defaultCollapsed mobileOffsetClass="bottom-20 left-3 lg:bottom-24 lg:left-auto lg:right-4" />
        )}
        {restoring && (view === 'farmer' || view === 'officer') && (
          <p role="status" className="relative z-20 p-8 text-center text-sm">Restoring your demo session…</p>
        )}

        <GeminiAssistantWidget user={user} />
        <OfflineIndicator />
      </div>
    </MotionConfig>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <LanguageProvider>
          <EnvironmentProvider>
            <PlaybackProvider>
              <AppContent />
            </PlaybackProvider>
          </EnvironmentProvider>
        </LanguageProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
