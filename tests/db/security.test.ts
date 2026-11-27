// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { createRevealHandler, GENERIC_NOT_FOUND, type RevealRpcResult } from '../../supabase/functions/reveal-match/handler';
import { addFixedPair, asAdmin, asAnon, asService, asUser, createDb, runDraw, seedEvent } from './harness';

const SENSITIVE_TABLES = ['participants', 'fixed_pairs', 'assignments', 'draws', 'events', 'admin_users', 'reveal_attempts', 'rate_limit_config'];

async function reveal(db: PGlite, eventId: string, email: string, clientKey = 'client-a') {
  return asService(db, async () => {
    const r = await db.query<{ reveal_match: RevealRpcResult }>(`select public.reveal_match($1, $2, $3)`, [eventId, email, clientKey]);
    return r.rows[0].reveal_match;
  });
}

describe('RLS & privileges', () => {
  let db: PGlite;
  let eventId: string;
  let ids: string[];

  beforeAll(async () => {
    db = await createDb();
    ({ eventId, ids } = await seedEvent(db, 6, { active: true }));
    await addFixedPair(db, eventId, ids[0], ids[1]);
    await runDraw(db, eventId);
  });

  describe('public (anon)', () => {
    for (const table of SENSITIVE_TABLES) {
      it(`cannot select ${table}`, async () => {
        await expect(asAnon(db, () => db.query(`select * from public.${table}`))).rejects.toThrow(/permission denied/);
      });
    }

    it('cannot select participant emails', async () => {
      await expect(asAnon(db, () => db.query(`select email from public.participants`))).rejects.toThrow(/permission denied/);
    });

    it('cannot write participants or assignments', async () => {
      await expect(
        asAnon(db, () =>
          db.query(`insert into public.participants (event_id, full_name, nickname, email, interests) values ($1,'H','H','h@x.io','{a}')`, [eventId]),
        ),
      ).rejects.toThrow(/permission denied/);
      await expect(asAnon(db, () => db.query(`delete from public.assignments`))).rejects.toThrow(/permission denied/);
      await expect(asAnon(db, () => db.query(`update public.events set name = 'hacked'`))).rejects.toThrow(/permission denied/);
    });

    it('cannot execute admin RPCs or the service-only reveal function', async () => {
      for (const sql of [
        `select public.run_draw('${eventId}')`,
        `select public.draw_preview('${eventId}')`,
        `select public.lock_event('${eventId}')`,
        `select public.import_participants('${eventId}', '[]'::jsonb)`,
        `select public.reveal_match('${eventId}', 'p1@example.test', 'x')`,
        `select public._draw_preview('${eventId}')`,
      ]) {
        await expect(asAnon(db, () => db.query(sql))).rejects.toThrow(/permission denied/);
      }
    });

    it('cannot insert admin_users (no self-promotion)', async () => {
      await expect(
        asAnon(db, () => db.query(`insert into public.admin_users (user_id) values ('00000000-0000-4000-8000-0000000000b2')`)),
      ).rejects.toThrow(/permission denied/);
    });

    it('get_public_event exposes only non-sensitive event fields', async () => {
      const r = await asAnon(db, () => db.query<{ get_public_event: Record<string, unknown> }>(`select public.get_public_event()`));
      const ev = r.rows[0].get_public_event;
      expect(Object.keys(ev).sort()).toEqual(['budgetMax', 'budgetMin', 'currency', 'description', 'eventDate', 'id', 'name', 'revealOpen']);
      expect(ev.revealOpen).toBe(true);
      expect(JSON.stringify(ev)).not.toContain('@');
    });
  });

  describe('authenticated non-admin', () => {
    it('sees no rows in admin tables', async () => {
      for (const table of ['participants', 'fixed_pairs', 'draws', 'events']) {
        const r = await asUser(db, () => db.query(`select * from public.${table}`));
        expect(r.rows).toHaveLength(0);
      }
    });

    it('cannot select assignments', async () => {
      await expect(asUser(db, () => db.query(`select * from public.assignments`))).rejects.toThrow(/permission denied/);
    });

    it('cannot write participants, fixed pairs or events', async () => {
      await expect(
        asUser(db, () =>
          db.query(`insert into public.participants (event_id, full_name, nickname, email, interests) values ($1,'H','H','h@x.io','{a}')`, [eventId]),
        ),
      ).rejects.toThrow(/forbidden|row-level security/);
      await expect(
        asUser(db, () => db.query(`insert into public.fixed_pairs (event_id, participant_a_id, participant_b_id) values ($1,$2,$3)`, [eventId, ids[2], ids[3]])),
      ).rejects.toThrow(/forbidden|row-level security/);
      await expect(
        asUser(db, () => db.query(`insert into public.events (name) values ('Rogue')`)),
      ).rejects.toThrow(/row-level security/);
      const del = await asUser(db, () => db.query(`delete from public.participants`));
      expect(del.affectedRows ?? 0).toBe(0);
    });

    it('cannot execute admin mutations', async () => {
      for (const sql of [
        `select public.run_draw('${eventId}')`,
        `select public.draw_preview('${eventId}')`,
        `select public.lock_event('${eventId}')`,
        `select public.import_participants('${eventId}', '[{"fullName":"a"}]'::jsonb)`,
      ]) {
        await expect(asUser(db, () => db.query(sql))).rejects.toThrow(/forbidden/);
      }
    });

    it('cannot call the reveal function directly', async () => {
      await expect(
        asUser(db, () => db.query(`select public.reveal_match('${eventId}', 'p1@example.test', 'x')`)),
      ).rejects.toThrow(/permission denied/);
    });

    it('is_admin() is false', async () => {
      const r = await asUser(db, () => db.query<{ is_admin: boolean }>(`select public.is_admin()`));
      expect(r.rows[0].is_admin).toBe(false);
    });
  });

  describe('admin', () => {
    it('can read participants (including emails) but never assignments', async () => {
      const r = await asAdmin(db, () => db.query(`select email from public.participants`));
      expect(r.rows.length).toBeGreaterThan(0);
      await expect(asAdmin(db, () => db.query(`select * from public.assignments`))).rejects.toThrow(/permission denied/);
    });

    it('cannot change event status or flip it back to draft directly', async () => {
      await expect(asAdmin(db, () => db.query(`update public.events set status = 'draft'`))).rejects.toThrow(/permission denied/);
    });

    it('can update event configuration columns', async () => {
      await asAdmin(db, () => db.query(`update public.events set name = 'Xmas Party', budget_min = 100000, budget_max = 300000 where id = $1`, [eventId]));
      const r = await db.query<{ name: string }>(`select name from public.events where id = $1`, [eventId]);
      expect(r.rows[0].name).toBe('Xmas Party');
    });
  });

  describe('reveal_match (service role)', () => {
    it('returns only the minimal recipient fields', async () => {
      const res = await reveal(db, eventId, 'p1@example.test');
      expect(res.success).toBe(true);
      if (!res.success) return;
      expect(Object.keys(res).sort()).toEqual(['recipient', 'success']);
      expect(Object.keys(res.recipient).sort()).toEqual(['fullName', 'interests', 'nickname', 'note', 'wishlist']);
      expect(res.recipient.fullName).toBe('Participant 2'); // fixed pair p1 <-> p2
      const json = JSON.stringify(res);
      expect(json).not.toContain('@');
      for (const id of ids) expect(json).not.toContain(id);
    });

    it('normalizes case and whitespace', async () => {
      const res = await reveal(db, eventId, '   P2@EXAMPLE.test  ');
      expect(res).toMatchObject({ success: true, recipient: { fullName: 'Participant 1' } });
    });

    it('marks the participant as revealed', async () => {
      const r = await db.query<{ first_revealed_at: string | null }>(`select first_revealed_at from public.participants where id = $1`, [ids[0]]);
      expect(r.rows[0].first_revealed_at).not.toBeNull();
    });

    it('returns a generic not_found for unknown or malformed emails', async () => {
      expect(await reveal(db, eventId, 'nobody@example.test', 'client-b')).toEqual({ success: false, error: 'not_found' });
      expect(await reveal(db, eventId, 'not-an-email', 'client-b')).toEqual({ success: false, error: 'not_found' });
      expect(await reveal(db, '00000000-0000-4000-8000-000000000000', 'p1@example.test', 'client-b')).toEqual({ success: false, error: 'not_found' });
    });

    it('returns not_ready for every email before the draw', async () => {
      const other = await seedEvent(db, 4);
      expect(await reveal(db, other.eventId, 'p1@example.test', 'client-c')).toEqual({ success: false, error: 'not_ready' });
      expect(await reveal(db, other.eventId, 'nobody@example.test', 'client-c')).toEqual({ success: false, error: 'not_ready' });
    });

    it('rate limits per client', async () => {
      const results = [];
      for (let i = 0; i < 12; i++) results.push(await reveal(db, eventId, `guess${i}@example.test`, 'client-attacker'));
      expect(results.slice(0, 10).every((r) => !r.success && r.error === 'not_found')).toBe(true);
      expect(results[10]).toEqual({ success: false, error: 'rate_limited' });
      // even a valid email is blocked for this client now
      expect(await reveal(db, eventId, 'p3@example.test', 'client-attacker')).toEqual({ success: false, error: 'rate_limited' });
      // other clients are unaffected
      expect((await reveal(db, eventId, 'p3@example.test', 'client-friendly')).success).toBe(true);
    });

    it('rate limits per email across rotating clients', async () => {
      for (let i = 0; i < 10; i++) await reveal(db, eventId, 'target@example.test', `rot-${i}`);
      expect(await reveal(db, eventId, 'target@example.test', 'rot-new')).toEqual({ success: false, error: 'rate_limited' });
    });
  });

  describe('reveal-match edge handler wired to the real database', () => {
    const origin = 'https://letuanvu-dev.github.io';
    const handler = () =>
      createRevealHandler({
        allowedOrigins: [origin],
        ipSalt: 'test-salt',
        minLatencyMs: 0,
        revealMatch: (e, em, key) => reveal(db, e, em, key),
      });
    const post = (body: unknown, headers: Record<string, string> = {}) =>
      new Request('https://fn.local/reveal-match', {
        method: 'POST',
        headers: { origin, 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.7', ...headers },
        body: typeof body === 'string' ? body : JSON.stringify(body),
      });

    it('returns the recipient without email or ids', async () => {
      const res = await handler()(post({ eventId, email: 'P4@example.test' }));
      expect(res.status).toBe(200);
      expect(res.headers.get('access-control-allow-origin')).toBe(origin);
      const body = await res.json();
      expect(body.success).toBe(true);
      expect(Object.keys(body.recipient).sort()).toEqual(['fullName', 'interests', 'nickname', 'note', 'wishlist']);
      expect(JSON.stringify(body)).not.toContain('@');
    });

    it('returns the generic message for unknown emails', async () => {
      const res = await handler()(post({ eventId, email: 'unknown@example.test' }, { 'x-forwarded-for': '203.0.113.8' }));
      expect(res.status).toBe(404);
      expect((await res.json()).message).toBe(GENERIC_NOT_FOUND);
    });

    it('rejects bad payloads, oversize bodies, foreign origins and wrong methods', async () => {
      expect((await handler()(post('{not json'))).status).toBe(400);
      expect((await handler()(post({ eventId: 'nope', email: 'a@b.co' }))).status).toBe(400);
      expect((await handler()(post({ eventId, email: 'x'.repeat(3000) }))).status).toBe(413);
      expect((await handler()(post({ eventId, email: 'a@b.co' }, { origin: 'https://evil.example' }))).status).toBe(403);
      expect((await handler()(new Request('https://fn.local', { method: 'GET' }))).status).toBe(405);
      expect((await handler()(new Request('https://fn.local', { method: 'OPTIONS', headers: { origin } }))).status).toBe(204);
    });

    it('answers 429 once the client is rate limited', async () => {
      let last: Response | undefined;
      for (let i = 0; i < 11; i++) {
        last = await handler()(post({ eventId, email: `brute${i}@example.test` }, { 'x-forwarded-for': '198.51.100.99' }));
      }
      expect(last?.status).toBe(429);
    });

    it('never leaks database error details', async () => {
      const failing = createRevealHandler({
        allowedOrigins: [origin],
        ipSalt: 's',
        minLatencyMs: 0,
        revealMatch: async () => {
          throw new Error('relation "public.participants" secret detail');
        },
      });
      const errSpy = console.error;
      console.error = () => {};
      const res = await failing(post({ eventId, email: 'a@example.test' }));
      console.error = errSpy;
      expect(res.status).toBe(500);
      expect(JSON.stringify(await res.json())).not.toContain('relation');
    });
  });
});
