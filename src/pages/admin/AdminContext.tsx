import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import * as api from '../../lib/adminApi';
import { getSupabase } from '../../lib/supabase';
import type { DrawInfo, DrawPreview, EventRow, FixedPair, Participant } from '../../types';

// ------------------------------------------------------------------ auth
export type AuthStatus = 'loading' | 'signedOut' | 'notAdmin' | 'admin';

interface AuthValue {
  status: AuthStatus;
  email: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthCtx = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [email, setEmail] = useState<string | null>(null);

  const evaluate = useCallback(async (sessionEmail: string | null) => {
    if (!sessionEmail) {
      setEmail(null);
      setStatus('signedOut');
      return;
    }
    setEmail(sessionEmail);
    try {
      // Server-side check against the admin_users allowlist (not user metadata).
      setStatus((await api.isAdmin()) ? 'admin' : 'notAdmin');
    } catch {
      setStatus('notAdmin');
    }
  }, []);

  useEffect(() => {
    const sb = getSupabase();
    let active = true;
    sb.auth.getSession().then(({ data }) => {
      if (active) void evaluate(data.session?.user.email ?? null);
    });
    const { data: sub } = sb.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' || event === 'SIGNED_IN' || event === 'USER_UPDATED') {
        // defer: supabase-js warns against awaiting other calls inside this callback
        setTimeout(() => active && void evaluate(session?.user.email ?? null), 0);
      }
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [evaluate]);

  const value: AuthValue = {
    status,
    email,
    signIn: async (e, p) => {
      await api.signIn(e, p);
    },
    signOut: async () => {
      await api.signOut();
      setStatus('signedOut');
    },
  };
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(AuthCtx);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}

// ------------------------------------------------------------------ data
interface AdminData {
  loading: boolean;
  error: string | null;
  event: EventRow | null;
  participants: Participant[];
  pairs: FixedPair[];
  draw: DrawInfo | null;
  serverPreview: DrawPreview | null;
  refresh: () => Promise<void>;
  /** true once the draw has run: participants & pairs can no longer be added or removed */
  drawStarted: boolean;
}

const DataCtx = createContext<AdminData | null>(null);

export function AdminDataProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Omit<AdminData, 'refresh' | 'drawStarted'>>({
    loading: true,
    error: null,
    event: null,
    participants: [],
    pairs: [],
    draw: null,
    serverPreview: null,
  });

  const refresh = useCallback(async () => {
    try {
      const event = await api.fetchActiveEvent();
      if (!event) {
        setState({ loading: false, error: null, event: null, participants: [], pairs: [], draw: null, serverPreview: null });
        return;
      }
      const [participants, pairs, draw, serverPreview] = await Promise.all([
        api.listParticipants(event.id),
        api.listFixedPairs(event.id),
        api.fetchDraw(event.id),
        api.fetchDrawPreview(event.id),
      ]);
      setState({ loading: false, error: null, event, participants, pairs, draw, serverPreview });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: (e as Error).message }));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const status = state.event?.status;
  const drawStarted = status === 'draw_in_progress' || status === 'completed' || status === 'locked';
  return <DataCtx.Provider value={{ ...state, refresh, drawStarted }}>{children}</DataCtx.Provider>;
}

export function useAdminData(): AdminData {
  const v = useContext(DataCtx);
  if (!v) throw new Error('useAdminData must be used inside AdminDataProvider');
  return v;
}
