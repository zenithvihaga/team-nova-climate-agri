/**
 * In-browser demonstration API. Keeps the same paths and response shapes the UI already uses,
 * so replacing this file with a FastAPI client later does not require rewriting the views.
 *
 * Role and jurisdiction checks here are for demonstration only; they are not a security boundary.
 */
import { AuthUser, DamageReport, FarmPlot, ImpactRecord, SmsDispatchLog } from '../types/app';
import * as ai from './ai';
import { CROP_CATALOG, getCropById } from './data/crops';
import { findDSDivision, PILOT_DISTRICTS, PILOT_DS_DIVISIONS } from './data/geography';
import { hashPassword, normalizeSriLankanMobile, randomId, verifyPassword } from './identity';
import { Account, DemoDb, getDb, newId, resetDb, saveDb } from './store';
import { demoWeather } from './weather';

export class DemoApiError extends Error {
  constructor(public status: number, message: string, public code = 'ERROR') {
    super(message);
  }
}

const fail = (status: number, message: string, code?: string): never => {
  throw new DemoApiError(status, message, code);
};

type Body = Record<string, any>;

interface Ctx {
  db: DemoDb;
  body: Body;
  query: URLSearchParams;
  token: string | null;
  params: string[];
}

/** Prototype jurisdiction codes. Each is bound to exactly one area; arbitrary codes are refused. */
const OFFICER_CODES: Record<string, { ds: string; gn?: string; designation: 'agricultural_officer' | 'grama_niladhari' }> = {
  'NOVA-KAL-BUL': { ds: 'bulathsinhala', designation: 'agricultural_officer' },
  'NOVA-KAL-AGA': { ds: 'agalawatta', designation: 'agricultural_officer' },
  'NOVA-ANU-KEK': { ds: 'kekirawa', designation: 'agricultural_officer' },
  'NOVA-NE-NEL': { ds: 'nuwara_eliya', designation: 'agricultural_officer' },
  'NOVA-GN-BUL02': { ds: 'bulathsinhala', gn: 'bul-02', designation: 'grama_niladhari' },
};

const toLang = (value: unknown): 'en' | 'si' | 'ta' => (value === 'si' || value === 'ta' ? value : 'en');
const text = (value: unknown, max = 120) => String(value ?? '').trim().slice(0, max);
const acresOf = (p: FarmPlot) => (p.area_unit === 'hectares' ? p.area_value * 2.471 : p.area_value);
const round = (n: number, d = 2) => Number(n.toFixed(d));

function requireUser(ctx: Ctx): Account {
  const userId = ctx.token ? ctx.db.sessions[ctx.token] : undefined;
  const account = userId ? ctx.db.accounts.find((a) => a.user.id === userId) : undefined;
  return account ?? fail(401, 'Please sign in again.', 'UNAUTHORIZED');
}

function requireRole(ctx: Ctx, role: 'farmer' | 'officer'): Account {
  const account = requireUser(ctx);
  if (account.user.role !== role) fail(403, `This action requires a ${role} account.`, 'FORBIDDEN_ROLE');
  return account;
}

function openSession(db: DemoDb, account: Account) {
  const token = randomId(24);
  db.sessions[token] = account.user.id;
  saveDb();
  return { user: account.user, token };
}

function assertArea(districtId: string, dsId: string, gnId: string) {
  const ds = findDSDivision(dsId);
  if (!ds || ds.district_id !== districtId) fail(400, 'The DS division does not belong to the selected district.');
  if (!ds!.gn_divisions.some((g) => g.id === gnId)) fail(400, 'The GN division does not belong to the selected DS division.');
}

function assertZone(user: AuthUser, requestedDs?: string | null): string {
  const target = requestedDs ? findDSDivision(requestedDs)?.id ?? requestedDs : user.ds_division_id;
  if (!user.authorized_ds_divisions.includes(target)) {
    const allowed = user.authorized_ds_divisions.map((id) => findDSDivision(id)?.name ?? id).join(', ');
    fail(403, `Zone-lock: this demonstration officer is authorised only for ${allowed}. Access to ${target} is blocked.`, 'ZONE_LOCK');
  }
  return target;
}

/** Applies the officer's DS lock and, for Grama Niladhari officers, the GN lock. */
function inJurisdiction(user: AuthUser, row: { ds_division_id: string; gn_division_id: string }) {
  if (!user.authorized_ds_divisions.includes(row.ds_division_id)) return false;
  const gns = user.authorized_gn_divisions;
  return !gns || gns.length === 0 || gns.includes(row.gn_division_id);
}

/** Deterministic model estimate per acre for resource-deferral tasks only. */
const PER_ACRE = { water: 4000, fertilizer: 15, lkr: 4500, energy: 2.5, co2: 46.2 };

function impactFor(db: DemoDb, farmerId: string): ImpactRecord {
  const done = db.tasks.filter((t) => t.farmer_id === farmerId && t.completed);
  const dayKey = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' });
  const days = Array.from({ length: 7 }, (_, i) => new Date(Date.now() - (6 - i) * 86_400_000));
  const history = days.map((d) => ({
    day: d.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'Asia/Colombo' }),
    water_l: 0,
    lkr: 0,
    key: dayKey(d),
  }));
  let acresTotal = 0;
  for (const task of done) {
    if (!task.impact_eligible) continue;
    const plot = db.plots.find((p) => p.id === task.plot_id);
    if (!plot) continue;
    const acres = acresOf(plot);
    acresTotal += acres;
    const bucket = history.find((h) => task.completed_at && h.key === dayKey(new Date(task.completed_at)));
    if (bucket) {
      bucket.water_l += Math.round(PER_ACRE.water * acres);
      bucket.lkr += Math.round(PER_ACRE.lkr * acres);
    }
  }
  return {
    water_saved_litres: Math.round(PER_ACRE.water * acresTotal),
    fertilizer_saved_kg: round(PER_ACRE.fertilizer * acresTotal, 1),
    energy_saved_kwh: round(PER_ACRE.energy * acresTotal, 1),
    co2e_avoided_kg: round(PER_ACRE.co2 * acresTotal, 1),
    financial_savings_lkr: Math.round(PER_ACRE.lkr * acresTotal),
    completed_task_count: done.length,
    weekly_history: history.map(({ day, water_l, lkr }) => ({ day, water_l, lkr })),
  };
}

function officerSummary(db: DemoDb, user: AuthUser) {
  const ds = findDSDivision(user.ds_division_id) ?? PILOT_DS_DIVISIONS[0];
  const plots = db.plots.filter((p) => inJurisdiction(user, p));
  const reports = db.damage_reports.filter((r) => inJurisdiction(user, r));
  const farmers = new Map<string, any>();
  for (const p of plots) {
    const entry = farmers.get(p.farmer_id) ?? {
      farmer_id: p.farmer_id,
      farmer_name: p.farmer_name,
      farmer_ref: p.farmer_ref,
      gn_division_id: p.gn_division_id,
      plots_count: 0,
      total_acres: 0,
      crops: [] as string[],
      active_7d: db.tasks.some(
        (t) => t.farmer_id === p.farmer_id && t.completed_at && Date.now() - Date.parse(t.completed_at) < 7 * 86_400_000
      ),
      tasks_completed: db.tasks.filter((t) => t.farmer_id === p.farmer_id && t.completed).length,
      pending_issues: reports.filter((r) => r.farmer_id === p.farmer_id && r.officer_status === 'pending_review').length,
    };
    entry.plots_count += 1;
    entry.total_acres = round(entry.total_acres + acresOf(p));
    if (!entry.crops.includes(p.crop_id)) entry.crops.push(p.crop_id);
    farmers.set(p.farmer_id, entry);
  }
  const crops = new Map<string, { crop_id: string; acres: number; plots: number }>();
  for (const p of plots) {
    const row = crops.get(p.crop_id) ?? { crop_id: p.crop_id, acres: 0, plots: 0 };
    row.acres = round(row.acres + acresOf(p));
    row.plots += 1;
    crops.set(p.crop_id, row);
  }
  const impacts = [...farmers.keys()].map((id) => impactFor(db, id));
  const list = [...farmers.values()];
  return {
    ds,
    farmers: list,
    plots,
    reports,
    sms_logs: db.sms_logs.filter((s) => s.ds_division_id === ds.id),
    sms_recipients: db.sms_recipients.filter((r) => inJurisdiction(user, r)),
    crop_breakdown: [...crops.values()],
    kpis: {
      registered_farmers: farmers.size,
      active_farmers_7d: list.filter((f) => f.active_7d).length,
      registered_plots: plots.length,
      total_cultivated_acres: round(plots.reduce((sum, p) => sum + acresOf(p), 0)),
      pending_damage_reports: reports.filter((r) => r.officer_status === 'pending_review').length,
      sos_requests: reports.filter((r) => r.is_sos && r.officer_status === 'pending_review').length,
      estimated_water_saved_litres: impacts.reduce((s, i) => s + i.water_saved_litres, 0),
      estimated_lkr_saved: impacts.reduce((s, i) => s + i.financial_savings_lkr, 0),
      estimated_co2e_kg: round(impacts.reduce((s, i) => s + i.co2e_avoided_kg, 0), 1),
    },
  };
}

function plotFromBody(ctx: Ctx, user: AuthUser, existing?: FarmPlot): FarmPlot {
  const b = ctx.body;
  const name = text(b.plot_name ?? existing?.plot_name, 60);
  const cropId = text(b.crop_id ?? existing?.crop_id, 32);
  const area = Number(b.area_value ?? existing?.area_value);
  if (!name) fail(400, 'Plot name is required.');
  if (!getCropById(cropId)) fail(400, 'Choose a crop from the catalogue.');
  if (!Number.isFinite(area) || area <= 0 || area > 1000) fail(400, 'Land area must be between 0 and 1000.');
  const district = text(b.district_id ?? existing?.district_id ?? user.district_id);
  const ds = text(b.ds_division_id ?? existing?.ds_division_id ?? user.ds_division_id);
  let gn = text(b.gn_division_id ?? existing?.gn_division_id ?? user.gn_division_id);
  const division = findDSDivision(ds);
  if (division && !division.gn_divisions.some((g) => g.id === gn)) gn = division.gn_divisions[0].id;
  assertArea(district, ds, gn);
  const crop = getCropById(cropId)!;
  const stage = text(b.growth_stage ?? existing?.farmer_reported_stage, 60) || crop.growth_stages[0];
  const additional: string[] = Array.isArray(b.additional_crops)
    ? b.additional_crops.map(String).filter((c: string) => c !== cropId && getCropById(c))
    : existing?.additional_crops ?? [];
  return {
    id: existing?.id ?? newId('plot'),
    farmer_id: user.id,
    farmer_name: user.full_name,
    farmer_ref: user.reference_id,
    plot_name: name,
    district_id: district,
    ds_division_id: ds,
    gn_division_id: gn,
    crop_id: cropId,
    additional_crops: additional,
    area_value: area,
    area_unit: (b.area_unit ?? existing?.area_unit) === 'hectares' ? 'hectares' : 'acres',
    planting_date: text(b.planting_date ?? existing?.planting_date, 10) || new Date().toISOString().slice(0, 10),
    farmer_reported_stage: stage,
    expected_stage: stage,
    ai_observed_note: existing?.ai_observed_note ?? 'No photo analysed for this plot.',
    verified_measurement_status: existing?.verified_measurement_status ?? 'not_measured',
    irrigation_method: text(b.irrigation_method ?? existing?.irrigation_method, 60) || 'Rain-fed / Manual',
    season: (b.season ?? existing?.season) === 'Yala' ? 'Yala' : 'Maha',
  };
}

function addStarterTasks(db: DemoDb, plot: FarmPlot) {
  const crop = getCropById(plot.crop_id)?.name ?? plot.crop_id;
  db.tasks.unshift(
    {
      id: newId('task'), plot_id: plot.id, farmer_id: plot.farmer_id, category: 'inspection',
      title: `Inspect drainage and soil moisture on ${plot.plot_name}`,
      reason: `Sample starter task for a new ${crop} plot.`,
      suggested_time: '07:00 – 09:00', priority: 'high', expected_benefit: 'Field safety and crop-care check',
      completed: false, impact_eligible: false,
    },
    {
      id: newId('task'), plot_id: plot.id, farmer_id: plot.farmer_id, category: 'irrigation',
      title: 'Skip one irrigation cycle if the soil is already moist',
      reason: 'Sample starter task: check below the surface before deciding.',
      suggested_time: '06:00 – 08:00', priority: 'medium', expected_benefit: 'Adds a model estimate to your impact record',
      completed: false, impact_eligible: true,
    }
  );
}

type Handler = (ctx: Ctx) => unknown | Promise<unknown>;

const routes: Array<[string, RegExp, Handler]> = [
  ['GET', /^\/api\/health$/, ({ db }) => ({ status: 'demo', live_ai_configured: false, sms_mode: 'DRY_RUN_ONLY', simulated_flood: db.simulated_flood, timezone: 'Asia/Colombo' })],
  ['GET', /^\/api\/geography$/, () => ({ districts: PILOT_DISTRICTS, ds_divisions: PILOT_DS_DIVISIONS })],
  ['GET', /^\/api\/crops$/, () => ({ crops: CROP_CATALOG })],
  ['GET', /^\/api\/weather$/, ({ db, query }) => demoWeather(query.get('ds_division') ?? 'bulathsinhala', db.simulated_flood)],

  ['GET', /^\/api\/auth\/me$/, (ctx) => ({ user: requireUser(ctx).user })],
  ['POST', /^\/api\/auth\/logout$/, ({ db, token }) => { if (token) delete db.sessions[token]; saveDb(); return {}; }],
  ['POST', /^\/api\/auth\/demo-login$/, ({ db, body }) => {
    const ids: Record<string, string> = {
      demo_farmer_kalutara: 'farmer-demo-01', demo_farmer_anuradhapura: 'farmer-demo-02', demo_farmer_nuwara_eliya: 'farmer-demo-03',
      demo_officer_kalutara: 'officer-demo-01', demo_officer_anuradhapura: 'officer-demo-02',
    };
    const account = db.accounts.find((a) => a.user.id === ids[text(body.persona_id)]);
    return account ? openSession(db, account) : fail(404, 'Demo persona not found.');
  }],
  ['POST', /^\/api\/auth\/login$/, async ({ db, body }) => {
    const identifier = text(body.identifier, 40);
    const phone = normalizeSriLankanMobile(identifier);
    const account = db.accounts.find((a) =>
      phone ? a.phone === phone : a.login_id.toUpperCase() === identifier.toUpperCase()
    );
    if (!account || !(await verifyPassword(String(body.password ?? ''), account.password_hash, account.salt))) {
      return fail(401, 'Incorrect mobile number / ID or password.', 'INVALID_CREDENTIALS');
    }
    // One mobile number holds one role: a wrong-tab sign-in is refused, never switched.
    const expected = body.expected_role;
    if ((expected === 'farmer' || expected === 'officer') && account.user.role !== expected) {
      return fail(
        403,
        expected === 'farmer'
          ? 'This mobile number is registered as an Agricultural Officer account. One mobile number cannot be used for both Farmer and Officer roles. Please sign in from the Officer tab.'
          : 'This mobile number is registered as a Farmer account. One mobile number cannot be used for both Farmer and Officer roles. Please sign in from the Farmer tab.',
        'ROLE_MISMATCH'
      );
    }
    return openSession(db, account);
  }],
  ['POST', /^\/api\/auth\/register-farmer$/, async (ctx) => {
    const { db, body } = ctx;
    const fullName = text(body.full_name, 80);
    const phone = normalizeSriLankanMobile(String(body.phone ?? ''));
    const password = String(body.password ?? '');
    if (fullName.length < 2) fail(400, 'Enter your full name.');
    if (!phone) fail(400, 'Enter a Sri Lankan mobile number, for example 071 234 5678.', 'INVALID_PHONE');
    if (password.length < 8) fail(400, 'Password must be at least 8 characters.');
    if (db.accounts.some((a) => a.phone === phone)) {
      fail(409, 'An account already exists for this mobile number. Please sign in instead.', 'PHONE_EXISTS');
    }
    assertArea(text(body.district_id), text(body.ds_division_id), text(body.gn_division_id));
    const { hash, salt } = await hashPassword(password);
    const user: AuthUser = {
      id: newId('farmer'), role: 'farmer', full_name: fullName,
      reference_id: `NOVA-FRM-${4000 + Math.floor(Math.random() * 5999)}`,
      preferred_language: toLang(body.preferred_language),
      district_id: text(body.district_id), ds_division_id: text(body.ds_division_id), gn_division_id: text(body.gn_division_id),
      authorized_ds_divisions: [text(body.ds_division_id)], is_demo: true, phone: phone!,
    };
    const account: Account = { user, login_id: phone!, phone: phone!, password_hash: hash, salt };
    db.accounts.push(account);
    let initialPlot: FarmPlot | null = null;
    if (body.plot_name && body.primary_crop && body.area_value) {
      initialPlot = plotFromBody({ ...ctx, body: { ...body, crop_id: body.primary_crop } }, user);
      db.plots.unshift(initialPlot);
      addStarterTasks(db, initialPlot);
    }
    return { ...openSession(db, account), initial_plot: initialPlot };
  }],
  ['POST', /^\/api\/auth\/register-officer$/, async ({ db, body }) => {
    const fullName = text(body.full_name, 80);
    const officerId = text(body.officer_id, 32).toUpperCase();
    const password = String(body.password ?? '');
    const zone = OFFICER_CODES[text(body.authorization_code, 32).toUpperCase()];
    if (fullName.length < 2 || !officerId) fail(400, 'Full name and official ID reference are required.');
    if (password.length < 8) fail(400, 'Password must be at least 8 characters.');
    if (!zone) fail(403, 'Invalid officer jurisdiction code. Access was not granted.', 'INVALID_CODE');
    const ds = findDSDivision(zone!.ds)!;
    if (ds.id !== text(body.ds_division_id) || ds.district_id !== text(body.district_id)) {
      fail(403, `Zone-lock: this code is valid only for ${ds.name} DS division.`, 'ZONE_LOCK');
    }
    if (db.accounts.some((a) => a.login_id.toUpperCase() === officerId)) {
      fail(409, 'This official ID is already registered. Please sign in instead.', 'ID_EXISTS');
    }
    const phone = body.phone ? normalizeSriLankanMobile(String(body.phone)) : '';
    if (body.phone && !phone) fail(400, 'Enter a Sri Lankan mobile number or leave it empty.', 'INVALID_PHONE');
    if (phone && db.accounts.some((a) => a.phone === phone)) fail(409, 'That mobile number is already registered.', 'PHONE_EXISTS');
    const { hash, salt } = await hashPassword(password);
    const user: AuthUser = {
      id: newId('officer'), role: 'officer', full_name: fullName, reference_id: officerId,
      preferred_language: toLang(body.preferred_language), district_id: ds.district_id, ds_division_id: ds.id,
      gn_division_id: zone!.gn, authorized_ds_divisions: [ds.id], authorized_gn_divisions: zone!.gn ? [zone!.gn] : [],
      designation: zone!.designation, phone: phone || undefined, is_demo: true,
    };
    const account: Account = { user, login_id: officerId, phone: phone || '', password_hash: hash, salt };
    db.accounts.push(account);
    return openSession(db, account);
  }],

  ['PATCH', /^\/api\/(?:farmer\/)?profile$/, (ctx) => {
    const account = requireUser(ctx);
    const { body, db } = ctx;
    const next: AuthUser = { ...account.user };
    if (body.full_name !== undefined) {
      const name = text(body.full_name, 80);
      if (name.length < 2) fail(400, 'Enter your full name.');
      next.full_name = name;
    }
    if (body.preferred_language !== undefined) next.preferred_language = toLang(body.preferred_language);
    for (const key of ['nic_reference', 'assigned_officer', 'main_crop', 'avatar'] as const) {
      if (body[key] !== undefined) next[key] = text(body[key], 60) || undefined;
    }
    if (body.phone !== undefined && text(body.phone)) {
      const phone = normalizeSriLankanMobile(String(body.phone));
      if (!phone) fail(400, 'Enter a Sri Lankan mobile number.', 'INVALID_PHONE');
      if (db.accounts.some((a) => a !== account && a.phone === phone)) {
        fail(409, 'That mobile number belongs to another account.', 'PHONE_EXISTS');
      }
      next.phone = phone!;
      account.phone = phone!;
      if (next.role === 'farmer') account.login_id = phone!;
    }
    // Officers cannot move themselves to another jurisdiction.
    if (next.role === 'farmer' && (body.district_id || body.ds_division_id || body.gn_division_id)) {
      const district = text(body.district_id ?? next.district_id);
      const ds = text(body.ds_division_id ?? next.ds_division_id);
      const gn = text(body.gn_division_id ?? next.gn_division_id);
      assertArea(district, ds, gn);
      Object.assign(next, { district_id: district, ds_division_id: ds, gn_division_id: gn, authorized_ds_divisions: [ds] });
    }
    account.user = next;
    for (const row of [...db.plots, ...db.damage_reports]) {
      if (row.farmer_id === next.id) row.farmer_name = next.full_name;
    }
    saveDb();
    return { user: next };
  }],

  ['GET', /^\/api\/farmer\/dashboard$/, (ctx) => {
    const { user } = requireRole(ctx, 'farmer');
    const { db, query } = ctx;
    const plots = db.plots.filter((p) => p.farmer_id === user.id);
    const active = plots.find((p) => p.id === query.get('plot_id')) ?? plots[0] ?? null;
    return {
      user,
      plots,
      active_plot: active,
      tasks: db.tasks.filter((t) => t.farmer_id === user.id && (!active || t.plot_id === active.id)),
      all_tasks: db.tasks.filter((t) => t.farmer_id === user.id),
      impact: impactFor(db, user.id),
      damage_reports: db.damage_reports.filter((r) => r.farmer_id === user.id),
      weather: demoWeather(active?.ds_division_id ?? user.ds_division_id, db.simulated_flood),
      simulated_flood: db.simulated_flood,
    };
  }],
  ['POST', /^\/api\/farmer\/plots$/, (ctx) => {
    const { user } = requireRole(ctx, 'farmer');
    const plot = plotFromBody(ctx, user);
    ctx.db.plots.unshift(plot);
    addStarterTasks(ctx.db, plot);
    saveDb();
    return { plot };
  }],
  ['PATCH', /^\/api\/farmer\/plots\/([\w-]+)$/, (ctx) => {
    const { user } = requireRole(ctx, 'farmer');
    const index = ctx.db.plots.findIndex((p) => p.id === ctx.params[0] && p.farmer_id === user.id);
    if (index < 0) fail(404, 'Plot not found.');
    ctx.db.plots[index] = plotFromBody(ctx, user, ctx.db.plots[index]);
    saveDb();
    return { plot: ctx.db.plots[index] };
  }],
  ['DELETE', /^\/api\/farmer\/plots\/([\w-]+)$/, (ctx) => {
    const { user } = requireRole(ctx, 'farmer');
    const id = ctx.params[0];
    if (!ctx.db.plots.some((p) => p.id === id && p.farmer_id === user.id)) fail(404, 'Plot not found.');
    ctx.db.plots = ctx.db.plots.filter((p) => p.id !== id);
    ctx.db.tasks = ctx.db.tasks.filter((t) => t.plot_id !== id || t.completed);
    saveDb();
    return { deleted: true };
  }],
  ['POST', /^\/api\/farmer\/tasks\/([\w-]+)\/complete$/, (ctx) => {
    const { user } = requireRole(ctx, 'farmer');
    const task = ctx.db.tasks.find((t) => t.id === ctx.params[0] && t.farmer_id === user.id);
    if (!task) return fail(404, 'Task not found for this account.');
    const already = task.completed;
    if (!already) {
      task.completed = true;
      task.completed_at = new Date().toISOString();
      saveDb();
    }
    return { task, already_completed: already, impact: impactFor(ctx.db, user.id) };
  }],
  ['POST', /^\/api\/farmer\/damage-reports$/, (ctx) => {
    const { user } = requireRole(ctx, 'farmer');
    const { body, db } = ctx;
    const plot = db.plots.find((p) => p.id === body.plot_id && p.farmer_id === user.id);
    if (!plot) return fail(400, 'Register a plot first, then select it for the report.');
    const categories = ['flood_inundation', 'wind_lodging', 'disease_outbreak', 'drought_stress', 'landslide_erosion'];
    if (!categories.includes(String(body.category))) fail(400, 'Choose a damage category.');
    const description = text(body.description, 600);
    if (!description) fail(400, 'Describe what happened.');
    const severity = ['critical', 'high', 'moderate', 'low'].includes(body.reported_severity) ? body.reported_severity : 'moderate';
    const report: DamageReport = {
      id: newId('dmg'), reference_number: `NOVA-DMG-${1000 + Math.floor(Math.random() * 8999)}`,
      farmer_id: user.id, farmer_name: user.full_name, farmer_ref: user.reference_id,
      plot_id: plot.id, plot_name: plot.plot_name, crop_id: plot.crop_id,
      district_id: plot.district_id, ds_division_id: plot.ds_division_id, gn_division_id: plot.gn_division_id,
      category: body.category, description, reported_severity: severity,
      ai_triage_priority: 'pending_review', ai_triage_reason: 'Not triaged yet.',
      officer_status: 'pending_review', has_photo: Boolean(body.has_photo), is_sos: Boolean(body.is_sos),
      created_at: new Date().toISOString(),
    };
    db.damage_reports.unshift(report);
    saveDb();
    return { report };
  }],

  ['GET', /^\/api\/officer\/overview$/, (ctx) => {
    const { user } = requireRole(ctx, 'officer');
    const ds = assertZone(user, ctx.query.get('ds_division'));
    return {
      ...officerSummary(ctx.db, user),
      weather: demoWeather(ds, ctx.db.simulated_flood),
      simulated_flood: ctx.db.simulated_flood,
      pilot_geography: { districts: PILOT_DISTRICTS, ds_divisions: PILOT_DS_DIVISIONS },
    };
  }],
  ['PATCH', /^\/api\/officer\/damage-reports\/([\w-]+)$/, (ctx) => {
    const { user } = requireRole(ctx, 'officer');
    const report = ctx.db.damage_reports.find((r) => r.id === ctx.params[0] && inJurisdiction(user, r));
    if (!report) return fail(404, 'Report not found within your authorised jurisdiction.');
    const { officer_status, officer_note, run_triage } = ctx.body;
    if (run_triage) {
      // Transparent rule, labelled as simulated. It is a suggestion, never a decision.
      const priority = report.is_sos || report.reported_severity === 'critical' || report.reported_severity === 'high'
        ? 'high' : report.reported_severity === 'moderate' ? 'medium' : 'low';
      report.ai_triage_priority = priority;
      report.ai_triage_reason = `SIMULATED rule-based suggestion (not AI): ${report.is_sos ? 'SOS flag, ' : ''}farmer reported ${report.reported_severity} severity. Officer confirmation required.`;
    }
    if (officer_status !== undefined) {
      const valid = ['pending_review', 'verified_relief_queued', 'field_visit_scheduled', 'resolved'];
      if (!valid.includes(String(officer_status))) fail(400, 'Invalid status.');
      report.officer_status = officer_status;
    }
    if (typeof officer_note === 'string') report.officer_note = officer_note.slice(0, 300);
    saveDb();
    return { report };
  }],
  ['PATCH', /^\/api\/officer\/sms-recipients\/([\w-]+)$/, (ctx) => {
    const { user } = requireRole(ctx, 'officer');
    const recipient = ctx.db.sms_recipients.find((r) => r.id === ctx.params[0] && inJurisdiction(user, r));
    if (!recipient) return fail(404, 'Recipient not found in your jurisdiction.');
    const name = text(ctx.body.name ?? recipient.name, 60);
    const phone = normalizeSriLankanMobile(String(ctx.body.phone ?? recipient.phone));
    // Only the reserved fictional block is accepted so a real number can never be stored here.
    if (!phone || !phone.startsWith('+94700000')) fail(400, 'Use a fictional number from the 070 000 0xxx block.');
    Object.assign(recipient, { name: name || recipient.name, phone, language: toLang(ctx.body.language ?? recipient.language) });
    saveDb();
    return { recipient };
  }],
  ['POST', /^\/api\/officer\/sms-send$/, (ctx) => {
    const { user } = requireRole(ctx, 'officer');
    const { body, db } = ctx;
    const ds = assertZone(user, body.ds_division_id);
    if (!body.dry_run_confirmed) fail(400, 'Review and confirm the dry run first.');
    const gn = text(body.gn_division_id) || 'all';
    const recipients = db.sms_recipients.filter(
      (r) => r.ds_division_id === ds && inJurisdiction(user, r) && (gn === 'all' || r.gn_division_id === gn)
    );
    if (recipients.length === 0) fail(400, 'No demonstration recipients are registered in the selected area.');
    const entry: SmsDispatchLog = {
      id: newId('sms'), ds_division_id: ds, gn_division_id: gn, category: text(body.category) || 'weather_advisory',
      recipient_count: recipients.length,
      message_en: text(body.message_en, 320), message_si: text(body.message_si, 320), message_ta: text(body.message_ta, 320),
      mode: 'DRY_RUN_SIMULATION', status: 'DRY RUN — recorded locally. No SMS was sent.',
      created_at: new Date().toISOString(), demo_replies: [],
    };
    db.sms_logs.unshift(entry);
    saveDb();
    return { sms_log: entry };
  }],
  ['GET', /^\/api\/officer\/supply-demand$/, (ctx) => {
    const { user } = requireRole(ctx, 'officer');
    assertZone(user, ctx.query.get('ds_division'));
    const summary = officerSummary(ctx.db, user);
    const rows = summary.crop_breakdown.map((b) => {
      const crop = getCropById(b.crop_id);
      const mid = crop ? (crop.expected_yield_kg_per_acre[0] + crop.expected_yield_kg_per_acre[1]) / 2 : 1500;
      const harvest = Math.round(b.acres * mid);
      const demand = Math.round(harvest * (b.crop_id === 'tomato' ? 0.78 : 1.08));
      const balance = harvest - demand;
      const status = balance > 1200 ? 'potential_oversupply' : balance < -1000 ? 'potential_shortage' : 'balanced';
      return {
        crop_id: b.crop_id, crop_name: crop?.name ?? b.crop_id, pilot_acres: b.acres,
        estimated_harvest_kg: harvest, demo_regional_demand_kg: demand, balance_kg: balance, status,
        salvage_guidance: status === 'potential_oversupply'
          ? 'Explore transport or processing options early to avoid post-harvest waste.'
          : status === 'potential_shortage'
          ? 'Explore supply from neighbouring pilot divisions.'
          : 'Sample figures are roughly balanced.',
      };
    });
    return {
      ds_division: summary.ds.name,
      scope_notice: 'Illustrative demonstration figures derived from sample acreage and assumed yields and demand — not production statistics.',
      rows,
    };
  }],

  ['POST', /^\/api\/ai\/plant-doctor$/, (ctx) => { requireUser(ctx); return ai.plantDoctor(String(ctx.body.image_base64 ?? ''), toLang(ctx.body.language)); }],
  ['POST', /^\/api\/ai\/soil-vision$/, (ctx) => { requireUser(ctx); return ai.soilVision(String(ctx.body.image_base64 ?? ''), toLang(ctx.body.language)); }],
  ['POST', /^\/api\/crop-explorer$/, ({ body }) => {
    const cropName = text(body.crop_name ?? body.query, 80);
    if (cropName.length < 2) fail(400, 'Type at least two characters.');
    return ai.cropExplorer(cropName, toLang(body.lang ?? body.language));
  }],
  ['POST', /^\/api\/ai\/crop-explorer$/, ({ body }) => {
    const query = text(body.query ?? body.crop_name, 80);
    if (query.length < 2) fail(400, 'Type at least two characters.');
    return ai.cropExplorer(query, toLang(body.language ?? body.lang));
  }],
  ['POST', /^\/api\/ai\/assistant$/, ({ body }) => {
    const message = text(body.message, 500);
    if (!message) fail(400, 'Type a question.');
    return ai.assistant(message, toLang(body.language));
  }],
  ['POST', /^\/api\/ai\/officer-brief$/, (ctx) => {
    const { user } = requireRole(ctx, 'officer');
    const ds = assertZone(user, ctx.body.ds_division_id);
    const { kpis } = officerSummary(ctx.db, user);
    return ai.officerBrief(ds, { farmers: kpis.registered_farmers, plots: kpis.registered_plots, acres: kpis.total_cultivated_acres, pending: kpis.pending_damage_reports, sos: kpis.sos_requests }, toLang(ctx.body.language));
  }],

  ['POST', /^\/api\/demo\/simulate-flood$/, ({ db, body }) => { db.simulated_flood = Boolean(body.active); saveDb(); return { simulated_flood: db.simulated_flood }; }],
  ['POST', /^\/api\/demo\/reset$/, async () => { await resetDb(); return { reset: true, timestamp: new Date().toISOString() }; }],
];

export async function demoRequest(path: string, method: string, body: Body, token: string | null): Promise<unknown> {
  const url = new URL(path, 'http://demo.local');
  for (const [verb, pattern, handler] of routes) {
    if (verb !== method) continue;
    const match = pattern.exec(url.pathname);
    if (!match) continue;
    const db = await getDb();
    const result = await handler({ db, body, query: url.searchParams, token, params: match.slice(1) });
    // Callers must never hold references into the repository.
    return result === undefined ? result : structuredClone(result);
  }
  return fail(404, `No demonstration handler for ${method} ${url.pathname}`);
}
