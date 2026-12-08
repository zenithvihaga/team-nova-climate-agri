/**
 * Single boundary between the UI and its data source.
 * By default (or in mock mode) routes calls to the in-browser demo service (`src/demo/api.ts`).
 * When `VITE_USE_MOCK === '0'` or `VITE_API_LIVE === '1'`, calls are translated by `liveAdapter.ts`
 * into FastAPI requests with JWT Bearer auth and `{ status: 'ok', data, error }` unwrapping.
 */
import { demoRequest, DemoApiError } from '../demo/api';
import { clearLiveSession, liveRoute } from './liveAdapter';

export { DemoApiError as ApiError };

const TOKEN_KEY = 'nova_demo_token';
const BASE = (
  import.meta.env.VITE_API_BASE ??
  import.meta.env.VITE_API_BASE_URL ??
  ''
).replace(/\/$/, '');

/** True when screens talk to the real backend; they use it to drop demo-only wording. */
export const IS_LIVE_API =
  import.meta.env.VITE_API_LIVE === '1' || import.meta.env.VITE_USE_MOCK === '0';

function readToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

let memoryAuthToken: string | null = readToken();

export function setAuthToken(token: string | null) {
  memoryAuthToken = token;
  if (!token) clearLiveSession();
  try {
    if (token) sessionStorage.setItem(TOKEN_KEY, token);
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // Storage blocked: the session lasts until the page is reloaded.
  }
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

async function liveRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  const token = getAuthToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { ...options, headers });
  } catch {
    throw new DemoApiError(0, 'Network request failed.', 'NETWORK_ERROR');
  }

  const envelope = await res.json().catch(() => null);
  const isSuccess = res.ok && (envelope?.status === 'ok' || envelope?.success === true);
  if (!isSuccess) {
    const code = envelope?.error?.code ?? 'ERROR';
    const message = envelope?.error?.message ?? 'Request failed.';
    if ((res.status === 401 || code === 'UNAUTHORIZED') && !path.startsWith('/api/auth/')) {
      setAuthToken(null);
    }
    throw new DemoApiError(res.status, message, code);
  }

  return envelope.data as T;
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const body = typeof options.body === 'string' && options.body ? JSON.parse(options.body) : {};
  if (IS_LIVE_API) {
    return (await liveRoute(liveRequest, path, method, body)) as T;
  }
  return (await demoRequest(path, method, body, memoryAuthToken)) as T;
}
