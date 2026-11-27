import type { ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ConfigNotice } from '../../components/common/ConfigNotice';
import { Button, Spinner } from '../../components/common/ui';
import { config } from '../../lib/env';
import { AdminDataProvider, AuthProvider, useAuth } from './AdminContext';
import { AdminLayout } from './AdminLayout';
import AdminLoginPage from './AdminLoginPage';
import DashboardPage from './DashboardPage';
import DrawPage from './DrawPage';
import EventSettingsPage from './EventSettingsPage';
import FixedPairsPage from './FixedPairsPage';
import ImportPage from './ImportPage';
import ParticipantsPage from './ParticipantsPage';

/** Client-side guard for UX only — every operation is re-authorized on the server. */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { status, email, signOut } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <Spinner label="Checking your session…" />;
  if (status === 'signedOut') return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />;
  if (status === 'notAdmin') {
    return (
      <main className="night-sky flex min-h-dvh items-center justify-center p-6">
        <div className="glass max-w-md rounded-2xl p-8 text-center">
          <h1 className="text-2xl font-semibold text-cream-50">Not authorized</h1>
          <p className="mt-3 text-sm text-cream-200">
            {email} is signed in but is not an administrator of this Secret Santa.
          </p>
          <Button className="mt-6" variant="ghost" onClick={() => void signOut()}>
            Sign out
          </Button>
        </div>
      </main>
    );
  }
  return <>{children}</>;
}

export default function AdminApp() {
  if (!config.configured) {
    return (
      <main className="night-sky flex min-h-dvh items-center justify-center p-6">
        <div className="w-full max-w-lg">
          <ConfigNotice />
        </div>
      </main>
    );
  }
  return (
    <AuthProvider>
      <Routes>
        <Route path="login" element={<AdminLoginPage />} />
        <Route
          element={
            <RequireAdmin>
              <AdminDataProvider>
                <AdminLayout />
              </AdminDataProvider>
            </RequireAdmin>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="participants" element={<ParticipantsPage />} />
          <Route path="import" element={<ImportPage />} />
          <Route path="pairs" element={<FixedPairsPage />} />
          <Route path="draw" element={<DrawPage />} />
          <Route path="settings" element={<EventSettingsPage />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Route>
      </Routes>
    </AuthProvider>
  );
}
