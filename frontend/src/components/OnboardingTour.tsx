import React, { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowRight, CheckCircle2, Compass, Sparkles, X } from 'lucide-react';
import { useEnvironment } from '../context/EnvironmentContext';
import { NOVA_SPRINGS } from '../styles/designTokens';
import { AuthUser } from '../types/app';

interface TourStep {
  title: string;
  body: string;
  targetTab: string;
}

const FARMER_STEPS: TourStep[] = [
  {
    title: 'Your Farm & Living Twin',
    body: 'Switch between your cultivation plots in the top bar and orbit the interactive 3D botanical crop twin on your home view.',
    targetTab: 'home',
  },
  {
    title: 'Selected Crop Environment',
    body: 'Use the floating Environment controls to shift crop focus, weather, time of day, or Maha/Yala season smoothly.',
    targetTab: 'farm',
  },
  {
    title: 'Local Weather & Safe Windows',
    body: 'Inspect 72-hour rainfall curves and deterministic spraying or urea timing windows tailored to your DS division.',
    targetTab: 'weather',
  },
  {
    title: 'One-Tap Daily Tasks',
    body: 'Mark climate-smart steps complete once per day to track water, fertilizer, and CO2e conservation honestly.',
    targetTab: 'tasks',
  },
  {
    title: 'AI Plant Doctor & Floating Assistant',
    body: 'Upload leaf or soil photos anytime, or tap Ask Team Nova AI in the corner for trilingual guidance.',
    targetTab: 'doctor',
  },
];

const OFFICER_STEPS: TourStep[] = [
  {
    title: 'Authorized DS Jurisdiction',
    body: 'All dashboard metrics, farmer directories, and plots are strictly zone-locked on the server to your Divisional Secretariat.',
    targetTab: 'overview',
  },
  {
    title: 'Crop & Farmer Intelligence',
    body: 'Drill down by crop or Grama Niladhari division to inspect growth stages and registered acreage without exposing private PII.',
    targetTab: 'crops',
  },
  {
    title: 'Weather & Geospatial Risk Map',
    body: 'Inspect demonstration weather and GN division centroids on the interactive Sri Lanka map.',
    targetTab: 'map',
  },
  {
    title: 'Geo-Targeted Dry-Run SMS',
    body: 'Preview trilingual alerts and two-way feature-phone responses safely in Dry-Run mode before any real field rollout.',
    targetTab: 'sms',
  },
  {
    title: 'Relief Triage & Reports',
    body: 'Verify farmer damage reports, print prototype claim slips, and export CSV or simulated executive briefs.',
    targetTab: 'triage',
  },
];

export const OnboardingTour: React.FC<{
  user: AuthUser;
  visible: boolean;
  onNavigateTab: (tab: string) => void;
  onDismiss: () => void;
}> = ({ user, visible, onNavigateTab, onDismiss }) => {
  const { motionMode } = useEnvironment();
  const prefersReduced = useReducedMotion();
  const minimalMotion = motionMode === 'essential' || Boolean(prefersReduced);
  const steps = user.role === 'officer' ? OFFICER_STEPS : FARMER_STEPS;
  const [stepIdx, setStepIdx] = useState(0);

  if (!visible) return null;

  const current = steps[stepIdx] || steps[0];
  const isLast = stepIdx === steps.length - 1;

  const handleNext = () => {
    if (isLast) {
      setStepIdx(0);
      onDismiss();
    } else {
      const nextIdx = stepIdx + 1;
      setStepIdx(nextIdx);
      onNavigateTab(steps[nextIdx].targetTab);
    }
  };

  return (
    <AnimatePresence>
      <motion.aside
        aria-label="Guided platform onboarding"
        initial={minimalMotion ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.98 }}
        animate={minimalMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
        exit={minimalMotion ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.98 }}
        transition={NOVA_SPRINGS.gentle}
        className="no-print fixed inset-x-3 bottom-20 z-40 mx-auto max-w-md rounded-2xl border border-[#83B85C]/45 bg-[#061F19]/96 p-4 text-[#F4F2E8] shadow-[0_24px_60px_-14px_rgba(0,0,0,0.85)] backdrop-blur-2xl sm:inset-x-auto sm:bottom-6 sm:left-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#83B85C]">
            <Compass className="h-4 w-4 shrink-0" />
            <span>
              Welcome Tour · Step {stepIdx + 1} of {steps.length}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setStepIdx(0);
              onDismiss();
            }}
            aria-label="Skip guided tour"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#F4F2E8]/70 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <h3 className="mt-2 font-display text-base sm:text-lg font-bold text-white">
          {current.title}
        </h3>
        <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-[#F4F2E8]/82">
          {current.body}
        </p>

        <div className="mt-4 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setStepIdx(0);
              onDismiss();
            }}
            className="min-h-10 rounded-xl px-3 text-xs font-medium text-[#F4F2E8]/70 hover:bg-white/8 hover:text-white"
          >
            Skip Tour
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigateTab(current.targetTab)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/18 bg-white/8 px-3 text-xs font-medium text-[#F4F2E8] hover:bg-white/15"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#D8B45A]" />
              <span>Open View</span>
            </button>
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#168B61] px-4 text-xs font-semibold text-white hover:bg-[#199e6f]"
            >
              {isLast ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Finish</span>
                </>
              ) : (
                <>
                  <span>Next</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </div>
        </div>
      </motion.aside>
    </AnimatePresence>
  );
};
