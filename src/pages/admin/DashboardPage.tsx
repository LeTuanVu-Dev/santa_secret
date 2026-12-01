import { ArrowRight, CheckCircle2, Circle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EventForm } from '../../components/admin/EventForm';
import { PageHeader, StatCard, StatusBadge } from '../../components/admin/StatusBadge';
import { Card } from '../../components/common/ui';
import * as api from '../../lib/adminApi';
import { computeDrawPreview } from '../../lib/drawPreview';
import { formatBudget, formatDate } from '../../lib/format';
import { useAdminData } from './AdminContext';

export default function DashboardPage() {
  const { event, participants, pairs, draw, refresh } = useAdminData();

  if (!event) {
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeader title="Welcome, organizer" description="Start by creating this year’s Secret Santa event." />
        <Card>
          <EventForm
            submitLabel="Create event"
            onSubmit={async (input) => {
              await api.createEvent(input);
              await refresh();
            }}
          />
        </Card>
      </div>
    );
  }

  const preview = computeDrawPreview(
    participants.map((p) => p.id),
    pairs,
  );
  const revealed = participants.filter((p) => p.first_revealed_at).length;
  const budget = formatBudget(event.budget_min, event.budget_max, event.currency);
  const drawDone = event.status === 'completed' || event.status === 'locked';

  const steps = [
    { done: true, label: 'Create the event', to: '/admin/settings' },
    { done: participants.length > 0, label: 'Add or import participants', to: '/admin/participants' },
    { done: pairs.length > 0, label: 'Set fixed pairs (optional)', to: '/admin/pairs', optional: true },
    { done: drawDone, label: 'Run the draw', to: '/admin/draw' },
    { done: event.status === 'locked', label: 'Lock the event', to: '/admin/draw' },
  ];

  return (
    <div>
      <PageHeader title="Overview" description="Everything about this year’s exchange at a glance." />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Participants" value={preview.totalParticipants} hint={preview.totalEven ? 'Even — good to pair' : 'Odd — add or remove one'} />
        <StatCard label="Fixed pairs" value={preview.fixedPairCount} hint={`${preview.fixedParticipantCount} people pre-matched`} />
        <StatCard label="Random pool" value={preview.randomPoolCount} hint={`${preview.expectedRandomPairs} random pair${preview.expectedRandomPairs === 1 ? '' : 's'} expected`} />
        <StatCard label="Revealed" value={drawDone ? `${revealed}/${participants.length}` : '—'} hint={drawDone ? 'have opened their match' : 'available after the draw'} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <Card>
          <h2 className="text-lg font-semibold text-cream-50">Setup checklist</h2>
          <ol className="mt-4 flex flex-col gap-2">
            {steps.map((s) => (
              <li key={s.label}>
                <Link to={s.to} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm hover:bg-white/5">
                  {s.done ? (
                    <CheckCircle2 className="size-5 text-emerald-300" aria-label="done" />
                  ) : (
                    <Circle className="size-5 text-cream-200/40" aria-label="to do" />
                  )}
                  <span className={s.done ? 'text-cream-200 line-through decoration-cream-200/30' : 'text-cream-50'}>{s.label}</span>
                  <ArrowRight className="ml-auto size-4 text-cream-200/40" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ol>
        </Card>

        <Card>
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-cream-50">Event</h2>
            <StatusBadge status={event.status} />
          </div>
          <dl className="mt-4 grid gap-3 text-sm">
            <div className="flex justify-between gap-4"><dt className="text-cream-200/70">Name</dt><dd className="text-right text-cream-50">{event.name}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-cream-200/70">Date</dt><dd className="text-right text-cream-50">{formatDate(event.event_date) ?? 'Not set'}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-cream-200/70">Budget</dt><dd className="text-right text-cream-50">{budget ?? 'Not set'}</dd></div>
            <div className="flex justify-between gap-4">
              <dt className="text-cream-200/70">Draw</dt>
              <dd className="text-right text-cream-50">
                {draw?.completed_at ? `Completed ${new Date(draw.completed_at).toLocaleString()}` : 'Not run yet'}
              </dd>
            </div>
          </dl>
          {!preview.canDraw && !drawDone && preview.issues.length > 0 && (
            <ul className="mt-4 list-disc space-y-1 pl-5 text-xs text-amber-200/90">
              {preview.issues.map((i) => <li key={i}>{i}</li>)}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
