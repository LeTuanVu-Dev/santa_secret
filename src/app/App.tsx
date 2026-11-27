import { lazy, Suspense } from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from '../components/common/ErrorBoundary';
import { buttonClass } from '../components/common/buttonClass';
import { Spinner } from '../components/common/ui';
import HomePage from '../pages/HomePage';

// The admin area (and supabase-js) is code-split so the public page stays light.
const AdminApp = lazy(() => import('../pages/admin/AdminApp'));

function NotFound() {
  return (
    <main className="night-sky flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-4xl font-semibold text-cream-50">Lost in the snow</h1>
      <p className="text-cream-200">This page doesn’t exist.</p>
      <Link to="/" className={buttonClass('gold')}>Back to the reveal</Link>
    </main>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route
            path="/admin/*"
            element={
              <Suspense fallback={<div className="night-sky min-h-dvh"><Spinner label="Loading admin…" /></div>}>
                <AdminApp />
              </Suspense>
            }
          />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
