import type { FieldErrors, ParticipantInput } from '../types';

export const EMAIL_MAX_LENGTH = 254;
export const LIMITS = {
  fullName: 120,
  nickname: 60,
  interestItem: 80,
  interestsMax: 20,
  wishlist: 1000,
  note: 1000,
} as const;

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  const e = normalizeEmail(email);
  return e.length >= 3 && e.length <= EMAIL_MAX_LENGTH && EMAIL_RE.test(e);
}

/** Splits "Coffee; Books, Tea" into ["Coffee", "Books", "Tea"]. Semicolons are preferred. */
export function parseInterests(value: string): string[] {
  const separator = value.includes(';') ? ';' : ',';
  return value
    .split(separator)
    .map((s) => s.trim())
    .filter(Boolean);
}

export type ParticipantField = keyof ParticipantInput;

export function validateParticipant(input: ParticipantInput): FieldErrors<ParticipantField> {
  const errors: FieldErrors<ParticipantField> = {};
  const fullName = input.fullName.trim();
  const nickname = input.nickname.trim();

  if (!fullName) errors.fullName = 'Full name is required.';
  else if (fullName.length > LIMITS.fullName) errors.fullName = `Max ${LIMITS.fullName} characters.`;

  if (!nickname) errors.nickname = 'Nickname is required.';
  else if (nickname.length > LIMITS.nickname) errors.nickname = `Max ${LIMITS.nickname} characters.`;

  if (!input.email.trim()) errors.email = 'Email is required.';
  else if (!isValidEmail(input.email)) errors.email = 'Enter a valid email address.';

  const interests = input.interests.map((i) => i.trim()).filter(Boolean);
  if (interests.length === 0) errors.interests = 'Add at least one interest.';
  else if (interests.length > LIMITS.interestsMax) errors.interests = `Max ${LIMITS.interestsMax} interests.`;
  else if (interests.some((i) => i.length > LIMITS.interestItem))
    errors.interests = `Each interest must be ${LIMITS.interestItem} characters or fewer.`;

  if (input.wishlist.length > LIMITS.wishlist) errors.wishlist = `Max ${LIMITS.wishlist} characters.`;
  if (input.note.length > LIMITS.note) errors.note = `Max ${LIMITS.note} characters.`;
  return errors;
}

export function cleanParticipant(input: ParticipantInput): ParticipantInput {
  return {
    fullName: input.fullName.trim(),
    nickname: input.nickname.trim(),
    email: input.email.trim(),
    interests: input.interests.map((i) => i.trim()).filter(Boolean),
    wishlist: input.wishlist.trim(),
    note: input.note.trim(),
  };
}

export function hasErrors(errors: object): boolean {
  return Object.values(errors).some(Boolean);
}
