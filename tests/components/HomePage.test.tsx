import type { ReactNode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublicEvent, RevealResult } from '../../src/types';

vi.mock('../../src/lib/env', () => ({
  config: { supabaseUrl: 'https://example.supabase.co', supabaseKey: 'sb_publishable_test', configured: true, missing: [] },
}));

const fetchPublicEvent = vi.fn<() => Promise<PublicEvent | null>>();
const revealMatch = vi.fn<(eventId: string, email: string) => Promise<RevealResult>>();
vi.mock('../../src/lib/publicApi', () => ({
  fetchPublicEvent: () => fetchPublicEvent(),
  revealMatch: (e: string, m: string) => revealMatch(e, m),
  GENERIC_NOT_FOUND: "We couldn't find a participant with that email. Please check and try again.",
}));

// Exit transitions depend on requestAnimationFrame, which never settles under fake timers in jsdom.
// The real transitions are covered by the Playwright browser tests.
vi.mock('framer-motion', async (importOriginal) => ({
  ...(await importOriginal<typeof import('framer-motion')>()),
  AnimatePresence: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

const { default: HomePage } = await import('../../src/pages/HomePage');

const EVENT: PublicEvent = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Office Christmas 2026',
  description: 'Our yearly gift exchange.',
  eventDate: '2026-12-20',
  budgetMin: 200000,
  budgetMax: 500000,
  currency: 'VND',
  revealOpen: true,
};

const RECIPIENT = { fullName: 'Lê Tuấn Vũ', nickname: 'Vũ', interests: ['Gaming', 'Technology'], wishlist: 'Desk accessories', note: 'Prefers practical gifts' };

async function renderHome() {
  render(
    <MemoryRouter>
      <HomePage />
    </MemoryRouter>,
  );
  await act(async () => {});
}

const flush = () => act(async () => {});

describe('HomePage', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    fetchPublicEvent.mockResolvedValue(EVENT);
    revealMatch.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders the landing page with event info and the privacy explanation', async () => {
    await renderHome();
    expect(screen.getByRole('heading', { level: 1, name: /Office Christmas 2026/ })).toBeInTheDocument();
    expect(screen.getByText(/season of giving/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Your email')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reveal My Match/ })).toBeEnabled();
    expect(screen.getByText('Only you see your match')).toBeInTheDocument();
  });

  it('validates the email before calling the backend', async () => {
    await renderHome();
    fireEvent.click(screen.getByRole('button', { name: /Reveal My Match/ }));
    expect(screen.getByRole('alert')).toHaveTextContent('Please enter your email.');
    fireEvent.change(screen.getByLabelText('Your email'), { target: { value: 'not-an-email' } });
    fireEvent.click(screen.getByRole('button', { name: /Reveal My Match/ }));
    expect(screen.getByRole('alert')).toHaveTextContent('valid email');
    expect(revealMatch).not.toHaveBeenCalled();
  });

  it('shows the generic error for unknown emails', async () => {
    revealMatch.mockResolvedValue({ ok: false, code: 'not_found', message: "We couldn't find a participant with that email. Please check and try again." });
    await renderHome();
    fireEvent.change(screen.getByLabelText('Your email'), { target: { value: 'nobody@company.com' } });
    fireEvent.click(screen.getByRole('button', { name: /Reveal My Match/ }));
    await flush();
    expect(screen.getByText(/couldn't find a participant/)).toBeInTheDocument();
  });

  it('shows a loading state, plays a ~5s reveal, shows the result and replays without a new request', async () => {
    let resolve!: (r: RevealResult) => void;
    revealMatch.mockImplementation(() => new Promise((r) => (resolve = r)));
    await renderHome();
    fireEvent.change(screen.getByLabelText('Your email'), { target: { value: '  Thanh@Company.com ' } });
    fireEvent.click(screen.getByRole('button', { name: /Reveal My Match/ }));

    expect(screen.getByRole('button', { name: /Checking Santa/ })).toHaveAttribute('aria-busy', 'true');
    expect(revealMatch).toHaveBeenCalledWith(EVENT.id, expect.stringMatching(/^\s*Thanh@Company\.com\s*$/));

    await act(async () => resolve({ ok: true, recipient: RECIPIENT }));
    await act(async () => vi.advanceTimersByTime(600));
    expect(screen.getByText('Revealing your match…')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Here’s your match/ })).not.toBeInTheDocument();

    await act(async () => vi.advanceTimersByTime(3000)); // t ≈ 3.6s — still spinning
    expect(screen.queryByRole('heading', { name: /Here’s your match/ })).not.toBeInTheDocument();

    await act(async () => vi.advanceTimersByTime(2000)); // t ≈ 5.6s — done
    expect(screen.getByRole('heading', { name: /Here’s your match/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Lê Tuấn Vũ' })).toBeInTheDocument();
    expect(screen.getByText('Gaming')).toBeInTheDocument();
    expect(screen.getByText('Desk accessories')).toBeInTheDocument();
    expect(screen.getByText('Prefers practical gifts')).toBeInTheDocument();
    expect(screen.getByText(/You are the Secret Santa for Lê Tuấn Vũ/)).toBeInTheDocument(); // live region
    expect(document.body.textContent).not.toMatch(/@company\.com/i); // no emails rendered

    fireEvent.click(screen.getByRole('button', { name: /Replay reveal/ }));
    await act(async () => vi.advanceTimersByTime(5600));
    expect(screen.getByRole('heading', { name: 'Lê Tuấn Vũ' })).toBeInTheDocument();
    expect(revealMatch).toHaveBeenCalledTimes(1);
  });

  it('allows skipping the animation', async () => {
    revealMatch.mockResolvedValue({ ok: true, recipient: RECIPIENT });
    await renderHome();
    fireEvent.change(screen.getByLabelText('Your email'), { target: { value: 'thanh@company.com' } });
    fireEvent.click(screen.getByRole('button', { name: /Reveal My Match/ }));
    await flush();
    await act(async () => vi.advanceTimersByTime(500));
    fireEvent.click(screen.getByRole('button', { name: /Skip animation/ }));
    await act(async () => vi.advanceTimersByTime(500));
    expect(screen.getByRole('heading', { name: 'Lê Tuấn Vũ' })).toBeInTheDocument();
  });

  it('disables the reveal before the draw has happened', async () => {
    fetchPublicEvent.mockResolvedValue({ ...EVENT, revealOpen: false });
    await renderHome();
    expect(screen.getByText(/draw hasn’t happened yet/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reveal My Match/ })).toBeDisabled();
  });
});
