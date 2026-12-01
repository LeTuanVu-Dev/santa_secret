import { AlertTriangle, RotateCcw, Trash2, UserX } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as api from '../../lib/adminApi';
import type { ResetMode } from '../../lib/adminApi';
import type { EventRow } from '../../types';
import { Button, Card, Modal, Notice } from '../common/ui';

const OPTIONS: {
  mode: ResetMode;
  title: string;
  description: string;
  effects: string[];
  Icon: typeof RotateCcw;
  label: string;
}[] = [
  {
    mode: 'draw',
    title: 'Reset draw',
    description: 'Undo the draw so you can fix the list and draw again.',
    effects: [
      'All match results are deleted — revealed matches stop working',
      '“Revealed” status is cleared for everyone',
      'Participants, fixed pairs and event settings are kept',
    ],
    Icon: RotateCcw,
    label: 'Reset draw',
  },
  {
    mode: 'participants',
    title: 'Clear all participants',
    description: 'Start the list again but keep the event name, date and budget.',
    effects: ['All match results are deleted', 'All participants and fixed pairs are deleted', 'Event settings are kept'],
    Icon: UserX,
    label: 'Clear participants',
  },
  {
    mode: 'everything',
    title: 'Delete event',
    description: 'Remove the event entirely and create a new one from scratch.',
    effects: ['The event, its settings, participants, fixed pairs and results are all deleted'],
    Icon: Trash2,
    label: 'Delete event',
  },
];

export function ResetPanel({ event, onDone }: { event: EventRow; onDone: () => Promise<void> }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState<ResetMode | null>(null);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const option = OPTIONS.find((o) => o.mode === open);

  const close = () => {
    if (busy) return;
    setOpen(null);
    setTyped('');
    setError(null);
  };

  const confirm = async () => {
    if (!option || typed !== 'RESET') return;
    setBusy(true);
    setError(null);
    try {
      await api.resetEvent(event.id, option.mode, typed);
      setDone(`${option.title} completed.`);
      setOpen(null);
      setTyped('');
      await onDone();
      if (option.mode === 'everything') navigate('/admin');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="mt-6 border-berry-500/40">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-[#f3b7bf]">
        <AlertTriangle className="size-5" aria-hidden="true" /> Danger zone
      </h2>
      <p className="mt-1 text-sm text-cream-200">Made a mistake? Undo the draw or start over. These actions cannot be undone.</p>
      {done && <div className="mt-4"><Notice tone="success">{done}</Notice></div>}
      <ul className="mt-4 flex flex-col gap-3">
        {OPTIONS.map(({ mode, title, description, Icon, label }) => (
          <li key={mode} className="flex flex-col gap-3 rounded-xl border border-berry-500/25 bg-berry-600/5 p-4 sm:flex-row sm:items-center">
            <Icon className="hidden size-5 shrink-0 text-[#f3a3ad] sm:block" aria-hidden="true" />
            <div className="flex-1">
              <p className="font-medium text-cream-50">{title}</p>
              <p className="text-sm text-cream-200/80">{description}</p>
            </div>
            <Button variant="danger" size="sm" onClick={() => { setDone(null); setOpen(mode); }}>
              {label}
            </Button>
          </li>
        ))}
      </ul>

      <Modal
        open={open !== null}
        title={`${option?.title ?? ''}?`}
        onClose={close}
        footer={
          <>
            <Button variant="subtle" onClick={close} disabled={busy}>Cancel</Button>
            <Button variant="danger" onClick={confirm} loading={busy} disabled={typed !== 'RESET'}>
              {option?.label}
            </Button>
          </>
        }
      >
        <p className="text-sm text-cream-100">
          This affects <strong className="text-cream-50">{event.name}</strong>:
        </p>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-cream-200">
          {option?.effects.map((e) => <li key={e}>{e}</li>)}
        </ul>
        <div className="mt-5 flex flex-col gap-1.5">
          <label htmlFor="reset-confirm" className="text-sm font-medium text-cream-200">
            Type <span className="font-mono font-semibold text-[#f3a3ad]">RESET</span> to confirm
          </label>
          <input
            id="reset-confirm"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            className="input-base font-mono"
          />
        </div>
        {error && <div className="mt-3"><Notice tone="error">{error}</Notice></div>}
      </Modal>
    </Card>
  );
}
