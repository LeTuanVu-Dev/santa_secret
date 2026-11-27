import { describe, expect, it } from 'vitest';
import { CSV_TEMPLATE, parseParticipantCsv } from '../../src/lib/csv';
import { computeDrawPreview, validateFixedPair } from '../../src/lib/drawPreview';
import { formatBudget } from '../../src/lib/format';
import { isValidEmail, normalizeEmail, parseInterests, validateParticipant } from '../../src/lib/validation';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
const pair = (a: string, b: string) => ({ participant_a_id: a, participant_b_id: b });

describe('email validation', () => {
  it('normalizes case and whitespace', () => {
    expect(normalizeEmail('  Thanh@Company.COM ')).toBe('thanh@company.com');
  });
  it.each(['a@b.co', ' USER@example.org ', 'first.last+tag@sub.domain.vn'])('accepts %s', (e) => {
    expect(isValidEmail(e)).toBe(true);
  });
  it.each(['', 'plain', 'a@b', '@b.co', 'a b@c.co', `${'x'.repeat(250)}@b.co`])('rejects %s', (e) => {
    expect(isValidEmail(e)).toBe(false);
  });
});

describe('participant validation', () => {
  const base = { fullName: 'Lê Tuấn Vũ', nickname: 'Vũ', email: 'vu@company.com', interests: ['Gaming'], wishlist: '', note: '' };
  it('accepts a valid participant', () => {
    expect(validateParticipant(base)).toEqual({});
  });
  it('requires name, nickname, email and interests', () => {
    const errs = validateParticipant({ ...base, fullName: ' ', nickname: '', email: 'bad', interests: [] });
    expect(Object.keys(errs).sort()).toEqual(['email', 'fullName', 'interests', 'nickname']);
  });
  it('parses interests separated by semicolons or commas', () => {
    expect(parseInterests('Coffee; Flowers ;Decor;')).toEqual(['Coffee', 'Flowers', 'Decor']);
    expect(parseInterests('Books, Sports')).toEqual(['Books', 'Sports']);
  });
});

describe('CSV import', () => {
  it('parses the template including Vietnamese characters and quoted commas', () => {
    const { rows, fileErrors } = parseParticipantCsv(CSV_TEMPLATE);
    expect(fileErrors).toEqual([]);
    expect(rows).toHaveLength(3);
    expect(rows[0].data).toMatchObject({ fullName: 'Nguyễn Thúy Thanh', interests: ['Coffee', 'Flowers', 'Decor'], wishlist: 'Coffee cup, desk decor' });
    expect(rows.every((r) => Object.keys(r.errors).length === 0)).toBe(true);
  });

  it('strips a UTF-8 BOM and normalizes headers', () => {
    const csv = '﻿Full_Name, Nickname ,EMAIL,Interests\nA,A,a@x.io,Tea';
    const { rows, fileErrors } = parseParticipantCsv(csv);
    expect(fileErrors).toEqual([]);
    expect(rows[0].data.email).toBe('a@x.io');
  });

  it('case 8: flags duplicate emails within the file and against existing participants', () => {
    const csv = [
      'full_name,nickname,email,interests',
      'One,1,dup@x.io,Tea',
      'Two,2,DUP@x.io,Tea',
      'Three,3,existing@x.io,Tea',
    ].join('\n');
    const { rows } = parseParticipantCsv(csv, ['Existing@x.io']);
    expect(rows[0].errors.email).toBeUndefined();
    expect(rows[1].errors.email).toMatch(/Duplicate of row 1/);
    expect(rows[2].errors.email).toMatch(/already exists/);
  });

  it('reports row-level errors instead of discarding rows', () => {
    const csv = 'full_name,nickname,email,interests\n,Nick,bad-email,\nOk,Ok,ok@x.io,Tea';
    const { rows } = parseParticipantCsv(csv);
    expect(rows).toHaveLength(2);
    expect(Object.keys(rows[0].errors).sort()).toEqual(['email', 'fullName', 'interests']);
    expect(rows[1].errors).toEqual({});
  });

  it('rejects files missing required columns', () => {
    const { rows, fileErrors } = parseParticipantCsv('name,email\nA,a@x.io');
    expect(rows).toEqual([]);
    expect(fileErrors[0]).toMatch(/Missing required column/);
  });
});

describe('draw preview (client mirror of server rules)', () => {
  it('case 1: 8 participants with 1 fixed pair -> 3 random pairs', () => {
    const p = computeDrawPreview(ids(8), [pair('p0', 'p1')]);
    expect(p).toMatchObject({ totalParticipants: 8, randomPoolCount: 6, expectedRandomPairs: 3, canDraw: true });
  });
  it('case 2: no fixed pairs -> 4 random pairs', () => {
    expect(computeDrawPreview(ids(8), [])).toMatchObject({ expectedRandomPairs: 4, canDraw: true });
  });
  it('case 3: all fixed -> empty pool is fine', () => {
    const p = computeDrawPreview(ids(8), [pair('p0', 'p1'), pair('p2', 'p3'), pair('p4', 'p5'), pair('p6', 'p7')]);
    expect(p).toMatchObject({ randomPoolCount: 0, expectedRandomPairs: 0, canDraw: true });
  });
  it('case 4/5: odd total or odd pool disables the draw', () => {
    expect(computeDrawPreview(ids(7), [])).toMatchObject({ totalEven: false, canDraw: false });
    expect(computeDrawPreview(ids(7), [pair('p0', 'p1')])).toMatchObject({ poolEven: false, canDraw: false });
  });
  it('case 6/7: fixed pair validation', () => {
    expect(validateFixedPair('p0', 'p0', ids(4), [])).toMatch(/themselves/);
    expect(validateFixedPair('p1', 'p2', ids(4), [pair('p0', 'p1')])).toMatch(/only be in one/);
    expect(validateFixedPair('p0', 'zz', ids(4), [])).toMatch(/belong/);
    expect(validateFixedPair('p2', 'p3', ids(4), [pair('p0', 'p1')])).toBeNull();
  });
});

describe('budget formatting', () => {
  it('returns null when no budget is configured', () => {
    expect(formatBudget(null, null, 'VND')).toBeNull();
  });
  it('formats ranges', () => {
    expect(formatBudget(100000, 300000, 'VND')).toMatch(/100.000|100,000/);
    expect(formatBudget(null, 50, 'USD')).toMatch(/^Up to/);
  });
});
