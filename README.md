# ExpenseManager — Private Expense Manager

A production-ready, Splitwise-inspired private expense-sharing **Progressive Web App (PWA)** built for close friend groups (5–10 friends) in **INR (`₹`)** and **Asia/Kolkata (`IST`)** timezone.

---

## Table of Contents

- [How to Use (End-User Guide)](#how-to-use-end-user-guide)
- [Core Architecture & Tech Stack](#core-architecture--tech-stack)
- [Key Features & Financial Guarantees](#key-features--financial-guarantees)
- [Project Structure](#project-structure)
- [Local Development Setup](#local-development-setup)
- [Supabase Backend Setup (From Scratch)](#supabase-backend-setup-from-scratch)
- [Vercel Deployment](#vercel-deployment)
- [Testing](#testing)

---

## How to Use (End-User Guide)

> **Private Access Only:** Public signups are intentionally disabled. You must receive a single-use invitation link from the group administrator or a group admin to register.

### 1. Accepting an Invitation & Signing In
1. Open the invite link sent by your friend (`https://<your-app-domain>/invite/<token>`).
2. If you are new, enter your **Full Name**, **Email**, **Password** (8+ characters), and optional **UPI ID** (so friends know where to send repayments), then click **Create Account & Join**.
3. If you already have an account, switch to **Existing Account**, sign in, and join the group in one click.
4. Each invite link is **single-use** and expires automatically.

### 2. Installing as a Mobile / Desktop App (PWA)
- **Android (Chrome / Edge):** Tap the **Install App (PWA)** button in the top bar or browser menu → *Install app*.
- **iPhone / iPad (Safari):** Tap **Share** → **Add to Home Screen**.
- **Desktop (Chrome / Edge):** Click the install icon in the address bar.

### 3. Creating Groups & Inviting Friends
1. Go to **Groups → New Group** and pick a name, category (`Friends`, `Travel`, `Home`, `Events`, `Custom`), icon, and optional description.
2. Open any group and click **Invite** to generate a single-use, expiring link (24 hours, 3 days, or 7 days), optionally locked to a friend's email.
3. Group creators/admins can edit group details, archive settled groups, or remove members (once their net balance in the group is `₹0.00`).

### 4. Adding & Splitting Expenses
Click **+ Add Expense** from the Dashboard, Sidebar, Group page, or mobile `+` button:
- Choose the **Group**, **Category**, **Title**, **Amount (`₹`)**, **Date & Time (IST)**, and **Who Paid**.
- Select one of four splitting methods:
  - **Equal:** Splits evenly among selected participants (deterministic remainder paise distribution).
  - **Exact:** Enter exact INR amounts per person (must sum to total).
  - **Percentage (`%`):** Enter percentages summing to `100.00%`.
  - **Custom Shares:** Assign relative share weights (e.g., `2x`, `1x`, `1x`).
- Optionally attach a **Receipt** (stored in a private group-scoped bucket) or add **Comments / Notes** inside any expense detail view.
- Click any expense to view its split breakdown, receipt, comments, audit history, **Edit**, or **Delete** (soft delete preserves history and recalculates balances automatically).

### 5. Checking Balances, Simplified Debts & Settling Up
1. Open a group and select the **Balances & Debts** tab.
2. View each member's net balance (`+` means owed money; `-` means owes money) and the **Suggested Debt Simplification** plan (minimum repayments preserving everyone's exact net balance).
3. Click **Settle** next to a suggested transfer (or **Settle Up** in the group header) to record a full or partial repayment via **UPI**, **Cash**, **Bank transfer**, or **Other**.
   - *Note:* Entering a UPI transaction reference records your reference note for the group's log; it does not automatically verify bank transfers.
4. Mistakes can be reversed via **Cancel** in the **Settlements** tab—this records a cancellation reason and restores balances without deleting audit history.

### 6. Offline Usage
- If your phone goes offline (e.g., while traveling), the app shell still loads and new expenses or settlements are queued safely in IndexedDB with a unique `client_request_id`.
- When you reconnect, queued items sync automatically—and server-side idempotency prevents duplicate expenses even on retries.

### 7. Reports & Exports
- Open **Reports** to filter by **Group** and **Date Range (IST)**.
- Review Monthly, Category, Group-wise, Individual, and Settlement summaries, then export as **CSV** or multi-sheet **Excel (`.xlsx`)**.

---

## Core Architecture & Tech Stack

- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, shadcn/ui (Radix UI), Lucide icons
- **Backend & Database**: Supabase (PostgreSQL, Auth, Realtime, Private Storage `receipts`, Deno Edge Functions)
- **Financial Precision**: Exact integer-paise (`BIGINT`) arithmetic (`₹1.00 = 100 paise`) with zero JavaScript floating-point math on money
- **PWA & Offline**: `vite-plugin-pwa` (Workbox) + IndexedDB queue (`idb`) with idempotent `client_request_id` UUID replay
- **Exports**: UTF-8 CSV (Excel-safe BOM) and multi-sheet `.xlsx` workbooks (`xlsx`)
- **Deployment**: Vercel (Frontend) + Supabase (Backend/DB)

---

## Key Features & Financial Guarantees

- **Strict Row Level Security (RLS)**: Enabled across all 10 tables (`profiles`, `groups`, `group_members`, `invitations`, `expenses`, `expense_splits`, `expense_comments`, `settlements`, `activity_logs`, `notifications`) and the private `receipts` storage bucket.
- **Transactional Integrity**: Direct client inserts/updates/deletes on financial & membership tables are revoked; mutations run through PostgreSQL `SECURITY DEFINER` RPCs (`create_expense_tx`, `update_expense_tx`, `delete_expense_tx`, `record_settlement_tx`, `cancel_settlement_tx`, `create_group_tx`, `archive_group_tx`, `remove_group_member_tx`) with `FOR UPDATE` row locking and optimistic concurrency (`version`).
- **Zero-Sum Invariant**: Across every group, $\sum \text{net\_balance} = 0$ holds at all times.
- **Auditability**: Soft deletes (`deleted_at`), settlement reversals (`status = 'cancelled'`), and immutable `activity_logs` preserve full financial history.
- **Zero Frontend Secrets**: `SUPABASE_SERVICE_ROLE_KEY` lives exclusively in Supabase Edge Function secrets.

---

## Project Structure

```text
├── public/                     # Favicon & PWA SVG icons
├── src/
│   ├── app/                    # ThemeProvider (light/dark/system)
│   ├── components/             # UI primitives, AppShell, Expense/Group/Settlement modals
│   ├── features/               # AuthContext & AppDataContext (Realtime + offline sync)
│   ├── lib/
│   │   ├── finance/            # Integer-paise money, splits, balances, simplification
│   │   ├── offline/            # IndexedDB queue & idempotent sync
│   │   ├── analytics/          # Monthly, category, group, member aggregations
│   │   ├── export/             # CSV and Excel (.xlsx) exporters
│   │   ├── supabase.ts         # Browser Supabase client (anon/publishable key only)
│   │   └── timezone.ts         # Asia/Kolkata (IST) formatting helpers
│   ├── pages/                  # Dashboard, Groups, GroupDetail, Activity, Reports, Profile, Auth
│   └── types/                  # TypeScript domain models
├── supabase/
│   ├── config.toml             # Supabase project & Edge Function config (signup disabled)
│   ├── combined_setup.sql      # Combined SQL setup for SQL Editor
│   ├── migrations/             # 0001_core_schema.sql .. 0005_grants_fix.sql
│   ├── functions/              # admin-bootstrap, create-invite, accept-invite
│   └── seed.sql
├── tests/                      # Vitest unit & security/invariant tests
├── legacy-streamlit/           # Archived earlier Python/Streamlit prototype
├── .env.example
└── vercel.json                 # Vercel SPA rewrites & security headers
```

---

## Local Development Setup

### Prerequisites
- Node.js 20+ and npm
- A Supabase project ([https://supabase.com](https://supabase.com))

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` (already git-ignored):
```bash
cp .env.example .env
```

Update `.env` with your Supabase project credentials:
```env
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-anon-or-publishable-key>
VITE_APP_URL=http://localhost:5173
VITE_APP_TIMEZONE=Asia/Kolkata
```

### 3. Run Locally
```bash
npm run dev
```

---

## Supabase Backend Setup (From Scratch)

1. **Disable Public Signups:**
   In **Supabase Dashboard → Authentication → Providers → Email**, turn **OFF** *Allow new users to sign up*.
2. **Apply Database Migrations & Grants:**
   - Either run [`supabase/combined_setup.sql`](supabase/combined_setup.sql) in **Supabase Dashboard → SQL Editor** (if upgrading an older run, also run [`supabase/migrations/0005_grants_fix.sql`](supabase/migrations/0005_grants_fix.sql)),
   - Or via Supabase CLI:
     ```bash
     npx supabase login
     npx supabase link --project-ref <your-project-ref>
     npx supabase db push
     ```
3. **Set Edge Function Secrets:**
   *(Never place `SUPABASE_SERVICE_ROLE_KEY` or `BOOTSTRAP_ADMIN_SECRET` in `.env` or Vercel.)*
   ```bash
   npx supabase secrets set \
     BOOTSTRAP_ADMIN_SECRET="<long-random-secret>" \
     APP_URL="http://localhost:5173"
   ```
   *(If your Supabase runtime does not auto-inject `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY`, add them to secrets as well.)*
4. **Deploy Edge Functions:**
   ```bash
   npx supabase functions deploy admin-bootstrap --no-verify-jwt
   npx supabase functions deploy create-invite --no-verify-jwt
   npx supabase functions deploy accept-invite --no-verify-jwt
   ```
5. **Bootstrap the First Admin User (One-Time):**
   ```bash
   curl -X POST "https://<your-project-ref>.supabase.co/functions/v1/admin-bootstrap" \
     -H "Content-Type: application/json" \
     -H "x-bootstrap-secret: <long-random-secret>" \
     -d '{"email":"you@example.com","password":"StrongPassword123","full_name":"Your Name","upi_id":"you@upi"}'
   ```
6. **Invite Friends:**
   Sign in as the admin, then use **Profile → Admin: Invite Friends to Platform** or **Groups → Invite** to send single-use invite links.

---

## Vercel Deployment

1. Import the repository in [Vercel](https://vercel.com/new) (**Framework Preset:** `Vite`, **Build Command:** `npm run build`, **Output Directory:** `dist`).
2. Add these **Environment Variables** in Vercel:
   | Key | Value |
   | :--- | :--- |
   | `VITE_SUPABASE_URL` | `https://<your-project-ref>.supabase.co` |
   | `VITE_SUPABASE_ANON_KEY` | `<your-anon-or-publishable-key>` |
   | `VITE_APP_TIMEZONE` | `Asia/Kolkata` |
   | `VITE_APP_URL` | `https://<your-vercel-app>.vercel.app` |
3. Deploy (skip optional integrations if your Supabase project is already configured).
4. In **Supabase Dashboard → Authentication → URL Configuration**:
   - Set **Site URL** to `https://<your-vercel-app>.vercel.app`
   - Add `https://<your-vercel-app>.vercel.app/**` to **Redirect URLs**
5. Update the Edge Function `APP_URL` secret:
   ```bash
   npx supabase secrets set APP_URL="https://<your-vercel-app>.vercel.app"
   ```

---

## Testing

Run the automated financial integrity, split calculation, export, offline deduplication, and RLS/security structural tests:

```bash
npm test
npm run build
```
