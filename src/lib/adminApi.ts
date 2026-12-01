// Admin data access. Every call is authorized server-side by RLS policies and
// SECURITY DEFINER functions that check public.is_admin(); hiding UI is not the control.
import type {
  DrawInfo,
  DrawPreview,
  EventInput,
  EventRow,
  FixedPair,
  ImportRowError,
  Participant,
  ParticipantInput,
  RunDrawResult,
} from '../types';
import { getSupabase } from './supabase';
import { cleanParticipant } from './validation';

export class ApiError extends Error {}

const FRIENDLY: [RegExp, string][] = [
  [/participants_email_unique_per_event/, 'A participant with this email already exists.'],
  [/participant_already_fixed/, 'Each participant can only be in one fixed pair.'],
  [/fixed_pairs_no_self/, 'A participant cannot be paired with themselves.'],
  [/event_draw_already_run/, 'The draw has already run — participants and fixed pairs can no longer be added or removed.'],
  [/event_locked/, 'This event is locked. Profiles can no longer be edited.'],
  [/draw_invalid: (.*)/, 'Draw blocked: $1'],
  [/reset_not_confirmed/, 'Type RESET to confirm.'],
  [/events_single_active/,'An active event already exists.'],
  [/events_budget_range/, 'Minimum budget must not exceed maximum budget.'],
  [/forbidden|permission denied|row-level security/, 'You are not authorized to do this.'],
  [/JWT expired|invalid JWT/i, 'Your session expired. Please sign in again.'],
];

function toApiError(err: { message?: string; details?: string } | null | undefined): ApiError {
  const raw = `${err?.message ?? ''} ${err?.details ?? ''}`;
  for (const [re, msg] of FRIENDLY) {
    const m = raw.match(re);
    if (m) return new ApiError(msg.replace('$1', m[1] ?? ''));
  }
  return new ApiError('The request failed. Please try again.');
}

function check<T>(res: { data: T; error: { message?: string; details?: string } | null }): T {
  if (res.error) throw toApiError(res.error);
  return res.data;
}

// ---------------------------------------------------------------- auth
export async function signIn(email: string, password: string) {
  const { error } = await getSupabase().auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new ApiError('Invalid email or password.');
}

export async function signOut() {
  await getSupabase().auth.signOut();
}

export async function isAdmin(): Promise<boolean> {
  const data = check(await getSupabase().rpc('is_admin'));
  return data === true;
}

// ---------------------------------------------------------------- events
export async function fetchActiveEvent(): Promise<EventRow | null> {
  const rows = check(await getSupabase().from('events').select('*').eq('is_active', true).limit(1));
  return (rows as EventRow[])[0] ?? null;
}

export async function createEvent(input: EventInput): Promise<void> {
  check(await getSupabase().from('events').insert(input));
}

export async function updateEvent(id: string, input: EventInput): Promise<void> {
  check(await getSupabase().from('events').update(input).eq('id', id));
}

// ---------------------------------------------------------------- participants
const toRow = (p: ParticipantInput) => {
  const c = cleanParticipant(p);
  return { full_name: c.fullName, nickname: c.nickname, email: c.email, interests: c.interests, wishlist: c.wishlist, note: c.note };
};

export async function listParticipants(eventId: string): Promise<Participant[]> {
  return check(
    await getSupabase().from('participants').select('*').eq('event_id', eventId).order('full_name'),
  ) as Participant[];
}

export async function createParticipant(eventId: string, input: ParticipantInput): Promise<void> {
  check(await getSupabase().from('participants').insert({ event_id: eventId, ...toRow(input) }));
}

export async function updateParticipant(id: string, input: ParticipantInput): Promise<void> {
  check(await getSupabase().from('participants').update(toRow(input)).eq('id', id));
}

export async function deleteParticipant(id: string): Promise<void> {
  check(await getSupabase().from('participants').delete().eq('id', id));
}

export async function importParticipants(
  eventId: string,
  rows: ParticipantInput[],
): Promise<{ success: boolean; inserted: number; errors: ImportRowError[] }> {
  const payload = rows.map(cleanParticipant);
  return check(await getSupabase().rpc('import_participants', { p_event_id: eventId, p_rows: payload })) as {
    success: boolean;
    inserted: number;
    errors: ImportRowError[];
  };
}

// ---------------------------------------------------------------- fixed pairs
export async function listFixedPairs(eventId: string): Promise<FixedPair[]> {
  return check(
    await getSupabase().from('fixed_pairs').select('*').eq('event_id', eventId).order('created_at'),
  ) as FixedPair[];
}

export async function createFixedPair(eventId: string, a: string, b: string): Promise<void> {
  check(await getSupabase().from('fixed_pairs').insert({ event_id: eventId, participant_a_id: a, participant_b_id: b }));
}

export async function deleteFixedPair(id: string): Promise<void> {
  check(await getSupabase().from('fixed_pairs').delete().eq('id', id));
}

// ---------------------------------------------------------------- draw
export async function fetchDrawPreview(eventId: string): Promise<DrawPreview> {
  return check(await getSupabase().rpc('draw_preview', { p_event_id: eventId })) as DrawPreview;
}

export async function fetchDraw(eventId: string): Promise<DrawInfo | null> {
  const rows = check(await getSupabase().from('draws').select('*').eq('event_id', eventId).limit(1));
  return (rows as DrawInfo[])[0] ?? null;
}

export async function runDraw(eventId: string): Promise<RunDrawResult> {
  return check(await getSupabase().rpc('run_draw', { p_event_id: eventId })) as RunDrawResult;
}

export type ResetMode = 'draw' | 'participants' | 'everything';

/** Server-side reset (admin only). `confirm` must be the literal 'RESET'. */
export async function resetEvent(eventId: string, mode: ResetMode, confirm: string): Promise<void> {
  check(await getSupabase().rpc('reset_event', { p_event_id: eventId, p_mode: mode, p_confirm: confirm }));
}

export async function lockEvent(eventId: string): Promise<void> {
  check(await getSupabase().rpc('lock_event', { p_event_id: eventId }));
}
