import { CheckCircle2, Dices, Lock, ShieldCheck, XCircle } from 'lucide-react';
import { useState } from 'react';
import { ResetPanel } from '../../components/admin/ResetPanel';
import { PageHeader, StatCard } from '../../components/admin/StatusBadge';
import { Button, Card, Modal, Notice } from '../../components/common/ui';
import * as api from '../../lib/adminApi';
import { computeDrawPreview } from '../../lib/drawPreview';
import { useAdminData } from './AdminContext';

function Check({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className="flex items-center gap-2 text-sm">
      {ok ? <CheckCircle2 className="size-4 text-emerald-300" aria-hidden="true" /> : <XCircle className="size-4 text-[#f3a3ad]" aria-hidden="true" />}
      <span className={ok ? 'text-cream-100' : 'text-[#f8d4d9]'}>{label}</span>
      <span className="sr-only">{ok ? '(passed)' : '(failed)'}</span>
    </li>
  );
}

export default function DrawPage() {
  const { event, participants, pairs, draw, serverPreview, refresh } = useAdminData();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [lockOpen, setLockOpen] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);

  if (!event) return <Notice tone="info">Create the event first on the Overview page.</Notice>;

  // Server preview is authoritative; the local one reflects unsaved-refresh state instantly.
  const preview = serverPreview ?? computeDrawPreview(participants.map((p) => p.id), pairs);
  const done = event.status === 'completed' || event.status === 'locked';

  const run = async () => {
    if (running) return; // guards double clicks; the server is idempotent as well
    setRunning(true);
    setMessage(null);
    try {
      const res = await api.runDraw(event.id);
      setMessage(
        res.created
          ? { tone: 'success', text: 'The draw is complete. Participants can now reveal their matches.' }
          : { tone: 'info', text: 'The draw had already been run — the existing result was kept.' },
      );
      setConfirmOpen(false);
      await refresh();
    } catch (e) {
      setMessage({ tone: 'error', text: (e as Error).message });
      setConfirmOpen(false);
    } finally {
      setRunning(false);
      setAcknowledged(false);
    }
  };

  const lock = async () => {
    setRunning(true);
    try {
      await api.lockEvent(event.id);
      setLockOpen(false);
      await refresh();
    } catch (e) {
      setMessage({ tone: 'error', text: (e as Error).message });
    } finally {
      setRunning(false);
    }
  };

  return (
    <div>
      <PageHeader title="Draw" description="The draw runs once on the server. Random pairs are never shown here — only each participant sees their own match." />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Participants" value={preview.totalParticipants} />
        <StatCard label="Fixed pairs" value={preview.fixedPairCount} />
        <StatCard label="Random pool" value={preview.randomPoolCount} />
        <StatCard label="Random pairs" value={preview.expectedRandomPairs} />
      </div>

      {message && <div className="mt-6"><Notice tone={message.tone}>{message.text}</Notice></div>}

      {done ? (
        <Card className="mt-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <span className="flex size-12 items-center justify-center rounded-2xl bg-emerald-400/10 text-emerald-300">
              <ShieldCheck className="size-6" aria-hidden="true" />
            </span>
            <div className="flex-1">
              <h2 className="text-lg font-semibold text-cream-50">{event.status === 'locked' ? 'Draw completed & locked' : 'Draw completed'}</h2>
              <p className="mt-1 text-sm text-cream-200">
                {draw?.participant_count ?? preview.totalParticipants} participants · {draw?.fixed_pair_count ?? 0} fixed pairs ·{' '}
                {draw?.random_pair_count ?? 0} random pairs
                {draw?.completed_at && <> · {new Date(draw.completed_at).toLocaleString()}</>}
              </p>
              <p className="mt-2 text-xs text-cream-200/70">The draw cannot be run again unless you reset it in the Danger zone below. Assignments are hidden from this dashboard by design.</p>
            </div>
            {event.status === 'completed' && (
              <Button variant="ghost" onClick={() => setLockOpen(true)} icon={<Lock className="size-4" aria-hidden="true" />}>
                Lock event
              </Button>
            )}
          </div>
        </Card>
      ) : (
        <Card className="mt-6">
          <h2 className="text-lg font-semibold text-cream-50">Validation</h2>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            <Check ok={preview.totalParticipants >= 2} label="At least 2 participants" />
            <Check ok={preview.totalEven} label={`Total count is even (${preview.totalParticipants})`} />
            <Check ok={preview.poolEven} label={`Random pool is even (${preview.randomPoolCount})`} />
            <Check ok={preview.fixedParticipantCount === preview.fixedPairCount * 2} label="No one is in two fixed pairs" />
          </ul>
          {preview.issues.length > 0 && (
            <div className="mt-4">
              <Notice tone="warning" title="The draw is disabled">
                <ul className="list-disc pl-4">{preview.issues.map((i) => <li key={i}>{i}</li>)}</ul>
              </Notice>
            </div>
          )}
          <div className="mt-6 flex justify-end">
            <Button size="lg" disabled={!preview.canDraw || running} onClick={() => setConfirmOpen(true)} icon={<Dices className="size-5" aria-hidden="true" />}>
              Run Secret Santa draw
            </Button>
          </div>
        </Card>
      )}

      <ResetPanel event={event} onDone={refresh} />

      <Modal
        open={confirmOpen}
        title="Run the Secret Santa draw?"
        onClose={() => !running && setConfirmOpen(false)}
        footer={
          <>
            <Button variant="subtle" onClick={() => setConfirmOpen(false)} disabled={running}>Cancel</Button>
            <Button onClick={run} loading={running} disabled={!acknowledged}>Run draw now</Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-cream-100">
          Are you sure you want to run Secret Santa draw? This action will permanently assign mutual pairs.
        </p>
        <dl className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-white/[0.04] p-4 text-sm">
          <dt className="text-cream-200/70">Participants</dt><dd className="text-right text-cream-50">{preview.totalParticipants}</dd>
          <dt className="text-cream-200/70">Fixed pairs</dt><dd className="text-right text-cream-50">{preview.fixedPairCount}</dd>
          <dt className="text-cream-200/70">Random pool size</dt><dd className="text-right text-cream-50">{preview.randomPoolCount}</dd>
          <dt className="text-cream-200/70">Random pairs</dt><dd className="text-right text-cream-50">{preview.expectedRandomPairs}</dd>
        </dl>
        <label className="mt-4 flex cursor-pointer items-start gap-3 text-sm text-cream-100">
          <input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} className="mt-0.5 size-4 accent-[#d6b46a]" />
          I understand the draw cannot be undone and participants can no longer be added or removed afterwards.
        </label>
      </Modal>

      <Modal
        open={lockOpen}
        title="Lock this event?"
        onClose={() => setLockOpen(false)}
        footer={
          <>
            <Button variant="subtle" onClick={() => setLockOpen(false)}>Cancel</Button>
            <Button onClick={lock} loading={running}>Lock event</Button>
          </>
        }
      >
        <p className="text-sm text-cream-100">Locking freezes every participant profile. Reveals keep working. This cannot be undone.</p>
      </Modal>
    </div>
  );
}
