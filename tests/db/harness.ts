// Runs the real Supabase migrations inside PGlite (Postgres compiled to WASM) with a
// minimal shim of what Supabase provides: the anon/authenticated/service_role roles,
// auth.users, auth.uid(), and Supabase's default "grant everything" privileges, so that
// the migration's own REVOKEs and RLS policies are what is actually being tested.
import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export type Role = 'anon' | 'authenticated' | 'service_role';

const SUPABASE_SHIM = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

export const ADMIN_ID = '00000000-0000-4000-8000-0000000000a1';
export const USER_ID = '00000000-0000-4000-8000-0000000000b2';

export async function createDb(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(SUPABASE_SHIM);
  const dir = join(process.cwd(), 'supabase', 'migrations');
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(dir, file), 'utf8'));
  }
  await db.exec(`
    insert into auth.users (id, email) values ('${ADMIN_ID}', 'admin@example.test'), ('${USER_ID}', 'user@example.test');
    insert into public.admin_users (user_id) values ('${ADMIN_ID}');
  `);
  return db;
}

/** Run `fn` as a given API role. `sub` is the JWT subject (auth.uid()). */
export async function as<T>(db: PGlite, role: Role, sub: string | null, fn: () => Promise<T>): Promise<T> {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [sub ?? '']);
  await db.exec(`set role ${role}`);
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
  }
}

export const asAdmin = <T>(db: PGlite, fn: () => Promise<T>) => as(db, 'authenticated', ADMIN_ID, fn);
export const asUser = <T>(db: PGlite, fn: () => Promise<T>) => as(db, 'authenticated', USER_ID, fn);
export const asAnon = <T>(db: PGlite, fn: () => Promise<T>) => as(db, 'anon', null, fn);
export const asService = <T>(db: PGlite, fn: () => Promise<T>) => as(db, 'service_role', null, fn);

/** Creates an (inactive unless requested) event with `n` synthetic participants. */
export async function seedEvent(db: PGlite, n: number, opts: { active?: boolean } = {}) {
  const ev = await db.query<{ id: string }>(
    `insert into public.events (name, is_active) values ('Test Event', $1) returning id`,
    [opts.active ?? false],
  );
  const eventId = ev.rows[0].id;
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    const r = await db.query<{ id: string }>(
      `insert into public.participants (event_id, full_name, nickname, email, interests, wishlist, note)
       values ($1, $2, $3, $4, $5, $6, '') returning id`,
      [eventId, `Participant ${i + 1}`, `P${i + 1}`, `p${i + 1}@example.test`, ['Books', 'Coffee'], `Wish ${i + 1}`],
    );
    ids.push(r.rows[0].id);
  }
  return { eventId, ids };
}

export async function addFixedPair(db: PGlite, eventId: string, a: string, b: string) {
  await db.query(
    `insert into public.fixed_pairs (event_id, participant_a_id, participant_b_id) values ($1, $2, $3)`,
    [eventId, a, b],
  );
}

export async function assignmentsOf(db: PGlite, eventId: string) {
  const r = await db.query<{ santa: string; recipient: string; source: string; id: string }>(
    `select id, santa_participant_id as santa, recipient_participant_id as recipient, source
       from public.assignments where event_id = $1`,
    [eventId],
  );
  return r.rows;
}

export async function runDraw(db: PGlite, eventId: string) {
  return asAdmin(db, async () => {
    const r = await db.query<{ run_draw: { created: boolean; eventStatus: string; draw: Record<string, unknown> } }>(
      `select public.run_draw($1)`,
      [eventId],
    );
    return r.rows[0].run_draw;
  });
}

export async function eventStatus(db: PGlite, eventId: string) {
  const r = await db.query<{ status: string }>(`select status from public.events where id = $1`, [eventId]);
  return r.rows[0].status;
}
