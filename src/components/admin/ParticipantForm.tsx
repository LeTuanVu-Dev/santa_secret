import { useState, type FormEvent } from 'react';
import type { ParticipantInput } from '../../types';
import { hasErrors, LIMITS, parseInterests, validateParticipant, type ParticipantField } from '../../lib/validation';
import { Button, Notice, TextArea, TextField } from '../common/ui';

const EMPTY_PARTICIPANT: ParticipantInput = { fullName: '', nickname: '', email: '', interests: [], wishlist: '', note: '' };

export function ParticipantForm({
  initial = EMPTY_PARTICIPANT,
  submitLabel = 'Save participant',
  onSubmit,
  onCancel,
  extraErrors,
}: {
  initial?: ParticipantInput;
  submitLabel?: string;
  onSubmit: (value: ParticipantInput) => Promise<void> | void;
  onCancel: () => void;
  extraErrors?: Partial<Record<ParticipantField, string>>;
}) {
  const [value, setValue] = useState({ ...initial, interestsText: initial.interests.join('; ') });
  const [errors, setErrors] = useState<Partial<Record<ParticipantField, string>>>(extraErrors ?? {});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = (k: keyof typeof value) => (e: { target: { value: string } }) => setValue((v) => ({ ...v, [k]: e.target.value }));

  const handle = async (e: FormEvent) => {
    e.preventDefault();
    const input: ParticipantInput = {
      fullName: value.fullName,
      nickname: value.nickname,
      email: value.email,
      interests: parseInterests(value.interestsText),
      wishlist: value.wishlist,
      note: value.note,
    };
    const errs = validateParticipant(input);
    setErrors(errs);
    if (hasErrors(errs)) return;
    setSaving(true);
    setSubmitError(null);
    try {
      await onSubmit(input);
    } catch (err) {
      setSubmitError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handle} noValidate className="grid gap-4 sm:grid-cols-2">
      <TextField label="Full name" required value={value.fullName} onChange={set('fullName')} error={errors.fullName} maxLength={LIMITS.fullName} autoComplete="off" />
      <TextField label="Nickname" required value={value.nickname} onChange={set('nickname')} error={errors.nickname} maxLength={LIMITS.nickname} autoComplete="off" />
      <div className="sm:col-span-2">
        <TextField label="Email" type="email" required value={value.email} onChange={set('email')} error={errors.email} autoComplete="off" spellCheck={false} />
      </div>
      <div className="sm:col-span-2">
        <TextField
          label="Interests"
          required
          value={value.interestsText}
          onChange={set('interestsText')}
          error={errors.interests}
          hint="Separate with semicolons, e.g. Coffee; Books; Hiking"
        />
      </div>
      <div className="sm:col-span-2">
        <TextArea label="Wishlist" value={value.wishlist} onChange={set('wishlist')} error={errors.wishlist} maxLength={LIMITS.wishlist} rows={2} />
      </div>
      <div className="sm:col-span-2">
        <TextArea label="Note" value={value.note} onChange={set('note')} error={errors.note} maxLength={LIMITS.note} rows={2} />
      </div>
      {submitError && (
        <div className="sm:col-span-2">
          <Notice tone="error">{submitError}</Notice>
        </div>
      )}
      <div className="flex justify-end gap-3 sm:col-span-2">
        <Button type="button" variant="subtle" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
