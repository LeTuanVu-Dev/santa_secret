export type EventStatus = 'draft' | 'ready' | 'draw_in_progress' | 'completed' | 'locked';

/** Non-sensitive event info returned by get_public_event(). */
export interface PublicEvent {
  id: string;
  name: string;
  description: string;
  eventDate: string | null;
  budgetMin: number | null;
  budgetMax: number | null;
  currency: string;
  revealOpen: boolean;
}

/** The only participant data a Secret Santa ever receives. */
export interface Recipient {
  fullName: string;
  nickname: string;
  interests: string[];
  wishlist: string;
  note: string;
}

export type RevealErrorCode = 'not_found' | 'not_ready' | 'rate_limited' | 'server_error' | 'network' | 'invalid';

export type RevealResult =
  | { ok: true; recipient: Recipient }
  | { ok: false; code: RevealErrorCode; message: string };

export interface EventRow {
  id: string;
  name: string;
  description: string;
  event_date: string | null;
  budget_min: number | null;
  budget_max: number | null;
  currency: string;
  status: EventStatus;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface EventInput {
  name: string;
  description: string;
  event_date: string | null;
  budget_min: number | null;
  budget_max: number | null;
  currency: string;
}

export interface Participant {
  id: string;
  event_id: string;
  full_name: string;
  nickname: string;
  email: string;
  normalized_email: string;
  interests: string[];
  wishlist: string;
  note: string;
  first_revealed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ParticipantInput {
  fullName: string;
  nickname: string;
  email: string;
  interests: string[];
  wishlist: string;
  note: string;
}

export interface FixedPair {
  id: string;
  event_id: string;
  participant_a_id: string;
  participant_b_id: string;
  mutual: boolean;
  created_at: string;
}

export interface DrawPreview {
  totalParticipants: number;
  fixedPairCount: number;
  fixedParticipantCount: number;
  randomPoolCount: number;
  expectedRandomPairs: number;
  totalEven: boolean;
  poolEven: boolean;
  canDraw: boolean;
  issues: string[];
  status?: EventStatus;
}

export interface DrawInfo {
  id: string;
  status: 'in_progress' | 'completed' | 'locked';
  participant_count: number;
  fixed_pair_count: number;
  random_pair_count: number;
  created_at: string;
  completed_at: string | null;
  locked_at: string | null;
}

export interface RunDrawResult {
  created: boolean;
  eventStatus: EventStatus;
}

export type FieldErrors<K extends string = string> = Partial<Record<K, string>>;

export interface ImportRowError {
  row: number;
  field: string;
  message: string;
}
