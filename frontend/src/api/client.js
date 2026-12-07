import en from '../i18n/en.json';

const BASE = (import.meta.env.VITE_API_BASE ?? import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');
const USE_MOCK = import.meta.env.VITE_USE_MOCK === '1' || import.meta.env.MODE === 'mock';
const MOCK_DELAY_MS = 300;

export const STORAGE_KEYS = Object.freeze({
  token: 'nova_token',
  role: 'nova_role',
  ds_id: 'nova_ds_id',
  lang: 'nova_lang',
});

export const AUTH_CLEARED_EVENT = 'nova:auth-cleared';

export class ApiError extends Error {
  constructor(code, status, message) {
    super(message || code);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

/** Maps any thrown error to an i18n key that is guaranteed to exist, so a raw code is never shown. */
export function errorKey(err) {
  const code = err instanceof ApiError ? err.code : null;
  return code && Object.hasOwn(en.errors, code) ? `errors.${code}` : 'errors.UNKNOWN_ERROR';
}

/** Removes the stored session (keeps the language) and tells AuthContext to reset its state. */
export function clearStoredAuth() {
  try {
    localStorage.removeItem(STORAGE_KEYS.token);
    localStorage.removeItem(STORAGE_KEYS.role);
    localStorage.removeItem(STORAGE_KEYS.ds_id);
  } catch {
    // Storage can be unavailable (private mode); the in-memory reset below still logs the user out.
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
// Loaded with dynamic import so mock JSON never ships in a live build.
// ---------------------------------------------------------------------------

let mockRoutesPromise = null;

function mockError(httpStatus, code, message) {
  return { httpStatus, json: { status: 'error', data: null, error: { code, message } } };
}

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
  const claimedDsIds = new Set();
  const ok = (httpStatus, json) => ({ httpStatus, json });

  return {
    'POST /api/auth/login': (body = {}) => {
      if (body.pin === '0000' || body.password === 'wrong') {
        return mockError(401, 'UNAUTHORIZED', 'Invalid credentials');
      }
      return ok(200, body.role === 'officer' ? authLoginOfficer : authLoginFarmer);
    },
    'POST /api/auth/officer-claim': (body = {}) => {
      const code = String(body.code ?? '').trim().toUpperCase();
      const match = /^AGRI-([A-Z]{3})-([A-Z]{3})-2026$/.exec(code);
      const dsId = match ? `${match[1]}-${match[2]}` : null;
      if (!dsId || !validDsIds.has(dsId)) {
        return mockError(400, 'INVALID_CODE', 'Invalid officer claim code');
      }
      if (claimedDsIds.has(dsId)) return ok(403, errorDsAlreadyClaimed);
      claimedDsIds.add(dsId);
      return ok(201, { ...officerClaimOk, data: { ...officerClaimOk.data, ds_id: dsId } });
    },
    'GET /api/officer/dashboard': () => ok(200, dashboard),
    'GET /api/weather/KAL-BUL': () => ok(200, weatherKalBul),
  };
}

async function mockRequest(method, path, { body }) {
  mockRoutesPromise ??= loadMockRoutes();
  const routes = await mockRoutesPromise;
  await new Promise((resolve) => setTimeout(resolve, MOCK_DELAY_MS));
  const handler = routes[`${method} ${path}`];
  const result = handler ? handler(body) : mockError(404, 'NOT_FOUND', `No mock for ${method} ${path}`);
  return { httpStatus: result.httpStatus, json: structuredClone(result.json) };
}

// ---------------------------------------------------------------------------
// Public API — the only place the response envelope is unwrapped.
// ---------------------------------------------------------------------------

function unwrap(path, httpStatus, json) {
  if (json && json.status === 'ok') return json.data;

  const code = json?.error?.code || 'UNKNOWN_ERROR';
  const message = json?.error?.message || code;
  const isAuthRoute = path.startsWith('/api/auth/');
  if ((code === 'UNAUTHORIZED' || httpStatus === 401) && !isAuthRoute) clearStoredAuth();
  throw new ApiError(code, httpStatus, message);
}

export async function api(path, { method = 'GET', body, form } = {}) {
  const upperMethod = method.toUpperCase();
  const { httpStatus, json } = USE_MOCK
    ? await mockRequest(upperMethod, path, { body })
    : await liveRequest(upperMethod, path, { body, form });
  return unwrap(path, httpStatus, json);
}
