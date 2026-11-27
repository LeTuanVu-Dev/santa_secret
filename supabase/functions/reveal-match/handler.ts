// Pure, web-standard request handler for the public reveal endpoint.
// It has no Deno- or Node-specific imports so it can be unit-tested with Vitest.

export type RevealRpcResult =
  | { success: true; recipient: RevealRecipient }
  | { success: false; error: 'not_found' | 'not_ready' | 'rate_limited' };

export interface RevealRecipient {
  fullName: string;
  nickname: string;
  interests: string[];
  wishlist: string;
  note: string;
}

export interface RevealHandlerDeps {
  /** Calls public.reveal_match(p_event_id, p_email, p_client_key) with the service role. */
  revealMatch: (eventId: string, email: string, clientKey: string) => Promise<RevealRpcResult>;
  /** Secret salt for hashing client IPs (never stored in plaintext). */
  ipSalt: string;
  /** Allowed browser origins for CORS. */
  allowedOrigins: string[];
  /** Responses are padded to at least this duration to blunt timing-based enumeration. */
  minLatencyMs?: number;
}

export const GENERIC_NOT_FOUND =
  "We couldn't find a participant with that email. Please check and try again.";
export const NOT_READY_MESSAGE =
  'The Secret Santa draw has not happened yet. Please check back after the organizer runs the draw.';
export const RATE_LIMITED_MESSAGE = 'Too many attempts. Please wait a few minutes and try again.';
export const SERVER_ERROR_MESSAGE = 'Something went wrong on our side. Please try again later.';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const MAX_BODY_BYTES = 2048;

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function clientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return req.headers.get('cf-connecting-ip') ?? req.headers.get('x-real-ip') ?? 'unknown';
}

function corsHeaders(req: Request, allowedOrigins: string[]): Record<string, string> {
  const origin = req.headers.get('origin') ?? '';
  const allowed = allowedOrigins.includes(origin) ? origin : (allowedOrigins[0] ?? '');
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

export function createRevealHandler(deps: RevealHandlerDeps) {
  const minLatency = deps.minLatencyMs ?? 350;

  return async function handle(req: Request): Promise<Response> {
    const started = Date.now();
    const cors = corsHeaders(req, deps.allowedOrigins);

    const respond = async (status: number, body: unknown) => {
      const wait = minLatency - (Date.now() - started);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      return new Response(JSON.stringify(body), {
        status,
        headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      });
    };

    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method !== 'POST') return respond(405, { success: false, message: 'Method not allowed.' });

    const origin = req.headers.get('origin');
    if (origin && !deps.allowedOrigins.includes(origin)) {
      return respond(403, { success: false, message: 'Origin not allowed.' });
    }

    let payload: unknown;
    try {
      const raw = await req.text();
      if (raw.length > MAX_BODY_BYTES) return respond(413, { success: false, message: 'Request too large.' });
      payload = JSON.parse(raw);
    } catch {
      return respond(400, { success: false, message: 'Invalid request.' });
    }

    if (typeof payload !== 'object' || payload === null) {
      return respond(400, { success: false, message: 'Invalid request.' });
    }
    const { eventId, email } = payload as Record<string, unknown>;
    if (typeof eventId !== 'string' || !UUID_RE.test(eventId)) {
      return respond(400, { success: false, message: 'Invalid request.' });
    }
    if (typeof email !== 'string' || email.length > 254) {
      return respond(404, { success: false, code: 'not_found', message: GENERIC_NOT_FOUND });
    }
    const normalized = email.trim().toLowerCase();
    const clientKey = await sha256Hex(`${deps.ipSalt}:${clientIp(req)}`);

    try {
      // Malformed emails still go through the RPC so they count toward the rate limit.
      const result = await deps.revealMatch(eventId, EMAIL_RE.test(normalized) ? normalized : 'invalid', clientKey);
      if (result.success) {
        const r = result.recipient;
        // Whitelist output fields explicitly — never forward anything else.
        return respond(200, {
          success: true,
          recipient: {
            fullName: r.fullName,
            nickname: r.nickname,
            interests: Array.isArray(r.interests) ? r.interests : [],
            wishlist: r.wishlist ?? '',
            note: r.note ?? '',
          },
        });
      }
      switch (result.error) {
        case 'rate_limited':
          return respond(429, { success: false, code: 'rate_limited', message: RATE_LIMITED_MESSAGE });
        case 'not_ready':
          return respond(409, { success: false, code: 'not_ready', message: NOT_READY_MESSAGE });
        default:
          return respond(404, { success: false, code: 'not_found', message: GENERIC_NOT_FOUND });
      }
    } catch (err) {
      console.error('reveal-match failed', err instanceof Error ? err.message : 'unknown error');
      return respond(500, { success: false, code: 'server_error', message: SERVER_ERROR_MESSAGE });
    }
  };
}
