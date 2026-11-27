import { ArrowLeftRight, Link2, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { PageHeader } from '../../components/admin/StatusBadge';
import { Button, Card, Notice } from '../../components/common/ui';
import * as api from '../../lib/adminApi';
import { computeDrawPreview, validateFixedPair } from '../../lib/drawPreview';
import type { Participant } from '../../types';
import { useAdminData } from './AdminContext';

function ParticipantPicker({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: Participant[];
}) {
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((p) => `${p.full_name} ${p.nickname} ${p.email}`.toLowerCase().includes(q)) : options;
  }, [options, query]);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`${id}-search`} className="text-sm font-medium text-cream-200">{label}</label>
      <input id={`${id}-search`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search…" className="input-base py-2.5" />
      <label htmlFor={id} className="sr-only">{label} selection</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="input-base py-2.5" size={1}>
        <option value="">Choose a participant</option>
        {filtered.map((p) => (
          <option key={p.id} value={p.id}>
            {p.full_name} ({p.nickname})
          </option>
        ))}
      </select>
    </div>
  );
}

export default function FixedPairsPage() {
  const { event, participants, pairs, refresh, drawStarted } = useAdminData();
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);

  const byId = useMemo(() => new Map(participants.map((p) => [p.id, p])), [participants]);
  const taken = useMemo(() => new Set(pairs.flatMap((p) => [p.participant_a_id, p.participant_b_id])), [pairs]);
  const available = participants.filter((p) => !taken.has(p.id));
  const preview = computeDrawPreview(participants.map((p) => p.id), pairs);

  if (!event) return <Notice tone="info">Create the event first on the Overview page.</Notice>;

  const add = async () => {
    const problem = validateFixedPair(a, b, participants.map((p) => p.id), pairs);
    if (problem) return setError(problem);
    setError(null);
    setSaving(true);
    try {
      await api.createFixedPair(event.id, a, b);
      setA('');
      setB('');
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    setRemoving(id);
    setError(null);
    try {
      await api.deleteFixedPair(id);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRemoving(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Fixed pairs"
        description="Pre-match people who should gift each other. Fixed pairs are mutual (A gifts B and B gifts A) and are excluded from the random draw."
      />

      {drawStarted && (
        <div className="mb-4">
          <Notice tone="info" title="Draw completed">Fixed pairs can no longer be changed.</Notice>
        </div>
      )}

      {!drawStarted && (
        <Card>
          <div className="grid items-end gap-4 md:grid-cols-[1fr_auto_1fr_auto]">
            <ParticipantPicker id="pair-a" label="Participant A" value={a} onChange={setA} options={available.filter((p) => p.id !== b)} />
            <ArrowLeftRight className="mx-auto mb-3 hidden size-5 text-gold-400 md:block" aria-hidden="true" />
            <ParticipantPicker id="pair-b" label="Participant B" value={b} onChange={setB} options={available.filter((p) => p.id !== a)} />
            <Button onClick={add} loading={saving} disabled={!a || !b} icon={<Link2 className="size-4" aria-hidden="true" />}>
              Add pair
            </Button>
          </div>
          {error && <div className="mt-4"><Notice tone="error">{error}</Notice></div>}
          {participants.length < 2 && <p className="mt-4 text-sm text-cream-200/70">Add at least two participants first.</p>}
        </Card>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <h2 className="text-lg font-semibold text-cream-50">Configured pairs ({pairs.length})</h2>
          {pairs.length === 0 ? (
            <p className="mt-3 text-sm text-cream-200">No fixed pairs — everyone will be paired at random.</p>
          ) : (
            <ul className="mt-4 flex flex-col gap-2">
              {pairs.map((pair) => {
                const pa = byId.get(pair.participant_a_id);
                const pb = byId.get(pair.participant_b_id);
                return (
                  <li key={pair.id} className="flex items-center gap-3 rounded-xl border border-gold-400/15 bg-white/[0.03] px-4 py-3">
                    <span className="min-w-0 flex-1 truncate text-sm text-cream-50">{pa?.full_name ?? 'Unknown'}</span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-gold-400/10 px-2 py-0.5 text-xs text-gold-300" title="Mutual pairing">
                      <ArrowLeftRight className="size-3.5" aria-hidden="true" /> mutual
                    </span>
                    <span className="min-w-0 flex-1 truncate text-right text-sm text-cream-50">{pb?.full_name ?? 'Unknown'}</span>
                    {!drawStarted && (
                      <button
                        onClick={() => void remove(pair.id)}
                        disabled={removing === pair.id}
                        className="rounded-lg p-2 text-[#f3a3ad] hover:bg-berry-600/20 disabled:opacity-40"
                        aria-label={`Remove pair ${pa?.full_name} and ${pb?.full_name}`}
                      >
                        <Trash2 className="size-4" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        <Card>
          <h2 className="text-lg font-semibold text-cream-50">Random pool</h2>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <dt className="text-cream-200/70">Total participants</dt><dd className="text-right text-cream-50">{preview.totalParticipants}</dd>
            <dt className="text-cream-200/70">In fixed pairs</dt><dd className="text-right text-cream-50">{preview.fixedParticipantCount}</dd>
            <dt className="text-cream-200/70">Random pool</dt><dd className="text-right text-cream-50">{preview.randomPoolCount}</dd>
            <dt className="text-cream-200/70">Random pairs</dt><dd className="text-right text-cream-50">{preview.expectedRandomPairs}</dd>
          </dl>
          {!preview.poolEven && (
            <div className="mt-4"><Notice tone="warning">The random pool is odd — the draw is disabled until the count is even.</Notice></div>
          )}
        </Card>
      </div>
    </div>
  );
}
