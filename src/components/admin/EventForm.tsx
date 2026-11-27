import { useState, type FormEvent } from 'react';
import type { EventInput, EventRow } from '../../types';
import { Button, Notice, TextArea, TextField } from '../common/ui';

function toNumber(v: string): number | null {
  if (v.trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

export function EventForm({
  initial,
  submitLabel,
  onSubmit,
}: {
  initial?: EventRow | null;
  submitLabel: string;
  onSubmit: (input: EventInput) => Promise<void>;
}) {
  const [name, setName] = useState(initial?.name ?? 'Christmas Secret Santa');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [date, setDate] = useState(initial?.event_date ?? '');
  const [min, setMin] = useState(initial?.budget_min?.toString() ?? '');
  const [max, setMax] = useState(initial?.budget_max?.toString() ?? '');
  const [currency, setCurrency] = useState(initial?.currency ?? 'VND');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const handle = async (e: FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const lo = toNumber(min);
    const hi = toNumber(max);
    if (!name.trim()) errs.name = 'Event name is required.';
    if (Number.isNaN(lo) || (lo !== null && lo < 0)) errs.min = 'Enter a positive number.';
    if (Number.isNaN(hi) || (hi !== null && hi < 0)) errs.max = 'Enter a positive number.';
    if (lo !== null && hi !== null && !Number.isNaN(lo) && !Number.isNaN(hi) && lo > hi) errs.max = 'Maximum must be at least the minimum.';
    if (!/^[A-Za-z]{3}$/.test(currency.trim())) errs.currency = 'Use a 3-letter currency code, e.g. VND or USD.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    setMessage(null);
    try {
      await onSubmit({
        name: name.trim(),
        description: description.trim(),
        event_date: date || null,
        budget_min: lo,
        budget_max: hi,
        currency: currency.trim().toUpperCase(),
      });
      setMessage({ tone: 'success', text: 'Event saved.' });
    } catch (err) {
      setMessage({ tone: 'error', text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handle} noValidate className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <TextField label="Event name" required value={name} onChange={(e) => setName(e.target.value)} error={errors.name} maxLength={120} />
      </div>
      <div className="sm:col-span-2">
        <TextArea
          label="Description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={2000}
          hint="Shown on the public landing page."
        />
      </div>
      <TextField label="Event date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      <TextField label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value)} error={errors.currency} maxLength={3} />
      <TextField label="Minimum budget" inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} error={errors.min} hint="Optional" />
      <TextField label="Maximum budget" inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value)} error={errors.max} hint="Optional" />
      {message && (
        <div className="sm:col-span-2">
          <Notice tone={message.tone}>{message.text}</Notice>
        </div>
      )}
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" loading={saving}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
