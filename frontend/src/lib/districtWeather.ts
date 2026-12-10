/**
 * Sri Lanka district weather for the public home page widget.
 *
 * Pilot districts (Kalutara, Anuradhapura, Nuwara Eliya) show the Team Nova backend
 * forecast when the app runs against the live API. Every other case uses a profile
 * built from the district's typical seasonal climate. Profiles are deterministic
 * (the same district, date and hour always give the same values), never random or
 * AI-generated, and the widget labels them as typical conditions, not a forecast.
 */
import type { LangCode } from '../i18n/translations';
import type { HourlyWeather, WeatherCondition } from '../types/app';
import { apiRequest, IS_LIVE_API } from './apiClient';

export type SkyCondition = 'clear' | 'partly' | 'cloudy' | 'rain' | 'storm' | 'breezy' | 'mist';
export type ClimateZone = 'wet' | 'dry' | 'intermediate' | 'hill';
/** North-east monsoon, first inter-monsoon, south-west monsoon, second inter-monsoon. */
type Season = 'nem' | 'fim' | 'swm' | 'sim';
type Names = Record<LangCode, string>;

interface Climate {
  /** Typical daily maximum and minimum across the year, °C. */
  maxC: number;
  minC: number;
  /** Typical afternoon relative humidity, %. */
  humidityPct: number;
  /** Typical afternoon wind, km/h. */
  windKmh: number;
  elevationM: number;
  coastal: boolean;
  /** How rain-prone each monsoon season is, 0–1. */
  rain: Record<Season, number>;
}

export interface DistrictInfo {
  id: string;
  name: Names;
  province: Names;
  zone: ClimateZone;
  /** Pilot DS division whose backend forecast stands in for the district (live API only). */
  ds?: { id: string; name: Names };
  climate: Climate;
}

export interface HourReading {
  startMs: number;
  tempC: number;
  condition: SkyCondition;
  night: boolean;
  /** Rain during this hour, mm. */
  rainMm: number;
  /** Backend probability of rain; profiles never invent one. */
  rainProbPct: number | null;
  humidityPct: number;
  windKmh: number;
}

export type NoteKey =
  | 'sunnyAllDay'
  | 'clearTonight'
  | 'sunAndCloud'
  | 'cloudyDry'
  | 'cloudyTonight'
  | 'breezyDry'
  | 'showersAt'
  | 'stormAt'
  | 'stormNow'
  | 'clearingBy'
  | 'rainContinuing'
  | 'mistClearing'
  | 'mistLingering';

export interface ForecastNote {
  key: NoteKey;
  /** Colombo clock time the note refers to, e.g. "15:00". */
  time?: string;
}

export interface DistrictForecast {
  district: DistrictInfo;
  /** live: fresh backend forecast; cached: served from the backend cache (up to six hours old);
   *  saved: the backend's stored snapshot while the provider is down; profile: typical climate. */
  source: 'live' | 'cached' | 'saved' | 'profile';
  updatedMs: number;
  /** Now, then the next three hours. The first entry carries the current conditions. */
  hours: HourReading[];
  highC: number;
  lowC: number;
  note: ForecastNote;
}

const WESTERN: Names = { en: 'Western Province', si: 'බස්නාහිර පළාත', ta: 'மேல் மாகாணம்' };
const CENTRAL: Names = { en: 'Central Province', si: 'මධ්‍යම පළාත', ta: 'மத்திய மாகாணம்' };
const NORTH_CENTRAL: Names = { en: 'North Central Province', si: 'උතුරු මැද පළාත', ta: 'வட மத்திய மாகாணம்' };
const NORTHERN: Names = { en: 'Northern Province', si: 'උතුරු පළාත', ta: 'வட மாகாணம்' };
const SOUTHERN: Names = { en: 'Southern Province', si: 'දකුණු පළාත', ta: 'தென் மாகாணம்' };
const NORTH_WESTERN: Names = { en: 'North Western Province', si: 'වයඹ පළාත', ta: 'வடமேல் மாகாணம்' };
const UVA: Names = { en: 'Uva Province', si: 'ඌව පළාත', ta: 'ஊவா மாகாணம்' };
const SABARAGAMUWA: Names = { en: 'Sabaragamuwa Province', si: 'සබරගමුව පළාත', ta: 'சப்ரகமுவ மாகாணம்' };

/** Ten featured districts across the wet, dry, intermediate and hill-country zones. */
export const DISTRICTS: DistrictInfo[] = [
  {
    id: 'colombo', zone: 'wet', province: WESTERN,
    name: { en: 'Colombo', si: 'කොළඹ', ta: 'கொழும்பு' },
    climate: { maxC: 31, minC: 24.6, humidityPct: 74, windKmh: 15, elevationM: 5, coastal: true, rain: { nem: 0.3, fim: 0.62, swm: 0.75, sim: 0.82 } },
  },
  {
    id: 'kalutara', zone: 'wet', province: WESTERN,
    name: { en: 'Kalutara', si: 'කළුතර', ta: 'களுத்துறை' },
    ds: { id: 'bulathsinhala', name: { en: 'Bulathsinhala', si: 'බුලත්සිංහල', ta: 'புலத்சிங்கள' } },
    climate: { maxC: 30.6, minC: 24.2, humidityPct: 77, windKmh: 14, elevationM: 10, coastal: true, rain: { nem: 0.34, fim: 0.66, swm: 0.8, sim: 0.82 } },
  },
  {
    id: 'kandy', zone: 'hill', province: CENTRAL,
    name: { en: 'Kandy', si: 'මහනුවර', ta: 'கண்டி' },
    climate: { maxC: 28.6, minC: 19.8, humidityPct: 76, windKmh: 8, elevationM: 500, coastal: false, rain: { nem: 0.46, fim: 0.5, swm: 0.5, sim: 0.72 } },
  },
  {
    id: 'nuwara_eliya', zone: 'hill', province: CENTRAL,
    name: { en: 'Nuwara Eliya', si: 'නුවරඑළිය', ta: 'நுவரெலியா' },
    ds: { id: 'nuwara_eliya', name: { en: 'Nuwara Eliya', si: 'නුවරඑළිය', ta: 'நுவரெலியா' } },
    climate: { maxC: 20.6, minC: 11.4, humidityPct: 82, windKmh: 13, elevationM: 1868, coastal: false, rain: { nem: 0.44, fim: 0.5, swm: 0.8, sim: 0.75 } },
  },
  {
    id: 'anuradhapura', zone: 'dry', province: NORTH_CENTRAL,
    name: { en: 'Anuradhapura', si: 'අනුරාධපුරය', ta: 'அநுராதபுரம்' },
    ds: { id: 'nuwaragam_palatha', name: { en: 'Nuwaragam Palatha', si: 'නුවරගම් පළාත', ta: 'நுவரகம் பலாத்த' } },
    climate: { maxC: 32.6, minC: 23.4, humidityPct: 66, windKmh: 12, elevationM: 90, coastal: false, rain: { nem: 0.5, fim: 0.36, swm: 0.1, sim: 0.7 } },
  },
  {
    id: 'jaffna', zone: 'dry', province: NORTHERN,
    name: { en: 'Jaffna', si: 'යාපනය', ta: 'யாழ்ப்பாணம்' },
    climate: { maxC: 31, minC: 25, humidityPct: 72, windKmh: 17, elevationM: 5, coastal: true, rain: { nem: 0.5, fim: 0.16, swm: 0.06, sim: 0.75 } },
  },
  {
    id: 'galle', zone: 'wet', province: SOUTHERN,
    name: { en: 'Galle', si: 'ගාල්ල', ta: 'காலி' },
    climate: { maxC: 29.6, minC: 24.2, humidityPct: 78, windKmh: 17, elevationM: 10, coastal: true, rain: { nem: 0.32, fim: 0.62, swm: 0.8, sim: 0.76 } },
  },
  {
    id: 'kurunegala', zone: 'intermediate', province: NORTH_WESTERN,
    name: { en: 'Kurunegala', si: 'කුරුණෑගල', ta: 'குருநாகல்' },
    climate: { maxC: 32.4, minC: 22.8, humidityPct: 70, windKmh: 10, elevationM: 116, coastal: false, rain: { nem: 0.36, fim: 0.56, swm: 0.35, sim: 0.72 } },
  },
  {
    id: 'badulla', zone: 'intermediate', province: UVA,
    name: { en: 'Badulla', si: 'බදුල්ල', ta: 'பதுளை' },
    climate: { maxC: 27.8, minC: 17.6, humidityPct: 74, windKmh: 9, elevationM: 680, coastal: false, rain: { nem: 0.6, fim: 0.46, swm: 0.15, sim: 0.66 } },
  },
  {
    id: 'ratnapura', zone: 'wet', province: SABARAGAMUWA,
    name: { en: 'Ratnapura', si: 'රත්නපුරය', ta: 'இரத்தினபுரி' },
    climate: { maxC: 32, minC: 22.6, humidityPct: 80, windKmh: 7, elevationM: 34, coastal: false, rain: { nem: 0.38, fim: 0.76, swm: 0.86, sim: 0.86 } },
  },
];

// ---------------------------------------------------------------- Colombo clock

const HOUR_MS = 3_600_000;
/** Sri Lanka keeps UTC+05:30 all year (no daylight saving). */
const COLOMBO_OFFSET_MS = 19_800_000;

const local = (ms: number) => new Date(ms + COLOMBO_OFFSET_MS);
export const colomboHour = (ms: number) => local(ms).getUTCHours();
const dateKey = (ms: number) => local(ms).toISOString().slice(0, 10);
export const hourLabel = (ms: number) => `${String(colomboHour(ms)).padStart(2, '0')}:00`;
/** Start of the Colombo clock hour that contains `ms`. */
const hourStart = (ms: number) => Math.floor((ms + COLOMBO_OFFSET_MS) / HOUR_MS) * HOUR_MS - COLOMBO_OFFSET_MS;
const isNightHour = (hour: number) => hour < 6 || hour >= 18;
const round1 = (value: number) => Math.round(value * 10) / 10;

function seasonAt(ms: number): Season {
  const month = local(ms).getUTCMonth();
  if (month === 11 || month <= 1) return 'nem';
  if (month <= 3) return 'fim';
  if (month <= 8) return 'swm';
  return 'sim';
}

// ---------------------------------------------------------------- climate profiles

/** Seasonal shift of the typical [maximum, minimum] temperature by zone, °C. */
const SEASON_SHIFT: Record<ClimateZone, Record<Season, [number, number]>> = {
  wet: { nem: [-0.4, -1], fim: [0.8, 0.5], swm: [-0.6, 0.2], sim: [-0.6, -0.3] },
  dry: { nem: [-2, -1.6], fim: [1, 0.4], swm: [1.2, 0.8], sim: [-0.8, -0.4] },
  intermediate: { nem: [-1.4, -1.4], fim: [1, 0.3], swm: [0.4, 0.3], sim: [-0.6, -0.4] },
  hill: { nem: [-0.8, -2], fim: [0.8, 0.2], swm: [-0.8, 0.4], sim: [-0.4, -0.4] },
};

/** Share of the daily temperature range reached at each Colombo hour (coolest 06:00, warmest 14:00). */
const DIURNAL = [0.3, 0.24, 0.18, 0.13, 0.08, 0.04, 0, 0.1, 0.25, 0.42, 0.6, 0.76, 0.88, 0.96, 1, 0.97, 0.89, 0.79, 0.68, 0.58, 0.5, 0.44, 0.39, 0.34];

/** Deterministic generator (FNV-1a seed, mulberry32 steps): one key always gives one sequence. */
function seeded(key: string) {
  let seed = 2166136261;
  for (let i = 0; i < key.length; i += 1) seed = Math.imul(seed ^ key.charCodeAt(i), 16777619);
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface DayPattern {
  wetness: number;
  showerStart: number;
  showerHours: number;
  nightRain: boolean;
  offsetC: number;
}

function dayPattern(d: DistrictInfo, ms: number): DayPattern {
  const season = seasonAt(ms);
  const next = seeded(`${d.id}|${dateKey(ms)}`);
  const tendency = d.climate.rain[season];
  return {
    wetness: Math.min(1, tendency * (0.5 + next())),
    showerStart: 13 + Math.floor(next() * 4),
    showerHours: 2 + Math.floor(next() * 3),
    // North-east monsoon rain in the north and east often falls before dawn.
    nightRain: season === 'nem' && tendency >= 0.5 && next() < tendency * 0.6,
    offsetC: (next() - 0.5) * 1.2,
  };
}

function seasonalWind(d: DistrictInfo, season: Season): number {
  const { windKmh, coastal } = d.climate;
  if (season === 'swm') {
    const factor = d.zone === 'dry' || d.zone === 'intermediate' ? 1.8 : d.zone === 'hill' ? 1.6 : coastal ? 1.35 : 1.15;
    return windKmh * factor;
  }
  return season === 'nem' && d.zone === 'dry' && coastal ? windKmh * 1.2 : windKmh;
}

/** Typical conditions for the Colombo clock hour that contains `ms`. */
function profileHour(d: DistrictInfo, ms: number): HourReading {
  const start = hourStart(ms);
  const hour = colomboHour(start);
  const season = seasonAt(start);
  const day = dayPattern(d, start);
  const { climate } = d;
  const [shiftMax, shiftMin] = SEASON_SHIFT[d.zone][season];
  const maxC = climate.maxC + shiftMax;
  const minC = climate.minC + shiftMin;

  let rainMm = 0;
  const showery = day.wetness >= 0.42;
  if (showery && hour >= day.showerStart && hour < day.showerStart + day.showerHours) {
    const middle = day.showerStart + (day.showerHours - 1) / 2;
    const shape = 1 - Math.abs(hour - middle) / (day.showerHours / 2 + 0.5);
    rainMm = Math.max(0.4, (day.wetness - 0.3) * 13 * (0.45 + 0.55 * shape));
  }
  if (day.nightRain && hour >= 1 && hour < 5) rainMm = Math.max(rainMm, 0.5 + day.wetness * 1.6);
  const wet = rainMm >= 0.3;

  const warmth = DIURNAL[hour];
  const buildUp = showery && hour >= day.showerStart - 3 && hour < day.showerStart;
  const cloud = Math.min(1, 0.12 + day.wetness * 0.5 + (buildUp ? 0.22 : 0) + (wet ? 0.4 : 0));
  const tempC = minC + (maxC - minC) * warmth + day.offsetC - cloud * 0.9 * warmth - (wet ? Math.min(2.6, 0.7 + rainMm * 0.3) : 0);
  const humidityPct = Math.round(Math.min(99, Math.max(40, climate.humidityPct + 16 * (1 - warmth) - 6 * warmth + (wet ? 9 : 0) + day.wetness * 4)));
  const windKmh = Math.round(seasonalWind(d, season) * (0.55 + 0.6 * warmth) + (rainMm > 4 ? 8 : 0));

  let condition: SkyCondition;
  if (wet && rainMm >= 4 && hour >= 12 && hour <= 21 && (season === 'fim' || season === 'sim' || day.wetness > 0.8)) condition = 'storm';
  else if (wet) condition = 'rain';
  else if (climate.elevationM >= 450 && humidityPct >= 93 && (hour <= 8 || hour >= 19)) condition = 'mist';
  else if (windKmh >= 24) condition = 'breezy';
  else if (cloud >= 0.7) condition = 'cloudy';
  else if (cloud >= 0.4) condition = 'partly';
  else condition = 'clear';

  return {
    startMs: start,
    tempC: round1(tempC),
    condition,
    night: isNightHour(hour),
    rainMm: round1(rainMm),
    rainProbPct: null,
    humidityPct,
    windKmh,
  };
}

// ---------------------------------------------------------------- forecast summary

const isWet = (r: HourReading) => r.condition === 'rain' || r.condition === 'storm';

/** One plain-language line for the coming hours (the first reading is now). */
export function buildNote(ahead: HourReading[]): ForecastNote {
  const now = ahead[0];
  const hour = colomboHour(now.startMs);
  if (now.condition === 'storm') return { key: 'stormNow' };
  if (isWet(now)) {
    const dry = ahead.findIndex((r) => !isWet(r));
    return dry > 0 ? { key: 'clearingBy', time: hourLabel(ahead[dry].startMs) } : { key: 'rainContinuing' };
  }
  const firstWet = ahead.findIndex(isWet);
  if (firstWet > 0) {
    const key = ahead[firstWet].condition === 'storm' ? 'stormAt' : 'showersAt';
    return { key, time: hourLabel(ahead[firstWet].startMs) };
  }
  if (now.condition === 'mist') {
    const clears = ahead.findIndex((r) => r.condition !== 'mist');
    return clears > 0 && hour >= 4 && hour < 12 ? { key: 'mistClearing', time: hourLabel(ahead[clears].startMs) } : { key: 'mistLingering' };
  }
  if (ahead.some((r) => r.condition === 'breezy')) return { key: 'breezyDry' };
  if (hour >= 16 || hour < 5) {
    const overcast = ahead.filter((r) => r.night && (r.condition === 'cloudy' || r.condition === 'mist')).length;
    return { key: overcast >= 3 ? 'cloudyTonight' : 'clearTonight' };
  }
  const daylight = ahead.filter((r) => !r.night);
  const cloudy = daylight.filter((r) => r.condition === 'cloudy').length;
  if (daylight.every((r) => r.condition === 'clear')) return { key: 'sunnyAllDay' };
  return { key: cloudy * 2 >= daylight.length ? 'cloudyDry' : 'sunAndCloud' };
}

/** Typical-conditions forecast for a district, relative to `nowMs`. */
export function profileForecast(d: DistrictInfo, nowMs: number): DistrictForecast {
  const start = hourStart(nowMs);
  const ahead = Array.from({ length: 13 }, (_, i) => profileHour(d, start + i * HOUR_MS));
  // The current temperature moves smoothly within the hour.
  const fraction = (nowMs - start) / HOUR_MS;
  const current: HourReading = { ...ahead[0], tempC: round1(ahead[0].tempC + (ahead[1].tempC - ahead[0].tempC) * fraction) };
  const midnight = start - colomboHour(start) * HOUR_MS;
  const today = Array.from({ length: 24 }, (_, i) => profileHour(d, midnight + i * HOUR_MS).tempC);
  return {
    district: d,
    source: 'profile',
    updatedMs: start,
    hours: [current, ...ahead.slice(1, 4)],
    highC: Math.max(...today),
    lowC: Math.min(...today),
    note: buildNote([current, ...ahead.slice(1)]),
  };
}

// ---------------------------------------------------------------- live backend forecast

const BACKEND_SKY: Record<WeatherCondition, SkyCondition> = {
  clear: 'clear',
  sunny: 'clear',
  partly_cloudy: 'partly',
  cloudy: 'cloudy',
  windy: 'breezy',
  light_rain: 'rain',
  rainy: 'rain',
  thunderstorm: 'storm',
};

function backendHourSky(h: HourlyWeather['hourly'][number]): SkyCondition {
  if (h.rain_mm >= 7.5 && h.rain_prob_pct >= 60) return 'storm';
  if (h.rain_mm >= 0.3 || (h.rain_mm >= 0.1 && h.rain_prob_pct >= 70)) return 'rain';
  if (h.wind_kmh >= 28) return 'breezy';
  if (h.humidity_pct >= 93) return 'cloudy';
  if (h.humidity_pct >= 82 || h.rain_prob_pct >= 40) return 'partly';
  return 'clear';
}

/** An observation older than this is not shown as the current conditions. */
const OBSERVATION_MAX_AGE_MS = 90 * 60_000;

/** Backend forecast for the next hours, or null when it does not cover the current hour. */
export function liveForecast(d: DistrictInfo, w: HourlyWeather, nowMs: number): DistrictForecast | null {
  const start = hourStart(nowMs);
  const hours = (w.hourly ?? [])
    .map((h) => ({ h, ms: Date.parse(h.time) }))
    .filter((x) => Number.isFinite(x.ms))
    .sort((a, b) => a.ms - b.ms);
  const from = hours.findIndex((x) => x.ms >= start);
  if (from < 0 || hours[from].ms - start >= HOUR_MS) return null;
  const window = hours.slice(from, from + 13);
  if (window.length < 4) return null;

  const ahead: HourReading[] = window.map(({ h, ms }) => ({
    startMs: ms,
    tempC: h.temp_c,
    condition: backendHourSky(h),
    night: isNightHour(colomboHour(ms)),
    rainMm: h.rain_mm,
    rainProbPct: h.rain_prob_pct,
    humidityPct: h.humidity_pct,
    windKmh: h.wind_kmh,
  }));
  // Stale and saved payloads keep an old observation block; "now" then comes from the forecast hour.
  const observedMs = Date.parse(w.observed_at);
  const freshObservation =
    Number.isFinite(observedMs) && nowMs - observedMs <= OBSERVATION_MAX_AGE_MS && observedMs - nowMs <= 15 * 60_000;
  if (freshObservation) {
    let sky = BACKEND_SKY[w.current.condition] ?? ahead[0].condition;
    if ((sky === 'clear' || sky === 'partly') && w.current.wind_kmh >= 28) sky = 'breezy';
    ahead[0] = { ...ahead[0], tempC: w.current.temp_c, humidityPct: w.current.humidity_pct, windKmh: w.current.wind_kmh, condition: sky };
  }

  const today = (w.daily ?? []).find((day) => day.date === dateKey(nowMs));
  const temps = ahead.map((r) => r.tempC);
  return {
    district: d,
    source: w.source === 'live' ? 'live' : w.source === 'fallback' ? 'saved' : 'cached',
    updatedMs: Number.isFinite(observedMs) ? observedMs : start,
    hours: ahead.slice(0, 4),
    highC: today ? Math.max(today.temp_max_c, ahead[0].tempC) : Math.max(...temps),
    lowC: today ? Math.min(today.temp_min_c, ahead[0].tempC) : Math.min(...temps),
    note: buildNote(ahead),
  };
}

const LIVE_TTL_MS = 10 * 60_000;
const RETRY_MS = 2 * 60_000;
const liveCache = new Map<string, { at: number; data: HourlyWeather | null }>();
const pending = new Map<string, Promise<HourlyWeather | null>>();

/** Live backend data is only requested when the app runs against the live API. */
export const liveDsFor = (d: DistrictInfo): string | undefined => (IS_LIVE_API ? d.ds?.id : undefined);

/** Cached backend forecast: undefined when it was never loaded or has expired. */
export function cachedLiveWeather(dsId: string): HourlyWeather | null | undefined {
  const hit = liveCache.get(dsId);
  if (!hit) return undefined;
  return Date.now() - hit.at < (hit.data ? LIVE_TTL_MS : RETRY_MS) ? hit.data : undefined;
}

/** Loads (once per ten minutes) the backend forecast of a pilot DS division; null on any failure. */
export function fetchLiveWeather(dsId: string): Promise<HourlyWeather | null> {
  const cached = cachedLiveWeather(dsId);
  if (cached !== undefined) return Promise.resolve(cached);
  let request = pending.get(dsId);
  if (!request) {
    request = apiRequest<HourlyWeather>(`/api/weather/hourly?ds_division=${encodeURIComponent(dsId)}`)
      .then((data) => (data && Array.isArray(data.hourly) && data.current ? data : null))
      .catch(() => null)
      .then((data) => {
        liveCache.set(dsId, { at: Date.now(), data });
        pending.delete(dsId);
        return data;
      });
    pending.set(dsId, request);
  }
  return request;
}
