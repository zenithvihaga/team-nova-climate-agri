import en from '../i18n/en.json';

const BASE = (import.meta.env.VITE_API_BASE ?? import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');
const USE_MOCK = import.meta.env.VITE_USE_MOCK === '1' || import.meta.env.MODE === 'mock';
const MOCK_DELAY_MS = 320;
const SMS_COOLDOWN_MS = 30 * 60 * 1000;

export const STORAGE_KEYS = Object.freeze({
  token: 'nova_token',
  role: 'nova_role',
  ds_id: 'nova_ds_id',
  lang: 'nova_lang',
});

export const AUTH_CLEARED_EVENT = 'nova:auth-cleared';

export class ApiError extends Error {
  constructor(code, status, message, meta = null) {
    super(message || code);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.meta = meta;
  }
}

/** Maps any thrown error to an i18n key that is guaranteed to exist, so a raw code is never shown. */
export function errorKey(err) {
  const code = err instanceof ApiError ? err.code : null;
  return code && Object.hasOwn(en.errors, code) ? `errors.${code}` : 'errors.UNKNOWN_ERROR';
}

/** Removes the stored session (keeps the language & theme) and tells AuthContext to reset its state. */
export function clearStoredAuth() {
  try {
    localStorage.removeItem(STORAGE_KEYS.token);
    localStorage.removeItem(STORAGE_KEYS.role);
    localStorage.removeItem(STORAGE_KEYS.ds_id);
  } catch {
    // Storage unavailable: in-memory reset still logs out.
  }
  window.dispatchEvent(new Event(AUTH_CLEARED_EVENT));
}

function readToken() {
  try {
    return localStorage.getItem(STORAGE_KEYS.token);
  } catch {
    return null;
  }
}

function toFormData(form) {
  if (form instanceof FormData) return form;
  const fd = new FormData();
  for (const [key, value] of Object.entries(form)) {
    if (value !== undefined && value !== null) fd.append(key, value);
  }
  return fd;
}

async function liveRequest(method, path, { body, form }) {
  const headers = { Accept: 'application/json' };
  const token = readToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let payload;
  if (form !== undefined) {
    payload = toFormData(form);
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(`${BASE}${path}`, { method, headers, body: payload });
  } catch {
    throw new ApiError('NETWORK_ERROR', 0, 'Network request failed');
  }

  let json;
  try {
    json = await res.json();
  } catch {
    throw new ApiError('NETWORK_ERROR', res.status, 'Response was not valid JSON');
  }
  return { httpStatus: res.status, json };
}

// ---------------------------------------------------------------------------
// Mock mode: same envelopes as the backend, unwrapped by the same code path.
// ---------------------------------------------------------------------------

let mockRoutesPromise = null;

function mockError(httpStatus, code, message, extra = {}) {
  return { httpStatus, json: { status: 'error', data: null, error: { code, message, ...extra } } };
}

function getFormField(form, key, fallback = '') {
  if (!form) return fallback;
  if (form instanceof FormData) return form.get(key) ?? fallback;
  return form[key] ?? fallback;
}

const DISEASES_BY_CROP = {
  paddy: [
    {
      disease_id: 'paddy_blast',
      si: 'ගොයම් කොළ අංගමාරය (Paddy Blast)',
      ta: 'நெல் குலைநோய் (Paddy Blast)',
      en: 'Paddy Blast (Magnaporthe oryzae)',
      confidence: 0.91,
    },
    {
      disease_id: 'bacterial_leaf_blight',
      si: 'බැක්ටීරියා කොළ අංගමාරය (Bacterial Leaf Blight)',
      ta: 'பாக்டீரியா இலைக் கருகல் (Bacterial Leaf Blight)',
      en: 'Bacterial Leaf Blight',
      confidence: 0.85,
    },
    {
      disease_id: 'brown_spot',
      si: 'දුඹුරු ලප රෝගය (Brown Spot)',
      ta: 'பழுப்புப் புள்ளி நோய் (Brown Spot)',
      en: 'Rice Brown Spot',
      confidence: 0.82,
    },
  ],
  chilli: [
    {
      disease_id: 'chilli_leaf_curl',
      si: 'මිරිස් කොළ හැකිලීමේ රෝගය (Chilli Leaf Curl)',
      ta: 'மிளகாய் இலைச் சுருட்டு நோய் (Chilli Leaf Curl)',
      en: 'Chilli Leaf Curl Complex',
      confidence: 0.89,
    },
    {
      disease_id: 'chilli_anthracnose',
      si: 'මිරිස් ඇන්ත්‍රැක්නෝස් රෝගය (Chilli Anthracnose)',
      ta: 'மிளகாய் பழ அழுகல் (Chilli Anthracnose)',
      en: 'Chilli Anthracnose / Die-back',
      confidence: 0.84,
    },
  ],
  tomato: [
    {
      disease_id: 'tomato_late_blight',
      si: 'තක්කාලි පසු අංගමාරය (Tomato Late Blight)',
      ta: 'தக்காளி பின் கருகல் நோய் (Late Blight)',
      en: 'Tomato Late Blight',
      confidence: 0.88,
    },
  ],
  carrot: [
    {
      disease_id: 'carrot_alternaria_blight',
      si: 'කැරට් කොළ ලප රෝගය (Carrot Alternaria Blight)',
      ta: 'காரட் இலைப் புள்ளி நோய் (Alternaria Blight)',
      en: 'Carrot Alternaria Leaf Blight',
      confidence: 0.86,
    },
  ],
  potato: [
    {
      disease_id: 'potato_early_blight',
      si: 'අර්තාපල් මුල් අංගමාරය (Potato Early Blight)',
      ta: 'உருளைக்கிழங்கு முன் கருகல் (Early Blight)',
      en: 'Potato Early Blight',
      confidence: 0.9,
    },
  ],
};

async function loadMockRoutes() {
  const [
    dsDivisions,
    dashboard,
    weatherKalBul,
    authLoginFarmer,
    authLoginOfficer,
    officerClaimOk,
    errorDsAlreadyClaimed,
  ] = await Promise.all([
    import('./mock/ds_divisions.json'),
    import('./mock/dashboard.json'),
    import('./mock/weather_KAL-BUL.json'),
    import('./mock/auth_login_farmer.json'),
    import('./mock/auth_login_officer.json'),
    import('./mock/officer_claim_ok.json'),
    import('./mock/error_ds_already_claimed.json'),
  ]).then((mods) => mods.map((m) => m.default));

  const validDsIds = new Set(dsDivisions.ds_divisions.map((d) => d.ds_id));
  const dsById = new Map(dsDivisions.ds_divisions.map((d) => [d.ds_id, d]));
  const claimedDsIds = new Set(['KAL-AGA', 'ANU-NUW']);

  let mockPlots = [
    { id: 1, plot_id: 1, name: 'පහළ කුඹුර / Lower Paddy', crop_id: 'paddy', acres: 2.0, ds_id: 'KAL-BUL' },
    { id: 2, plot_id: 2, name: 'ගෙවත්ත / Home Garden Chilli', crop_id: 'chilli', acres: 0.5, ds_id: 'KAL-BUL' },
  ];
  let nextPlotId = 3;

  const mockTodosByPlot = new Map([
    [
      1,
      [
        { id: 'clear_drainage', title_key: 'todos.clear_drainage', acres: 2.0, completed: false },
        { id: 'delay_spray', title_key: 'todos.delay_spray', acres: 2.0, completed: false },
        { id: 'reinforce_bunds', title_key: 'todos.reinforce_bunds', acres: 2.0, completed: false },
      ],
    ],
    [
      2,
      [
        { id: 'cover_seedlings', title_key: 'todos.cover_seedlings', acres: 0.5, completed: false },
        { id: 'raise_beds', title_key: 'todos.raise_beds', acres: 0.5, completed: false },
      ],
    ],
  ]);

  let impactState = {
    actions_completed: 4,
    water_l: 4000,
    fertilizer_kg: 15,
    money_rs: 4500,
    energy_kwh: 2.5,
    co2e_kg: 46.2,
    acres_protected: 1.0,
  };

  let dashboardState = structuredClone(dashboard.data);
  const originalKalRisks = new Map(
    dashboardState.ds_risks
      .filter((d) => d.ds_id.startsWith('KAL-'))
      .map((d) => [d.ds_id, { risk_pct: d.risk_pct, risk_level: d.risk_level, hazard: d.hazard, eta_hours: d.eta_hours }]),
  );
  const originalReliefQueue = structuredClone(dashboardState.relief_queue);

  let lastSmsSentAt = 0;
  let nextReportId = 104;
  let floodSimulated = false;

  const ok = (httpStatus, data) => ({ httpStatus, json: { status: 'ok', data, error: null } });
  const okRaw = (httpStatus, json) => ({ httpStatus, json });

  return {
    'POST /api/auth/login': ({ body = {} }) => {
      if (body.pin === '0000' || body.password === 'wrong') {
        return mockError(401, 'UNAUTHORIZED', 'Invalid credentials');
      }
      return okRaw(200, body.role === 'officer' ? authLoginOfficer : authLoginFarmer);
    },

    'POST /api/auth/officer-claim': ({ body = {} }) => {
      const code = String(body.code ?? '').trim().toUpperCase();
      const match = /^AGRI-([A-Z]{3})-([A-Z]{3})-2026$/.exec(code);
      const dsId = match ? `${match[1]}-${match[2]}` : null;
      if (!dsId || !validDsIds.has(dsId)) {
        return mockError(400, 'INVALID_CODE', 'Invalid officer claim code');
      }
      if (claimedDsIds.has(dsId)) return okRaw(403, errorDsAlreadyClaimed);
      claimedDsIds.add(dsId);
      return okRaw(201, { ...officerClaimOk, data: { ...officerClaimOk.data, ds_id: dsId } });
    },

    'GET /api/officer/dashboard': () => {
      const plantedByCrop = [
        { crop_id: 'paddy', acres: 142.5 },
        { crop_id: 'chilli', acres: 38.0 },
        { crop_id: 'tomato', acres: 24.5 },
        { crop_id: 'potato', acres: 31.0 },
        { crop_id: 'carrot', acres: 18.0 },
      ];
      return ok(200, {
        ...dashboardState,
        flood_simulated: floodSimulated,
        registered_farmers: dashboardState.ds_risks.reduce((s, d) => s + (d.registered_farmers || 0), 0),
        planted_acres_by_crop: plantedByCrop,
      });
    },

    'GET /api/weather/:ds_id': ({ params }) => {
      const ds = dsById.get(params.ds_id) ?? dsById.get('KAL-BUL');
      const riskItem = dashboardState.ds_risks.find((d) => d.ds_id === ds.ds_id);
      const base = structuredClone(weatherKalBul.data);
      const riskPct = riskItem?.risk_pct ?? base.risk_pct;
      const riskLevel = riskItem?.risk_level ?? base.risk_level;
      const etaHours = riskItem?.eta_hours ?? base.eta_hours;

      return ok(200, {
        ...base,
        ds_id: ds.ds_id,
        district: ds.district,
        name_si: ds.name_si,
        name_ta: ds.name_ta,
        name_en: ds.name_en,
        risk_pct: riskPct,
        risk_level: riskLevel,
        hazard: riskItem?.hazard ?? base.hazard,
        eta_hours: etaHours,
        source: 'fallback',
        alert:
          riskLevel === 'red'
            ? {
                level: 'red',
                headline_si: `අවදානම ${riskPct}% · පැය ${etaHours ?? 6}කින් ගංවතුර`,
                headline_ta: `அபாயம் ${riskPct}% · ${etaHours ?? 6} மணி நேரத்தில் வெள்ளம்`,
                headline_en: `Risk ${riskPct}% · Flood expected in ${etaHours ?? 6}h`,
                action_si:
                  'කුඹුරු ජල කාණු වහාම විවෘත කරන්න. අද කිසිදු රසායනිකයක් ඉසින්න එපා. විදුලි පොම්ප ආරක්ෂිත උස් ස්ථානයකට ගෙන යන්න.',
                action_ta:
                  'வயல் வடிகால்களை உடனடியாகத் திறக்கவும். இன்று எவ்வித மருந்தும் தெளிக்க வேண்டாம். மின்சார பம்புகளை பாதுகாப்பான இடத்திற்கு மாற்றவும்.',
                action_en:
                  'Open field drainage channels immediately. Do not spray any agrochemicals today. Move pumps to higher ground.',
              }
            : base.alert,
      });
    },

    'GET /api/plots': () => ok(200, { plots: mockPlots, impact: impactState }),

    'POST /api/plots': ({ body = {} }) => {
      const name = String(body.name || '').trim() || `Plot ${nextPlotId}`;
      const crop_id = String(body.crop_id || 'paddy');
      const acres = Number(body.acres) > 0 ? Number(body.acres) : 1;
      const plotId = nextPlotId++;
      const plot = { id: plotId, plot_id: plotId, name, crop_id, acres, ds_id: 'KAL-BUL' };
      mockPlots = [...mockPlots, plot];
      mockTodosByPlot.set(plot.plot_id, [
        { id: 'clear_drainage', title_key: 'todos.clear_drainage', acres, completed: false },
        { id: 'delay_spray', title_key: 'todos.delay_spray', acres, completed: false },
      ]);
      return ok(201, { plot });
    },

    'GET /api/todos/:plot_id': ({ params }) => {
      const pid = Number(params.plot_id);
      const todos = mockTodosByPlot.get(pid) ?? mockTodosByPlot.get(1) ?? [];
      return ok(200, { plot_id: pid, todos, impact: impactState });
    },

    'POST /api/todo-complete': ({ body = {} }) => {
      const targetId = body.task_id ?? body.action;
      let matchedAcres = Number(body.acres) > 0 ? Number(body.acres) : 1;
      for (const list of mockTodosByPlot.values()) {
        const item = list.find((t) => t.task_id === targetId || t.id === targetId);
        if (item) {
          item.completed = true;
          if (Number(item.acres) > 0) matchedAcres = Number(item.acres);
          break;
        }
      }
      const acres = matchedAcres;
      impactState = {
        actions_completed: impactState.actions_completed + 1,
        water_l: Math.round(impactState.water_l + 4000 * acres),
        fertilizer_kg: Number((impactState.fertilizer_kg + 15 * acres).toFixed(1)),
        money_rs: Math.round(impactState.money_rs + 4500 * acres),
        energy_kwh: Number((impactState.energy_kwh + 2.5 * acres).toFixed(1)),
        co2e_kg: Number((impactState.co2e_kg + 46.2 * acres).toFixed(1)),
        acres_protected: Number((impactState.acres_protected + acres).toFixed(2)),
      };
      return ok(200, {
        task_id: targetId ?? Date.now(),
        completed_at: new Date().toISOString(),
        impact: impactState,
        already_completed: false,
      });
    },

    'POST /api/plant-doctor': ({ form }) => {
      const crop = String(getFormField(form, 'crop', 'paddy')).toLowerCase();
      const lang = String(getFormField(form, 'lang', 'si'));
      const pool = DISEASES_BY_CROP[crop] ?? DISEASES_BY_CROP.paddy;
      const picked = pool[0];

      const stepsByLang = {
        si: [
          'ආසාදිත කොළ ප්‍රවේශමෙන් ඉවත් කර වගා බිමෙන් ඈත් කරන්න.',
          'වගා බිමේ ජල බැස යාමේ කාණු පිරිසිදු කර අධික තෙතමනය අඩු කරන්න.',
          'ඊළඟ වියළි උදෑසන කාලයේදී ඔබේ කෘෂිකර්ම නිලධාරී උපදෙස් අනුව පියවර ගන්න.',
        ],
        ta: [
          'பாதிக்கப்பட்ட இலைகளை கவனமாக அகற்றி வயலிலிருந்து அப்புறப்படுத்தவும்.',
          'வடிகால் வாய்க்கால்களை சுத்தம் செய்து நீர் தேங்குவதைத் தடுக்கவும்.',
          'அடுத்த உலர் காலை நேரத்தில் உங்கள் விவசாய அலுவலரின் ஆலோசனைப்படி செயல்படவும்.',
        ],
        en: [
          'Carefully remove and isolate heavily affected leaves away from the field.',
          'Clear field drainage channels to reduce standing moisture around roots.',
          'Consult your local Agriculture Officer during the next dry daylight window.',
        ],
      };

      const rainWarnByLang = {
        si: 'දැන් ඉසින්න එපා — වැස්සට සේදී යයි (ඉදිරි පැය 48 වැසි අවදානම 78%)',
        ta: 'இப்போது தெளிக்க வேண்டாம் — மழையில் கழுவப்பட்டுவிடும் (48 மணி நேர மழை அபாயம் 78%)',
        en: 'Do not spray now — rain will wash it off (78% rain probability within 48h)',
      };

      return ok(200, {
        disease_id: picked.disease_id,
        name: picked[lang] ?? picked.en,
        confidence: picked.confidence,
        diagnosis_status: 'likely',
        spray_now: false,
        rain_warning: rainWarnByLang[lang] ?? rainWarnByLang.en,
        treatment_steps: stepsByLang[lang] ?? stepsByLang.en,
        crop,
        rain_guard: { active: true, rain_prob_48h_pct: 78, rain_48h_mm: 42.5 },
        spray_windows_48h: [
          { window: 'Today 15:00 – 23:00', safe: false, rain_prob: 82 },
          { window: 'Tomorrow 00:00 – 06:00', safe: false, rain_prob: 88 },
          { window: 'Tomorrow 07:00 – 13:00', safe: true, rain_prob: 18 },
          { window: 'Tomorrow 14:00 – 20:00', safe: false, rain_prob: 64 },
          { window: 'Day 2 06:00 – 12:00', safe: true, rain_prob: 14 },
        ],
      });
    },

    'POST /api/crop-plan': ({ form }) => {
      const budget = Number(getFormField(form, 'budget_rs', 75000)) || 75000;
      const acres = Number(getFormField(form, 'acres', 1)) || 1;
      const soilPreset = String(getFormField(form, 'soil_preset', 'red_yellow_podzolic'));
      const seed = Math.round(budget * 0.24);
      const fertilizer = Math.round(budget * 0.28);
      const labour = Math.round(budget * 0.33);
      const other = Math.max(0, Math.round(budget - seed - fertilizer - labour));

      const recMap = {
        reddish_brown_earth: [
          { crop_id: 'chilli', suitability_pct: 94 },
          { crop_id: 'paddy', suitability_pct: 88 },
          { crop_id: 'tomato', suitability_pct: 81 },
          { crop_id: 'potato', suitability_pct: 64 },
          { crop_id: 'carrot', suitability_pct: 58 },
        ],
        low_humic_gley: [
          { crop_id: 'paddy', suitability_pct: 96 },
          { crop_id: 'tomato', suitability_pct: 74 },
          { crop_id: 'chilli', suitability_pct: 69 },
          { crop_id: 'carrot', suitability_pct: 52 },
          { crop_id: 'potato', suitability_pct: 48 },
        ],
        red_yellow_podzolic: [
          { crop_id: 'paddy', suitability_pct: 91 },
          { crop_id: 'chilli', suitability_pct: 79 },
          { crop_id: 'tomato', suitability_pct: 73 },
          { crop_id: 'carrot', suitability_pct: 68 },
          { crop_id: 'potato', suitability_pct: 65 },
        ],
      };

      return ok(200, {
        soil_type: soilPreset,
        soil_zone: soilPreset === 'reddish_brown_earth' ? 'DL1b' : 'WL1a',
        acres,
        budget_rs: budget,
        recommendations: recMap[soilPreset] ?? recMap.red_yellow_podzolic,
        cost_plan: {
          seed_rs: seed,
          fertilizer_rs: fertilizer,
          labour_rs: labour,
          other_rs: other,
          total_rs: seed + fertilizer + labour + other,
        },
      });
    },

    'POST /api/crop-explorer': ({ body = {} }) => {
      const query = String(body.crop_name || body.query || 'paddy').trim();
      const lang = String(body.lang || 'si');
      const verified = ['paddy', 'chilli', 'tomato', 'carrot', 'potato'].includes(query.toLowerCase());
      const guides = {
        si: `${query} වගාව සඳහා හොඳින් ජලය බැස යන පසක්, නිසි කාලගුණික ආරක්ෂාවක් සහ කාබනික පොහොර කළමනාකරණය වැදගත් වේ. තද වැසි අවදානම් දිනවලදී ජල කාණු පිරිසිදු තබන්න.`,
        ta: `${query} பயிர்ச்செய்கைக்கு நல்ல வடிகால் வசதியுள்ள மண், காலநிலை பாதுகாப்பு மற்றும் சேதன உர மேலாண்மை அவசியம். கனமழை நாட்களில் வடிகால் வாய்க்கால்களை சுத்தமாக வைத்திருக்கவும்.`,
        en: `For ${query}, maintain well-drained beds, monitor 72-hour rain windows before fertilizing, and apply integrated pest monitoring with your DS Agriculture Officer.`,
      };
      return ok(200, {
        crop_name: query,
        verified,
        guide: guides[lang] ?? guides.en,
        climate_tip:
          lang === 'si'
            ? 'වැසි ඇති දිනවල පොහොර යෙදීමෙන් වළකින්න.'
            : lang === 'ta'
              ? 'மழை நாட்களில் உரம் இடுவதைத் தவிர்க்கவும்.'
              : 'Avoid fertilizer application ahead of heavy rainfall.',
        sources: [
          {
            title: 'Department of Agriculture Sri Lanka — Official Crop Advisory',
            url: `https://www.google.com/search?q=${encodeURIComponent(`${query} cultivation Department of Agriculture Sri Lanka`)}`,
          },
          {
            title: `${query} Climate-Smart Cultivation Guide`,
            url: `https://www.google.com/search?q=${encodeURIComponent(`${query} climate smart farming Sri Lanka`)}`,
          },
        ],
      });
    },

    'POST /api/damage-report': ({ body = {} }) => {
      const reportId = nextReportId++;
      const acres = Number(body.acres_affected) || 1.0;
      const newItem = {
        report_id: reportId,
        farmer_id: 1,
        farmer_name: 'Nimal Perera',
        ds_id: 'KAL-BUL',
        gn_name: body.gn_name || 'Delmella',
        photo_path: body.photo_preview || '',
        lat: body.lat ?? 6.6525,
        lon: body.lon ?? 80.1776,
        crop_id: body.crop_id || 'paddy',
        acres_affected: acres,
        description: body.description || 'Crop damage reported via SOS.',
        triage_reason: 'Submitted via farmer SOS portal during active weather alert.',
        status: 'pending',
        created_at: new Date().toISOString(),
        triage_priority: acres >= 2 ? 'HIGH' : 'MEDIUM',
      };
      dashboardState.relief_queue = [newItem, ...dashboardState.relief_queue];
      return ok(201, newItem);
    },

    'POST /api/alerts/send': ({ body = {} }) => {
      const now = Date.now();
      if (lastSmsSentAt && now - lastSmsSentAt < SMS_COOLDOWN_MS) {
        const remainingSec = Math.ceil((SMS_COOLDOWN_MS - (now - lastSmsSentAt)) / 1000);
        return mockError(429, 'SMS_COOLDOWN', `Cooldown active (${remainingSec}s remaining)`, {
          retry_after_seconds: remainingSec,
        });
      }
      lastSmsSentAt = now;
      dashboardState.sms_stats.total_sent += 1;
      return ok(200, {
        dispatch_id: now,
        ds_id: 'KAL-BUL',
        message: body.message,
        lang: body.lang || 'si',
        recipient_count: 24,
        sent_count: 24,
        dry_run: true,
        sent_at: new Date().toISOString(),
      });
    },

    'GET /api/supply-demand': () =>
      ok(200, {
        demo_data: true,
        districts: ['Kalutara', 'Anuradhapura', 'Nuwara Eliya'],
        matrix: [
          { crop_id: 'paddy', Kalutara: -18, Anuradhapura: 42, 'Nuwara Eliya': -8 },
          { crop_id: 'chilli', Kalutara: -24, Anuradhapura: 28, 'Nuwara Eliya': -12 },
          { crop_id: 'tomato', Kalutara: -15, Anuradhapura: 14, 'Nuwara Eliya': 22 },
          { crop_id: 'carrot', Kalutara: -30, Anuradhapura: -20, 'Nuwara Eliya': 48 },
          { crop_id: 'potato', Kalutara: -26, Anuradhapura: -15, 'Nuwara Eliya': 36 },
        ],
        salvage_alerts: [
          {
            id: 'sal-1',
            from_ds: 'KAL-PAL',
            to_district: 'Anuradhapura',
            crop_id: 'paddy',
            tons: 4.5,
            urgency: 'HIGH',
          },
          {
            id: 'sal-2',
            from_ds: 'NUE-KOT',
            to_district: 'Kalutara',
            crop_id: 'carrot',
            tons: 2.8,
            urgency: 'MEDIUM',
          },
        ],
      }),

    'POST /api/demo/simulate-flood': () => {
      floodSimulated = true;
      dashboardState.ds_risks = dashboardState.ds_risks.map((d) =>
        d.ds_id.startsWith('KAL-')
          ? { ...d, risk_pct: 92, risk_level: 'red', hazard: 'flood', eta_hours: 4 }
          : d,
      );
      const hasSimReport = dashboardState.relief_queue.some((r) => r.report_id === 999);
      if (!hasSimReport) {
        dashboardState.relief_queue = [
          {
            report_id: 999,
            farmer_id: 1,
            farmer_name: 'Kamal Wijesinghe',
            ds_id: 'KAL-BUL',
            gn_name: 'Bulathsinhala North',
            photo_path: '',
            lat: 6.654,
            lon: 80.179,
            crop_id: 'paddy',
            acres_affected: 3.5,
            description: 'Monsoon floodwater rising rapidly across Bulathsinhala North paddy tract.',
            triage_reason: 'Simulated Monsoon Flood (92% Red risk) — immediate drainage & relief dispatch needed.',
            status: 'pending',
            created_at: new Date().toISOString(),
            triage_priority: 'HIGH',
          },
          ...dashboardState.relief_queue,
        ];
      }
      return ok(200, { simulated: true, ds_risks: dashboardState.ds_risks });
    },

    'POST /api/demo/reset-flood': () => {
      floodSimulated = false;
      dashboardState.ds_risks = dashboardState.ds_risks.map((d) => {
        const orig = originalKalRisks.get(d.ds_id);
        return orig ? { ...d, ...orig } : d;
      });
      dashboardState.relief_queue = structuredClone(originalReliefQueue);
      return ok(200, { reset: true, ds_risks: dashboardState.ds_risks });
    },
  };
}

function matchRoute(routes, method, path) {
  const exact = routes[`${method} ${path}`];
  if (exact) return { handler: exact, params: {} };

  for (const [pattern, handler] of Object.entries(routes)) {
    const [rMethod, rPath] = pattern.split(' ');
    if (rMethod !== method || !rPath.includes(':')) continue;
    const pParts = rPath.split('/');
    const aParts = path.split('/');
    if (pParts.length !== aParts.length) continue;
    const params = {};
    let matched = true;
    for (let i = 0; i < pParts.length; i++) {
      if (pParts[i].startsWith(':')) {
        params[pParts[i].slice(1)] = decodeURIComponent(aParts[i]);
      } else if (pParts[i] !== aParts[i]) {
        matched = false;
        break;
      }
    }
    if (matched) return { handler, params };
  }
  return null;
}

async function mockRequest(method, path, { body, form }) {
  mockRoutesPromise ??= loadMockRoutes();
  const routes = await mockRoutesPromise;
  await new Promise((resolve) => setTimeout(resolve, MOCK_DELAY_MS));
  const match = matchRoute(routes, method, path);
  const result = match
    ? match.handler({ body, form, params: match.params })
    : mockError(404, 'NOT_FOUND', `No mock for ${method} ${path}`);
  return { httpStatus: result.httpStatus, json: structuredClone(result.json) };
}

// ---------------------------------------------------------------------------
// Public API — supports both {status:'ok'} and {success:true} envelopes.
// ---------------------------------------------------------------------------

function unwrap(path, httpStatus, json) {
  if (json && (json.status === 'ok' || json.success === true)) return json.data;

  const code = json?.error?.code || 'UNKNOWN_ERROR';
  const message = json?.error?.message || code;
  const isAuthRoute = path.startsWith('/api/auth/');
  if ((code === 'UNAUTHORIZED' || httpStatus === 401) && !isAuthRoute) clearStoredAuth();
  throw new ApiError(code, httpStatus, message, json?.error ?? null);
}

export async function api(path, { method = 'GET', body, form } = {}) {
  const upperMethod = method.toUpperCase();
  if (USE_MOCK) {
    const { httpStatus, json } = await mockRequest(upperMethod, path, { body, form });
    return unwrap(path, httpStatus, json);
  }
  try {
    const { httpStatus, json } = await liveRequest(upperMethod, path, { body, form });
    return unwrap(path, httpStatus, json);
  } catch (err) {
    if (err instanceof ApiError && err.code === 'NETWORK_ERROR' && path === '/api/crop-explorer') {
      const { httpStatus, json } = await mockRequest(upperMethod, path, { body, form });
      return unwrap(path, httpStatus, json);
    }
    throw err;
  }
}
