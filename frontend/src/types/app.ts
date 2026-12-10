export interface AuthUser {
  id: string;
  role: 'farmer' | 'officer';
  full_name: string;
  reference_id: string;
  preferred_language: 'en' | 'si' | 'ta';
  district_id: string;
  ds_division_id: string;
  gn_division_id?: string;
  authorized_ds_divisions: string[];
  is_demo: boolean;
  phone?: string;
  nic_reference?: string;
  assigned_officer?: string;
  main_crop?: string;
  avatar?: string;
  designation?: 'agricultural_officer' | 'grama_niladhari';
  authorized_gn_divisions?: string[];
}

export interface GNDivision {
  id: string;
  name: string;
  lat: number;
  lng: number;
  agro_zone: string;
}

export interface DSDivision {
  id: string;
  name: string;
  district_id: string;
  district_name: string;
  lat: number;
  lng: number;
  agro_zone: string;
  elevation_m: number;
  flood_prone: boolean;
  gn_divisions: GNDivision[];
}

export interface District {
  id: string;
  name: string;
  province: string;
  lat: number;
  lng: number;
}

export interface CropCatalogItem {
  id: string;
  name: string;
  sinhala_name: string;
  tamil_name: string;
  scientific_name: string;
  is_core_pilot: boolean;
  category: string;
  duration_days_min: number;
  duration_days_max: number;
  seasons: string[];
  water_requirement: string;
  soil_preference: string;
  optimal_temp_c: [number, number];
  growth_stages: string[];
  common_diseases: string[];
  image_url?: string;
  estimated_cost_per_acre_lkr: number;
  /** Per-acre split of estimated_cost_per_acre_lkr; the four parts always sum to it. */
  cost_breakdown_per_acre_lkr: { seed: number; fertilizer: number; labour: number; other: number };
  expected_yield_kg_per_acre: [number, number];
  cultivation_notes: string;
}

export type WeatherCondition =
  | 'clear'
  | 'sunny'
  | 'partly_cloudy'
  | 'cloudy'
  | 'windy'
  | 'light_rain'
  | 'rainy'
  | 'thunderstorm';
export type RiskLevel = 'unknown' | 'low' | 'moderate' | 'high' | 'severe';

export interface WeatherData {
  ds_division_id: string;
  ds_division_name: string;
  district_name: string;
  data_mode: 'LIVE' | 'CACHED' | 'DEMO' | 'UNAVAILABLE';
  provider: string;
  last_updated_iso: string;
  simulated_flood: boolean;
  current: {
    temp_c: number;
    feels_like_c: number | null;
    humidity_pct: number;
    rain_mm_hr: number;
    wind_kmh: number;
    wind_direction_deg: number | null;
    condition: WeatherCondition;
    weather_code: number;
  };
  hourly_72h: Array<{
    time_iso: string;
    hour_label: string;
    temp_c: number;
    rain_mm: number;
    humidity_pct: number;
    wind_kmh: number;
  }>;
  historical_3d_comparison: {
    avg_temp_c: number | null;
    total_rain_mm: number | null;
    avg_humidity_pct: number | null;
    comparison_note: string;
  };
  deterministic_risk: {
    risk_methodology_available: boolean;
    methodology_version: string;
    flood_risk: RiskLevel;
    flood_risk_score_pct: number | null;
    heavy_rain_risk: RiskLevel;
    wind_risk: RiskLevel;
    fungal_humidity_risk: RiskLevel;
    estimated_peak_rain_window: string;
    /** Live backend only: level, score, hazard and ETA in one line. */
    display_label?: string;
    official_warning_notice: string;
    agricultural_guidance: {
      irrigation: string;
      rain_protection: string;
      wind_precautions: string;
      fertilizer_timing: string;
      spraying_timing: string;
    };
  };
}

/**
 * One-hour backend forecast for the public district weather widget
 * (live API only: GET /api/weather/{ds_id}, kept at its native hourly resolution).
 */
export interface HourlyWeather {
  ds_division_id: string;
  /** Backend freshness: live, cached, stale_cache or fallback. */
  source: string;
  observed_at: string;
  current: {
    temp_c: number;
    humidity_pct: number;
    rain_mm: number;
    wind_kmh: number;
    condition: WeatherCondition;
  };
  hourly: Array<{
    time: string;
    temp_c: number;
    humidity_pct: number;
    rain_mm: number;
    rain_prob_pct: number;
    wind_kmh: number;
  }>;
  daily: Array<{ date: string; temp_max_c: number; temp_min_c: number }>;
}

export interface FarmPlot {
  id: string;
  farmer_id: string;
  farmer_name: string;
  farmer_ref: string;
  plot_name: string;
  district_id: string;
  ds_division_id: string;
  gn_division_id: string;
  crop_id: string;
  additional_crops: string[];
  area_value: number;
  area_unit: 'acres' | 'hectares';
  planting_date: string;
  farmer_reported_stage: string;
  expected_stage: string;
  ai_observed_note: string;
  verified_measurement_status: string;
  irrigation_method: string;
  season: 'Maha' | 'Yala';
}

export interface DailyTask {
  id: string;
  plot_id: string;
  farmer_id: string;
  category: string;
  title: string;
  reason: string;
  suggested_time: string;
  priority: 'high' | 'medium' | 'low';
  expected_benefit: string;
  completed: boolean;
  completed_at?: string;
}

export interface ImpactRecord {
  water_saved_litres: number;
  fertilizer_saved_kg: number;
  energy_saved_kwh: number;
  co2e_avoided_kg: number;
  financial_savings_lkr: number;
  completed_task_count: number;
  weekly_history: Array<{ day: string; water_l: number; lkr: number }>;
}

export interface DamageReport {
  id: string;
  reference_number: string;
  farmer_id: string;
  farmer_name: string;
  farmer_ref: string;
  plot_id: string;
  plot_name: string;
  crop_id: string;
  district_id: string;
  ds_division_id: string;
  gn_division_id: string;
  category: string;
  description: string;
  reported_severity: string;
  ai_triage_priority: 'high' | 'medium' | 'low' | 'pending_review';
  ai_triage_reason: string;
  triage_priority?: 'high' | 'medium' | 'low' | 'HIGH' | 'MEDIUM' | 'LOW' | 'pending_review';
  triage_reason?: string;
  priority_score?: number | null;
  officer_status: 'pending_review' | 'verified_relief_queued' | 'field_visit_scheduled' | 'resolved';
  officer_note?: string;
  has_photo: boolean;
  is_sos: boolean;
  created_at: string;
}

export interface SmsDispatchLog {
  id: string;
  ds_division_id: string;
  gn_division_id: string;
  category: string;
  recipient_count: number;
  message_en: string;
  message_si: string;
  message_ta: string;
  mode: 'DRY_RUN_SIMULATION' | 'LIVE_TWILIO';
  status: string;
  created_at: string;
  demo_replies: Array<{
    farmer_ref: string;
    reply_code: '1' | '2';
    meaning: string;
    received_at: string;
  }>;
}
