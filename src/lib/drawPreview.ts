import type { DrawPreview } from '../types';

interface PairLike {
  participant_a_id: string;
  participant_b_id: string;
}

/**
 * Client-side mirror of public._draw_preview() for instant feedback in the Admin UI.
 * The server recomputes and enforces the same rules before any draw.
 */
export function computeDrawPreview(participantIds: string[], pairs: PairLike[]): DrawPreview {
  const known = new Set(participantIds);
  const fixedPeople = new Set<string>();
  let duplicated = false;
  let unknown = false;
  for (const p of pairs) {
    for (const id of [p.participant_a_id, p.participant_b_id]) {
      if (fixedPeople.has(id)) duplicated = true;
      if (!known.has(id)) unknown = true;
      fixedPeople.add(id);
    }
  }
  const total = participantIds.length;
  const pool = total - fixedPeople.size;
  const issues: string[] = [];
  if (total < 2) issues.push('At least 2 participants are required.');
  if (total % 2 !== 0) issues.push(`Total participant count (${total}) is odd. Mutual pairing needs an even number.`);
  if (pool % 2 !== 0) issues.push(`Random pool (${pool}) is odd after removing fixed pairs.`);
  if (duplicated) issues.push('A participant appears in more than one fixed pair.');
  if (unknown) issues.push('A fixed pair references a participant who no longer exists.');

  return {
    totalParticipants: total,
    fixedPairCount: pairs.length,
    fixedParticipantCount: fixedPeople.size,
    randomPoolCount: pool,
    expectedRandomPairs: Math.floor(Math.max(pool, 0) / 2),
    totalEven: total % 2 === 0,
    poolEven: pool % 2 === 0,
    canDraw: issues.length === 0,
    issues,
  };
}

/** Returns an error message if the pair (a, b) cannot be added, otherwise null. */
export function validateFixedPair(a: string, b: string, participantIds: string[], pairs: PairLike[]): string | null {
  if (!a || !b) return 'Choose two participants.';
  if (a === b) return 'A participant cannot be paired with themselves.';
  const known = new Set(participantIds);
  if (!known.has(a) || !known.has(b)) return 'Both participants must belong to this event.';
  const taken = new Set(pairs.flatMap((p) => [p.participant_a_id, p.participant_b_id]));
  if (taken.has(a) || taken.has(b)) return 'Each participant can only be in one fixed pair.';
  return null;
}
