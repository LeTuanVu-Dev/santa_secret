import { animate, motion } from 'framer-motion';
import { SkipForward } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { usePrefersReducedMotion } from '../../hooks/usePrefersReducedMotion';
import { GiftBox } from '../christmas/Decorations';
import { Burst } from './Confetti';
import { playRevealSound } from './sound';

/**
 * Purely decorative names shown on the reel. The real result is fixed by the backend draw
 * and is only placed on the final reel slot; no other participant data reaches the browser.
 */
export const DECOY_NAMES = [
  'Starlight', 'Mistletoe', 'Snowflake', 'Gingerbread', 'Jingle Bell', 'Candy Cane',
  'Holly Berry', 'Reindeer', 'Nutcracker', 'Evergreen', 'Sugarplum', 'Frosty',
];

const ITEM = 64; // px — fixed row height prevents layout shift
const LOOPS = 3;

// Timeline (seconds) — total ≈ 5s
export const TIMELINE = { spinStart: 0.8, spinEnd: 4.0, done: 5.0 } as const;

type Phase = 'intro' | 'spin' | 'reveal';

export function SlotReveal({
  recipientName,
  soundOn,
  onComplete,
}: {
  recipientName: string;
  soundOn: boolean;
  onComplete: () => void;
}) {
  const reduced = usePrefersReducedMotion();
  const reelRef = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<Phase>('intro');
  const completeRef = useRef(onComplete);
  useEffect(() => {
    completeRef.current = onComplete;
  });

  const reel = useMemo(() => {
    const items: string[] = [];
    for (let i = 0; i < LOOPS; i++) items.push(...DECOY_NAMES);
    return [...items, recipientName, DECOY_NAMES[0]];
  }, [recipientName]);
  const targetIndex = reel.length - 2;
  // the window shows 3 rows; the middle row (index 1) is the "pay line"
  const distance = (targetIndex - 1) * ITEM;

  useEffect(() => {
    const timers: number[] = [];
    let stopSound = () => {};

    if (reduced) {
      timers.push(window.setTimeout(() => setPhase('reveal'), 150));
      timers.push(window.setTimeout(() => completeRef.current(), 900));
      return () => timers.forEach(clearTimeout);
    }

    if (soundOn) stopSound = playRevealSound(TIMELINE.spinStart, TIMELINE.spinEnd, TIMELINE.spinEnd);
    const el = reelRef.current;
    timers.push(
      window.setTimeout(() => {
        setPhase('spin');
        if (el) {
          // fast (1.0–2.5s), then decelerating (2.5–4.0s)
          animate(
            el,
            { y: [0, -distance * 0.12, -distance * 0.72, -distance] },
            { duration: TIMELINE.spinEnd - TIMELINE.spinStart, times: [0, 0.22, 0.6, 1], ease: ['easeIn', 'linear', [0.12, 0.75, 0.25, 1]] },
          );
        }
      }, TIMELINE.spinStart * 1000),
    );
    timers.push(window.setTimeout(() => setPhase('reveal'), TIMELINE.spinEnd * 1000));
    timers.push(window.setTimeout(() => completeRef.current(), TIMELINE.done * 1000));
    return () => {
      timers.forEach(clearTimeout);
      stopSound();
    };
  }, [reduced, soundOn, distance]);

  const revealed = phase === 'reveal';

  return (
    <div className="relative mx-auto flex w-full max-w-md flex-col items-center" aria-hidden="true">
      {/* gift / glow */}
      <motion.div
        className="relative z-10 -mb-6 size-32 sm:size-36"
        initial={{ scale: 0.6, opacity: 0, y: 20 }}
        animate={revealed ? { scale: 1.08, opacity: 1, y: -6 } : { scale: 1, opacity: 1, y: 0 }}
        transition={{ duration: reduced ? 0.2 : 0.7, ease: [0.2, 0.9, 0.3, 1.2] }}
      >
        <GiftBox className="size-full drop-shadow-[0_10px_30px_rgba(214,180,106,0.35)]" open={revealed} />
      </motion.div>

      {/* slot machine window */}
      <div className="relative w-full">
        <motion.div
          className="absolute -inset-3 rounded-[28px] bg-gold-400/30 blur-2xl"
          initial={{ opacity: 0.15 }}
          animate={{ opacity: phase === 'intro' ? 0.2 : phase === 'spin' ? 0.55 : 1 }}
          transition={{ duration: phase === 'spin' ? 3 : 0.6 }}
        />
        <div className="relative overflow-hidden rounded-3xl border border-gold-400/40 bg-pine-950/80 shadow-glow" style={{ height: ITEM * 3 }}>
          <div
            className="pointer-events-none absolute inset-x-0 z-10 border-y border-gold-400/50 bg-gold-400/8"
            style={{ top: ITEM, height: ITEM }}
          />
          <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-16 bg-gradient-to-b from-pine-950 to-transparent" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-16 bg-gradient-to-t from-pine-950 to-transparent" />
          <div
            ref={reelRef}
            className="will-change-transform"
            style={reduced ? { transform: `translateY(${-distance}px)` } : undefined}
          >
            {reel.map((name, i) => {
              const isTarget = i === targetIndex;
              return (
                <div
                  key={i}
                  className={`flex items-center justify-center px-4 text-center font-display transition-[color,transform] duration-500 ${
                    isTarget && revealed ? 'scale-110 text-2xl font-semibold text-gold-300 sm:text-3xl' : 'text-xl text-cream-100/75 sm:text-2xl'
                  }`}
                  style={{ height: ITEM }}
                >
                  <span className="truncate">{isTarget || revealed || phase !== 'intro' ? name : '? ? ?'}</span>
                </div>
              );
            })}
          </div>
        </div>
        {revealed && !reduced && <Burst />}
      </div>

      <p className="mt-6 h-6 text-sm tracking-wide text-cream-200/80">
        {phase === 'intro' && 'Shaking the gift box…'}
        {phase === 'spin' && 'Santa is checking the list…'}
        {phase === 'reveal' && 'Your match is…'}
      </p>
    </div>
  );
}

export function SkipButton({ onSkip }: { onSkip: () => void }) {
  return (
    <button
      onClick={onSkip}
      className="mx-auto mt-2 inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-cream-200/70 hover:bg-white/5 hover:text-cream-50"
    >
      <SkipForward className="size-3.5" aria-hidden="true" /> Skip animation
    </button>
  );
}
