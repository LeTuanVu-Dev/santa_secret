// Public endpoints used by the landing page. Plain fetch keeps supabase-js out of the
// public bundle; the admin area loads it lazily.
import type { PublicEvent, RevealResult } from '../types';
import { config } from './env';
import { isValidEmail, normalizeEmail } from './validation';

export const GENERIC_NOT_FOUND =
  "We couldn't find a participant with that email. Please check and try again.";

function headers(): HeadersInit {
  const h: Record<string, string> = { 'Content-Type': 'application/json', apikey: config.supabaseKey };
  // Legacy anon keys are JWTs and also go in Authorization; publishable keys must not.
  if (config.supabaseKey.startsWith('eyJ')) h.Authorization = `Bearer ${config.supabaseKey}`;
  return h;
}

export async function fetchPublicEvent(signal?: AbortSignal): Promise<PublicEvent | null> {
  const res = await fetch(`${config.supabaseUrl}/rest/v1/rpc/get_public_event`, {
    method: 'POST',
    headers: headers(),
    body: '{}',
    signal,
  });
  if (!res.ok) throw new Error(`Could not load event (${res.status})`);
  const data = (await res.json()) as PublicEvent | null;
  return data && typeof data === 'object' && 'id' in data ? data : null;
}

export async function revealMatch(eventId: string, email: string): Promise<RevealResult> {
  if (!isValidEmail(email)) {
    return { ok: false, code: 'invalid', message: 'Please enter a valid email address.' };
  }
  let res: Response;
  try {
    res = await fetch(`${config.supabaseUrl}/functions/v1/reveal-match`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ eventId, email: normalizeEmail(email) }),
    });
  } catch {
    return { ok: false, code: 'network', message: 'Network error. Check your connection and try again.' };
  }

  let body: { success?: boolean; recipient?: unknown; code?: string; message?: string } = {};
  try {
    body = await res.json();
  } catch {
    /* fall through to generic handling */
  }

  if (res.ok && body.success && body.recipient && typeof body.recipient === 'object') {
    const r = body.recipient as Record<string, unknown>;
    return {
      ok: true,
      recipient: {
        fullName: String(r.fullName ?? ''),
        nickname: String(r.nickname ?? ''),
        interests: Array.isArray(r.interests) ? r.interests.map(String) : [],
        wishlist: String(r.wishlist ?? ''),
        note: String(r.note ?? ''),
      },
    };
  }

  switch (res.status) {
    case 429:
      return { ok: false, code: 'rate_limited', message: body.message ?? 'Too many attempts. Please wait a few minutes.' };
    case 409:
      return { ok: false, code: 'not_ready', message: body.message ?? 'The draw has not happened yet.' };
    case 404:
    case 400:
      return { ok: false, code: 'not_found', message: GENERIC_NOT_FOUND };
    default:
      return { ok: false, code: 'server_error', message: 'Something went wrong. Please try again later.' };
  }
}
