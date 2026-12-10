/**
 * Centralised demonstration repository, persisted in localStorage.
 * All records are fictional. This is not a production database.
 */
import { AuthUser, DailyTask, DamageReport, FarmPlot, SmsDispatchLog } from '../types/app';
import { hashPassword, randomId } from './identity';

export const DEMO_PASSWORD = 'Nova@Demo2026';
const STORAGE_KEY = 'nova_demo_db_v2';
// Seed data changes need a new key or a Reset Demo Data in browsers that already hold records.

export interface Account {
  user: AuthUser;
  /** Canonical +947XXXXXXXX for farmers; upper-case officer ID for officers. */
  login_id: string;
  phone: string;
  password_hash: string;
  salt: string;
}

export interface SmsRecipient {
  id: string;
  name: string;
  phone: string;
  ds_division_id: string;
  gn_division_id: string;
  language: 'en' | 'si' | 'ta';
}

export interface StoredTask extends DailyTask {
  /** Only resource-deferral tasks credit the environmental impact estimate. */
  impact_eligible: boolean;
}

export interface DemoDb {
  version: 2;
  accounts: Account[];
  sessions: Record<string, string>;
  plots: FarmPlot[];
  tasks: StoredTask[];
  damage_reports: DamageReport[];
  sms_logs: SmsDispatchLog[];
  sms_recipients: SmsRecipient[];
  simulated_flood: boolean;
}

const demoUser = (u: Partial<AuthUser> & Pick<AuthUser, 'id' | 'role' | 'full_name' | 'reference_id' | 'district_id' | 'ds_division_id'>): AuthUser => ({
  preferred_language: 'en',
  authorized_ds_divisions: [u.ds_division_id],
  is_demo: true,
  ...u,
});

const SEED_ACCOUNTS: Array<{ user: AuthUser; login_id: string; phone: string }> = [
  {
    login_id: '+94700000001',
    phone: '+94700000001',
    user: demoUser({ id: 'farmer-demo-01', role: 'farmer', full_name: 'Nimal Perera', reference_id: 'NOVA-FRM-1042', district_id: 'kalutara', ds_division_id: 'bulathsinhala', gn_division_id: 'bul-01', assigned_officer: 'Sanduni Jayawardena (fictional)', nic_reference: 'DEMO-NIC-1042' }),
  },
  {
    login_id: '+94700000002',
    phone: '+94700000002',
    user: demoUser({ id: 'farmer-demo-02', role: 'farmer', full_name: 'Kavitha Selvaraj', reference_id: 'NOVA-FRM-2088', preferred_language: 'ta', district_id: 'anuradhapura', ds_division_id: 'kekirawa', gn_division_id: 'kek-02' }),
  },
  {
    login_id: '+94700000003',
    phone: '+94700000003',
    user: demoUser({ id: 'farmer-demo-03', role: 'farmer', full_name: 'Ruwan Bandara', reference_id: 'NOVA-FRM-3115', preferred_language: 'si', district_id: 'nuwara_eliya', ds_division_id: 'nuwara_eliya', gn_division_id: 'nel-01' }),
  },
  {
    login_id: 'NOVA-OFF-KAL01',
    phone: '+94700000101',
    user: demoUser({ id: 'officer-demo-01', role: 'officer', full_name: 'Sanduni Jayawardena', reference_id: 'NOVA-OFF-KAL01', district_id: 'kalutara', ds_division_id: 'bulathsinhala', designation: 'agricultural_officer' }),
  },
  {
    login_id: 'NOVA-OFF-ANU02',
    phone: '+94700000102',
    user: demoUser({ id: 'officer-demo-02', role: 'officer', full_name: 'Tharindu Wijesinghe', reference_id: 'NOVA-OFF-ANU02', district_id: 'anuradhapura', ds_division_id: 'kekirawa', designation: 'agricultural_officer' }),
  },
];

type PlotSeed = [string, string, string, string, string, string, string, string, string, number, string, string, string];

const PLOT_SEEDS: PlotSeed[] = [
  // id, farmer_id, name, farmer_ref, plot_name, district, ds, gn, crop, acres, planted, stage, irrigation
  ['plot-kal-01', 'farmer-demo-01', 'Nimal Perera', 'NOVA-FRM-1042', 'Kalu Ganga Terrace Plot A', 'kalutara', 'bulathsinhala', 'bul-01', 'paddy', 2.5, '2026-10-12', 'Panicle Initiation', 'Alternate Wetting & Drying (Bund)'],
  ['plot-kal-02', 'farmer-demo-01', 'Nimal Perera', 'NOVA-FRM-1042', 'Halwatura Highland Ridge', 'kalutara', 'bulathsinhala', 'bul-02', 'tomato', 0.75, '2026-10-28', 'Flowering & Pollination', 'Drip Line'],
  ['plot-kal-03', 'farmer-fictional-04', 'Kamala Wijeratne', 'NOVA-FRM-1109', 'Govinna Canal Paddy', 'kalutara', 'bulathsinhala', 'bul-03', 'paddy', 1.8, '2026-10-05', 'Heading & Flowering', 'Canal Gravity'],
  ['plot-anu-01', 'farmer-demo-02', 'Kavitha Selvaraj', 'NOVA-FRM-2088', 'Madatugama Red-Soil Plot', 'anuradhapura', 'kekirawa', 'kek-02', 'chilli', 1.5, '2026-10-18', 'Pod Development', 'Solar Drip'],
  ['plot-ne-01', 'farmer-demo-03', 'Ruwan Bandara', 'NOVA-FRM-3115', 'Kandapola Contour Bed 3', 'nuwara_eliya', 'nuwara_eliya', 'nel-01', 'carrot', 1.2, '2026-10-20', 'Taproot Elongation', 'Micro-Sprinkler'],
  ['plot-ne-02', 'farmer-demo-03', 'Ruwan Bandara', 'NOVA-FRM-3115', 'Seetha Eliya Slope 1', 'nuwara_eliya', 'nuwara_eliya', 'nel-02', 'potato', 1.0, '2026-10-10', 'Tuber Bulking', 'Rain-fed + Furrow'],
];

function seedPlots(): FarmPlot[] {
  return PLOT_SEEDS.map(([id, farmer_id, farmer_name, farmer_ref, plot_name, district_id, ds_division_id, gn_division_id, crop_id, area_value, planting_date, stage, irrigation_method]) => ({
    id, farmer_id, farmer_name, farmer_ref, plot_name, district_id, ds_division_id, gn_division_id, crop_id,
    additional_crops: [], area_value, area_unit: 'acres', planting_date,
    farmer_reported_stage: stage, expected_stage: stage,
    ai_observed_note: 'No photo analysed for this plot.',
    verified_measurement_status: 'not_measured',
    irrigation_method, season: 'Maha',
  }));
}

type TaskSeed = [string, string, string, string, string, string, string, StoredTask['priority'], boolean];

const TASK_SEEDS: TaskSeed[] = [
  // id, plot, farmer, category, title, reason, time, priority, impact_eligible
  ['task-01', 'plot-kal-01', 'farmer-demo-01', 'weather_prep', 'Clear lower paddy bund spillways', 'Sample task: keep outlets open before any heavy rain.', '07:30 – 09:30', 'high', false],
  ['task-02', 'plot-kal-01', 'farmer-demo-01', 'fertilizer', 'Hold top-dressing until the rain window passes', 'Sample task: rain can wash applied nitrogen out of shallow paddy water.', 'Today', 'high', true],
  ['task-03', 'plot-kal-01', 'farmer-demo-01', 'inspection', 'Inspect 10 paddy hills for leaf lesions', 'Sample task: early field checks support timely officer advice.', '08:00 – 09:00', 'medium', false],
  ['task-04', 'plot-kal-02', 'farmer-demo-01', 'irrigation', 'Skip the morning drip cycle if soil is moist', 'Sample task: check soil moisture by hand before irrigating.', '06:30 – 07:00', 'medium', true],
  ['task-05', 'plot-anu-01', 'farmer-demo-02', 'irrigation', 'Irrigate early in the morning', 'Sample task: reduces midday evaporation losses.', '06:15 – 07:00', 'high', false],
  ['task-06', 'plot-ne-01', 'farmer-demo-03', 'soil', 'Check contour silt traps along Bed 3', 'Sample task: protects topsoil on slopes.', '09:00 – 10:30', 'medium', false],
];

function seedTasks(): StoredTask[] {
  return TASK_SEEDS.map(([id, plot_id, farmer_id, category, title, reason, suggested_time, priority, impact_eligible]) => ({
    id, plot_id, farmer_id, category, title, reason, suggested_time, priority, impact_eligible,
    expected_benefit: impact_eligible
      ? 'Adds a model estimate to your impact record'
      : 'Field safety and crop-care check',
    completed: false,
  }));
}

function seedReports(): DamageReport[] {
  const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
  return [
    {
      id: 'dmg-01', reference_number: 'NOVA-DMG-8821', farmer_id: 'farmer-fictional-04', farmer_name: 'Kamala Wijeratne', farmer_ref: 'NOVA-FRM-1109',
      plot_id: 'plot-kal-03', plot_name: 'Govinna Canal Paddy', crop_id: 'paddy', district_id: 'kalutara', ds_division_id: 'bulathsinhala', gn_division_id: 'bul-03',
      category: 'flood_inundation', description: 'Canal bund overflowed into the heading paddy section after overnight rain. (Fictional sample report)',
      reported_severity: 'high', ai_triage_priority: 'pending_review', ai_triage_reason: 'Not triaged yet.',
      officer_status: 'pending_review', has_photo: false, is_sos: true, created_at: hoursAgo(4),
    },
    {
      id: 'dmg-02', reference_number: 'NOVA-DMG-8794', farmer_id: 'farmer-demo-01', farmer_name: 'Nimal Perera', farmer_ref: 'NOVA-FRM-1042',
      plot_id: 'plot-kal-02', plot_name: 'Halwatura Highland Ridge', crop_id: 'tomato', district_id: 'kalutara', ds_division_id: 'bulathsinhala', gn_division_id: 'bul-02',
      category: 'wind_lodging', description: 'Afternoon gusts bent some outer tomato trellises. (Fictional sample report)',
      reported_severity: 'moderate', ai_triage_priority: 'pending_review', ai_triage_reason: 'Not triaged yet.',
      officer_status: 'resolved', officer_note: 'Sample note: field visit completed.', has_photo: false, is_sos: false, created_at: hoursAgo(26),
    },
  ];
}

const SEED_RECIPIENTS: SmsRecipient[] = [
  { id: 'rcp-1', name: 'Demo Recipient A', phone: '+94700000201', ds_division_id: 'bulathsinhala', gn_division_id: 'bul-01', language: 'si' },
  { id: 'rcp-2', name: 'Demo Recipient B', phone: '+94700000202', ds_division_id: 'bulathsinhala', gn_division_id: 'bul-02', language: 'si' },
  { id: 'rcp-3', name: 'Demo Recipient C', phone: '+94700000203', ds_division_id: 'bulathsinhala', gn_division_id: 'bul-02', language: 'ta' },
  { id: 'rcp-4', name: 'Demo Recipient D', phone: '+94700000204', ds_division_id: 'bulathsinhala', gn_division_id: 'bul-03', language: 'en' },
];

let cache: DemoDb | null = null;
let seeding: Promise<DemoDb> | null = null;

async function buildSeed(): Promise<DemoDb> {
  const accounts: Account[] = [];
  for (const seed of SEED_ACCOUNTS) {
    const { hash, salt } = await hashPassword(DEMO_PASSWORD);
    accounts.push({ ...seed, user: { ...seed.user, phone: seed.phone }, password_hash: hash, salt });
  }
  return {
    version: 2,
    accounts,
    sessions: {},
    plots: seedPlots(),
    tasks: seedTasks(),
    damage_reports: seedReports(),
    sms_logs: [],
    sms_recipients: SEED_RECIPIENTS.map((r) => ({ ...r })),
    simulated_flood: false,
  };
}

function read(): DemoDb | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DemoDb;
    return parsed && parsed.version === 2 && Array.isArray(parsed.accounts) ? parsed : null;
  } catch {
    return null;
  }
}

export async function getDb(): Promise<DemoDb> {
  if (cache) return cache;
  const stored = read();
  if (stored) {
    cache = stored;
    return cache;
  }
  seeding ??= buildSeed().then((db) => {
    cache = db;
    saveDb();
    seeding = null;
    return db;
  });
  return seeding;
}

export function saveDb(): void {
  if (!cache) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
  } catch {
    // Storage full or blocked: the in-memory copy still serves this tab.
  }
}

export async function resetDb(): Promise<void> {
  const previousSessions = cache?.sessions ?? {};
  cache = await buildSeed();
  // Keep demo personas signed in across a reset.
  cache.sessions = Object.fromEntries(
    Object.entries(previousSessions).filter(([, id]) => cache!.accounts.some((a) => a.user.id === id))
  );
  saveDb();
}

export const newId = (prefix: string) => `${prefix}-${randomId(4)}`;

// Another tab wrote the repository: drop the cached copy so it is re-read.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) cache = null;
  });
}
