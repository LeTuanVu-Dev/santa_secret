import { motion } from 'framer-motion';
import { useMemo } from 'react';

const COLORS = ['#d6b46a', '#ead39d', '#8b2635', '#a8384a', '#f7f1e5', '#23664b'];

/** Deterministic pseudo-random in [0, 1) so rendering stays pure. */
function rand(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** Confetti + snow burst from the centre. Pieces are few and transform-only for mobile performance. */
export function Burst({ pieces }: { pieces?: number }) {
  const count = pieces ?? (typeof window !== 'undefined' && window.innerWidth < 640 ? 26 : 44);
  const items = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const angle = (i / count) * Math.PI * 2 + rand(i) * 0.4;
        const dist = 110 + rand(i + 101) * 170;
        const snow = i % 4 === 0;
        return {
          x: Math.cos(angle) * dist,
          y: Math.sin(angle) * dist * 0.75 - 40,
          rot: rand(i + 202) * 540 - 270,
          color: snow ? '#ffffff' : COLORS[i % COLORS.length],
          w: snow ? 6 : 6 + rand(i + 303) * 5,
          h: snow ? 6 : 10 + rand(i + 404) * 8,
          round: snow,
          delay: rand(i + 505) * 0.12,
        };
      }),
    [count],
  );

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-visible">
      {items.map((p, i) => (
        <motion.span
          key={i}
          className="absolute block"
          style={{ width: p.w, height: p.h, background: p.color, borderRadius: p.round ? 999 : 2 }}
          initial={{ x: 0, y: 0, opacity: 1, rotate: 0, scale: 0.6 }}
          animate={{ x: p.x, y: [0, p.y, p.y + 160], opacity: [1, 1, 0], rotate: p.rot, scale: 1 }}
          transition={{ duration: 1.6, delay: p.delay, ease: [0.15, 0.7, 0.4, 1], times: [0, 0.45, 1] }}
        />
      ))}
    </div>
  );
}
