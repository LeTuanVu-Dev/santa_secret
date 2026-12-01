import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DrawPreview, EventRow, FixedPair, Participant } from '../../src/types';

vi.mock('../../src/lib/env', () => ({
  config: { supabaseUrl: 'https://example.supabase.co', supabaseKey: 'sb_publishable_test', configured: true, missing: [] },
}));

const session = { current: null as null | { user: { email: string } } };
vi.mock('../../src/lib/supabase', () => ({
  getSupabase: () => ({
    auth: {
      getSession: async () => ({ data: { session: session.current } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
  }),
}));

const api = vi.hoisted(() => ({
  signIn: vi.fn(),
  signOut: vi.fn(),
  isAdmin: vi.fn(),
  fetchActiveEvent: vi.fn(),
  createEvent: vi.fn(),
  updateEvent: vi.fn(),
  listParticipants: vi.fn(),
  createParticipant: vi.fn(),
  updateParticipant: vi.fn(),
  deleteParticipant: vi.fn(),
  importParticipants: vi.fn(),
  listFixedPairs: vi.fn(),
  createFixedPair: vi.fn(),
  deleteFixedPair: vi.fn(),
  fetchDrawPreview: vi.fn(),
  fetchDraw: vi.fn(),
  runDraw: vi.fn(),
  lockEvent: vi.fn(),
  resetEvent: vi.fn(),
}));
vi.mock('../../src/lib/adminApi', () => ({ ...api, ApiError: Error }));

const { default: AdminApp } = await import('../../src/pages/admin/AdminApp');
const { computeDrawPreview } = await import('../../src/lib/drawPreview');

const EVENT: EventRow = {
  id: 'ev-1',
  name: 'Office Xmas',
  description: '',
  event_date: null,
  budget_min: null,
  budget_max: null,
  currency: 'VND',
  status: 'ready',
  is_active: true,
  created_at: '',
  updated_at: '',
};

function person(i: number): Participant {
  return {
    id: `p${i}`,
    event_id: 'ev-1',
    full_name: `Person ${i}`,
    nickname: `P${i}`,
    email: `p${i}@example.test`,
    normalized_email: `p${i}@example.test`,
    interests: ['Tea'],
    wishlist: '',
    note: '',
    first_revealed_at: null,
    created_at: `2026-01-0${i}`,
    updated_at: '',
  };
}

function setData(count: number, pairs: FixedPair[] = [], status: EventRow['status'] = 'ready') {
  const participants = Array.from({ length: count }, (_, i) => person(i + 1));
  api.fetchActiveEvent.mockResolvedValue({ ...EVENT, status });
  api.listParticipants.mockResolvedValue(participants);
  api.listFixedPairs.mockResolvedValue(pairs);
  api.fetchDraw.mockResolvedValue(null);
  const preview: DrawPreview = computeDrawPreview(participants.map((p) => p.id), pairs);
  api.fetchDrawPreview.mockResolvedValue({ ...preview, canDraw: preview.canDraw && (status === 'ready' || status === 'draft') });
}

async function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/admin/*" element={<AdminApp />} />
        <Route path="/" element={<p>public home</p>} />
      </Routes>
    </MemoryRouter>,
  );
  await act(async () => {});
  await act(async () => {});
}

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  session.current = { user: { email: 'admin@example.test' } };
  api.isAdmin.mockResolvedValue(true);
  setData(4);
});

describe('admin route protection & login', () => {
  it('redirects signed-out visitors to the login page', async () => {
    session.current = null;
    await renderAt('/admin/participants');
    expect(screen.getByRole('heading', { name: 'Organizer sign in' })).toBeInTheDocument();
    expect(api.listParticipants).not.toHaveBeenCalled();
  });

  it('signs in with email and password and shows errors', async () => {
    session.current = null;
    api.signIn.mockRejectedValueOnce(new Error('Invalid email or password.'));
    await renderAt('/admin/login');
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'admin@example.test' } });
    fireEvent.change(screen.getByLabelText(/Password/), { target: { value: 'wrong' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await act(async () => {});
    expect(api.signIn).toHaveBeenCalledWith('admin@example.test', 'wrong');
    expect(screen.getByText('Invalid email or password.')).toBeInTheDocument();
  });

  it('blocks authenticated users who are not on the admin allowlist', async () => {
    api.isAdmin.mockResolvedValue(false);
    await renderAt('/admin');
    expect(screen.getByRole('heading', { name: 'Not authorized' })).toBeInTheDocument();
    expect(api.fetchActiveEvent).not.toHaveBeenCalled();
  });
});

describe('participants', () => {
  it('lists, adds, edits and deletes participants', async () => {
    await renderAt('/admin/participants');
    expect(screen.getAllByText('Person 1').length).toBeGreaterThan(0);

    // add — validation first
    fireEvent.click(screen.getAllByRole('button', { name: /Add participant/ })[0]);
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add participant' }));
    expect(within(dialog).getByText('Full name is required.')).toBeInTheDocument();
    expect(api.createParticipant).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByLabelText(/Full name/), { target: { value: 'Nguyễn Thúy Thanh' } });
    fireEvent.change(within(dialog).getByLabelText(/Nickname/), { target: { value: 'Thanh' } });
    fireEvent.change(within(dialog).getByLabelText(/^Email/), { target: { value: 'thanh@company.com' } });
    fireEvent.change(within(dialog).getByLabelText(/Interests/), { target: { value: 'Coffee; Flowers' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add participant' }));
    await act(async () => {});
    expect(api.createParticipant).toHaveBeenCalledWith('ev-1', expect.objectContaining({ fullName: 'Nguyễn Thúy Thanh', interests: ['Coffee', 'Flowers'] }));

    // edit
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit Person 2' })[0]);
    const edit = screen.getByRole('dialog');
    fireEvent.change(within(edit).getByLabelText(/Wishlist/), { target: { value: 'Books' } });
    fireEvent.click(within(edit).getByRole('button', { name: 'Save changes' }));
    await act(async () => {});
    expect(api.updateParticipant).toHaveBeenCalledWith('p2', expect.objectContaining({ wishlist: 'Books' }));

    // delete
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete Person 3' })[0]);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    await act(async () => {});
    expect(api.deleteParticipant).toHaveBeenCalledWith('p3');
  });

  it('filters by search', async () => {
    await renderAt('/admin/participants');
    fireEvent.change(screen.getByLabelText('Search participants'), { target: { value: 'person 4' } });
    expect(screen.queryAllByText('Person 1')).toHaveLength(0);
    expect(screen.getAllByText('Person 4').length).toBeGreaterThan(0);
  });

  it('shows an empty state when there are no participants', async () => {
    setData(0);
    await renderAt('/admin/participants');
    expect(screen.getByRole('heading', { name: 'No participants yet' })).toBeInTheDocument();
  });
});

describe('CSV import', () => {
  it('previews rows, flags errors, and imports once fixed', async () => {
    api.importParticipants.mockResolvedValue({ success: true, inserted: 2, errors: [] });
    await renderAt('/admin/import');
    const csv = [
      'full_name,nickname,email,interests',
      'Lê Văn A,A,a@company.com,"Books; Sports"',
      'Lê Văn B,B,A@company.com,Tea',
      'Lê Văn C,C,c@company.com,Tea',
    ].join('\n');
    fireEvent.change(screen.getByLabelText('CSV content'), { target: { value: csv } });
    fireEvent.click(screen.getByRole('button', { name: /Preview import/ }));

    expect(screen.getByText('1 with errors')).toBeInTheDocument();
    expect(screen.getByText(/Duplicate of row 1/)).toBeInTheDocument();
    const importBtn = screen.getByRole('button', { name: /Import 3 participants/ });
    expect(importBtn).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Remove row 2' }));
    const ready = screen.getByRole('button', { name: /Import 2 participants/ });
    expect(ready).toBeEnabled();
    fireEvent.click(ready);
    await act(async () => {});
    expect(api.importParticipants).toHaveBeenCalledWith('ev-1', [
      expect.objectContaining({ fullName: 'Lê Văn A', interests: ['Books', 'Sports'] }),
      expect.objectContaining({ fullName: 'Lê Văn C' }),
    ]);
    expect(screen.getByText('Imported 2 participants.')).toBeInTheDocument();
  });
});

describe('fixed pairs', () => {
  it('adds a mutual pair and excludes the chosen person from the other picker', async () => {
    await renderAt('/admin/pairs');
    fireEvent.change(screen.getByLabelText('Participant A selection'), { target: { value: 'p1' } });
    const bOptions = within(screen.getByLabelText('Participant B selection')).getAllByRole('option').map((o) => o.getAttribute('value'));
    expect(bOptions).not.toContain('p1'); // self-pair impossible
    fireEvent.change(screen.getByLabelText('Participant B selection'), { target: { value: 'p2' } });
    fireEvent.click(screen.getByRole('button', { name: /Add pair/ }));
    await act(async () => {});
    expect(api.createFixedPair).toHaveBeenCalledWith('ev-1', 'p1', 'p2');
  });

  it('shows existing pairs as mutual and lets the admin remove them', async () => {
    setData(4, [{ id: 'fp1', event_id: 'ev-1', participant_a_id: 'p1', participant_b_id: 'p2', mutual: true, created_at: '' }]);
    await renderAt('/admin/pairs');
    expect(screen.getByText('mutual')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Remove pair Person 1 and Person 2/ }));
    await act(async () => {});
    expect(api.deleteFixedPair).toHaveBeenCalledWith('fp1');
  });
});

describe('draw', () => {
  it('disables the draw and explains why when the count is odd', async () => {
    setData(5, [], 'draft');
    await renderAt('/admin/draw');
    expect(screen.getByRole('button', { name: /Run Secret Santa draw/ })).toBeDisabled();
    expect(screen.getByText(/Total participant count \(5\) is odd/)).toBeInTheDocument();
  });

  it('requires explicit confirmation and runs the draw once', async () => {
    api.runDraw.mockResolvedValue({ created: true, eventStatus: 'completed' });
    await renderAt('/admin/draw');
    fireEvent.click(screen.getByRole('button', { name: /Run Secret Santa draw/ }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/permanently assign mutual pairs/)).toBeInTheDocument();
    const runNow = within(dialog).getByRole('button', { name: 'Run draw now' });
    expect(runNow).toBeDisabled();
    fireEvent.click(within(dialog).getByRole('checkbox'));
    fireEvent.click(runNow);
    fireEvent.click(runNow);
    await act(async () => {});
    expect(api.runDraw).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/The draw is complete/)).toBeInTheDocument();
  });

  it('resets the draw only after typing RESET', async () => {
    setData(4, [], 'completed');
    await renderAt('/admin/draw');
    fireEvent.click(screen.getByRole('button', { name: 'Reset draw' }));
    const dialog = screen.getByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Reset draw' });
    expect(confirm).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText(/to confirm/), { target: { value: 'reset' } });
    expect(confirm).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText(/to confirm/), { target: { value: 'RESET' } });
    fireEvent.click(confirm);
    await act(async () => {});
    expect(api.resetEvent).toHaveBeenCalledWith('ev-1', 'draw', 'RESET');
    expect(screen.getByText('Reset draw completed.')).toBeInTheDocument();
  });

  it('offers clearing participants and deleting the event', async () => {
    await renderAt('/admin/draw');
    expect(screen.getByRole('button', { name: 'Clear participants' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete event' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/to confirm/), { target: { value: 'RESET' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete event' }));
    await act(async () => {});
    expect(api.resetEvent).toHaveBeenCalledWith('ev-1', 'everything', 'RESET');
    expect(screen.getByRole('heading', { name: 'Overview' })).toBeInTheDocument(); // navigated back
  });

  it('shows the completed state without any assignment data', async () => {
    setData(4, [], 'completed');
    api.fetchDraw.mockResolvedValue({
      id: 'd1', status: 'completed', participant_count: 4, fixed_pair_count: 0, random_pair_count: 2,
      created_at: '', completed_at: '2026-12-01T10:00:00Z', locked_at: null,
    });
    await renderAt('/admin/draw');
    expect(screen.getByRole('heading', { name: 'Draw completed' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Run Secret Santa draw/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Lock event/ })).toBeInTheDocument();
  });
});
