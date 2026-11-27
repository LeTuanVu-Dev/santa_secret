export type ButtonVariant = 'gold' | 'primary' | 'ghost' | 'danger' | 'subtle';
export type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANTS: Record<ButtonVariant, string> = {
  gold:
    'bg-gradient-to-b from-gold-300 to-gold-500 text-pine-950 shadow-glow hover:brightness-105 active:brightness-95',
  primary: 'bg-berry-600 text-cream-50 hover:bg-berry-500 active:bg-berry-700',
  ghost: 'border border-gold-400/30 text-cream-100 hover:border-gold-400/60 hover:bg-white/5',
  danger: 'bg-berry-700/80 text-cream-50 hover:bg-berry-600 border border-berry-500/50',
  subtle: 'text-cream-200 hover:bg-white/5 hover:text-cream-50',
};

const SIZES: Record<ButtonSize, string> = { sm: 'h-9 px-3 text-sm', md: 'h-11 px-5 text-sm', lg: 'h-13 px-7 text-base' };

const BASE =
  'inline-flex min-w-11 items-center justify-center gap-2 rounded-xl font-semibold transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-50';

/** Shared button styling, also used for router links that look like buttons. */
export function buttonClass(variant: ButtonVariant = 'gold', size: ButtonSize = 'md') {
  return `${BASE} ${SIZES[size]} ${VARIANTS[variant]}`;
}
