# 🎄 Secret Santa — mutual gift exchange

A Christmas-themed Secret Santa website for a company or group. The organizer pre-registers
participants, optionally fixes some **mutual pairs**, and runs a one-time server-side draw.
Each participant enters their email and, after a 5-second slot-machine reveal, sees **only
the person they are gifting** (who is gifting them back).

**Live site:** https://letuanvu-dev.github.io/santa_secret/
**Admin:** https://letuanvu-dev.github.io/santa_secret/admin

> This is a *mutual pairing* system (A ↔ B), not a one-directional gift cycle.

---

## Features

**Participants (no account needed)**
- Elegant landing page with snowfall, event info, budget and a privacy explanation
- Email lookup (case- and whitespace-insensitive) with generic errors that do not reveal whether an email exists
- 5-second Christmas slot-machine reveal: gift glow → fast spin → slow-down with gold glow → gift opening, confetti and snow burst
- The reel shows decorative names only; the real result is fixed by the database
- Replay the reveal any time without another backend call
- Optional synthesized chime (muted by default), *Skip animation* button, `prefers-reduced-motion` support and a screen-reader announcement

**Organizer / Admin**
- Supabase Auth login with no public registration; authorization through an `admin_users` allowlist checked on the server
- Overview dashboard: participant count, fixed pairs, random pool, revealed count, setup checklist
- Participant create / edit / delete, search, sort, and a *Revealed* status
- CSV import with a downloadable UTF-8 template, preview, row-level errors, in-place fixing, and an all-or-nothing import
- Fixed mutual pairs, with self-pairs and double membership prevented
- Draw page with a validation preview, the odd-count block explained, a confirmation modal with an explicit checkbox, and completed/locked states
- Danger zone: reset the draw, clear all participants, or delete the event (type `RESET` to confirm)
- Event settings: name, description, date, budget range and currency
- **Random assignments are never shown to the admin**

## Tech stack

| Layer | Choice |
|---|---|
| Frontend | React 19, TypeScript (strict), Vite, Tailwind CSS v4, Framer Motion, Lucide, React Router |
| Backend | Supabase (free tier): Postgres, Auth, Row Level Security, one Edge Function |
| CSV | PapaParse |
| Tests | Vitest + Testing Library, PGlite (real Postgres in WASM) for SQL/RLS tests, Playwright |
| Hosting | GitHub Pages via GitHub Actions |

Fonts (Playfair Display, Be Vietnam Pro, with Vietnamese support) are self-hosted from npm. No paid service, API or asset is used.

## Architecture & security model

```
Browser (GitHub Pages)                       Supabase
────────────────────────                     ──────────────────────────────────────────────
Landing page ── fetch ──► rpc get_public_event()     (anon: non-sensitive event fields only)
            └── fetch ──► Edge Function reveal-match ──► reveal_match()  (service_role only)
                              • validates payload/origin      • DB-backed rate limits
                              • hashes client IP (salted)     • returns 5 recipient fields
Admin area (lazy) ─ supabase-js + user JWT ─► tables via RLS (is_admin()) + admin RPCs:
                                              draw_preview, run_draw, lock_event,
                                              import_participants
```

- **No table is readable by the public.** The `anon` role has no table privileges at all, and RLS is enabled on every table.
- **`assignments` has no RLS policy.** Nobody can read it through the API, admins included. Only `reveal_match()` reads it, for one email at a time.
- **Admin rights come from the `public.admin_users` table**, which can only be modified from the SQL editor. Client-editable user metadata is never trusted. Every admin policy and RPC calls `is_admin()`.
- **Column-level grants** stop admins from editing event `status` or the `first_revealed_at` field directly.
- **Draw (`run_draw`)** runs in one transaction:
  1. Lock the event row (`SELECT … FOR UPDATE`). Concurrent requests queue here, then see `completed` and return the existing result.
  2. Validate the counts.
  3. Insert the fixed pairs in both directions.
  4. Shuffle the random pool with `gen_random_uuid()` (backed by the server CSPRNG) and pair adjacent rows.
  5. Re-validate, then commit.

  Any failure rolls back everything. It returns metadata only, never the mapping.
- **Database constraints are a second line of defence:**
  - unique santa per event, unique recipient per event, no self-match
  - composite foreign keys keep everyone in the same event
  - a deferred trigger enforces that every assignment is mutual
  - only one draw per event
  - triggers stop participants or fixed pairs being added or removed after the draw, and freeze profiles once locked
- **Rate limiting** lives in the database (`reveal_attempts`), because Edge Function memory does not persist. The limits are configurable in `public.rate_limit_config`:
  - **10 attempts per client per 10 minutes**, where the client is a salted SHA-256 of the IP; this stops brute-force lookups
  - **10 attempts per email per hour**, counted across all IPs; this stops rotating-IP guessing of one address
  - Attempts are deleted after 48 hours, and raw emails and IPs are never stored.
- **Anti-enumeration:**
  - Unknown, malformed and wrong-event emails all get the same message.
  - Before the draw, every email gets the same "not ready" answer.
  - Responses are padded to at least 350 ms.
- The **service-role key is never in the frontend or repository.** Edge Functions receive it from Supabase automatically.

Tune the rate limits with SQL, for example:
`update public.rate_limit_config set per_client_max = 20;`

## Local development (Windows)

```powershell
npm install
copy .env.example .env.local      # then fill in the two values
npm run dev                       # http://localhost:5173/santa_secret/
```

Without `.env.local` the site still renders and shows a clear "Backend not configured yet" notice instead of a blank screen.

| Script | What it does |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` | Typecheck + production build into `dist/` (adds `404.html` SPA fallback) |
| `npm run lint` / `npm run typecheck` | ESLint / TypeScript |
| `npm test` | Unit, component and database (PGlite) tests |
| `npm run test:e2e` | Playwright browser tests (desktop + mobile) against a production build |
| `npm run check` | lint + typecheck + test + build |
| `npm run scan:secrets` | Fails if anything that looks like a secret is tracked |

## Supabase setup

The project fits in Supabase's **free plan**: 2 free projects, 500 MB database, 500K Edge Function invocations per month. Free projects **pause after about 1 week of inactivity**; reopen the dashboard to resume. Check https://supabase.com/pricing for current limits. Billing is never required.

1. **Create a project** at https://supabase.com/dashboard (free plan, any region near your users). Note the **project ref**, the 20-character id in the URL.
2. **Copy the publishable key** from Project Settings → API Keys (`sb_publishable_…`). The legacy `anon` key also works. **Never use the `service_role` / `sb_secret_…` key in the frontend.**
3. **Run the setup script** from the repo root:

   ```powershell
   npx supabase login
   .\scripts\setup-supabase.ps1 -ProjectRef <your-project-ref> -PublishableKey <sb_publishable_...> -PushAuthConfig
   ```

   This does the following:
   - links the project and applies `supabase/migrations/*.sql`
   - sets the Edge Function secrets (`REVEAL_IP_SALT`, `ALLOWED_ORIGINS`)
   - deploys `reveal-match` without JWT verification (it is a public endpoint)
   - pushes the auth config, which disables sign-ups
   - sets the GitHub Actions variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`
   - re-runs the Pages deployment
   - writes a git-ignored `.env.local`
4. **Without the CLI**, do it by hand instead:
   - Paste `supabase/migrations/20261127000000_secret_santa.sql` into the SQL Editor.
   - Create an Edge Function named `reveal-match` from `supabase/functions/reveal-match/` (`index.ts` and `handler.ts`) with "Verify JWT" **off**.
   - Under Authentication → Sign In / Providers, turn off "Allow new users to sign up".

## Admin bootstrap

1. In Supabase Dashboard → **Authentication → Users → Add user**, enter the admin email and a strong password, and tick **Auto Confirm User**.
2. In the **SQL Editor**, run `supabase/bootstrap-admin.sql` with that email filled in.
3. Sign in at `/santa_secret/admin`. Signed-in users who are not in `admin_users` see *Not authorized* and every server call is refused.

No password is stored in the code, the repo, or the bundle.

## Running an event

1. **Admin → Overview:** create the event (name, date, budget).
2. **Participants / Import:** add everyone. The total must be **even**.
3. **Fixed pairs** (optional): pre-match couples or anyone who should gift each other.
4. **Draw:** review the validation, confirm, and run. It runs exactly once.
5. Share the site link. Each person reveals their own match.
6. Optionally **lock** the event to freeze every profile.

After the draw, names, interests, wishlists and notes can still be corrected until the event is locked. Adding or removing people is blocked because it would break the pairing.

**Made a mistake?** Admin → Draw → **Danger zone** offers three server-side resets. Each one needs you to type `RESET`:

| Option | Deletes | Keeps |
|---|---|---|
| Reset draw | all match results and the “Revealed” status | participants, fixed pairs, event settings — fix the list and draw again |
| Clear all participants | results, fixed pairs and participants | event name, date, budget |
| Delete event | everything | nothing — create a new event from scratch |

A reset also works on a locked event. It runs in one transaction under the same row lock as the draw (`public.reset_event`, admin only). Note that anyone who already revealed their match under the old draw will get a new match after you draw again.

## Testing

```powershell
npm test            # 101 tests: draw logic, RLS/security, edge handler, UI components
npm run test:e2e    # 20 browser tests (desktop + Pixel 7)
```

The database tests load the **real migration** into PGlite with the Supabase roles (`anon`, `authenticated`, `service_role`) and Supabase's default grants. They cover:
- all 10 draw cases: fixed + random pools, odd counts, self-pairs, duplicates, repeated draw, mutual consistency over many randomized runs
- RLS and privilege denial for public users and non-admins
- the minimal reveal response, normalization, generic errors, and both rate limits
- the Edge handler wired to the real SQL

Concurrent draw requests are serialized by the event row lock. PGlite is single-connection, so the tests cover repeated (sequential) draws.

## Deployment

Every push to `main` runs `.github/workflows/deploy.yml`:
1. secret scan → lint → typecheck → tests → Playwright
2. build with `base: /santa_secret/`
3. deploy to GitHub Pages using the official `upload-pages-artifact` and `deploy-pages` actions

Deep links such as `/santa_secret/admin` work because the build ships `404.html` as a copy of `index.html`.

The two `VITE_*` values are repository **variables** (not secrets), because the publishable key is designed to be public.

## Troubleshooting

| Symptom | Fix |
|---|---|
| "Backend not configured yet" on the live site | Set the repo variables `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` and re-run the workflow |
| Reveal says "draw has not happened yet" | Run the draw from Admin → Draw |
| Reveal returns network/CORS errors | Make sure `reveal-match` is deployed with `--no-verify-jwt`, and `ALLOWED_ORIGINS` includes your site origin |
| Admin sees "Not authorized" | Insert the user into `public.admin_users` (see `supabase/bootstrap-admin.sql`) |
| Draw button disabled | The total or the random pool is odd; the Draw page says which |
| Site stopped responding after a quiet week | The free Supabase project paused; restore it from the dashboard |
| Vitest on Windows fails with `Cannot read properties of undefined (reading 'config')` | Run from a path with an upper-case drive letter (`cd D:\…` instead of `d:\…`). It is a known Vitest drive-letter casing issue |

## Assumptions

- A single active event is exposed publicly (MVP). The schema supports more.
- The default currency is VND (changeable per event).
- Participants identify themselves by email only. Anyone who knows a participant's email can see that participant's match. Rate limits and generic errors limit guessing, but email-only lookup cannot prevent this by design.
