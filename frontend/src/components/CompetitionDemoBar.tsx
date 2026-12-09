import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  AlertOctagon,
  ChevronRight,
  CloudLightning,
  LogOut,
  Play,
  RotateCcw,
} from 'lucide-react';
import {
  DemoRiskOverride,
  TimeOfDay,
  useEnvironment,
} from '../context/EnvironmentContext';
import { useLanguage } from '../context/LanguageContext';
import { apiRequest } from '../lib/apiClient';
import { EnvironmentControlsBar } from './EnvironmentControlsBar';
import { WeatherCondition } from '../types/app';

interface DemoStep {
  num: number;
  title: string;
  action: () => Promise<void> | void;
}

export const CompetitionDemoBar: React.FC<{
  visible: boolean;
  onExitDemo: () => void;
  onDemoNavigate: (target: {
    persona?: 'demo_farmer_kalutara' | 'demo_officer_kalutara';
    farmerTab?: 'home' | 'weather' | 'tasks' | 'impact' | 'doctor' | 'disaster';
    officerTab?: 'overview' | 'map' | 'sms' | 'reports' | 'triage';
  }) => Promise<void>;
  onResetComplete: () => void;
}> = ({ visible, onExitDemo, onDemoNavigate, onResetComplete }) => {
  const {
    weather,
    timeOfDay,
    simulatedFlood,
    demoRiskOverride,
    setWeather,
    setTimeOfDay,
    setSimulatedFlood,
    setDemoRiskOverride,
    setCrop,
    resetToAutoEnvironment,
    exitDemoEnvironment,
  } = useEnvironment();
  const { t } = useLanguage();
  const [stepIdx, setStepIdx] = useState(0);
  const [busy, setBusy] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);

  // Publish the bar height so the pinned portal sidebar and header sit below it, not under it.
  useLayoutEffect(() => {
    const root = document.documentElement;
    const el = barRef.current;
    if (!visible || !el) {
      root.style.removeProperty('--nova-demo-bar-h');
      return;
    }
    const apply = () => root.style.setProperty('--nova-demo-bar-h', `${Math.ceil(el.getBoundingClientRect().height)}px`);
    apply();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(apply) : null;
    observer?.observe(el);
    window.addEventListener('resize', apply);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', apply);
      root.style.removeProperty('--nova-demo-bar-h');
    };
  }, [visible]);

  if (!visible) return null;

  const toggleFloodSimulation = async (next: boolean) => {
    setBusy(true);
    try {
      await apiRequest('/api/demo/simulate-flood', {
        method: 'POST',
        body: JSON.stringify({ active: next }),
      });
      setSimulatedFlood(next);
      if (next) {
        setWeather('thunderstorm', true);
        setDemoRiskOverride('disaster');
      } else {
        setDemoRiskOverride('auto');
        resetToAutoEnvironment();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRiskOverride = async (risk: DemoRiskOverride) => {
    setBusy(true);
    try {
      const flood = risk === 'disaster';
      await apiRequest('/api/demo/simulate-flood', {
        method: 'POST',
        body: JSON.stringify({ active: flood }),
      });
      setSimulatedFlood(flood);
      setDemoRiskOverride(risk);
      if (risk === 'disaster') {
        setWeather('thunderstorm', true);
      } else if (risk === 'preparedness') {
        setWeather('rainy', true);
      } else if (risk === 'recovery') {
        setWeather('cloudy', true);
      } else if (risk === 'normal') {
        setWeather('sunny', true);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    setBusy(true);
    try {
      await apiRequest('/api/demo/reset', { method: 'POST' });
      setSimulatedFlood(false);
      setDemoRiskOverride('auto');
      resetToAutoEnvironment();
      setStepIdx(0);
      onResetComplete();
    } finally {
      setBusy(false);
    }
  };

  const handleExit = async () => {
    setBusy(true);
    try {
      await apiRequest('/api/demo/simulate-flood', {
        method: 'POST',
        body: JSON.stringify({ active: false }),
      }).catch(() => {});
      exitDemoEnvironment();
      onExitDemo();
    } finally {
      setBusy(false);
    }
  };

  const steps: DemoStep[] = [
    {
      num: 1,
      title: '1. Sign in Demo Farmer (Bulathsinhala)',
      action: () => onDemoNavigate({ persona: 'demo_farmer_kalutara', farmerTab: 'home' }),
    },
    {
      num: 2,
      title: '2. Observe Registered Crop Environment',
      action: () => {
        setCrop('paddy');
        return onDemoNavigate({ farmerTab: 'home' });
      },
    },
    {
      num: 3,
      title: '3. Trigger Flood Disaster State',
      action: () => handleRiskOverride('disaster'),
    },
    {
      num: 4,
      title: '4. Inspect Weather & Recovery Guidance',
      action: () => onDemoNavigate({ farmerTab: 'weather' }),
    },
    {
      num: 5,
      title: '5. Complete Daily Protection Task',
      action: () => onDemoNavigate({ farmerTab: 'tasks' }),
    },
    {
      num: 6,
      title: '6. Verify Sustainability Savings',
      action: () => onDemoNavigate({ farmerTab: 'impact' }),
    },
    {
      num: 7,
      title: '7. Inspect Leaf with AI Plant Doctor',
      action: () => onDemoNavigate({ farmerTab: 'doctor' }),
    },
    {
      num: 8,
      title: '8. Submit Crop Damage Report',
      action: () => onDemoNavigate({ farmerTab: 'disaster' }),
    },
    {
      num: 9,
      title: '9. Switch to Zone-Locked Officer Map',
      action: () => onDemoNavigate({ persona: 'demo_officer_kalutara', officerTab: 'map' }),
    },
    {
      num: 10,
      title: '10. Preview Geo-Targeted SMS Dry-Run',
      action: () => onDemoNavigate({ officerTab: 'sms' }),
    },
    {
      num: 11,
      title: '11. Generate & Export Officer Report',
      action: () => onDemoNavigate({ officerTab: 'reports' }),
    },
  ];

  const runStep = async (idx: number) => {
    setStepIdx(idx);
    await steps[idx].action();
  };

  const weatherOptions: Array<{ id: WeatherCondition; label: string }> = [
    { id: 'sunny', label: 'Sunny' },
    { id: 'cloudy', label: 'Cloudy' },
    { id: 'rainy', label: 'Rainy' },
    { id: 'windy', label: 'Windy' },
    { id: 'thunderstorm', label: 'Storm' },
  ];

  const timeOptions: Array<{ id: TimeOfDay; label: string }> = [
    { id: 'morning', label: 'Morning' },
    { id: 'afternoon', label: 'Afternoon' },
    { id: 'evening', label: 'Evening' },
    { id: 'night', label: 'Night' },
  ];

  const riskOptions: Array<{ id: DemoRiskOverride; label: string }> = [
    { id: 'normal', label: 'Normal' },
    { id: 'preparedness', label: 'Preparedness' },
    { id: 'disaster', label: 'Disaster' },
    { id: 'recovery', label: 'Recovery' },
  ];

  return (
    <div ref={barRef} className="nova-demo-bar no-print sticky top-0 z-50 border-b border-amber-400/50 bg-[#1B1307]/96 px-4 py-2.5 text-xs text-[#F4F2E8] backdrop-blur-xl shadow-lg">
      <div className="mx-auto flex max-w-7xl flex-col gap-2">
        {/* Top Row: Demo Mode label + Stepper + Reset + Exit */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 px-2 py-0.5 font-bold text-[#D8B45A]">
              COMPETITION DEMO MODE
            </span>
            <span className="font-medium text-[#F4F2E8]/85">{steps[stepIdx]?.title}</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => runStep((stepIdx + 1) % steps.length)}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-[#168B61] px-2.5 py-1 font-semibold text-white hover:bg-[#199e6f]"
            >
              <Play className="h-3 w-3" />
              <span>Next Step</span>
              <ChevronRight className="h-3 w-3" />
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => toggleFloodSimulation(!simulatedFlood)}
              className={`inline-flex min-h-8 items-center gap-1 rounded-lg border px-2.5 py-1 font-semibold transition ${
                simulatedFlood
                  ? 'border-rose-400 bg-rose-600/35 text-rose-100'
                  : 'border-white/20 bg-white/10 text-[#F4F2E8] hover:bg-white/20'
              }`}
            >
              <CloudLightning className="h-3 w-3" />
              <span>{simulatedFlood ? t('stop_flood') : t('simulate_flood')}</span>
            </button>

            {/* Living Environment toolkit: available only inside Demo Mode. */}
            <EnvironmentControlsBar variant="demo" />

            <button
              type="button"
              disabled={busy}
              onClick={handleReset}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-white/20 bg-white/5 px-2.5 py-1 font-medium hover:bg-white/15"
            >
              <RotateCcw className="h-3 w-3" />
              <span>{t('reset_demo')}</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={handleExit}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-rose-400/40 bg-rose-500/15 px-2.5 py-1 font-semibold text-rose-200 hover:bg-rose-500/25"
            >
              <LogOut className="h-3 w-3" />
              <span>Exit Demo</span>
            </button>
          </div>
        </div>

        {/* Simulation Selectors Row */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-white/10 pt-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[#F4F2E8]/60 mr-1">Weather:</span>
            {weatherOptions.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => setWeather(w.id, true)}
                className={`rounded-md px-2 py-0.5 transition ${
                  weather === w.id
                    ? 'bg-[#168B61] text-white font-semibold'
                    : 'bg-white/8 text-[#F4F2E8]/80 hover:bg-white/16'
                }`}
              >
                {w.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[#F4F2E8]/60 mr-1">Time:</span>
            {timeOptions.map((tm) => (
              <button
                key={tm.id}
                type="button"
                onClick={() => setTimeOfDay(tm.id, true)}
                className={`rounded-md px-2 py-0.5 transition ${
                  timeOfDay === tm.id
                    ? 'bg-[#D8B45A] text-[#06141B] font-semibold'
                    : 'bg-white/8 text-[#F4F2E8]/80 hover:bg-white/16'
                }`}
              >
                {tm.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <span className="inline-flex items-center gap-1 text-[#F4F2E8]/60 mr-1">
              <AlertOctagon className="h-3 w-3 text-rose-300" />
              State:
            </span>
            {riskOptions.map((rk) => (
              <button
                key={rk.id}
                type="button"
                disabled={busy}
                onClick={() => handleRiskOverride(rk.id)}
                className={`rounded-md px-2 py-0.5 transition ${
                  demoRiskOverride === rk.id
                    ? rk.id === 'disaster'
                      ? 'bg-rose-600 text-white font-semibold'
                      : 'bg-[#75B9D4] text-[#06141B] font-semibold'
                    : 'bg-white/8 text-[#F4F2E8]/80 hover:bg-white/16'
                }`}
              >
                {rk.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
