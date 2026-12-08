/**
 * Offline demonstration weather. Nothing here is live and no network call is made.
 * The same WeatherData shape can later be served by the FastAPI backend.
 *
 * Flood risk is deliberately "unknown" because no approved risk formula exists;
 * only the explicit flood simulation sets a severity, and it is labelled SIMULATED.
 * No risk percentage is ever produced.
 */
import { WeatherData } from '../types/app';
import { DSDivision, findDSDivision } from './data/geography';

function colomboHour(date: Date): number {
  return Number(
    new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Colombo' }).format(date)
  );
}

export function demoWeather(dsId: string, simulatedFlood: boolean): WeatherData {
  const ds: DSDivision = findDSDivision(dsId) ?? findDSDivision('bulathsinhala')!;
  const now = new Date();
  const baseTemp = ds.agro_zone === 'upcountry_wet' ? 18.5 : ds.agro_zone === 'dry_zone' ? 30.8 : 27.6;
  const baseHumidity = simulatedFlood ? 93 : ds.agro_zone === 'dry_zone' ? 68 : 84;

  const hourly: WeatherData['hourly_72h'] = [];
  for (let i = 0; i < 72; i += 3) {
    const at = new Date(now.getTime() + i * 3_600_000);
    const hour = colomboHour(at);
    const diurnal = Math.sin(((hour - 8) / 24) * Math.PI * 2) * 3.2;
    hourly.push({
      time_iso: at.toISOString(),
      hour_label: `${String(hour).padStart(2, '0')}:00`,
      temp_c: Number((baseTemp + diurnal - (simulatedFlood ? 2.4 : 0)).toFixed(1)),
      rain_mm: simulatedFlood
        ? Number((i < 24 ? 14.5 - i * 0.25 : 4.2).toFixed(1))
        : ds.agro_zone === 'wet_lowland'
        ? i % 12 === 0 ? 3.4 : 0.4
        : 0,
      humidity_pct: Math.min(98, baseHumidity + (i % 6)),
      wind_kmh: simulatedFlood ? 34 + (i % 5) * 2 : 12 + (i % 4) * 2,
    });
  }

  return {
    ds_division_id: ds.id,
    ds_division_name: ds.name,
    district_name: ds.district_name,
    data_mode: 'DEMO',
    provider: simulatedFlood ? 'SIMULATED monsoon flood scenario' : 'Offline demonstration weather profile',
    last_updated_iso: now.toISOString(),
    simulated_flood: simulatedFlood,
    current: {
      temp_c: Number((baseTemp - (simulatedFlood ? 2.2 : 0)).toFixed(1)),
      feels_like_c: Number((baseTemp + (simulatedFlood ? 1.1 : 1.8)).toFixed(1)),
      humidity_pct: baseHumidity,
      rain_mm_hr: hourly[0].rain_mm,
      wind_kmh: hourly[0].wind_kmh,
      wind_direction_deg: simulatedFlood ? 235 : 210,
      condition: simulatedFlood ? 'thunderstorm' : ds.agro_zone === 'wet_lowland' ? 'partly_cloudy' : 'sunny',
      weather_code: simulatedFlood ? 95 : ds.agro_zone === 'wet_lowland' ? 2 : 1,
    },
    hourly_72h: hourly,
    historical_3d_comparison: {
      avg_temp_c: Number((baseTemp + 0.6).toFixed(1)),
      total_rain_mm: ds.agro_zone === 'wet_lowland' ? 28.4 : 4.2,
      avg_humidity_pct: baseHumidity - 4,
      comparison_note: 'Illustrative sample history for the demonstration — not observed measurements.',
    },
    deterministic_risk: {
      risk_methodology_available: false,
      methodology_version: simulatedFlood
        ? 'SIMULATED scenario — not an official bulletin'
        : 'Risk scoring pending an approved methodology',
      flood_risk: simulatedFlood ? 'severe' : 'unknown',
      flood_risk_score_pct: null,
      heavy_rain_risk: simulatedFlood ? 'severe' : 'unknown',
      wind_risk: simulatedFlood ? 'high' : 'unknown',
      fungal_humidity_risk: 'unknown',
      estimated_peak_rain_window: simulatedFlood
        ? 'SIMULATED: next 6–18 hours'
        : 'Not assessed in this demonstration',
      official_warning_notice:
        'Demonstration data only. Always follow official bulletins from the Department of Meteorology and the Disaster Management Centre (117).',
      agricultural_guidance: {
        irrigation: 'Check soil moisture by hand before irrigating; skip a cycle if the soil is already wet.',
        rain_protection: simulatedFlood
          ? 'SIMULATED: clear bund spillways and field drains, and move produce and inputs to raised dry storage.'
          : 'Keep drainage channels open and nursery beds raised.',
        wind_precautions: simulatedFlood
          ? 'SIMULATED: secure stakes and trellises; stay clear of tall trees.'
          : 'Check stakes and trellises during routine field visits.',
        fertilizer_timing: 'Avoid applying fertilizer when heavy rain is expected.',
        spraying_timing: 'Do not spray before rain or in gusty wind. Confirm treatments with your Agriculture Instructor.',
      },
    },
  };
}
