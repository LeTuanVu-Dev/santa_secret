// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import {
  addFixedPair,
  asAdmin,
  assignmentsOf,
  createDb,
  eventStatus,
  runDraw,
  seedEvent,
} from './harness';

type Assignment = { santa: string; recipient: string; source: string };

/** Asserts every structural invariant of a valid mutual draw. */
function expectValidMutualDraw(rows: Assignment[], participantIds: string[]) {
  expect(rows).toHaveLength(participantIds.length);
  const santas = new Set(rows.map((r) => r.santa));
  const recipients = new Set(rows.map((r) => r.recipient));
  expect(santas.size).toBe(participantIds.length);
  expect(recipients.size).toBe(participantIds.length);
  expect([...santas].sort()).toEqual([...participantIds].sort());
  const map = new Map(rows.map((r) => [r.santa, r.recipient]));
  for (const r of rows) {
    expect(r.santa).not.toBe(r.recipient);
    expect(map.get(r.recipient)).toBe(r.santa); // mutual: A -> B implies B -> A
  }
}

describe('draw logic (real SQL in PGlite)', () => {
  let db: PGlite;
  beforeAll(async () => {
    db = await createDb();
  });

  it('case 1: one fixed pair + even random pool of 6', async () => {
    const { eventId, ids } = await seedEvent(db, 8);
    await addFixedPair(db, eventId, ids[0], ids[1]);
    expect(await eventStatus(db, eventId)).toBe('ready');

    const res = await runDraw(db, eventId);
    expect(res.created).toBe(true);
    expect(res.draw).toMatchObject({ participantCount: 8, fixedPairCount: 1, randomPairCount: 3, status: 'completed' });

    const rows = await assignmentsOf(db, eventId);
    expectValidMutualDraw(rows, ids);
    const map = new Map(rows.map((r) => [r.santa, r]));
    expect(map.get(ids[0])).toMatchObject({ recipient: ids[1], source: 'fixed' });
    expect(map.get(ids[1])).toMatchObject({ recipient: ids[0], source: 'fixed' });
    expect(rows.filter((r) => r.source === 'random')).toHaveLength(6);
    expect(await eventStatus(db, eventId)).toBe('completed');
  });

  it('case 2: no fixed pairs -> 4 random mutual pairs', async () => {
    const { eventId, ids } = await seedEvent(db, 8);
    const res = await runDraw(db, eventId);
    expect(res.draw).toMatchObject({ fixedPairCount: 0, randomPairCount: 4 });
    const rows = await assignmentsOf(db, eventId);
    expectValidMutualDraw(rows, ids);
    expect(rows.every((r) => r.source === 'random')).toBe(true);
  });

  it('case 3: all participants in fixed pairs -> empty random pool succeeds', async () => {
    const { eventId, ids } = await seedEvent(db, 8);
    for (let i = 0; i < 8; i += 2) await addFixedPair(db, eventId, ids[i], ids[i + 1]);
    const res = await runDraw(db, eventId);
    expect(res.draw).toMatchObject({ fixedPairCount: 4, randomPairCount: 0 });
    const rows = await assignmentsOf(db, eventId);
    expectValidMutualDraw(rows, ids);
    expect(rows.every((r) => r.source === 'fixed')).toBe(true);
  });

  it('case 4: odd participant count (7) is rejected and nothing is saved', async () => {
    const { eventId } = await seedEvent(db, 7);
    expect(await eventStatus(db, eventId)).toBe('draft');
    await expect(runDraw(db, eventId)).rejects.toThrow(/draw_invalid.*odd/i);
    expect(await assignmentsOf(db, eventId)).toHaveLength(0);
    const draws = await db.query(`select 1 from public.draws where event_id = $1`, [eventId]);
    expect(draws.rows).toHaveLength(0);
    expect(await eventStatus(db, eventId)).toBe('draft');
  });

  it('case 5: odd random pool after fixed configuration is reported and rejected', async () => {
    const { eventId, ids } = await seedEvent(db, 7);
    await addFixedPair(db, eventId, ids[0], ids[1]);
    const preview = await asAdmin(db, async () => {
      const r = await db.query<{ draw_preview: Record<string, unknown> }>(`select public.draw_preview($1)`, [eventId]);
      return r.rows[0].draw_preview;
    });
    expect(preview).toMatchObject({
      totalParticipants: 7,
      fixedPairCount: 1,
      randomPoolCount: 5,
      totalEven: false,
      poolEven: false,
      canDraw: false,
    });
    await expect(runDraw(db, eventId)).rejects.toThrow(/draw_invalid/);
    expect(await assignmentsOf(db, eventId)).toHaveLength(0);
  });

  it('case 6: a participant cannot be fixed-paired with themselves', async () => {
    const { eventId, ids } = await seedEvent(db, 4);
    await expect(addFixedPair(db, eventId, ids[0], ids[0])).rejects.toThrow(/fixed_pairs_no_self/);
  });

  it('case 7: a participant cannot appear in two fixed pairs', async () => {
    const { eventId, ids } = await seedEvent(db, 6);
    await addFixedPair(db, eventId, ids[0], ids[1]);
    await expect(addFixedPair(db, eventId, ids[1], ids[2])).rejects.toThrow(/participant_already_fixed/);
    await expect(addFixedPair(db, eventId, ids[2], ids[0])).rejects.toThrow(/participant_already_fixed/);
    await expect(addFixedPair(db, eventId, ids[1], ids[0])).rejects.toThrow(/participant_already_fixed/);
  });

  it('fixed pairs must reference participants of the same event', async () => {
    const a = await seedEvent(db, 2);
    const b = await seedEvent(db, 2);
    await expect(addFixedPair(db, a.eventId, a.ids[0], b.ids[0])).rejects.toThrow(/fixed_pairs_b_fk/);
  });

  it('case 8: duplicate emails are rejected case-insensitively', async () => {
    const { eventId } = await seedEvent(db, 2);
    await expect(
      db.query(
        `insert into public.participants (event_id, full_name, nickname, email, interests) values ($1, 'X', 'X', '  P1@Example.TEST ', '{Books}')`,
        [eventId],
      ),
    ).rejects.toThrow(/participants_email_unique_per_event/);

    const result = await asAdmin(db, async () => {
      const r = await db.query<{ import_participants: { success: boolean; inserted: number; errors: { row: number; field: string }[] } }>(
        `select public.import_participants($1, $2::jsonb)`,
        [
          eventId,
          JSON.stringify([
            { fullName: 'New One', nickname: 'N1', email: 'new@example.test', interests: ['Tea'] },
            { fullName: 'New Two', nickname: 'N2', email: 'NEW@example.test', interests: ['Tea'] },
            { fullName: 'Old', nickname: 'O', email: 'p2@example.test', interests: ['Tea'] },
          ]),
        ],
      );
      return r.rows[0].import_participants;
    });
    expect(result.success).toBe(false);
    expect(result.inserted).toBe(0);
    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ row: 2, field: 'email' }),
        expect.objectContaining({ row: 3, field: 'email' }),
      ]),
    );
    const count = await db.query<{ c: number }>(`select count(*)::int as c from public.participants where event_id = $1`, [eventId]);
    expect(count.rows[0].c).toBe(2); // atomic: nothing inserted
  });

  it('import inserts all valid rows atomically, including Vietnamese text', async () => {
    const { eventId } = await seedEvent(db, 0);
    const result = await asAdmin(db, async () => {
      const r = await db.query<{ import_participants: { success: boolean; inserted: number } }>(
        `select public.import_participants($1, $2::jsonb)`,
        [
          eventId,
          JSON.stringify([
            { fullName: 'Nguyễn Thúy Thanh', nickname: 'Thanh', email: 'thanh@example.test', interests: ['Cà phê', 'Hoa'], wishlist: 'Cốc', note: '' },
            { fullName: 'Lê Tuấn Vũ', nickname: 'Vũ', email: 'vu@example.test', interests: ['Gaming'] },
          ]),
        ],
      );
      return r.rows[0].import_participants;
    });
    expect(result).toMatchObject({ success: true, inserted: 2 });
    const names = await db.query<{ full_name: string }>(`select full_name from public.participants where event_id = $1 order by full_name`, [eventId]);
    expect(names.rows.map((r) => r.full_name)).toEqual(['Lê Tuấn Vũ', 'Nguyễn Thúy Thanh']);
  });

  it('case 9: repeated draw keeps the original result', async () => {
    const { eventId } = await seedEvent(db, 6);
    const first = await runDraw(db, eventId);
    const before = await assignmentsOf(db, eventId);
    const second = await runDraw(db, eventId);
    const third = await runDraw(db, eventId);
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(third.created).toBe(false);
    expect(second.eventStatus).toBe('completed');
    const after = await assignmentsOf(db, eventId);
    expect(after.map((r) => r.id).sort()).toEqual(before.map((r) => r.id).sort());
    const draws = await db.query(`select 1 from public.draws where event_id = $1`, [eventId]);
    expect(draws.rows).toHaveLength(1);
  });

  it('case 10: every generated assignment is mutual across many draws and sizes', async () => {
    const outcomes = new Set<string>();
    for (const size of [2, 4, 6, 10, 20, 50]) {
      for (let run = 0; run < 3; run++) {
        const { eventId, ids } = await seedEvent(db, size);
        if (size >= 6) await addFixedPair(db, eventId, ids[size - 1], ids[size - 2]);
        await runDraw(db, eventId);
        const rows = await assignmentsOf(db, eventId);
        expectValidMutualDraw(rows, ids);
        if (size === 10) {
          const idx = new Map(ids.map((id, i) => [id, i]));
          outcomes.add(rows.map((r) => `${idx.get(r.santa)}>${idx.get(r.recipient)}`).sort().join(','));
        }
      }
    }
    // randomness sanity check: three 10-person draws should not all be identical
    expect(outcomes.size).toBeGreaterThan(1);
  });

  it('database rejects a non-mutual assignment even if application logic fails', async () => {
    const { eventId, ids } = await seedEvent(db, 4);
    await runDraw(db, eventId);
    const draw = await db.query<{ id: string }>(`select id from public.draws where event_id = $1`, [eventId]);
    await db.query(`delete from public.assignments where event_id = $1`, [eventId]);
    await expect(
      db.query(
        `insert into public.assignments (event_id, draw_id, santa_participant_id, recipient_participant_id, source) values ($1, $2, $3, $4, 'random')`,
        [eventId, draw.rows[0].id, ids[0], ids[1]],
      ),
    ).rejects.toThrow(/assignment_not_mutual/);
  });

  it('participants cannot be added or removed after the draw; locking freezes profiles', async () => {
    const { eventId, ids } = await seedEvent(db, 4);
    await runDraw(db, eventId);
    await expect(
      db.query(`insert into public.participants (event_id, full_name, nickname, email, interests) values ($1,'Late','L','late@example.test','{x}')`, [eventId]),
    ).rejects.toThrow(/event_draw_already_run/);
    await expect(db.query(`delete from public.participants where id = $1`, [ids[0]])).rejects.toThrow(/event_draw_already_run/);
    // wishlist edits are still allowed while completed
    await db.query(`update public.participants set wishlist = 'Updated' where id = $1`, [ids[0]]);

    await asAdmin(db, () => db.query(`select public.lock_event($1)`, [eventId]));
    expect(await eventStatus(db, eventId)).toBe('locked');
    await expect(db.query(`update public.participants set wishlist = 'Again' where id = $1`, [ids[0]])).rejects.toThrow(/event_locked/);
    const again = await runDraw(db, eventId);
    expect(again).toMatchObject({ created: false, eventStatus: 'locked' });
  });

  it('draw result returned to the admin contains no assignment mapping', async () => {
    const { eventId, ids } = await seedEvent(db, 4);
    const res = await runDraw(db, eventId);
    const json = JSON.stringify(res);
    for (const id of ids) expect(json).not.toContain(id);
    expect(json).not.toMatch(/santa|recipient/i);
  });
});
