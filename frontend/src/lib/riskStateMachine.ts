import { DemoRiskOverride } from '../context/EnvironmentContext';
import { FarmPlot, WeatherData } from '../types/app';

export type GlobalRiskState = 'NORMAL' | 'PREPAREDNESS' | 'DISASTER' | 'RECOVERY';

export interface RiskActionCategory {
  id: 'do_now' | 'prepare_before' | 'during_hazard' | 'avoid' | 'when_safe' | 'recovery';
  title: string;
  items: string[];
}

export interface EvaluatedRiskContext {
  state: GlobalRiskState;
  headline: string;
  reason: string;
  sourceLabel: string;
  timestampIso: string;
  weatherUnavailable: boolean;
  affectedPlotsLabel: string;
  actionCategories: RiskActionCategory[];
  emergencyContacts: Array<{ name: string; number: string; note: string }>;
}

const EMERGENCY_CONTACTS = [
  { name: 'Disaster Management Centre (DMC)', number: '117', note: '24/7 Flood & Evacuation Dispatch' },
  { name: 'Dept. of Agriculture Helpline', number: '1920', note: 'Crop protection & officer support' },
  { name: 'Emergency Police / Suwa Seriya', number: '119 / 1990', note: 'Life-safety & medical rescue' },
];

export function evaluateGlobalRiskState(params: {
  weather: WeatherData | null;
  plots: FarmPlot[];
  simulatedFlood: boolean;
  demoMode: boolean;
  demoRiskOverride: DemoRiskOverride;
  previousState?: GlobalRiskState;
  hasUnresolvedDamage?: boolean;
}): EvaluatedRiskContext {
  const {
    weather,
    plots,
    simulatedFlood,
    demoMode,
    demoRiskOverride,
    previousState = 'NORMAL',
    hasUnresolvedDamage = false,
  } = params;

  const affectedPlotsLabel =
    plots.length > 0
      ? plots.map((p) => `${p.plot_name} (${p.crop_id}, ${p.area_value} ${p.area_unit})`).join(' · ')
      : 'No plots registered yet — division-level monitoring active';

  const ts = weather?.last_updated_iso || new Date().toISOString();
  const weatherMissing = !weather || weather.data_mode === 'UNAVAILABLE';

  let state: GlobalRiskState = 'NORMAL';
  let headline = 'No active warning in demonstration data';
  let reason = 'Flood risk is not assessed. This is not a confirmation of safe conditions.';
  let sourceLabel = weather
    ? `${weather.provider} (${weather.data_mode})`
    : 'Weather feed unavailable — neutral baseline';

  if (demoMode && demoRiskOverride !== 'auto') {
    if (demoRiskOverride === 'disaster') {
      state = 'DISASTER';
      headline = 'DISASTER MODE ACTIVE — Flood & Severe Weather Posture';
      reason =
        'Competition Demo Override: Simulated extreme monsoon rainfall (>18 mm/hr) and severe lowland flood inundation risk.';
      sourceLabel = 'Competition Demo Simulation · Not an official DMC bulletin';
    } else if (demoRiskOverride === 'preparedness') {
      state = 'PREPAREDNESS';
      headline = 'PREPAREDNESS WARNING — Heavy Rain & Wind Incoming';
      reason =
        'Competition Demo Override: Elevated 72-hour rainfall accumulation and gusty monsoon conditions require pre-storm protection.';
      sourceLabel = 'Competition Demo Simulation';
    } else if (demoRiskOverride === 'recovery') {
      state = 'RECOVERY';
      headline = 'POST-HAZARD RECOVERY MODE';
      reason =
        'Competition Demo Override: Rainfall has eased; inspect bunds, drainage, and document crop damage safely.';
      sourceLabel = 'Competition Demo Simulation';
    } else {
      state = 'NORMAL';
      headline = 'Normal Farming Operations (Demo)';
      reason = 'Competition Demo Override: Calm seasonal conditions.';
      sourceLabel = 'Competition Demo Simulation';
    }
  } else if (simulatedFlood) {
    state = 'DISASTER';
    headline = 'DISASTER MODE ACTIVE — Monsoon Flood Simulation';
    reason =
      'High-intensity rainfall and severe drainage surge simulated across low-lying plots.';
    sourceLabel = 'Team Nova Flood Simulation · Not an official DMC alert';
  } else if (weatherMissing) {
    if (previousState === 'DISASTER') {
      state = 'DISASTER';
      headline = 'DISASTER MODE MAINTAINED — Live Weather Feed Unreachable';
      reason =
        'Live weather telemetry is temporarily unavailable. Previously active disaster precautions remain locked until safe verification.';
      sourceLabel = 'Safety Lock (Missing Weather Protection)';
    } else {
      state = 'NORMAL';
      headline = 'Weather Data Unavailable';
      reason =
        'Live weather telemetry could not be reached. Please observe local sky conditions and contact 1920 or local officers if rain intensifies.';
      sourceLabel = 'Weather Unavailable';
    }
  } else {
    const riskLevel = weather.deterministic_risk.flood_risk;
    const rain = weather.current.rain_mm_hr;
    const wind = weather.current.wind_kmh;

    if (riskLevel === 'severe' || rain >= 15 || (weather.current.condition === 'thunderstorm' && wind >= 38)) {
      state = 'DISASTER';
      headline = `DISASTER MODE ACTIVE — ${weather.ds_division_name}`;
      reason = `Severe flood/storm scenario (${rain} mm/h rain, ${wind} km/h wind).`;
    } else if (riskLevel === 'high' || riskLevel === 'moderate' || rain >= 5 || wind >= 28) {
      state = 'PREPAREDNESS';
      headline = `PREPAREDNESS ALERT — ${weather.ds_division_name}`;
      reason = `Elevated weather risk (${riskLevel.toUpperCase()}, ${rain} mm/h rain, ${wind} km/h wind). Prepare plots before peak weather.`;
    } else if (previousState !== 'DISASTER' && !hasUnresolvedDamage && weather.deterministic_risk.display_label) {
      headline = `No active hazard warning — ${weather.ds_division_name}`;
      reason = `Rule-based index: ${weather.deterministic_risk.display_label}. This is not an official bulletin.`;
    } else if (previousState === 'DISASTER' || hasUnresolvedDamage) {
      state = 'RECOVERY';
      headline = `RECOVERY GUIDANCE — ${weather.ds_division_name}`;
      reason =
        'Active hazard conditions have subsided or damage reports are awaiting field follow-up. Proceed with safe inspection and recovery.';
    }
  }

  const actionCategories: RiskActionCategory[] = [
    {
      id: 'do_now',
      title: 'Do Now',
      items:
        state === 'DISASTER'
          ? [
              'Move family members, livestock, seed sacks, and farm tools to elevated ground immediately.',
              'Switch off any electric or solar-grid field pumps near rising water.',
              'Call 117 (DMC) if water enters living quarters or cuts off road access.',
            ]
          : state === 'PREPAREDNESS'
          ? [
              'Clear paddy bund spillways and vegetable bed perimeter drainage channels.',
              'Inspect stakes/trellises on Chilli and Tomato beds and tighten ties.',
            ]
          : [
              'Review today’s moisture & growth stage window before field work.',
              'Check water levels in bunds or drip emitters.',
            ],
    },
    {
      id: 'prepare_before',
      title: 'Prepare Before',
      items: [
        'Store fertilizer bags, harvested grain, and sprayers on elevated dry pallets.',
        'Save local Agricultural Instructor & GN Division phone numbers offline.',
        'Pre-dig runoff trenches along highland slopes to guide excess rainwater away from roots.',
      ],
    },
    {
      id: 'during_hazard',
      title: 'During Hazardous Conditions',
      items: [
        'Stay indoors away from flooded canals, fast-flowing culverts, and tall trees during thunder/wind.',
        'Do NOT wade through fast-moving floodwater to check fields.',
        'Monitor official Sri Lanka Met Department and DMC (117) bulletins.',
      ],
    },
    {
      id: 'avoid',
      title: 'Activities to Avoid',
      items: [
        'Avoid applying urea, NPK top-dressing, or foliar sprays before or during heavy rain.',
        'Avoid operating mechanical pump sets or electrical equipment in standing water.',
        'Do not harvest wet grain unless safe heated/covered drying space is secured.',
      ],
    },
    {
      id: 'when_safe',
      title: 'When Officially Safe',
      items: [
        'Enter fields only after water levels recede and local officers/DMC confirm safety.',
        'Inspect bund walls, irrigation pipes, and slope stability for cracks or washouts before machinery entry.',
        'Check electrical pump wiring for moisture before restoring power.',
      ],
    },
    {
      id: 'recovery',
      title: 'Recovery Actions',
      items: [
        'Drain stagnant floodwater gradually to restore root oxygen within 24–48 hours.',
        'Submit a photographic crop damage report in Team Nova for Agricultural Officer relief triage.',
        'Apply post-submergence fungal/root-rot check with AI Plant Doctor before replanting.',
      ],
    },
  ];

  return {
    state,
    headline,
    reason,
    sourceLabel,
    timestampIso: ts,
    weatherUnavailable: weatherMissing,
    affectedPlotsLabel,
    actionCategories,
    emergencyContacts: EMERGENCY_CONTACTS,
  };
}
