# Harn-Kan (หารกัน)

Couple-first, multi-currency expense-splitting Web App (PWA for iOS & Android) inspired by Splitwise.

Built with **Next.js 15 (App Router, TypeScript)**, **Neon PostgreSQL**, **Drizzle ORM**, **Auth.js v5 (Google OAuth)**, **Tailwind CSS**, and **Recharts**.

## Features (`RQ_01`–`RQ_15` Complete)

* **Core Splitwise Parity (Phase 1)**
  * Google Authentication (`Auth.js v5` + encrypted `HttpOnly` JWT session)
  * User Settings & Default Currency (pre-selected on Add Expense, Light/Dark/System theme)
  * Couple Space & Groups (1-on-1 starter space + create Trip/Group spaces + shareable invite links)
  * Add / Edit / Soft-Delete Expenses with 5 split modes (`Equal`, `Exact`, `Percentage`, `Shares`, `100% Owed`)
  * Multi-Currency + Historical FX Snapshot (Frankfurter API + DB cache + manual override)
  * Net Balance & Settle Up (full/partial settlements excluded from analytics)
  * Monthly Analytics (Household total, My Share vs Partner Share, MoM % change, Category Donut, 6M/12M Trend Bar Chart)
  * Mobile-First PWA (`manifest.webmanifest` + Service Worker + iOS/Android safe-area)
* **Smart & Pro Features (Phase 2)**
  * **Activity Log & Expense Comments** (`RQ_10`)
  * **Recurring Expenses** (`weekly`, `biweekly`, `monthly`, `yearly` + Vercel Cron `/api/cron/recurring` + manual Run Due Now) (`RQ_11`)
  * **Receipt Attachments** (client-side compression, magic-byte validation, authenticated Blob preview) & **Itemized Bill Split** (per-item assignees + Service Charge % + VAT %) (`RQ_12`)
  * **Search, Multi-Filter (Month / Category / Currency) & CSV Export** (UTF-8 BOM + formula-injection neutralization) (`RQ_13`)
* **Group & Notifications (Phase 3)**
  * **Simplify Debts** (greedy min-cash-flow transfers for >2-member groups with 1-click Settle) (`RQ_14`)
  * **Web Push Notifications (PWA)** via `web-push` & VAPID (`RQ_15`)

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure `.env.local` (from `.env.example`):
   * Required: `DATABASE_URL`, `AUTH_SECRET`, `AUTH_URL`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`
   * Optional (Recurring Cron): `CRON_SECRET` (`openssl rand -hex 32`)
   * Optional (Web Push): `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`npx web-push generate-vapid-keys`)
3. Push schema & seed categories:
   ```bash
   npm run db:push
   npm run db:seed
   ```
4. Run dev server:
   ```bash
   npm run dev
   ```

## Deploy to Vercel + Neon (\$0/month Free Tier)

1. Import this GitHub repository into [Vercel](https://vercel.com).
2. Add the environment variables from `.env.example` in Vercel Project Settings.
3. Add `https://<your-vercel-domain>/api/auth/callback/google` in Google Cloud Console OAuth Redirect URIs.
4. `vercel.json` configures a daily Cron job calling `/api/cron/recurring` at `01:00 UTC`.
5. Run `npm run db:push && npm run db:seed` against your Neon `DATABASE_URL` after schema updates.

## Verification Commands

```bash
npm run test       # Vitest unit tests
npm run typecheck  # TypeScript strict check
npm run lint       # ESLint check
npm run build      # Production Next.js build
```
