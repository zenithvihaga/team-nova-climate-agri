import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const memory = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => void memory.set(k, v),
  removeItem: (k: string) => void memory.delete(k),
});
const network = vi.fn(() => Promise.reject(new Error('network is forbidden in the demo layer')));
vi.stubGlobal('fetch', network);

let api: typeof import('../src/demo/api');
let identity: typeof import('../src/demo/identity');
let store: typeof import('../src/demo/store');

beforeAll(async () => {
  api = await import('../src/demo/api');
  identity = await import('../src/demo/identity');
  store = await import('../src/demo/store');
});

beforeEach(async () => {
  memory.clear();
  await store.resetDb();
});

const call = <T = any>(method: string, path: string, body: object = {}, token: string | null = null) =>
  api.demoRequest(path, method, body as Record<string, unknown>, token) as Promise<T>;

const login = (identifier: string, password = store.DEMO_PASSWORD) =>
  call('POST', '/api/auth/login', { identifier, password });

const farmer = {
  full_name: 'Test Farmer',
  phone: '070 123 4567',
  password: 'Password#123',
  district_id: 'kalutara',
  ds_division_id: 'bulathsinhala',
  gn_division_id: 'bul-01',
};

describe('phone normalisation', () => {
  it('maps equivalent formats to one canonical number', () => {
    for (const value of ['0701234567', '070 123 4567', '+94701234567', '94701234567', '0094701234567', '701234567']) {
      expect(identity.normalizeSriLankanMobile(value)).toBe('+94701234567');
    }
  });
  it('rejects landlines and foreign numbers', () => {
    for (const value of ['0112345678', '+447911123456', '12345', '']) {
      expect(identity.normalizeSriLankanMobile(value)).toBeNull();
    }
  });
});

describe('authentication', () => {
  it('registers, then rejects the same number in another format', async () => {
    const first = await call('POST', '/api/auth/register-farmer', farmer);
    expect(first.user.phone).toBe('+94701234567');
    await expect(call('POST', '/api/auth/register-farmer', { ...farmer, phone: '+94 70 123 4567' })).rejects.toMatchObject({ status: 409, code: 'PHONE_EXISTS' });
  });
  it('never persists a plaintext password', async () => {
    await call('POST', '/api/auth/register-farmer', farmer);
    expect([...memory.values()].join('')).not.toContain(farmer.password);
    expect([...memory.values()].join('')).not.toContain(store.DEMO_PASSWORD);
  });
  it('accepts valid and rejects invalid credentials', async () => {
    expect((await login('0700000001')).user.full_name).toBe('Nimal Perera');
    await expect(login('0700000001', 'wrong-password')).rejects.toMatchObject({ status: 401 });
    await expect(login('0709999999')).rejects.toMatchObject({ status: 401 });
  });
  it('refuses a sign-in from the wrong role tab instead of switching portals', async () => {
    const asOfficer = call('POST', '/api/auth/login', { identifier: '0700000001', password: store.DEMO_PASSWORD, expected_role: 'officer' });
    await expect(asOfficer).rejects.toMatchObject({ status: 403, code: 'ROLE_MISMATCH' });
    const asFarmer = call('POST', '/api/auth/login', { identifier: 'NOVA-OFF-KAL01', password: store.DEMO_PASSWORD, expected_role: 'farmer' });
    await expect(asFarmer).rejects.toMatchObject({ status: 403, code: 'ROLE_MISMATCH' });
    const ok = await call('POST', '/api/auth/login', { identifier: '0700000001', password: store.DEMO_PASSWORD, expected_role: 'farmer' });
    expect(ok.user.role).toBe('farmer');
  });
  it('refuses contradictory geography', async () => {
    await expect(call('POST', '/api/auth/register-farmer', { ...farmer, ds_division_id: 'kekirawa' })).rejects.toMatchObject({ status: 400 });
  });
  it('grants officer access only with a matching code', async () => {
    const officer = { full_name: 'New Officer', officer_id: 'DOA-1', password: 'Password#123', district_id: 'kalutara', ds_division_id: 'bulathsinhala' };
    await expect(call('POST', '/api/auth/register-officer', { ...officer, authorization_code: 'ANYTHING' })).rejects.toMatchObject({ code: 'INVALID_CODE' });
    await expect(call('POST', '/api/auth/register-officer', { ...officer, authorization_code: 'NOVA-ANU-KEK' })).rejects.toMatchObject({ code: 'ZONE_LOCK' });
    const ok = await call('POST', '/api/auth/register-officer', { ...officer, authorization_code: 'NOVA-KAL-BUL' });
    expect(ok.user.authorized_ds_divisions).toEqual(['bulathsinhala']);
  });
  it('invalidates the session on logout', async () => {
    const { token } = await login('0700000001');
    await call('POST', '/api/auth/logout', {}, token);
    await expect(call('GET', '/api/auth/me', {}, token)).rejects.toMatchObject({ status: 401 });
  });
});

describe('farm data and jurisdiction', () => {
  it('persists profile and plot changes', async () => {
    const { token } = await login('0700000001');
    await call('PATCH', '/api/profile', { full_name: 'Nimal Updated', nic_reference: 'DEMO-1' }, token);
    await call('PATCH', '/api/farmer/plots/plot-kal-01', { area_value: 3, additional_crops: ['chilli'] }, token);
    const dash = await call('GET', '/api/farmer/dashboard?plot_id=plot-kal-01', {}, token);
    expect(dash.user.full_name).toBe('Nimal Updated');
    expect(dash.active_plot).toMatchObject({ area_value: 3, additional_crops: ['chilli'] });
  });
  it('does not let a farmer touch another farmer plot', async () => {
    const { token } = await login('0700000001');
    await expect(call('PATCH', '/api/farmer/plots/plot-anu-01', { area_value: 9 }, token)).rejects.toMatchObject({ status: 404 });
    await expect(call('DELETE', '/api/farmer/plots/plot-anu-01', {}, token)).rejects.toMatchObject({ status: 404 });
  });
  it('credits impact once, from the plot record', async () => {
    const { token } = await login('0700000001');
    const first = await call('POST', '/api/farmer/tasks/task-02/complete', {}, token);
    const again = await call('POST', '/api/farmer/tasks/task-02/complete', {}, token);
    expect(first.impact.water_saved_litres).toBe(10_000);
    expect(again.already_completed).toBe(true);
    expect(again.impact.water_saved_litres).toBe(10_000);
  });
  it('shows a farmer report only to the officer of that division', async () => {
    const { token } = await login('0700000001');
    const { report } = await call('POST', '/api/farmer/damage-reports', { plot_id: 'plot-kal-01', category: 'flood_inundation', description: 'Unit test report', is_sos: true }, token);
    expect(report.ai_triage_priority).toBe('pending_review');
    const kalutara = await login('NOVA-OFF-KAL01');
    const kekirawa = await login('NOVA-OFF-ANU02');
    const mine = await call('GET', '/api/officer/overview', {}, kalutara.token);
    const other = await call('GET', '/api/officer/overview', {}, kekirawa.token);
    expect(mine.reports.map((r: any) => r.id)).toContain(report.id);
    expect(other.reports.map((r: any) => r.id)).not.toContain(report.id);
    await expect(call('PATCH', `/api/officer/damage-reports/${report.id}`, { officer_status: 'resolved' }, kekirawa.token)).rejects.toMatchObject({ status: 404 });
    await expect(call('GET', '/api/officer/overview?ds_division=bulathsinhala', {}, kekirawa.token)).rejects.toMatchObject({ code: 'ZONE_LOCK' });
    await expect(call('GET', '/api/officer/overview', {}, token)).rejects.toMatchObject({ status: 403 });
  });
});

describe('Grama Niladhari restriction', () => {
  it('limits a GN officer to their own GN division', async () => {
    const gn = await call('POST', '/api/auth/register-officer', {
      full_name: 'GN Officer', officer_id: 'GN-1', password: 'Password#123',
      district_id: 'kalutara', ds_division_id: 'bulathsinhala', authorization_code: 'NOVA-GN-BUL02',
    });
    const view = await call('GET', '/api/officer/overview', {}, gn.token);
    expect(new Set(view.plots.map((p: any) => p.gn_division_id))).toEqual(new Set(['bul-02']));
    expect(view.reports.every((r: any) => r.gn_division_id === 'bul-02')).toBe(true);
    expect(view.sms_recipients).toHaveLength(2);
    await expect(call('PATCH', '/api/officer/damage-reports/dmg-01', { officer_status: 'resolved' }, gn.token)).rejects.toMatchObject({ status: 404 });
  });
});

describe('honesty guarantees', () => {
  it('never invents a risk percentage', async () => {
    const weather = await call('GET', '/api/weather?ds_division=bulathsinhala');
    expect(weather.data_mode).toBe('DEMO');
    expect(weather.deterministic_risk.flood_risk).toBe('unknown');
    expect(weather.deterministic_risk.flood_risk_score_pct).toBeNull();
    await call('POST', '/api/demo/simulate-flood', { active: true });
    const flood = await call('GET', '/api/weather?ds_division=bulathsinhala');
    expect(flood.provider).toContain('SIMULATED');
    expect(flood.deterministic_risk.flood_risk_score_pct).toBeNull();
  });
  it('records SMS as a dry run for filtered fictional recipients with no replies', async () => {
    const { token } = await login('NOVA-OFF-KAL01');
    const body = { ds_division_id: 'bulathsinhala', message_en: 'Test', dry_run_confirmed: true };
    const all = await call('POST', '/api/officer/sms-send', { ...body, gn_division_id: 'all' }, token);
    const one = await call('POST', '/api/officer/sms-send', { ...body, gn_division_id: 'bul-02' }, token);
    expect(all.sms_log).toMatchObject({ recipient_count: 4, mode: 'DRY_RUN_SIMULATION', demo_replies: [] });
    expect(one.sms_log.recipient_count).toBe(2);
    await expect(call('POST', '/api/officer/sms-send', { ...body, dry_run_confirmed: false }, token)).rejects.toThrow();
    await expect(call('PATCH', '/api/officer/sms-recipients/rcp-1', { phone: '0771234567' }, token)).rejects.toThrow(/fictional/);
  });
  it('diagnoses only the bundled sample photograph', async () => {
    const { token } = await login('0700000001');
    const sample = readFileSync('src/assets/images/ai_plant_leaf_sample_1796669313225.jpg').toString('base64');
    const known = await call('POST', '/api/ai/plant-doctor', { image_base64: sample, language: 'en' }, token);
    const unknown = await call('POST', '/api/ai/plant-doctor', { image_base64: btoa('some other picture'), language: 'en' }, token);
    expect(known.source_mode).toBe('SIMULATED_DEMO');
    expect(known.possible_condition).toContain('paddy blast');
    expect(unknown.visible_symptoms).toEqual([]);
    expect(unknown.possible_condition).toContain('No diagnosis');
  });
  it('made no network request at all', () => {
    expect(network).not.toHaveBeenCalled();
  });
});
