/**
 * Maps the UI's API calls onto the real FastAPI backend (VITE_USE_MOCK=0).
 *
 * The screens were written against the in-browser demo service, so this module
 * translates paths, payloads and response shapes. Rules followed throughout:
 *  - ds_id always comes from the backend session, never from a form field
 *    (the one exception is farmer registration, where it is the sign-up input);
 *  - nothing the backend does not provide is invented: it is left empty or
 *    labelled as unavailable;
 *  - features with no backend route stay on the demo service, labelled SIMULATED.
 */
import * as demoAi from '../demo/ai';
import { demoRequest, DemoApiError } from '../demo/api';
import { CROP_CATALOG, getCropById } from '../demo/data/crops';
import { findDSDivision, PILOT_DISTRICTS, PILOT_DS_DIVISIONS } from '../demo/data/geography';
import { normalizeSriLankanMobile } from '../demo/identity';
import {
  AuthUser,
  DailyTask,
  DamageReport,
  FarmPlot,
  HourlyWeather,
  ImpactRecord,
  SmsDispatchLog,
  WeatherData,
} from '../types/app';

export type LiveHttp = <T>(path: string, init?: RequestInit) => Promise<T>;

/** Password of the accounts created by `backend.manage seed-demo` (published demo value). */
export const LIVE_DEMO_PASSWORD = 'NovaDemo#2026';

/** Seeded demo identities behind the "quick access" cards. */
const DEMO_PERSONAS: Record<string, { role: 'farmer' | 'officer'; phone: string; name: string; claim?: string }> = {
  demo_farmer_kalutara: { role: 'farmer', phone: '+94700000001', name: 'Nimal Perera' },
  demo_farmer_anuradhapura: { role: 'farmer', phone: '+94700000010', name: 'Anoma Herath' },
  demo_farmer_nuwara_eliya: { role: 'farmer', phone: '+94700000005', name: 'Samanthi Kumari' },
  demo_officer_kalutara: { role: 'officer', phone: '+94700000101', name: 'Demo Officer (Bulathsinhala)', claim: 'AGRI-KAL-BUL-2026' },
  demo_officer_anuradhapura: { role: 'officer', phone: '+94700000102', name: 'Demo Officer (Kekirawa)', claim: 'AGRI-ANU-KEK-2026' },
};

// ---------------------------------------------------------------- ids

const DS_CODES: Record<string, string> = {
  bulathsinhala: 'KAL-BUL',
  agalawatta: 'KAL-AGA',
  palindanuwara: 'KAL-PAL',
  beruwala: 'KAL-BER',
  nuwaragam_palatha: 'ANU-NUW',
  kekirawa: 'ANU-KEK',
  thambuttegama: 'ANU-THA',
  medawachchiya: 'ANU-MED',
  nuwara_eliya: 'NUE-NUE',
  walapane: 'NUE-WAL',
  hanguranketha: 'NUE-HAN',
  kotmale: 'NUE-KOT',
};

export const toBackendDs = (uiId: string): string => DS_CODES[uiId] ?? uiId;
export const toUiDs = (code: string): string =>
  Object.keys(DS_CODES).find((key) => DS_CODES[key] === code) ?? code;

// ---------------------------------------------------------------- local storage

const USER_KEY = 'nova_live_user';

function readJson<T>(storage: 'local' | 'session', key: string, fallback: T): T {
  try {
    const raw = (storage === 'local' ? localStorage : sessionStorage).getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(storage: 'local' | 'session', key: string, value: unknown): void {
  try {
    (storage === 'local' ? localStorage : sessionStorage).setItem(key, JSON.stringify(value));
  } catch {
    // Storage blocked: the value lasts only for this page.
  }
}

let currentUser: AuthUser | null = readJson<AuthUser | null>('session', USER_KEY, null);

function setCurrentUser(user: AuthUser | null): void {
  currentUser = user;
  if (user) writeJson('session', USER_KEY, user);
  else {
    try {
      sessionStorage.removeItem(USER_KEY);
    } catch {
      // ignore
    }
  }
}

export function clearLiveSession(): void {
  setCurrentUser(null);
  taskCache.clear();
}

function requireUser(): AuthUser {
  if (!currentUser) throw new DemoApiError(401, 'Please sign in again.', 'UNAUTHORIZED');
  return currentUser;
}

const ownerKey = (kind: string) => `nova_live_${kind}:${requireUser().phone}`;

function uiLang(): 'en' | 'si' | 'ta' {
  try {
    const saved = localStorage.getItem('nova_lang');
    if (saved === 'si' || saved === 'ta') return saved;
  } catch {
    // ignore
  }
  return 'en';
}

// ---------------------------------------------------------------- auth

interface BackendSession {
  token: string;
  role: 'farmer' | 'officer';
  ds_id: string;
  account_type: string;
  /** users.name from the database; null or absent when none was saved. */
  name?: string | null;
}

/** A trimmed, non-empty string, or undefined. */
const present = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

type ProfileOverrides = Partial<
  Pick<AuthUser, 'full_name' | 'preferred_language' | 'gn_division_id' | 'avatar' | 'main_crop' | 'assigned_officer' | 'nic_reference' | 'designation'>
>;

function buildUser(session: Omit<BackendSession, 'token'>, phone: string, hints: ProfileOverrides = {}): AuthUser {
  const dsId = toUiDs(session.ds_id);
  const ds = findDSDivision(dsId);
  const saved = readJson<ProfileOverrides>('local', `nova_live_profile:${phone}`, {});
  const officer = session.role === 'officer';
  return {
    id: `live-${session.role}-${phone}`,
    role: session.role,
    // A name edited on this device wins, then the name stored in users.name,
    // then the name just typed at sign-up; the masked number is the last resort.
    full_name:
      present(saved.full_name) ??
      present(session.name) ??
      present(hints.full_name) ??
      (officer ? `Officer · ${ds?.name ?? session.ds_id}` : `Farmer ··${phone.slice(-4)}`),
    reference_id: officer ? `OFF-${session.ds_id}` : `FARM-${session.ds_id}-${phone.slice(-4)}`,
    preferred_language: saved.preferred_language ?? hints.preferred_language ?? uiLang(),
    district_id: ds?.district_id ?? '',
    ds_division_id: dsId,
    gn_division_id: saved.gn_division_id ?? hints.gn_division_id,
    authorized_ds_divisions: [dsId],
    is_demo: session.account_type === 'demo',
    phone,
    avatar: saved.avatar,
    main_crop: saved.main_crop,
    assigned_officer: saved.assigned_officer,
    nic_reference: saved.nic_reference,
    designation: saved.designation,
  };
}

function signedIn(session: BackendSession, phone: string, hints: ProfileOverrides = {}) {
  const user = buildUser(session, phone, hints);
  taskCache.clear();
  setCurrentUser(user);
  return { user, token: session.token };
}

function phoneOrFail(input: unknown): string {
  const phone = normalizeSriLankanMobile(String(input ?? ''));
  if (!phone) {
    throw new DemoApiError(400, 'Enter a Sri Lankan mobile number (for example 070 000 0001).', 'BAD_REQUEST');
  }
  return phone;
}

const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });

// One mobile number holds exactly one role (the backend enforces UNIQUE(phone)).
export const ROLE_MISMATCH_MESSAGE = {
  farmer:
    'This mobile number is registered as an Agricultural Officer account. One mobile number cannot be used for both Farmer and Officer roles. Please sign in from the Officer tab.',
  officer:
    'This mobile number is registered as a Farmer account. One mobile number cannot be used for both Farmer and Officer roles. Please sign in from the Farmer tab.',
} as const;

export const PHONE_EXISTS_MESSAGE =
  'An account already exists for this mobile number. One mobile number can hold only one role (Farmer or Officer). Please sign in with it from the matching role tab, or use a different number.';

function assertExpectedRole(actual: 'farmer' | 'officer', expected: unknown) {
  if ((expected === 'farmer' || expected === 'officer') && actual !== expected) {
    throw new DemoApiError(403, ROLE_MISMATCH_MESSAGE[expected], 'ROLE_MISMATCH');
  }
}

// ---------------------------------------------------------------- weather

interface BackendRisk {
  risk_pct: number | null;
  risk_level: 'green' | 'yellow' | 'red' | null;
  hazard: string | null;
  eta_hours: number | null;
  risk_status: string;
}

interface BackendHour {
  time: string;
  temp_c: number;
  humidity_pct: number;
  rain_mm: number;
  rain_prob_pct: number;
  wind_kmh: number;
}

interface BackendWeather extends BackendRisk {
  ds_id: string;
  source: string;
  current: {
    observed_at: string;
    temp_c: number;
    humidity_pct: number;
    rain_mm: number;
    wind_kmh: number;
    weather_code: number | null;
  };
  hourly_72h: BackendHour[];
  daily?: Array<{ date: string; temp_max_c: number; temp_min_c: number }>;
  history_summary: {
    historical_72h_avg_rain_mm: number | null;
    forecast_72h_rain_mm: number | null;
    anomaly_pct: number | null;
  } | null;
  risk_detail?: { formula_version?: string };
}

interface SprayWindow {
  is_safe_now: boolean;
  next_safe_start: string | null;
  next_safe_end: string | null;
}

function condition(code: number | null): WeatherData['current']['condition'] {
  if (code === null) return 'cloudy';
  if (code >= 95) return 'thunderstorm';
  if (code >= 63) return 'rainy';
  if (code >= 51) return 'light_rain';
  if (code >= 3) return 'cloudy';
  if (code === 2) return 'partly_cloudy';
  return 'sunny';
}

// The backend publishes three bands; the UI's top band ('severe') is its red one.
const BAND = { green: 'low', yellow: 'moderate', red: 'severe' } as const;

const colomboTime = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Colombo',
  }).format(new Date(iso));

function riskFields(risk: BackendRisk, simulated: boolean) {
  const known = risk.risk_pct !== null && risk.risk_level !== null;
  const level = known ? BAND[risk.risk_level!] : ('unknown' as const);
  const hazard = (risk.hazard ?? 'no hazard').replace(/_/g, ' ');
  const eta = risk.eta_hours !== null ? ` · ETA ${risk.eta_hours} h` : '';
  const display_label = known
    ? `${risk.risk_level!.toUpperCase()} ${risk.risk_pct}% · ${hazard}${eta}${simulated ? ' (SIMULATED)' : risk.risk_status === 'stale' ? ' (stale data)' : ''}`
    : 'Not assessed';
  return { level, display_label };
}

function toWeather(
  raw: BackendWeather,
  spray: SprayWindow | null,
  simulation: BackendRisk | null = null
): WeatherData {
  const dsId = toUiDs(raw.ds_id);
  const ds = findDSDivision(dsId);
  const next48 = raw.hourly_72h.slice(0, 48);
  const rain48 = Number(next48.reduce((sum, h) => sum + h.rain_mm, 0).toFixed(1));
  const prob48 = Math.max(0, ...next48.map((h) => h.rain_prob_pct));
  const wind48 = Math.max(0, ...next48.map((h) => h.wind_kmh));
  // Same thresholds as the backend Rain Guard (>= 60 % or >= 15 mm in 48 h).
  const guard = next48.length > 0 && (prob48 >= 60 || rain48 >= 15);

  const hourly: WeatherData['hourly_72h'] = [];
  for (let i = 0; i < raw.hourly_72h.length; i += 3) {
    const chunk = raw.hourly_72h.slice(i, i + 3);
    const first = chunk[0];
    hourly.push({
      time_iso: first.time,
      hour_label: first.time.slice(11, 16),
      temp_c: first.temp_c,
      rain_mm: Number(chunk.reduce((sum, h) => sum + h.rain_mm, 0).toFixed(1)),
      humidity_pct: first.humidity_pct,
      wind_kmh: first.wind_kmh,
    });
  }

  const risk = simulation ?? raw;
  const { level, display_label } = riskFields(risk, Boolean(simulation));
  const history = raw.history_summary;
  const spraying = !spray
    ? 'Spray window unavailable.'
    : spray.is_safe_now
      ? 'Spray window is open now.'
      : spray.next_safe_start && spray.next_safe_end
        ? `Do not spray now. Next safe window: ${colomboTime(spray.next_safe_start)} – ${colomboTime(spray.next_safe_end)}.`
        : 'No safe spray window in the next 48 hours.';

  return {
    ds_division_id: dsId,
    ds_division_name: ds?.name ?? raw.ds_id,
    district_name: ds?.district_name ?? '',
    data_mode: raw.source === 'live' ? 'LIVE' : 'CACHED',
    provider: `Open-Meteo via Team Nova backend (${raw.source.replace(/_/g, ' ')})`,
    last_updated_iso: raw.current.observed_at,
    simulated_flood: Boolean(simulation),
    current: {
      temp_c: raw.current.temp_c,
      feels_like_c: null,
      humidity_pct: raw.current.humidity_pct,
      rain_mm_hr: raw.current.rain_mm,
      wind_kmh: raw.current.wind_kmh,
      wind_direction_deg: null,
      condition: condition(raw.current.weather_code),
      weather_code: raw.current.weather_code ?? 0,
    },
    hourly_72h: hourly,
    historical_3d_comparison: {
      avg_temp_c: null,
      total_rain_mm: history?.historical_72h_avg_rain_mm ?? null,
      avg_humidity_pct: null,
      comparison_note:
        history && history.forecast_72h_rain_mm !== null && history.historical_72h_avg_rain_mm !== null
          ? `Forecast 72 h rain ${history.forecast_72h_rain_mm} mm vs 10-year average ${history.historical_72h_avg_rain_mm} mm.`
          : 'Historical comparison unavailable.',
    },
    deterministic_risk: {
      risk_methodology_available: level !== 'unknown',
      methodology_version: `${raw.risk_detail?.formula_version ?? 'prototype rules'} — rule-based index, not a calibrated probability`,
      flood_risk: level,
      flood_risk_score_pct: risk.risk_pct,
      heavy_rain_risk: level,
      wind_risk: 'unknown',
      fungal_humidity_risk: 'unknown',
      estimated_peak_rain_window: risk.eta_hours !== null ? `In about ${risk.eta_hours} hours` : 'Not assessed',
      display_label,
      official_warning_notice: 'Prototype rule-based index — not an official DMC or Meteorology Department warning.',
      agricultural_guidance: {
        irrigation: guard
          ? `Rain Guard: ${rain48} mm and up to ${prob48}% rain chance in 48 h — skip irrigation.`
          : `Rain Guard inactive (${rain48} mm in 48 h). Irrigate according to crop need.`,
        rain_protection: guard ? 'Clear drains and bund outlets before the rain.' : 'No rain-related action indicated.',
        wind_precautions: `Strongest forecast wind in 48 h: ${wind48} km/h.`,
        fertilizer_timing: guard ? 'Defer fertilizer until the rain passes.' : 'No rain-related hold on fertilizer.',
        spraying_timing: spraying,
      },
    },
  };
}

// ---------------------------------------------------------------- farmer

interface BackendPlot {
  plot_id: number;
  name: string;
  crop_id: string;
  acres: number;
}

type PlotMeta = Partial<Pick<FarmPlot, 'season' | 'planting_date' | 'farmer_reported_stage' | 'irrigation_method' | 'gn_division_id'>>;

function toPlot(plot: BackendPlot): FarmPlot {
  const user = requireUser();
  const meta = readJson<Record<string, PlotMeta>>('local', ownerKey('plots'), {})[plot.plot_id] ?? {};
  const month = new Date().getMonth() + 1;
  return {
    id: String(plot.plot_id),
    farmer_id: user.id,
    farmer_name: user.full_name,
    farmer_ref: user.reference_id,
    plot_name: plot.name,
    district_id: user.district_id,
    ds_division_id: user.ds_division_id,
    gn_division_id: meta.gn_division_id ?? user.gn_division_id ?? '',
    crop_id: plot.crop_id,
    additional_crops: [],
    area_value: plot.acres,
    area_unit: 'acres',
    planting_date: meta.planting_date ?? 'Not recorded',
    farmer_reported_stage: meta.farmer_reported_stage ?? 'Not recorded',
    expected_stage: 'Not calculated',
    ai_observed_note: '',
    verified_measurement_status: 'farmer_reported',
    irrigation_method: meta.irrigation_method ?? 'Not recorded',
    season: meta.season ?? (month >= 4 && month <= 8 ? 'Yala' : 'Maha'),
  };
}

interface BackendImpact {
  completed_task_count: number;
  total_impact: {
    water_saved_l: number;
    fertilizer_saved_kg: number;
    cost_saved_lkr: number;
    energy_saved_kwh: number;
    emissions_avoided_kg_co2e: number;
  };
  recent_completions: Array<{ action: string; acres: number; completed_at: string }>;
}

function toImpact(raw: BackendImpact): ImpactRecord {
  const weekly_history = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(Date.now() - (6 - i) * 86_400_000);
    const iso = day.toISOString().slice(0, 10);
    // Fixed per-acre coefficients (CLAUDE.md Rule 4): 4000 L skipped irrigation, Rs. 4500 deferred fertilizer.
    const done = raw.recent_completions.filter((c) => c.completed_at.startsWith(iso));
    const acresFor = (action: string) => done.filter((c) => c.action === action).reduce((sum, c) => sum + c.acres, 0);
    return {
      day: day.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }),
      water_l: acresFor('skip_irrigation') * 4000,
      lkr: acresFor('defer_fertilizer') * 4500,
    };
  });
  return {
    water_saved_litres: raw.total_impact.water_saved_l,
    fertilizer_saved_kg: raw.total_impact.fertilizer_saved_kg,
    energy_saved_kwh: raw.total_impact.energy_saved_kwh,
    co2e_avoided_kg: raw.total_impact.emissions_avoided_kg_co2e,
    financial_savings_lkr: raw.total_impact.cost_saved_lkr,
    completed_task_count: raw.completed_task_count,
    weekly_history,
  };
}

interface BackendTodos {
  tasks: Array<{ action: string; title: string; reason: string; task_id: number; completed: boolean; completed_at: string | null }>;
  potential_impact_if_completed?: BackendImpact['total_impact'];
}

const taskCache = new Map<string, DailyTask>();

async function loadTasks(http: LiveHttp, plotId: string): Promise<DailyTask[]> {
  const raw = await http<BackendTodos>(`/api/todos/${plotId}?lang=${uiLang()}`);
  const potential = raw.potential_impact_if_completed;
  return raw.tasks.map((task) => {
    const benefit = !potential
      ? 'Model estimate shown after completion'
      : task.action === 'skip_irrigation'
        ? `${potential.water_saved_l} L water and ${potential.energy_saved_kwh} kWh (model estimate)`
        : `${potential.fertilizer_saved_kg} kg fertilizer and Rs. ${potential.cost_saved_lkr} (model estimate)`;
    const mapped: DailyTask = {
      id: String(task.task_id),
      plot_id: plotId,
      farmer_id: requireUser().id,
      category: task.action,
      title: task.title,
      reason: task.reason,
      suggested_time: 'Today',
      priority: 'high',
      expected_benefit: benefit,
      completed: task.completed,
      completed_at: task.completed_at ?? undefined,
    };
    taskCache.set(mapped.id, mapped);
    return mapped;
  });
}

interface BackendReport {
  report_id: number;
  ds_id?: string;
  description: string;
  crop_id: string | null;
  acres_affected: number | null;
  gn_name: string | null;
  status?: string;
  reported_at?: string;
  created_at?: string;
  has_photo: boolean;
  assessment_status: string | null;
  urgency?: string | null;
  triage_priority?: string | null;
  reason?: string | null;
  triage_reason?: string | null;
  priority_score: number | null;
  farmer_name?: string | null;
}

export interface ClaimSlip {
  report_id: number;
  farmer_name: string | null;
  ds_id: string;
  ds_name_en: string;
  gn_name: string | null;
  crop_id: string | null;
  acres_affected: number | null;
  triage_priority: string | null;
  assessment_status: string | null;
  reported_at: string;
  slip_status: string;
}

type ReportMeta = Partial<Pick<DamageReport, 'plot_id' | 'plot_name' | 'category' | 'reported_severity' | 'is_sos'>>;

export const reportReference = (id: number) => `DR-${String(id).padStart(5, '0')}`;

function toReport(raw: BackendReport, dsId: string, meta: ReportMeta = {}): DamageReport {
  const urgency = (raw.urgency ?? raw.triage_priority ?? '').toLowerCase();
  const priority = urgency === 'high' || urgency === 'medium' || urgency === 'low' ? urgency : 'pending_review';
  const reason = raw.reason ?? raw.triage_reason ?? raw.assessment_status ?? 'Awaiting assessment';
  const area = raw.acres_affected !== null ? `${raw.acres_affected} acres affected` : 'Area not stated';
  return {
    id: String(raw.report_id),
    reference_number: reportReference(raw.report_id),
    farmer_id: '',
    farmer_name: raw.farmer_name ?? 'Registered farmer',
    farmer_ref: raw.gn_name ?? dsId,
    plot_id: meta.plot_id ?? '',
    plot_name: meta.plot_name ?? area,
    crop_id: raw.crop_id ?? 'unspecified',
    district_id: findDSDivision(dsId)?.district_id ?? '',
    ds_division_id: dsId,
    gn_division_id: raw.gn_name ?? '',
    category: meta.category ?? 'crop_damage',
    description: raw.description,
    reported_severity: meta.reported_severity ?? 'not_reported',
    ai_triage_priority: priority,
    ai_triage_reason: reason,
    triage_priority: priority,
    triage_reason: reason,
    priority_score: raw.priority_score ?? undefined,
    officer_status: 'pending_review',
    has_photo: raw.has_photo,
    is_sos: meta.is_sos ?? false,
    created_at: raw.reported_at ?? raw.created_at ?? new Date().toISOString(),
  };
}

/** The backend has no "my reports" list, so remember ids on this device and re-read each one. */
async function loadFarmerReports(http: LiveHttp): Promise<DamageReport[]> {
  const key = ownerKey('reports');
  const known = readJson<Record<string, ReportMeta>>('local', key, {});
  const ids = Object.keys(known).sort((a, b) => Number(b) - Number(a)).slice(0, 5);
  const results = await Promise.all(
    ids.map(async (id) => {
      try {
        const raw = await http<BackendReport>(`/api/damage-report/${id}`);
        return toReport(raw, requireUser().ds_division_id, known[id]);
      } catch (err) {
        // The database was reset or the id belongs to someone else: forget it.
        if (err instanceof DemoApiError && (err.status === 403 || err.status === 404)) {
          delete known[id];
          writeJson('local', key, known);
        }
        return null;
      }
    })
  );
  return results.filter((r): r is DamageReport => r !== null);
}

/** Native one-hour series for the public district weather widget (no spray window or risk fields). */
function toHourlyWeather(raw: BackendWeather): HourlyWeather {
  return {
    ds_division_id: toUiDs(raw.ds_id),
    source: raw.source,
    observed_at: raw.current.observed_at,
    current: {
      temp_c: raw.current.temp_c,
      humidity_pct: raw.current.humidity_pct,
      rain_mm: raw.current.rain_mm,
      wind_kmh: raw.current.wind_kmh,
      condition: condition(raw.current.weather_code),
    },
    hourly: raw.hourly_72h.map(({ time, temp_c, humidity_pct, rain_mm, rain_prob_pct, wind_kmh }) => ({
      time,
      temp_c,
      humidity_pct,
      rain_mm,
      rain_prob_pct,
      wind_kmh,
    })),
    daily: (raw.daily ?? []).map(({ date, temp_max_c, temp_min_c }) => ({ date, temp_max_c, temp_min_c })),
  };
}

async function loadWeather(http: LiveHttp, backendDs: string) {
  const [weather, spray] = await Promise.all([
    http<BackendWeather>(`/api/weather/${backendDs}`),
    http<{ spray_window_48h: SprayWindow }>(`/api/weather/${backendDs}/spray-window`).catch(() => null),
  ]);
  return { raw: weather, spray: spray?.spray_window_48h ?? null };
}

async function farmerDashboard(http: LiveHttp, requestedPlot: string | null) {
  const user = requireUser();
  const [plotRes, impactRes, weather] = await Promise.all([
    http<{ plots: BackendPlot[] }>('/api/plots'),
    http<BackendImpact>('/api/impact/me'),
    loadWeather(http, toBackendDs(user.ds_division_id)),
  ]);
  const plots = plotRes.plots.map(toPlot);
  const active = plots.find((p) => p.id === requestedPlot) ?? plots[0] ?? null;
  const [tasks, reports] = await Promise.all([
    active ? loadTasks(http, active.id) : Promise.resolve([]),
    loadFarmerReports(http),
  ]);
  return {
    user,
    plots,
    active_plot: active,
    tasks,
    all_tasks: tasks,
    impact: toImpact(impactRes),
    damage_reports: reports,
    weather: toWeather(weather.raw, weather.spray),
    simulated_flood: false,
  };
}

// ---------------------------------------------------------------- AI features

function imageForm(base64: unknown, mime: unknown, field: string, fields: Record<string, string>): FormData {
  const type = String(mime || 'image/jpeg');
  const bytes = Uint8Array.from(atob(String(base64 ?? '')), (c) => c.charCodeAt(0));
  const form = new FormData();
  form.append(field, new Blob([bytes], { type }), `upload.${type.split('/')[1] || 'jpg'}`);
  Object.entries(fields).forEach(([key, value]) => form.append(key, value));
  return form;
}

const sourceMode = (isFallback: boolean, aiMode?: string) =>
  isFallback ? 'NO_AI_RESULT' : aiMode === 'cache' ? 'CACHED_AI' : 'LIVE_AI';

const cropLabel = (id: string) => getCropById(id)?.name ?? id.replace(/_/g, ' ');

interface BackendDiagnosis {
  disease_id?: string;
  name: string;
  confidence: number;
  diagnosis_status: string;
  spray_now: boolean;
  rain_warning: string | null;
  treatment_steps: string[];
  advisory: string;
  is_fallback: boolean;
  ai_mode: string;
}

async function plantDoctor(http: LiveHttp, body: Record<string, unknown>) {
  const named = String(body.crop_name ?? '');
  const crop = CROP_CATALOG.find((c) => c.name === named || c.id === named)?.id ?? named;
  const raw = await http<BackendDiagnosis>('/api/plant-doctor', {
    method: 'POST',
    body: imageForm(body.image_base64, body.mime_type, 'image', { crop, lang: String(body.language ?? uiLang()) }),
  });
  return {
    source_mode: sourceMode(raw.is_fallback, raw.ai_mode),
    model: 'Team Nova Plant Doctor',
    // Structured id so the view can show the matching disease profile (no extra AI call).
    disease_id: raw.disease_id ?? null,
    possible_condition: raw.name,
    visible_symptoms: [],
    alternative_possibilities: [],
    uncertainty_note: raw.is_fallback
      ? raw.advisory
      : `${raw.advisory} (${raw.diagnosis_status}, AI confidence ${Math.round(raw.confidence * 100)}%)`,
    recommended_next_steps: raw.treatment_steps,
    rain_treatment_note:
      raw.rain_warning ?? (raw.spray_now ? 'Rain Guard: no rain hold on spraying.' : 'Do not spray until advised.'),
    specialist_referral: 'Confirm with your Agriculture Instructor (Department of Agriculture helpline 1920).',
  };
}

export interface BackendCropPlan {
  soil_type: string;
  top_crops: Array<{ crop_id: string; suitability_pct: number; est_cost_rs: number | null; within_budget: boolean | null; reason: string }>;
  cost_plan: Record<string, number> | null;
  cost_plan_crop_id: string | null;
  cost_source?: { note?: string };
  is_fallback: boolean;
  ai_mode: string;
  acres: number;
}

type UiLang = 'en' | 'si' | 'ta';

// Soil type labels match ai/nova_ai/agents/crop_explorer_agent.py (_SOILS) so both screens use one wording.
const SOIL_LABELS: Record<string, Record<UiLang, string>> = {
  alluvial: { en: 'alluvial soil', si: 'ඇලුවියල් පස', ta: 'வண்டல் மண்' },
  reddish_brown_earth: { en: 'reddish brown earth', si: 'රතු දුඹුරු පස', ta: 'செம்பழுப்பு மண்' },
  red_yellow_podzolic: { en: 'red-yellow podzolic soil', si: 'රතු කහ පොඩ්සොලික් පස', ta: 'செம்மஞ்சள் பொட்சோலிக் மண்' },
  low_humic_gley: { en: 'low humic gley soil', si: 'අඩු හියුමික් ග්ලේ පස', ta: 'குறை மட்கு கிளே மண்' },
  sandy_loam: { en: 'sandy loam', si: 'වැලි ලෝම පස', ta: 'மணல் இருமண்' },
  deep_sandy_loam: { en: 'deep sandy loam', si: 'ගැඹුරු වැලි ලෝම පස', ta: 'ஆழமான மணல் இருமண்' },
  non_calcic_brown: { en: 'non-calcic brown soil', si: 'කැල්සියම් රහිත දුඹුරු පස', ta: 'சுண்ணாம்பற்ற பழுப்பு மண்' },
  well_drained_loam: { en: 'well-drained loam', si: 'ජලය හොඳින් බැසයන ලෝම පස', ta: 'நல்ல வடிகால் உள்ள இருமண்' },
  clay: { en: 'clay soil', si: 'මැටි පස', ta: 'களிமண்' },
  clay_loam: { en: 'clay loam', si: 'මැටි ලෝම පස', ta: 'களி இருமண்' },
  loamy: { en: 'loamy soil', si: 'ලෝම පස', ta: 'இருமண்' },
  loam: { en: 'loam', si: 'ලෝම පස', ta: 'இருமண்' },
  sandy: { en: 'sandy soil', si: 'වැලි පස', ta: 'மணல் மண்' },
  regosol: { en: 'regosol (coastal sand)', si: 'රෙගොසෝල් (වෙරළබඩ වැලි) පස', ta: 'ரெகோசோல் (கரையோர மணல்) மண்' },
  red_earth: { en: 'red earth', si: 'රතු පස', ta: 'செம்மண்' },
  unknown: { en: 'not identified', si: 'හඳුනාගත නොහැක', ta: 'அடையாளம் காணப்படவில்லை' },
};

// data/crops.json meta.cost_note, as the backend returns it in cost_source.note.
const COST_NOTE_EN =
  'cost_per_acre_rs values are team assumptions (one season, LKR per acre). They have not yet been checked line by line against the published DOA SEPC Cost of Cultivation tables.';

const SOIL_TEXT: Record<
  UiLang,
  {
    soil_line: string;
    within: string;
    over: string;
    rs: string;
    cost: Record<string, string>;
    cost_note: string;
    default_note: string;
    soil_test: string;
  }
> = {
  en: {
    soil_line: 'Soil type (AI visual estimate, not a lab test)',
    within: 'within budget',
    over: 'over budget',
    rs: 'Rs.',
    cost: { seed: 'seed', fertilizer: 'fertilizer', labor: 'labor', labour: 'labor', other: 'other', total: 'total' },
    cost_note: COST_NOTE_EN,
    default_note: 'Costs are estimates for planning only.',
    soil_test: 'Confirm with a Department of Agriculture soil test before investing.',
  },
  si: {
    soil_line: 'පස් වර්ගය (AI දෘශ්‍ය ඇස්තමේන්තුවකි; රසායනාගාර පරීක්ෂාවක් නොවේ)',
    within: 'අයවැය තුළ',
    over: 'අයවැය ඉක්මවයි',
    rs: 'රු.',
    cost: { seed: 'බීජ', fertilizer: 'පොහොර', labor: 'ශ්‍රමය', labour: 'ශ්‍රමය', other: 'වෙනත්', total: 'මුළු එකතුව' },
    cost_note:
      'අක්කරයකට වියදම් (cost_per_acre_rs) යනු කණ්ඩායමේ උපකල්පන වේ (එක් කන්නයකට, අක්කරයකට රුපියල්). කෘෂිකර්ම දෙපාර්තමේන්තුවේ (DOA SEPC) ප්‍රකාශිත වගා වියදම් වගු සමඟ ඒවා තවම පේළියෙන් පේළිය පරීක්ෂා කර නැත.',
    default_note: 'වියදම් සැලසුම් කිරීම සඳහා වූ ඇස්තමේන්තු පමණි.',
    soil_test: 'ආයෝජනය කිරීමට පෙර කෘෂිකර්ම දෙපාර්තමේන්තුවේ පස් පරීක්ෂාවකින් තහවුරු කරගන්න.',
  },
  ta: {
    soil_line: 'மண் வகை (AI பார்வை மதிப்பீடு; ஆய்வகச் சோதனை அல்ல)',
    within: 'வரவுசெலவுக்குள்',
    over: 'வரவுசெலவை மீறுகிறது',
    rs: 'ரூ.',
    cost: { seed: 'விதை', fertilizer: 'உரம்', labor: 'உழைப்பு', labour: 'உழைப்பு', other: 'பிற', total: 'மொத்தம்' },
    cost_note:
      'ஏக்கருக்கான செலவுகள் (cost_per_acre_rs) குழுவின் அனுமானங்கள் (ஒரு பருவம், ஏக்கருக்கு ரூபாய்). விவசாயத் திணைக்களத்தின் (DOA SEPC) வெளியிடப்பட்ட பயிர்ச்செய்கைச் செலவு அட்டவணைகளுடன் இவை இன்னும் வரிவரியாகச் சரிபார்க்கப்படவில்லை.',
    default_note: 'செலவுகள் திட்டமிடலுக்கான மதிப்பீடுகள் மட்டுமே.',
    soil_test: 'முதலீடு செய்வதற்கு முன் விவசாயத் திணைக்கள மண் சோதனை மூலம் உறுதிப்படுத்துங்கள்.',
  },
};

const toUiLang = (value: unknown): UiLang => (value === 'si' || value === 'ta' ? value : 'en');

function soilLabel(soilType: string, lang: UiLang): string {
  return SOIL_LABELS[soilType]?.[lang] ?? soilType.replace(/_/g, ' ');
}

function localCropName(id: string, lang: UiLang): string {
  const crop = getCropById(id);
  if (!crop) return id.replace(/_/g, ' ');
  if (lang === 'si') return crop.sinhala_name;
  if (lang === 'ta') return crop.tamil_name;
  return crop.name;
}

/** The backend note is data/crops.json meta.cost_note (English); show it in the farmer's language. */
function localCostNote(note: string | null | undefined, lang: UiLang): string {
  const text = SOIL_TEXT[lang];
  if (!note) return text.default_note;
  return note.trim() === COST_NOTE_EN ? text.cost_note : note;
}

async function soilVision(http: LiveHttp, body: Record<string, unknown>) {
  const lang = toUiLang(body.language ?? uiLang());
  const raw = await http<BackendCropPlan>('/api/crop-plan', {
    method: 'POST',
    body: imageForm(body.image_base64, body.mime_type, 'image', {
      budget_rs: String(body.budget_rs ?? ''),
      acres: String(body.land_area_acres ?? 1),
      lang,
    }),
  });
  return cropPlanView(raw, lang);
}

/** Localised Soil Vision result. Numbers come from the backend unchanged; only the wording is translated. */
export function cropPlanView(raw: BackendCropPlan, lang: UiLang) {
  const text = SOIL_TEXT[lang];
  const rs = (value: number) => `${text.rs} ${value.toLocaleString()}`;
  return {
    source_mode: sourceMode(raw.is_fallback, raw.ai_mode),
    model: 'Team Nova Crop Plan',
    visible_characteristics: [`${text.soil_line}: ${soilLabel(raw.soil_type, lang)}`],
    suitable_crop_suggestions: raw.top_crops.map(
      (c) =>
        `${localCropName(c.crop_id, lang)} ${c.suitability_pct}%${
          c.est_cost_rs !== null ? ` · ${rs(c.est_cost_rs)} (${c.within_budget ? text.within : text.over})` : ''
        } — ${c.reason}`
    ),
    preparation_guidance: raw.cost_plan
      ? Object.entries(raw.cost_plan).map(([item, value]) => {
          const key = item.replace(/_rs$/, '');
          return `${localCropName(raw.cost_plan_crop_id ?? '', lang)} · ${text.cost[key] ?? key.replace(/_/g, ' ')}: ${rs(value)}`;
        })
      : [],
    important_uncertainties: localCostNote(raw.cost_source?.note, lang),
    soil_testing_recommendation: text.soil_test,
  };
}

interface BackendExplorer {
  guide: string;
  sources: string[];
  is_fallback: boolean;
  verification_basis: string;
  advisory: string;
  ai_mode: string;
}

async function cropExplorer(http: LiveHttp, body: Record<string, unknown>) {
  const raw = await http<BackendExplorer>('/api/crop-explorer', post({ crop_name: body.crop_name, lang: body.lang }));
  const links = raw.sources.filter((s) => /^https?:\/\//.test(s));
  return {
    source_mode: raw.verification_basis === 'team_dataset' ? 'TEAM_DATASET' : sourceMode(raw.is_fallback, raw.ai_mode),
    model: raw.verification_basis.replace(/_/g, ' '),
    summary: [raw.guide, raw.advisory].filter(Boolean).join('\n\n'),
    citations: links.map((uri, i) => ({ title: `Source ${i + 1}`, uri })),
    source_notes: raw.sources.filter((s) => !/^https?:\/\//.test(s)),
  };
}

// ---------------------------------------------------------------- officer

interface BackendDashboard extends BackendRisk {
  ds_id: string;
  registered_farmers: number;
  relief_queue: BackendReport[];
  completed_tasks: Array<{ user_id: number; completed_at: string }>;
  sms_history: Array<{
    dispatch_id: number;
    message: string;
    lang: string;
    recipient_count: number;
    status: string;
    dry_run: boolean | number;
    sent_at: string;
  }>;
  impact_totals: { water_l: number; money_rs: number; co2e_kg: number };
  ds_markers: Array<BackendRisk & { ds_id: string; simulated_risk?: BackendRisk | null }>;
  simulation: unknown;
  // Added later; an older server omits them and the officer screens keep their placeholders.
  farmers?: BackendOfficerFarmer[];
  plots?: BackendOfficerPlot[];
}

interface BackendOfficerFarmer {
  id: number;
  name: string | null;
  phone_masked: string;
  ds_id: string;
  registered_at: string;
  crops: string[];
  plot_count: number;
  acres: number;
}

interface BackendOfficerPlot {
  id: number;
  user_id: number;
  name: string;
  crop_id: string;
  acres: number;
  season: string | null;
  growth_stage: string | null;
  irrigation_method: string | null;
  gn_division_id: string | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Farmer, plot and crop totals for the officer's own division, from the scoped dashboard lists. */
function officerRecords(dash: BackendDashboard, dsId: string) {
  if (!Array.isArray(dash.farmers) || !Array.isArray(dash.plots)) return null;
  const weekAgo = Date.now() - 7 * 86_400_000;
  const ds = findDSDivision(dsId);
  const displayName = (f: BackendOfficerFarmer) => f.name?.trim() || `Farmer ${f.phone_masked}`;
  const farmerById = new Map(dash.farmers.map((f) => [f.id, f]));
  const month = new Date().getMonth() + 1;

  const farmers = dash.farmers.map((f) => {
    const done = dash.completed_tasks.filter((t) => t.user_id === f.id);
    return {
      farmer_id: String(f.id),
      farmer_name: displayName(f),
      farmer_ref: f.phone_masked,
      gn_division_id: 'Not recorded',
      plots_count: f.plot_count,
      total_acres: round2(f.acres),
      crops: f.crops,
      active_7d: done.some((t) => Date.parse(t.completed_at) >= weekAgo),
      tasks_completed: done.length,
      pending_issues: 0,
    };
  });

  const plots: FarmPlot[] = dash.plots.map((p) => {
    const owner = farmerById.get(p.user_id);
    return {
      id: String(p.id),
      farmer_id: String(p.user_id),
      farmer_name: owner ? displayName(owner) : 'Registered farmer',
      farmer_ref: owner?.phone_masked ?? '',
      plot_name: p.name,
      district_id: ds?.district_id ?? '',
      ds_division_id: dsId,
      gn_division_id: p.gn_division_id ?? '',
      crop_id: p.crop_id,
      additional_crops: [],
      area_value: p.acres,
      area_unit: 'acres',
      planting_date: 'Not recorded',
      farmer_reported_stage: p.growth_stage ?? 'Not recorded',
      expected_stage: 'Not calculated',
      ai_observed_note: '',
      verified_measurement_status: 'farmer_reported',
      irrigation_method: p.irrigation_method ?? 'Not recorded',
      season: p.season === 'Yala' || p.season === 'Maha' ? p.season : month >= 4 && month <= 8 ? 'Yala' : 'Maha',
    };
  });

  const crops = new Map<string, { crop_id: string; acres: number; plots: number }>();
  for (const p of dash.plots) {
    const row = crops.get(p.crop_id) ?? { crop_id: p.crop_id, acres: 0, plots: 0 };
    row.acres = round2(row.acres + p.acres);
    row.plots += 1;
    crops.set(p.crop_id, row);
  }

  return {
    farmers,
    plots,
    crop_breakdown: [...crops.values()].sort((a, b) => b.acres - a.acres),
    registered_plots: plots.length,
    total_cultivated_acres: round2(dash.plots.reduce((sum, p) => sum + p.acres, 0)),
  };
}

function toSmsLog(row: BackendDashboard['sms_history'][number], dsId: string): SmsDispatchLog {
  return {
    id: String(row.dispatch_id),
    ds_division_id: dsId,
    gn_division_id: 'all',
    category: 'ds_alert',
    recipient_count: row.recipient_count,
    // One message per dispatch; the history card prints message_en.
    message_en: row.message,
    message_si: row.lang === 'si' ? row.message : '',
    message_ta: row.lang === 'ta' ? row.message : '',
    mode: row.dry_run ? 'DRY_RUN_SIMULATION' : 'LIVE_TWILIO',
    status: row.status,
    created_at: row.sent_at,
    demo_replies: [],
  };
}

function officerKpis(dash: BackendDashboard) {
  const weekAgo = Date.now() - 7 * 86_400_000;
  return {
    registered_farmers: dash.registered_farmers,
    active_farmers_7d: new Set(
      dash.completed_tasks.filter((t) => Date.parse(t.completed_at) >= weekAgo).map((t) => t.user_id)
    ).size,
    // Filled from the scoped plot list in officerOverview(); 0 against an older server.
    registered_plots: 0,
    total_cultivated_acres: 0,
    sos_requests: 0,
    pending_damage_reports: dash.relief_queue.length,
    estimated_water_saved_litres: dash.impact_totals.water_l,
    estimated_lkr_saved: dash.impact_totals.money_rs,
    estimated_co2e_kg: dash.impact_totals.co2e_kg,
  };
}

async function officerOverview(http: LiveHttp, requestedDs: string | null) {
  const user = requireUser();
  if (requestedDs && requestedDs !== user.ds_division_id) {
    // A real server-side jurisdiction check: this endpoint answers 403 for any other DS.
    await http(`/api/rescue-plan/${toBackendDs(requestedDs)}`);
  }
  const dash = await http<BackendDashboard>('/api/officer/dashboard');
  const dsId = toUiDs(dash.ds_id);
  const weather = await loadWeather(http, dash.ds_id);
  const marker = dash.ds_markers.find((m) => m.ds_id === dash.ds_id);
  const records = officerRecords(dash, dsId);
  const kpis = officerKpis(dash);
  if (records) {
    kpis.registered_plots = records.registered_plots;
    kpis.total_cultivated_acres = records.total_cultivated_acres;
  }
  return {
    sms_recipients: [],
    ds: findDSDivision(dsId)!,
    farmers: records?.farmers ?? [],
    plots: records?.plots ?? [],
    // False only against an older server that does not send farmer and plot lists.
    plot_records_shared: Boolean(records),
    reports: dash.relief_queue.map((r) => toReport(r, dsId)),
    sms_logs: dash.sms_history.map((row) => toSmsLog(row, dsId)),
    crop_breakdown: records?.crop_breakdown ?? [],
    kpis,
    weather: toWeather(weather.raw, weather.spray, marker?.simulated_risk ?? null),
    simulated_flood: Boolean(dash.simulation),
    pilot_geography: { districts: PILOT_DISTRICTS, ds_divisions: PILOT_DS_DIVISIONS },
  };
}

interface BackendSupply {
  entries: Array<{
    crop_id: string;
    cultivated_acres: number;
    supply_kg: number;
    demand_kg: number;
    balance_kg: number;
    status: string;
    in_jurisdiction: boolean;
  }>;
  salvage: { transfers: Array<{ crop_id: string; from_ds_id: string; to_ds_id: string; qty_kg: number }> };
}

async function supplyDemand(http: LiveHttp) {
  const raw = await http<BackendSupply>('/api/officer/supply-demand');
  const own = toBackendDs(requireUser().ds_division_id);
  const dsName = (code: string) => findDSDivision(toUiDs(code))?.name ?? code;
  return {
    rows: raw.entries
      .filter((e) => e.in_jurisdiction)
      .map((e) => {
        const moves = raw.salvage.transfers.filter(
          (t) => t.crop_id === e.crop_id && (t.from_ds_id === own || t.to_ds_id === own)
        );
        return {
          crop_id: e.crop_id,
          crop_name: cropLabel(e.crop_id),
          pilot_acres: e.cultivated_acres,
          estimated_harvest_kg: e.supply_kg,
          demo_regional_demand_kg: e.demand_kg,
          balance_kg: e.balance_kg,
          status: e.status,
          salvage_guidance: moves.length
            ? moves.map((t) => `Suggested transfer: ${t.qty_kg} kg ${dsName(t.from_ds_id)} → ${dsName(t.to_ds_id)}`).join('; ')
            : 'No transfer suggested for this crop.',
        };
      }),
  };
}

interface BackendDispatch {
  dispatch_id: number;
  message: string;
  lang: string;
  recipient_count: number;
  sent_count: number;
  failed_count: number;
  status: string;
  dry_run: boolean;
  sent_at: string;
}

async function sendSms(http: LiveHttp, body: Record<string, unknown>) {
  if (!body.dry_run_confirmed) throw new DemoApiError(400, 'Confirm the review checkbox first.', 'BAD_REQUEST');
  const lang = body.send_lang === 'si' || body.send_lang === 'ta' ? body.send_lang : 'en';
  const raw = await http<BackendDispatch>('/api/alerts/send', post({ message: body[`message_${lang}`], lang }));
  const dsId = requireUser().ds_division_id;
  return {
    sms_log: toSmsLog({ ...raw, message: String(body[`message_${lang}`] ?? '') }, dsId),
    sent_count: raw.sent_count,
    failed_count: raw.failed_count,
  };
}

// ---------------------------------------------------------------- router

const NOT_AVAILABLE = (what: string) =>
  new DemoApiError(501, `${what} is not available on the live server yet.`, 'NOT_AVAILABLE');

export async function liveRoute(
  http: LiveHttp,
  path: string,
  method: string,
  body: Record<string, unknown>
): Promise<unknown> {
  const url = new URL(path, 'http://live.local');
  const route = `${method} ${url.pathname}`;
  let match: RegExpExecArray | null;

  switch (route) {
    // --- static pilot reference data (no backend route)
    case 'GET /api/geography':
      return { districts: PILOT_DISTRICTS, ds_divisions: PILOT_DS_DIVISIONS };
    case 'GET /api/crops':
      return { crops: CROP_CATALOG.filter((c) => c.is_core_pilot) };

    // --- auth
    case 'POST /api/auth/login': {
      const phone = phoneOrFail(body.identifier);
      const session = await http<BackendSession>('/api/auth/login', post({ phone, password: body.password }));
      // Checked before the session is stored, so a wrong-tab sign-in never opens the other portal.
      assertExpectedRole(session.role, body.expected_role);
      return signedIn(session, phone);
    }
    case 'POST /api/auth/demo-login': {
      const persona = DEMO_PERSONAS[String(body.persona_id)];
      if (!persona) throw new DemoApiError(400, 'Unknown demo persona.', 'BAD_REQUEST');
      const credentials = { phone: persona.phone, password: LIVE_DEMO_PASSWORD };
      let session: BackendSession;
      try {
        session = await http<BackendSession>('/api/auth/login', post(credentials));
      } catch (err) {
        // A demo officer does not exist until its division has been claimed once.
        if (!persona.claim || !(err instanceof DemoApiError) || err.status !== 401) throw err;
        session = await http<BackendSession>('/api/auth/officer-claim', post({ ...credentials, claim_code: persona.claim }));
      }
      return signedIn(session, persona.phone, { full_name: persona.name });
    }
    case 'POST /api/auth/register-farmer': {
      const phone = phoneOrFail(body.phone);
      try {
        const session = await http<BackendSession>(
          '/api/auth/farmer-register',
          // The sign-up checkbox covers data processing, not SMS, so no SMS consent is claimed.
          post({
            phone,
            password: body.password,
            ds_id: toBackendDs(String(body.ds_division_id)),
            name: body.full_name,
            sms_consent: false,
          })
        );
        const hints = {
          full_name: String(body.full_name),
          preferred_language: body.preferred_language as AuthUser['preferred_language'],
          gn_division_id: String(body.gn_division_id ?? ''),
        };
        writeJson('local', `nova_live_profile:${phone}`, hints);
        return signedIn(session, phone, hints);
      } catch (err) {
        if (err instanceof DemoApiError && err.status === 409) {
          throw new DemoApiError(409, PHONE_EXISTS_MESSAGE, 'PHONE_EXISTS');
        }
        throw err;
      }
    }
    case 'POST /api/auth/register-officer': {
      if (!String(body.phone ?? '').trim()) {
        throw new DemoApiError(400, 'A mobile number is required: officers sign in with it.', 'BAD_REQUEST');
      }
      const phone = phoneOrFail(body.phone);
      try {
        const session = await http<BackendSession>(
          '/api/auth/officer-claim',
          post({ phone, password: body.password, claim_code: String(body.authorization_code ?? '').trim().toUpperCase() })
        );
        const hints = { full_name: String(body.full_name) };
        writeJson('local', `nova_live_profile:${phone}`, hints);
        return signedIn(session, phone, hints);
      } catch (err) {
        if (err instanceof DemoApiError && err.status === 409) {
          throw new DemoApiError(409, PHONE_EXISTS_MESSAGE, 'PHONE_EXISTS');
        }
        throw err;
      }
    }
    case 'GET /api/auth/me': {
      const user = requireUser();
      let me: Omit<BackendSession, 'token'>;
      try {
        me = await http<Omit<BackendSession, 'token'>>('/api/auth/me');
      } catch (err) {
        // An older backend without /me: prove the token with a cheap authorised read instead.
        if (!(err instanceof DemoApiError) || (err.status !== 404 && err.status !== 405)) throw err;
        await http(user.role === 'officer' ? '/api/officer/supply-demand' : '/api/impact/me');
        return { user };
      }
      // Adopt users.name unless a name was edited on this device.
      const savedName = present(readJson<ProfileOverrides>('local', `nova_live_profile:${user.phone}`, {}).full_name);
      const serverName = present(me.name);
      if (!savedName && serverName && serverName !== user.full_name) {
        const refreshed = { ...user, full_name: serverName };
        setCurrentUser(refreshed);
        return { user: refreshed };
      }
      return { user };
    }
    case 'POST /api/auth/logout':
      clearLiveSession(); // JWTs are stateless: discarding the token is the logout.
      return { signed_out: true };
    case 'PATCH /api/profile': {
      const user = requireUser();
      const editable: ProfileOverrides = {};
      (['full_name', 'preferred_language', 'gn_division_id', 'avatar', 'main_crop', 'assigned_officer', 'nic_reference', 'designation'] as const)
        .forEach((key) => {
          if (typeof body[key] === 'string') (editable as Record<string, unknown>)[key] = body[key];
        });
      writeJson('local', `nova_live_profile:${user.phone}`, {
        ...readJson('local', `nova_live_profile:${user.phone}`, {}),
        ...editable,
      });
      setCurrentUser({ ...user, ...editable });
      return { user: currentUser };
    }

    // --- weather
    case 'GET /api/weather': {
      const weather = await loadWeather(http, toBackendDs(url.searchParams.get('ds_division') ?? 'bulathsinhala'));
      return toWeather(weather.raw, weather.spray);
    }
    case 'GET /api/weather/hourly': {
      const dsId = toBackendDs(url.searchParams.get('ds_division') ?? 'bulathsinhala');
      return toHourlyWeather(await http<BackendWeather>(`/api/weather/${dsId}`));
    }

    // --- farmer
    case 'GET /api/farmer/dashboard':
      return farmerDashboard(http, url.searchParams.get('plot_id'));
    case 'POST /api/farmer/plots': {
      const value = Number(body.area_value);
      const acres = body.area_unit === 'hectares' ? Number((value * 2.47105).toFixed(2)) : value;
      const created = await http<BackendPlot>('/api/plots', post({ name: body.plot_name, crop_id: body.crop_id, acres }));
      const key = ownerKey('plots');
      writeJson('local', key, {
        ...readJson('local', key, {}),
        [created.plot_id]: {
          season: body.season,
          planting_date: body.planting_date,
          farmer_reported_stage: body.growth_stage,
          irrigation_method: body.irrigation_method,
          gn_division_id: body.gn_division_id,
        },
      });
      return { plot: toPlot(created) };
    }
    case 'POST /api/farmer/damage-reports': {
      const user = requireUser();
      const { plots } = await http<{ plots: BackendPlot[] }>('/api/plots');
      const plot = plots.find((p) => String(p.plot_id) === String(body.plot_id));
      const gn = findDSDivision(user.ds_division_id)?.gn_divisions.find((g) => g.id === user.gn_division_id);
      // The description is sent untouched: it is what the server triages.
      const payload = {
        description: String(body.description ?? ''),
        ...(plot ? { crop_id: plot.crop_id } : {}),
        ...(Number(body.acres_affected) > 0 ? { acres_affected: Number(body.acres_affected) } : {}),
        ...(gn ? { gn_name: gn.name } : {}),
      };
      const created = await http<BackendReport>(
        '/api/damage-report',
        body.photo_base64
          ? {
              method: 'POST',
              body: imageForm(
                body.photo_base64,
                body.photo_mime,
                'photo',
                Object.fromEntries(Object.entries(payload).map(([k, v]) => [k, String(v)]))
              ),
            }
          : post(payload)
      );
      const meta: ReportMeta = {
        plot_id: String(body.plot_id),
        plot_name: plot?.name,
        category: String(body.category),
        reported_severity: String(body.reported_severity),
        is_sos: Boolean(body.is_sos),
      };
      const key = ownerKey('reports');
      writeJson('local', key, { ...readJson('local', key, {}), [created.report_id]: meta });
      return { report: toReport(created, user.ds_division_id, meta) };
    }

    // --- AI features
    case 'POST /api/ai/plant-doctor':
      return plantDoctor(http, body);
    case 'POST /api/ai/soil-vision':
      return soilVision(http, body);
    case 'POST /api/crop-explorer':
      // The backend guide is farmer-only; visitors and officers get the labelled demo guide.
      return currentUser?.role === 'farmer' ? cropExplorer(http, body) : demoRequest(path, method, body, null);

    // Floating assistant: live Gemini with a backend fallback reply (public, no JWT needed).
    case 'POST /api/ai/chat':
      return http('/api/ai/chat', post(body));

    // --- demo-only: no backend route exists
    case 'POST /api/ai/assistant':
      return demoAi.assistant(String(body.message ?? ''), uiLang());
    case 'POST /api/ai/officer-brief': {
      const dash = await http<BackendDashboard>('/api/officer/dashboard');
      const kpis = officerKpis(dash);
      const lang = body.language === 'si' || body.language === 'ta' ? body.language : 'en';
      const dsName = findDSDivision(toUiDs(dash.ds_id))?.name ?? dash.ds_id;
      const summary = {
        en: `SIMULATED briefing for ${dsName} DS (no AI request made).\n\nRegistered farmers: ${kpis.registered_farmers}. Damage reports awaiting review: ${kpis.pending_damage_reports}. Review the highest-priority reports first.`,
        si: `${dsName} ප්‍රා.ලේ. කොට්ඨාසය සඳහා ආදර්ශන (SIMULATED) සාරාංශය — AI ඉල්ලීමක් කර නැත.\n\nලියාපදිංචි ගොවීන් ${kpis.registered_farmers}. සමාලෝචනයට ඇති හානි වාර්තා ${kpis.pending_damage_reports}. ප්‍රමුඛතාව වැඩි වාර්තා පළමුව බලන්න.`,
        ta: `${dsName} பிரதேசப் பிரிவுக்கான செயல்விளக்க (SIMULATED) சுருக்கம் — AI கோரிக்கை இல்லை.\n\nபதிவுசெய்த விவசாயிகள் ${kpis.registered_farmers}. நிலுவையிலுள்ள சேத அறிக்கைகள் ${kpis.pending_damage_reports}.`,
      };
      return { source_mode: 'SIMULATED_DEMO', model: 'local-template', summary: summary[lang] };
    }

    // --- officer
    case 'GET /api/officer/overview':
      return officerOverview(http, url.searchParams.get('ds_division'));
    case 'GET /api/officer/supply-demand':
      return supplyDemand(http);
    case 'POST /api/officer/sms-send':
      return sendSms(http, body);

    // --- competition demo controls
    case 'POST /api/demo/simulate-flood':
      // Only a demo officer can change server state; for anyone else it is a visual effect.
      if (currentUser?.role !== 'officer') return { simulated_flood: Boolean(body.active) };
      await http(body.active ? '/api/demo/simulate-flood' : '/api/demo/reset', { method: 'POST' });
      return { simulated_flood: Boolean(body.active) };
    case 'POST /api/demo/reset':
      if (currentUser?.role !== 'officer') return { reset: false };
      return http('/api/demo/reset', { method: 'POST' });
  }

  if (method === 'POST' && (match = /^\/api\/farmer\/tasks\/(\d+)\/complete$/.exec(url.pathname))) {
    const result = await http<{ already_completed: boolean }>('/api/todo-complete', post({ task_id: Number(match[1]) }));
    const task = taskCache.get(match[1]);
    return {
      task: { ...task, completed: true },
      already_completed: result.already_completed,
      impact: toImpact(await http<BackendImpact>('/api/impact/me')),
    };
  }
  if (method === 'GET' && (match = /^\/api\/farmer\/damage-reports\/(\d+)\/claim-slip$/.exec(url.pathname))) {
    const report = await http<{ claim_slip: ClaimSlip }>(`/api/damage-report/${match[1]}`);
    return report.claim_slip;
  }
  if (url.pathname.startsWith('/api/farmer/plots/')) throw NOT_AVAILABLE('Editing or deleting a plot');
  if (url.pathname.startsWith('/api/officer/damage-reports/')) throw NOT_AVAILABLE('Changing a report status');
  throw NOT_AVAILABLE('This feature');
}
