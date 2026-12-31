# หารกัน

Mobile-first expense-splitting PWA for couples and small groups, with multi-currency conversion and monthly analytics.

## Features

- **Google Sign-In** — Auth.js v5 with encrypted `HttpOnly` JWT sessions and editable display nickname.
- **Spaces & Invites** — Create shared couple or trip/group spaces, manage settings, leave/delete spaces, and join via invite link.
- **Flexible Splitting** — Split expenses equally, 100% owed, exact amounts, percentages, shares, or itemized bills (with SC% & VAT%).
- **Multi-Currency FX** — Automatic currency conversion into each space's base currency with historical rate caching and manual override.
- **Balances & Settle Up** — Real-time net balances, settlement tracking (excluded from spending charts), and debt simplification for groups with >2 members.
- **Monthly Analytics** — Total household spending, personal share, MoM % change, category donut chart, and 6M/12M trend chart.
- **Extras** — Recurring bills, receipt attachments, comments & activity feed, search/filters with CSV export, dark/light theme, and optional PWA Web Push notifications.

## Tech Stack

Next.js 15 (App Router) · TypeScript · Tailwind CSS · Neon PostgreSQL · Drizzle ORM · Auth.js v5 · TanStack Query · Recharts

## Getting Started

1. Install dependencies:
   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env.local` and configure:
   - **Required:** `DATABASE_URL`, `AUTH_SECRET`, `AUTH_URL`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`
   - **Optional:** `CRON_SECRET` (recurring cron job), `NEXT_PUBLIC_VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` (Web Push)

3. Create the tables and default categories in a new database:
   ```bash
   npm run db:push
   npm run db:seed
   ```
   To update an existing database, run `npm run db:migrate` instead.

4. Start the development server:
   ```bash
   npm run dev
   ```

## Scripts

```bash
npm run dev         # Start local dev server
npm run build       # Production build
npm run test        # Run unit tests (Vitest)
npm run typecheck   # TypeScript check
npm run lint        # ESLint check
npm run db:push     # Create the tables in a new database
npm run db:seed     # Add the default categories
npm run db:migrate  # Update an existing database & seed categories
```
