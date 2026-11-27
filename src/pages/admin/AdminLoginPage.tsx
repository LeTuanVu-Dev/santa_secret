import { LockKeyhole } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { StarMark } from '../../components/christmas/Decorations';
import { Snowfall } from '../../components/christmas/Snowfall';
import { Button, Notice, TextField } from '../../components/common/ui';
import { isValidEmail } from '../../lib/validation';
import { useAuth } from './AdminContext';

export default function AdminLoginPage() {
  const { status, signIn } = useAuth();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (status === 'admin' || status === 'notAdmin') {
    const from = (location.state as { from?: string } | null)?.from;
    return <Navigate to={from && from.startsWith('/admin') ? from : '/admin'} replace />;
  }

  const handle = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isValidEmail(email) || !password) {
      setError('Enter your admin email and password.');
      return;
    }
    setLoading(true);
    try {
      await signIn(email, password);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="night-sky relative flex min-h-dvh items-center justify-center px-4 py-10">
      <Snowfall density={0.5} />
      <main className="glass relative z-10 w-full max-w-sm rounded-3xl p-7 sm:p-8">
        <div className="flex flex-col items-center text-center">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-gold-400/15 text-gold-300">
            <LockKeyhole className="size-6" aria-hidden="true" />
          </span>
          <h1 className="mt-4 text-2xl font-semibold text-cream-50">Organizer sign in</h1>
          <p className="mt-1.5 text-sm text-cream-200">Administrators only. There is no public registration.</p>
        </div>
        <form onSubmit={handle} noValidate className="mt-6 flex flex-col gap-4">
          <TextField label="Email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <TextField
            label="Password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          {error && <Notice tone="error">{error}</Notice>}
          <Button type="submit" loading={loading || status === 'loading'} className="w-full">
            Sign in
          </Button>
        </form>
        <p className="mt-6 text-center text-xs text-cream-200/70">
          <Link to="/" className="inline-flex items-center gap-1 hover:text-gold-300">
            <StarMark className="size-3" /> Back to the reveal page
          </Link>
        </p>
      </main>
    </div>
  );
}
