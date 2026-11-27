import Papa from 'papaparse';
import type { FieldErrors, ParticipantInput } from '../types';
import { normalizeEmail, parseInterests, validateParticipant, type ParticipantField } from './validation';

export const CSV_HEADERS = ['full_name', 'nickname', 'email', 'interests', 'wishlist', 'note'] as const;
const REQUIRED_HEADERS = ['full_name', 'nickname', 'email', 'interests'] as const;

export const CSV_TEMPLATE = [
  CSV_HEADERS.join(','),
  'Nguyễn Thúy Thanh,Thanh,thanh@company.com,"Coffee; Flowers; Decor","Coffee cup, desk decor",""',
  'Lê Tuấn Vũ,Vũ,vu@company.com,"Gaming; Technology; Keyboard","Desk accessories","Prefers practical gifts"',
  'Lê Văn A,A,a@company.com,"Books; Sports","Book",""',
].join('\r\n');

export interface ImportRow {
  /** 1-based data row number (excluding header) */
  row: number;
  data: ParticipantInput;
  errors: FieldErrors<ParticipantField>;
}

export interface CsvParseResult {
  rows: ImportRow[];
  fileErrors: string[];
}

/** Re-validates a set of rows, including duplicates within the batch and against existing emails. */
export function validateImportRows(rows: ImportRow[], existingEmails: Iterable<string>): ImportRow[] {
  const existing = new Set([...existingEmails].map(normalizeEmail));
  const firstSeen = new Map<string, number>();
  return rows.map((r) => {
    const errors = validateParticipant(r.data);
    const email = normalizeEmail(r.data.email);
    if (!errors.email && email) {
      if (existing.has(email)) errors.email = 'Email already exists in this event.';
      else if (firstSeen.has(email)) errors.email = `Duplicate of row ${firstSeen.get(email)}.`;
    }
    if (email && !firstSeen.has(email)) firstSeen.set(email, r.row);
    return { ...r, errors };
  });
}

export function parseParticipantCsv(text: string, existingEmails: Iterable<string> = []): CsvParseResult {
  const BOM = String.fromCharCode(0xfeff);
  const clean = text.startsWith(BOM) ? text.slice(1) : text;
  const parsed = Papa.parse<Record<string, string>>(clean, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim().toLowerCase().replace(/\s+/g, '_'),
  });

  const fileErrors: string[] = [];
  const headers = parsed.meta.fields ?? [];
  const missing = REQUIRED_HEADERS.filter((h) => !headers.includes(h));
  if (missing.length) {
    fileErrors.push(`Missing required column(s): ${missing.join(', ')}. Expected: ${CSV_HEADERS.join(', ')}.`);
    return { rows: [], fileErrors };
  }
  for (const e of parsed.errors) {
    // Row-level parse issues (e.g. unclosed quote) are reported rather than silently dropped.
    fileErrors.push(`Line ${(e.row ?? 0) + 2}: ${e.message}`);
  }

  const rows: ImportRow[] = parsed.data.map((rec, i) => ({
    row: i + 1,
    data: {
      fullName: (rec.full_name ?? '').trim(),
      nickname: (rec.nickname ?? '').trim(),
      email: (rec.email ?? '').trim(),
      interests: parseInterests(rec.interests ?? ''),
      wishlist: (rec.wishlist ?? '').trim(),
      note: (rec.note ?? '').trim(),
    },
    errors: {},
  }));

  if (rows.length === 0) fileErrors.push('No data rows found.');
  if (rows.length > 1000) fileErrors.push('A single import is limited to 1000 rows.');
  return { rows: validateImportRows(rows, existingEmails), fileErrors };
}
