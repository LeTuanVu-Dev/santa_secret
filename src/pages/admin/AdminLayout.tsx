import { Dices, FileUp, Gauge, Link2, LogOut, Settings, Users } from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';
import { StarMark } from '../../components/christmas/Decorations';
import { Notice, Spinner } from '../../components/common/ui';
import { StatusBadge } from '../../components/admin/StatusBadge';
import { useAdminData, useAuth } from './AdminContext';

const NAV = [
  { to: '/admin', label: 'Overview', Icon: Gauge, end: true },
  { to: '/admin/participants', label: 'Participants', Icon: Users },
  { to: '/admin/import', label: 'Import', Icon: FileUp },
  { to: '/admin/pairs', label: 'Fixed pairs', Icon: Link2 },
  { to: '/admin/draw', label: 'Draw', Icon: Dices },
  { to: '/admin/settings', label: 'Event', Icon: Settings },
];

export function AdminLayout() {
  const { email, signOut } = useAuth();
  const { loading, error, event } = useAdminData();

  return (
    <div className="night-sky min-h-dvh">
      <div className="mx-auto flex max-w-7xl flex-col lg:flex-row">
        <aside className="sticky top-0 z-30 border-b border-gold-400/10 bg-pine-950/85 backdrop-blur lg:h-dvh lg:w-64 lg:shrink-0 lg:border-b-0 lg:border-r">
          <div className="flex items-center justify-between gap-3 px-5 py-4 lg:flex-col lg:items-start lg:py-6">
            <div className="flex items-center gap-2 text-gold-300">
              <StarMark className="size-5" />
              <span className="font-display text-lg font-semibold">Santa Admin</span>
            </div>
            <button
              onClick={() => void signOut()}
              className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs text-cream-200 hover:bg-white/5 lg:hidden"
            >
              <LogOut className="size-4" aria-hidden="true" /> Sign out
            </button>
          </div>
          <nav aria-label="Admin" className="overflow-x-auto px-3 pb-3 lg:px-3">
            <ul className="flex gap-1 lg:flex-col">
              {NAV.map(({ to, label, Icon, end }) => (
                <li key={to}>
                  <NavLink
                    to={to}
                    end={end}
                    className={({ isActive }) =>
                      `flex items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                        isActive ? 'bg-gold-400/15 text-gold-300' : 'text-cream-200 hover:bg-white/5 hover:text-cream-50'
                      }`
                    }
                  >
                    <Icon className="size-4" aria-hidden="true" />
                    {label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <div className="absolute inset-x-0 bottom-0 hidden border-t border-gold-400/10 p-4 lg:block">
            <p className="truncate text-xs text-cream-200/70" title={email ?? ''}>{email}</p>
            <button
              onClick={() => void signOut()}
              className="mt-2 inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-cream-200 hover:bg-white/5"
            >
              <LogOut className="size-4" aria-hidden="true" /> Sign out
            </button>
          </div>
        </aside>

        <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 lg:py-10">
          {event && (
            <div className="mb-6 flex flex-wrap items-center gap-3 text-sm text-cream-200">
              <span className="font-display text-base text-cream-50">{event.name}</span>
              <StatusBadge status={event.status} />
            </div>
          )}
          {error && (
            <div className="mb-6">
              <Notice tone="error" title="Could not load data">{error}</Notice>
            </div>
          )}
          {loading ? <Spinner label="Loading event…" /> : <Outlet />}
        </main>
      </div>
    </div>
  );
}
