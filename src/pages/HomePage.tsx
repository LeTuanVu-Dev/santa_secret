import { AnimatePresence, motion } from 'framer-motion';
import { CalendarDays, EyeOff, Lock, Mail, RotateCcw, ShieldCheck, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { GiftBox, Ornament, Sparkles as SparkleField, StarMark } from '../components/christmas/Decorations';
import { Snowfall } from '../components/christmas/Snowfall';
import { ConfigNotice } from '../components/common/ConfigNotice';
import { Button, Notice } from '../components/common/ui';
import { RecipientCard } from '../components/reveal/RecipientCard';
import { SkipButton, SlotReveal } from '../components/reveal/SlotReveal';
import { config } from '../lib/env';
import { formatBudget, formatDate } from '../lib/format';
import { fetchPublicEvent, revealMatch } from '../lib/publicApi';
import { EMAIL_MAX_LENGTH, isValidEmail } from '../lib/validation';
import type { PublicEvent, Recipient } from '../types';

type Stage = 'form' | 'revealing' | 'result';
type EventState = { status: 'loading' } | { status: 'ready'; event: PublicEvent | null } | { status: 'error' };

const SOUND_KEY = 'santa-secret-sound';

export default function HomePage() {
  const [eventState, setEventState] = useState<EventState>(
    config.configured ? { status: 'loading' } : { status: 'ready', event: null },
  );
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [stage, setStage] = useState<Stage>('form');
  const [recipient, setRecipient] = useState<Recipient | null>(null);
  const [replayKey, setReplayKey] = useState(0);
  const [soundOn, setSoundOn] = useState(() => {
    try {
      return localStorage.getItem(SOUND_KEY) === 'on';
    } catch {
      return false;
    }
  });
  const resultHeading = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!config.configured) return;
    const ctrl = new AbortController();
    fetchPublicEvent(ctrl.signal)
      .then((event) => setEventState({ status: 'ready', event }))
      .catch((e: unknown) => {
        if ((e as Error).name !== 'AbortError') setEventState({ status: 'error' });
      });
    return () => ctrl.abort();
  }, []);

  const event = eventState.status === 'ready' ? eventState.event : null;
  const budget = event ? formatBudget(event.budgetMin, event.budgetMax, event.currency) : null;
  const eventDate = event ? formatDate(event.eventDate) : null;
  const revealOpen = !!event?.revealOpen;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!email.trim()) return setFieldError('Please enter your email.');
    if (!isValidEmail(email)) return setFieldError('Please enter a valid email address.');
    setFieldError(null);
    if (!event) return;
    setSubmitting(true);
    const res = await revealMatch(event.id, email);
    setSubmitting(false);
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    setRecipient(res.recipient);
    setReplayKey((k) => k + 1);
    setStage('revealing');
  };

  const finishReveal = useCallback(() => {
    setStage('result');
    requestAnimationFrame(() => resultHeading.current?.focus());
  }, []);

  const replay = () => {
    // Replays the animation only — no backend call, result unchanged.
    setReplayKey((k) => k + 1);
    setStage('revealing');
  };

  const reset = () => {
    setStage('form');
    setRecipient(null);
    setEmail('');
  };

  const toggleSound = () => {
    setSoundOn((s) => {
      const next = !s;
      try {
        localStorage.setItem(SOUND_KEY, next ? 'on' : 'off');
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  };

  return (
    <div className="night-sky relative min-h-dvh overflow-x-hidden">
      <Snowfall />
      <SparkleField />
      <Ornament className="pointer-events-none absolute left-[4%] top-0 hidden h-36 w-18 animate-float-slow opacity-80 md:block" />
      <Ornament
        className="pointer-events-none absolute right-[6%] top-0 hidden h-28 w-14 animate-float-slow opacity-70 md:block"
        color="#1a4f3a"
        style={{ animationDelay: '1.5s' }}
      />

      <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <div className="flex items-center gap-2 text-gold-300">
          <StarMark className="size-5" />
          <span className="font-display text-lg font-semibold tracking-wide">Secret Santa</span>
        </div>
        <button
          onClick={toggleSound}
          className="inline-flex items-center gap-2 rounded-full border border-gold-400/25 px-3 py-2 text-xs text-cream-200 hover:border-gold-400/50"
          aria-pressed={soundOn}
          aria-label={soundOn ? 'Mute reveal sound' : 'Enable reveal sound'}
        >
          {soundOn ? <Volume2 className="size-4" aria-hidden="true" /> : <VolumeX className="size-4" aria-hidden="true" />}
          <span className="hidden sm:inline">{soundOn ? 'Sound on' : 'Sound off'}</span>
        </button>
      </header>

      <main className="relative z-10 mx-auto max-w-6xl px-5 pb-16 sm:px-8">
        <AnimatePresence mode="wait">
          {stage === 'form' && (
            <motion.section
              key="form"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              transition={{ duration: 0.4 }}
              className="grid items-center gap-10 py-6 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:py-14"
            >
              <div className="text-center lg:text-left">
                <p className="inline-flex items-center gap-2 rounded-full border border-gold-400/30 bg-gold-400/5 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.2em] text-gold-300">
                  <Sparkles className="size-3.5" aria-hidden="true" /> It&apos;s the season of giving
                </p>
                <h1 className="mt-6 text-4xl font-semibold leading-[1.05] text-cream-50 sm:text-6xl lg:text-7xl">
                  {event?.name ? (
                    <span className="gold-text">{event.name}</span>
                  ) : (
                    <>
                      Someone is waiting for your <span className="gold-text italic">little surprise</span>
                    </>
                  )}
                </h1>
                <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-cream-200 sm:text-lg lg:mx-0">
                  {event?.description || 'Enter your email to discover who you’re gifting this Christmas. Your match is mutual — they’re gifting you too.'}
                </p>
                {(eventDate || budget) && (
                  <div className="mt-6 flex flex-wrap justify-center gap-3 text-sm lg:justify-start">
                    {eventDate && (
                      <span className="inline-flex items-center gap-2 rounded-full bg-white/5 px-4 py-2 text-cream-100">
                        <CalendarDays className="size-4 text-gold-400" aria-hidden="true" /> {eventDate}
                      </span>
                    )}
                    {budget && (
                      <span className="inline-flex items-center gap-2 rounded-full bg-white/5 px-4 py-2 text-cream-100">
                        <span className="text-gold-400">Budget</span> {budget}
                      </span>
                    )}
                  </div>
                )}
                <div className="mx-auto mt-10 hidden size-44 animate-float-slow lg:mx-0 lg:block">
                  <GiftBox className="size-full" />
                </div>
              </div>

              <div className="glass mx-auto w-full max-w-md rounded-3xl p-6 sm:p-8">
                <div className="mx-auto -mt-2 mb-4 size-24 lg:hidden">
                  <GiftBox className="size-full" />
                </div>
                <h2 className="text-center text-2xl font-semibold text-cream-50">Reveal your match</h2>
                <p className="mt-2 text-center text-sm text-cream-200">
                  Enter the email your organizer registered for you.
                </p>

                <div className="mt-6 flex flex-col gap-3">
                  <ConfigNotice />
                  {eventState.status === 'error' && (
                    <Notice tone="error" title="Couldn't load the event">Please refresh the page in a moment.</Notice>
                  )}
                  {eventState.status === 'ready' && config.configured && !event && (
                    <Notice tone="info" title="No event yet">The organizer hasn’t set up this year’s exchange.</Notice>
                  )}
                  {event && !revealOpen && (
                    <Notice tone="info" title="The draw hasn’t happened yet">
                      Reveal opens once the organizer runs the Secret Santa draw. Check back soon!
                    </Notice>
                  )}
                </div>

                <form onSubmit={onSubmit} noValidate className="mt-5 flex flex-col gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="reveal-email" className="text-sm font-medium text-cream-200">
                      Your email
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-gold-400/70" aria-hidden="true" />
                      <input
                        id="reveal-email"
                        type="email"
                        inputMode="email"
                        autoComplete="email"
                        autoCapitalize="none"
                        spellCheck={false}
                        maxLength={EMAIL_MAX_LENGTH}
                        placeholder="you@company.com"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          if (fieldError) setFieldError(null);
                        }}
                        aria-invalid={!!fieldError || undefined}
                        aria-describedby={fieldError ? 'reveal-email-error' : undefined}
                        className="input-base h-13 pl-11 text-base"
                      />
                    </div>
                    {fieldError && (
                      <p id="reveal-email-error" role="alert" className="text-xs font-medium text-[#f3a3ad]">
                        {fieldError}
                      </p>
                    )}
                  </div>

                  {formError && <Notice tone="error">{formError}</Notice>}

                  <Button
                    type="submit"
                    size="lg"
                    loading={submitting}
                    disabled={!event || !revealOpen || eventState.status !== 'ready'}
                    className="w-full"
                    icon={!submitting ? <Sparkles className="size-4" aria-hidden="true" /> : undefined}
                  >
                    {submitting ? 'Checking Santa’s list…' : 'Reveal My Match'}
                  </Button>
                </form>
              </div>
            </motion.section>
          )}

          {stage === 'revealing' && recipient && (
            <motion.section
              key={`reveal-${replayKey}`}
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.35 }}
              className="flex min-h-[560px] flex-col items-center justify-center py-10"
            >
              <h1 className="sr-only">Revealing your Secret Santa match</h1>
              <div role="status" className="sr-only">Revealing your match…</div>
              <SlotReveal recipientName={recipient.fullName} soundOn={soundOn} onComplete={finishReveal} />
              <SkipButton onSkip={finishReveal} />
            </motion.section>
          )}

          {stage === 'result' && recipient && (
            <motion.section
              key="result"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="mx-auto flex min-h-[560px] max-w-2xl flex-col items-center justify-center gap-6 py-10"
            >
              <div ref={resultHeading} tabIndex={-1} className="text-center outline-none">
                <h1 className="text-2xl font-semibold text-cream-50 sm:text-3xl">Ho ho ho! Here’s your match</h1>
              </div>
              <div aria-live="polite" className="sr-only">
                You are the Secret Santa for {recipient.fullName}, nickname {recipient.nickname}.
              </div>
              <RecipientCard recipient={recipient} budget={budget} />
              <div className="flex flex-wrap justify-center gap-3">
                <Button variant="ghost" onClick={replay} icon={<RotateCcw className="size-4" aria-hidden="true" />}>
                  Replay reveal
                </Button>
                <Button variant="subtle" onClick={reset}>
                  Done
                </Button>
              </div>
            </motion.section>
          )}
        </AnimatePresence>

        {stage === 'form' && (
          <section aria-labelledby="privacy-title" className="mt-6 lg:mt-4">
            <h2 id="privacy-title" className="sr-only">How your privacy is protected</h2>
            <ul className="grid gap-4 sm:grid-cols-3">
              {[
                { Icon: EyeOff, title: 'Only you see your match', text: 'Your result appears only on your screen. The organizer’s dashboard never shows the random pairs.' },
                { Icon: ShieldCheck, title: 'Emails stay private', text: 'We never display anyone’s email. Your recipient sees only the profile they shared for gifting.' },
                { Icon: Lock, title: 'Drawn once, fairly', text: 'Pairs are drawn securely on the server and locked. Replaying the reveal never changes your match.' },
              ].map(({ Icon, title, text }) => (
                <li key={title} className="rounded-2xl border border-gold-400/10 bg-pine-900/85 p-5">
                  <Icon className="size-5 text-gold-400" aria-hidden="true" />
                  <h3 className="mt-3 font-sans text-sm font-semibold text-cream-50">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-cream-200/80">{text}</p>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>

      <footer className="relative z-10 border-t border-gold-400/10 bg-pine-950/60 px-5 py-6 text-center text-xs text-cream-200/60">
        <p>Made with warmth for the holidays · Merry Christmas &amp; Happy New Year</p>
      </footer>
    </div>
  );
}
