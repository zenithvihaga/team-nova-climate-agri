import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { colomboNow, TimeOfDay } from '../environment/clock';
import { WeatherCondition } from '../types/app';

export type { TimeOfDay };
export type GrowthStage = 'seedling' | 'vegetative' | 'mature';
export type AgriSeason = 'Maha' | 'Yala';
export type CropTheme = 'neutral' | 'paddy' | 'chilli' | 'tomato' | 'carrot' | 'potato';
export type MotionMode = 'cinematic' | 'balanced' | 'essential';
export type EnvironmentSource = 'auto' | 'manual_simulation';
export type DemoRiskOverride = 'auto' | 'normal' | 'preparedness' | 'disaster' | 'recovery';

export interface LiveWeatherTelemetry {
  windSpeedKmh: number;
  windDirectionDeg: number;
  rainMmHr: number;
  cloudCoverPct: number;
  condition: WeatherCondition;
}

interface EnvironmentState {
  crop: CropTheme;
  timeOfDay: TimeOfDay;
  weather: WeatherCondition;
  season: AgriSeason;
  motionMode: MotionMode;
  environmentSource: EnvironmentSource;
  liveTelemetry: LiveWeatherTelemetry;
  reducedMotion: boolean;
  lowPerformance: boolean;
  emergencyMode: boolean;
  simulatedFlood: boolean;
  demoMode: boolean;
  demoRiskOverride: DemoRiskOverride;
  colomboClock: string;
  colomboHour: number;
  timeMode: 'auto' | 'manual';
  growthStage: GrowthStage;
}

interface EnvironmentContextValue extends EnvironmentState {
  setCrop: (crop: CropTheme, manual?: boolean) => void;
  setTimeOfDay: (time: TimeOfDay, manual?: boolean) => void;
  setWeather: (weather: WeatherCondition, manual?: boolean) => void;
  setSeason: (season: AgriSeason, manual?: boolean) => void;
  setMotionMode: (mode: MotionMode) => void;
  setReducedMotion: (val: boolean) => void;
  setLowPerformance: (val: boolean) => void;
  setEmergencyMode: (val: boolean) => void;
  setSimulatedFlood: (val: boolean) => void;
  setDemoMode: (val: boolean) => void;
  setDemoRiskOverride: (val: DemoRiskOverride) => void;
  syncFromLiveWeather: (telemetry: LiveWeatherTelemetry) => void;
  resetToAutoEnvironment: () => void;
  exitDemoEnvironment: () => void;
  resetColomboTime: () => void;
  setGrowthStage: (stage: GrowthStage) => void;
}

function detectInitialMotionMode(): MotionMode {
  if (typeof window === 'undefined') return 'balanced';
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return 'essential';
  }
  const nav = navigator as Navigator & { deviceMemory?: number };
  const cores = nav.hardwareConcurrency || 4;
  const mem = nav.deviceMemory || 4;
  if (cores <= 2 || mem <= 2) {
    return 'balanced';
  }
  return 'cinematic';
}

const DEFAULT_TELEMETRY: LiveWeatherTelemetry = {
  windSpeedKmh: 12,
  windDirectionDeg: 225,
  rainMmHr: 0.4,
  cloudCoverPct: 48,
  condition: 'cloudy',
};

const PREFS_KEY = 'nova_environment_prefs';

function readPrefs(): Partial<{ crop: CropTheme; season: AgriSeason; motionMode: MotionMode; growthStage: GrowthStage; weather: WeatherCondition | null; time: TimeOfDay | null }> {
  try {
    return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
  } catch {
    return {};
  }
}

const EnvironmentContext = createContext<EnvironmentContextValue | null>(null);

export const EnvironmentProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [prefs] = useState(readPrefs);
  const [clock, setClock] = useState(colomboNow);
  const [crop, setCropState] = useState<CropTheme>(prefs.crop ?? 'neutral');
  const [manualTime, setManualTime] = useState<TimeOfDay | null>(prefs.time ?? null);
  const [manualWeather, setManualWeather] = useState<WeatherCondition | null>(prefs.weather ?? null);
  const [autoWeather, setAutoWeather] = useState<WeatherCondition>('partly_cloudy');
  const [season, setSeasonState] = useState<AgriSeason>(prefs.season ?? 'Maha');
  const [growthStage, setGrowthStage] = useState<GrowthStage>(prefs.growthStage ?? 'mature');
  const [motionMode, setMotionModeState] = useState<MotionMode>(() => {
    // The operating system's reduced-motion request always wins over a saved visual preference.
    const detected = detectInitialMotionMode();
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    return reduce ? 'essential' : prefs.motionMode ?? detected;
  });
  const timeOfDay = manualTime ?? clock.period;
  const weather = manualWeather ?? autoWeather;
  const timeMode = manualTime ? 'manual' as const : 'auto' as const;
  const environmentSource: EnvironmentSource = manualTime || manualWeather ? 'manual_simulation' : 'auto';
  const [liveTelemetry, setLiveTelemetry] = useState<LiveWeatherTelemetry>(DEFAULT_TELEMETRY);
  const [emergencyMode, setEmergencyMode] = useState(false);
  const [simulatedFlood, setSimulatedFlood] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [demoRiskOverride, setDemoRiskOverride] = useState<DemoRiskOverride>('auto');

  const reducedMotion = motionMode === 'essential';
  const lowPerformance = motionMode === 'essential';

  useEffect(() => {
    const id = setInterval(() => setClock(colomboNow()), 30000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ crop, season, motionMode, growthStage, weather: manualWeather, time: manualTime }));
    } catch {
      // Storage blocked: preferences last for this visit only.
    }
  }, [crop, season, motionMode, growthStage, manualWeather, manualTime]);

  useEffect(() => {
    if (motionMode === 'essential') {
      document.documentElement.classList.add('reduced-motion');
    } else {
      document.documentElement.classList.remove('reduced-motion');
    }
  }, [motionMode]);

  const setCrop = useCallback((next: CropTheme, _manual = false) => {
    setCropState(next);
  }, []);

  const setTimeOfDay = useCallback((next: TimeOfDay, _manual = true) => {
    setManualTime(next);
  }, []);

  const setWeather = useCallback((next: WeatherCondition, manual = false) => {
    if (manual) setManualWeather(next);
    else setAutoWeather(next);
  }, []);

  const setSeason = useCallback((next: AgriSeason, _manual = false) => {
    setSeasonState(next);
  }, []);

  const setMotionMode = useCallback((mode: MotionMode) => {
    setMotionModeState(mode);
  }, []);

  const setReducedMotion = useCallback((val: boolean) => {
    setMotionModeState(val ? 'essential' : 'cinematic');
  }, []);

  const setLowPerformance = useCallback((val: boolean) => {
    setMotionModeState(val ? 'essential' : 'balanced');
  }, []);

  const syncFromLiveWeather = useCallback((telemetry: LiveWeatherTelemetry) => {
    setLiveTelemetry(telemetry);
    setAutoWeather(telemetry.condition);
  }, []);

  const resetToAutoEnvironment = useCallback(() => {
    setManualTime(null);
    setManualWeather(null);
    setDemoRiskOverride('auto');
    setClock(colomboNow());
  }, []);

  const exitDemoEnvironment = useCallback(() => {
    setDemoMode(false);
    setSimulatedFlood(false);
    resetToAutoEnvironment();
  }, [resetToAutoEnvironment]);

  const resetColomboTime = useCallback(() => setManualTime(null), []);

  return (
    <EnvironmentContext.Provider
      value={{
        crop,
        timeOfDay,
        weather,
        season,
        motionMode,
        environmentSource,
        liveTelemetry,
        reducedMotion,
        lowPerformance,
        emergencyMode,
        simulatedFlood,
        demoMode,
        demoRiskOverride,
        colomboClock: clock.formatted,
        colomboHour: clock.hour,
        timeMode,
        growthStage,
        setGrowthStage,
        setCrop,
        setTimeOfDay,
        setWeather,
        setSeason,
        setMotionMode,
        setReducedMotion,
        setLowPerformance,
        setEmergencyMode,
        setSimulatedFlood,
        setDemoMode,
        setDemoRiskOverride,
        syncFromLiveWeather,
        resetToAutoEnvironment,
        exitDemoEnvironment,
        resetColomboTime,
      }}
    >
      {children}
    </EnvironmentContext.Provider>
  );
};

export function useEnvironment(): EnvironmentContextValue {
  const ctx = useContext(EnvironmentContext);
  if (!ctx) throw new Error('useEnvironment must be used inside EnvironmentProvider');
  return ctx;
}
