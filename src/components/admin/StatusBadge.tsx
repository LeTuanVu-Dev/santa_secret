import type { ReactNode } from 'react';
import type { EventStatus } from '../../types';
import { Badge } from '../common/ui';

const LABELS: Record<EventStatus, { label: string; tone: 'gold' | 'green' | 'red' | 'muted' }> = {
  draft: { label: 'Draft', tone: 'muted' },
  ready: { label: 'Ready to draw', tone: 'gold' },
  draw_in_progress: { label: 'Drawing…', tone: 'gold' },
  completed: { label: 'Draw completed', tone: 'green' },
  locked: { label: 'Locked', tone: 'green' },
};

export function StatusBadge({ status }: { status: EventStatus }) {
  const { label, tone } = LABELS[status];
  return <Badge tone={tone}>{label}</Badge>;
}

export function StatCard({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="glass rounded-2xl p-5">
      <p className="text-xs font-semibold uppercase tracking-widest text-gold-400/90">{label}</p>
      <p className="mt-2 font-display text-3xl font-semibold text-cream-50">{value}</p>
      {hint && <p className="mt-1 text-xs text-cream-200/70">{hint}</p>}
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold text-cream-50 sm:text-3xl">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-cream-200">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
