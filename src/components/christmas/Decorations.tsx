import { useId, type CSSProperties } from 'react';

/** Elegant gift box drawn in SVG (no external assets). */
export function GiftBox({ className = '', open = false }: { className?: string; open?: boolean }) {
  // Unique gradient ids: duplicated ids break rendering when another copy is display:none.
  const uid = useId().replace(/:/g, '');
  const id = (n: string) => `${n}-${uid}`;
  return (
    <svg viewBox="0 0 200 200" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={id('gb-box')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#a8384a" />
          <stop offset="1" stopColor="#6f1d2a" />
        </linearGradient>
        <linearGradient id={id('gb-lid')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#b8445a" />
          <stop offset="1" stopColor="#7d2232" />
        </linearGradient>
        <linearGradient id={id('gb-gold')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#b88d3c" />
          <stop offset="0.5" stopColor="#f3e2b4" />
          <stop offset="1" stopColor="#b88d3c" />
        </linearGradient>
        <radialGradient id={id('gb-glow')} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#f3e2b4" stopOpacity="0.55" />
          <stop offset="1" stopColor="#f3e2b4" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="100" cy="110" r="95" fill={`url(#${id('gb-glow')})`} />
      <rect x="38" y="92" width="124" height="88" rx="8" fill={`url(#${id('gb-box')})`} />
      <rect x="92" y="92" width="16" height="88" fill={`url(#${id('gb-gold')})`} />
      <g
        style={{
          transformOrigin: '160px 80px',
          transform: open ? 'translate(18px,-38px) rotate(24deg)' : 'none',
          transition: 'transform 600ms cubic-bezier(.2,.9,.3,1.3)',
        }}
      >
        <rect x="30" y="70" width="140" height="26" rx="6" fill={`url(#${id('gb-lid')})`} />
        <rect x="92" y="70" width="16" height="26" fill={`url(#${id('gb-gold')})`} />
        <path d="M100 70 C 80 40, 52 48, 66 66 C 74 74, 92 72, 100 70 Z" fill={`url(#${id('gb-gold')})`} />
        <path d="M100 70 C 120 40, 148 48, 134 66 C 126 74, 108 72, 100 70 Z" fill={`url(#${id('gb-gold')})`} />
        <circle cx="100" cy="70" r="7" fill="#d6b46a" />
      </g>
    </svg>
  );
}

/** Hanging ornament used as a corner decoration. */
export function Ornament({ className = '', color = '#8b2635', style }: { className?: string; color?: string; style?: CSSProperties }) {
  const shine = `orn-shine-${useId().replace(/:/g, '')}`;
  return (
    <svg viewBox="0 0 60 120" className={className} style={style} aria-hidden="true">
      <line x1="30" y1="0" x2="30" y2="58" stroke="#d6b46a" strokeOpacity="0.5" strokeWidth="1" />
      <rect x="24" y="56" width="12" height="8" rx="2" fill="#d6b46a" />
      <circle cx="30" cy="86" r="24" fill={color} />
      <circle cx="30" cy="86" r="24" fill={`url(#${shine})`} />
      <path d="M8 84 Q30 96 52 84" stroke="#d6b46a" strokeOpacity="0.7" strokeWidth="1.5" fill="none" />
      <defs>
        <radialGradient id={shine} cx="0.35" cy="0.3" r="0.6">
          <stop offset="0" stopColor="#fff" stopOpacity="0.45" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
    </svg>
  );
}

/** Small decorative sparkles scattered behind content. */
export function Sparkles({ count = 14 }: { count?: number }) {
  const items = Array.from({ length: count }, (_, i) => ({
    left: `${(i * 73) % 100}%`,
    top: `${(i * 41) % 100}%`,
    delay: `${(i % 7) * 0.45}s`,
    size: 2 + (i % 3),
  }));
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {items.map((s, i) => (
        <span
          key={i}
          className="twinkle absolute rounded-full bg-gold-300"
          style={{ left: s.left, top: s.top, width: s.size, height: s.size, animationDelay: s.delay }}
        />
      ))}
    </div>
  );
}

export function StarMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M12 1l2.6 7.4L22 11l-7.4 2.6L12 21l-2.6-7.4L2 11l7.4-2.6z" fill="currentColor" />
    </svg>
  );
}
