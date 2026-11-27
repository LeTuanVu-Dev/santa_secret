import { motion } from 'framer-motion';
import { Gift, Heart, NotebookPen, Sparkles, Wallet } from 'lucide-react';
import type { Recipient } from '../../types';
import { StarMark } from '../christmas/Decorations';

export function RecipientCard({ recipient, budget }: { recipient: Recipient; budget: string | null }) {
  return (
    <motion.article
      initial={{ opacity: 0, y: 24, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }}
      className="glass relative w-full overflow-hidden rounded-3xl"
      aria-labelledby="recipient-name"
    >
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-berry-600 via-gold-400 to-berry-600" />
      <div className="relative px-6 pb-6 pt-8 text-center sm:px-10 sm:pt-10">
        <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.25em] text-gold-400">
          <StarMark className="size-3" /> You are gifting <StarMark className="size-3" />
        </p>
        <h2 id="recipient-name" className="gold-text mt-3 text-3xl font-semibold leading-tight sm:text-5xl">
          {recipient.fullName}
        </h2>
        <p className="mt-2 text-cream-200">
          a.k.a. <span className="font-semibold text-cream-50">{recipient.nickname}</span>
        </p>
      </div>

      <div className="gold-rule mx-6" />

      <dl className="grid gap-5 px-6 py-6 sm:grid-cols-2 sm:px-10 sm:py-8">
        <div className="sm:col-span-2">
          <dt className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-gold-400">
            <Heart className="size-4" aria-hidden="true" /> Interests
          </dt>
          <dd className="mt-3">
            <ul className="flex flex-wrap gap-2">
              {recipient.interests.map((i) => (
                <li key={i} className="rounded-full border border-gold-400/30 bg-gold-400/10 px-3 py-1 text-sm text-cream-50">
                  {i}
                </li>
              ))}
            </ul>
          </dd>
        </div>
        {recipient.wishlist && (
          <div className="sm:col-span-2">
            <dt className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-gold-400">
              <Gift className="size-4" aria-hidden="true" /> Wishlist
            </dt>
            <dd className="mt-2 whitespace-pre-line leading-relaxed text-cream-100">{recipient.wishlist}</dd>
          </div>
        )}
        {recipient.note && (
          <div>
            <dt className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-gold-400">
              <NotebookPen className="size-4" aria-hidden="true" /> Note
            </dt>
            <dd className="mt-2 whitespace-pre-line leading-relaxed text-cream-100">{recipient.note}</dd>
          </div>
        )}
        {budget && (
          <div>
            <dt className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-gold-400">
              <Wallet className="size-4" aria-hidden="true" /> Budget
            </dt>
            <dd className="mt-2 text-cream-100">{budget}</dd>
          </div>
        )}
      </dl>

      <p className="flex items-center justify-center gap-2 border-t border-gold-400/15 px-6 py-4 text-center text-xs text-cream-200/70">
        <Sparkles className="size-3.5 text-gold-400" aria-hidden="true" />
        Keep it secret — and remember, {recipient.nickname} is gifting you too.
      </p>
    </motion.article>
  );
}
