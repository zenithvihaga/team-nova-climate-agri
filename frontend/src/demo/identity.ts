/**
 * DEMONSTRATION-ONLY identity helpers.
 * Credential checks run entirely in the browser and are NOT a security boundary.
 * Real authentication belongs to the FastAPI backend.
 */

/** Normalises any Sri Lankan mobile rendering (07X..., 947..., +947...) to +947XXXXXXXX. */
export function normalizeSriLankanMobile(input: string): string | null {
  const cleaned = String(input || '').replace(/[\s\-().]/g, '');
  const match = /^(?:\+94|0094|94|0)?(7\d{8})$/.exec(cleaned);
  return match ? `+94${match[1]}` : null;
}

const encoder = new TextEncoder();
const ITERATIONS = 60_000;

function toHex(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomId(bytes = 4): string {
  const out = new Uint8Array(bytes);
  crypto.getRandomValues(out);
  return toHex(out);
}

/** PBKDF2-SHA256 so that no plaintext password is ever persisted. */
export async function hashPassword(password: string, salt = randomId(16)) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations: ITERATIONS },
    key,
    256
  );
  return { hash: toHex(bits), salt };
}

export async function verifyPassword(password: string, hash: string, salt: string) {
  const candidate = await hashPassword(password, salt);
  return candidate.hash === hash;
}

export async function sha256Hex(data: ArrayBuffer): Promise<string> {
  return toHex(await crypto.subtle.digest('SHA-256', data));
}
