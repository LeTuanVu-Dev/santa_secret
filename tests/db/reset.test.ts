// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { addFixedPair, asAdmin, asAnon, asService, asUser, assignmentsOf, createDb, eventStatus, runDraw, seedEvent } from './harness';

async function reset(db: PGlite, eventId: string, mode: string, confirm = 'RESET') {
  return asAdmin(db, async () => {
    const r = await db.query<{ reset_event: Record<string, unknown> }>(`select public.reset_event($1, $2, $3)`, [eventId, mode, confirm]);
    return r.rows[0].reset_event;
  });
}

const count = async (db: PGlite, table: string, eventId: string) =>
  (await db.query<{ c: number }>(`select count(*)::int as c from public.${table} where event_id = $1`, [eventId])).rows[0].c;

describe('reset_event', () => {
  let db: PGlite;
  beforeAll(async () => {
    db = await createDb();
  });

  it("mode 'draw' removes the result, keeps people and pairs, and allows a fresh draw", async () => {
    const { eventId, ids } = await seedEvent(db, 6);
    await addFixedPair(db, eventId, ids[0], ids[1]);
    await runDraw(db, eventId);
    await db.query(`update public.participants set first_revealed_at = now() where id = $1`, [ids[2]]);
    const before = (await assignmentsOf(db, eventId)).map((a) => a.id);

    const res = await reset(db, eventId, 'draw');
    expect(res).toMatchObject({ mode: 'draw', eventDeleted: false, eventStatus: 'ready', participantsDeleted: 0 });
    expect(await count(db, 'assignments', eventId)).toBe(0);
    expect(await count(db, 'draws', eventId)).toBe(0);
    expect(await count(db, 'participants', eventId)).toBe(6);
    expect(await count(db, 'fixed_pairs', eventId)).toBe(1);
    const revealed = await db.query(`select 1 from public.participants where event_id = $1 and first_revealed_at is not null`, [eventId]);
    expect(revealed.rows).toHaveLength(0);

    // the event is editable again and can be drawn a second time
    await db.query(
      `insert into public.participants (event_id, full_name, nickname, email, interests) values ($1,'Late','L','late@example.test','{x}'), ($1,'Later','L2','later@example.test','{x}')`,
      [eventId],
    );
    const again = await runDraw(db, eventId);
    expect(again.created).toBe(true);
    const after = await assignmentsOf(db, eventId);
    expect(after).toHaveLength(8);
    expect(after.map((a) => a.id).some((id) => before.includes(id))).toBe(false);
  });

  it("mode 'draw' also works on a locked event", async () => {
    const { eventId } = await seedEvent(db, 4);
    await runDraw(db, eventId);
    await asAdmin(db, () => db.query(`select public.lock_event($1)`, [eventId]));
    expect(await eventStatus(db, eventId)).toBe('locked');
    await reset(db, eventId, 'draw');
    expect(await eventStatus(db, eventId)).toBe('ready');
    expect(await count(db, 'assignments', eventId)).toBe(0);
  });

  it("mode 'participants' clears people and pairs but keeps the event settings", async () => {
    const { eventId, ids } = await seedEvent(db, 4);
    await addFixedPair(db, eventId, ids[0], ids[1]);
    await runDraw(db, eventId);
    const res = await reset(db, eventId, 'participants');
    expect(res).toMatchObject({ mode: 'participants', eventStatus: 'draft', participantsDeleted: 4 });
    expect(await count(db, 'participants', eventId)).toBe(0);
    expect(await count(db, 'fixed_pairs', eventId)).toBe(0);
    expect(await count(db, 'assignments', eventId)).toBe(0);
    const ev = await db.query(`select name from public.events where id = $1`, [eventId]);
    expect(ev.rows).toHaveLength(1);
  });

  it("mode 'everything' deletes the event and all its data", async () => {
    const { eventId, ids } = await seedEvent(db, 4);
    await addFixedPair(db, eventId, ids[0], ids[1]);
    await runDraw(db, eventId);
    const res = await reset(db, eventId, 'everything');
    expect(res).toMatchObject({ mode: 'everything', eventDeleted: true });
    for (const t of ['participants', 'fixed_pairs', 'assignments', 'draws']) expect(await count(db, t, eventId)).toBe(0);
    const ev = await db.query(`select 1 from public.events where id = $1`, [eventId]);
    expect(ev.rows).toHaveLength(0);
  });

  it('a reset also works before any draw', async () => {
    const { eventId } = await seedEvent(db, 3);
    expect(await reset(db, eventId, 'participants')).toMatchObject({ participantsDeleted: 3 });
  });

  it('requires the RESET confirmation and a valid mode, and changes nothing otherwise', async () => {
    const { eventId } = await seedEvent(db, 4);
    await runDraw(db, eventId);
    await expect(reset(db, eventId, 'draw', 'reset')).rejects.toThrow(/reset_not_confirmed/);
    await expect(reset(db, eventId, 'nuke')).rejects.toThrow(/reset_invalid_mode/);
    expect(await count(db, 'assignments', eventId)).toBe(4);
    expect(await eventStatus(db, eventId)).toBe('completed');
  });

  it('is refused for non-admins, the public and the service role', async () => {
    const { eventId } = await seedEvent(db, 4);
    await runDraw(db, eventId);
    const sql = `select public.reset_event('${eventId}', 'everything', 'RESET')`;
    await expect(asUser(db, () => db.query(sql))).rejects.toThrow(/forbidden/);
    await expect(asAnon(db, () => db.query(sql))).rejects.toThrow(/permission denied/);
    await expect(asService(db, () => db.query(sql))).rejects.toThrow(/permission denied|forbidden/);
    expect(await count(db, 'assignments', eventId)).toBe(4);
  });
});
