# Hisab — Private Expense Manager

A production-ready, Splitwise-inspired private expense-sharing Progressive Web App (PWA) built for close friend groups (5–10 friends) in **INR (`₹`)** and **Asia/Kolkata (`IST`)** timezone.

---

## Core Architecture & Stack

- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, shadcn/ui (Radix primitives), Lucide icons
- **Backend & Database**: Supabase (PostgreSQL, Auth, Realtime, Private Storage `receipts`, Deno Edge Functions)
- **Financial Precision**: Exact integer-paise (`BIGINT`) arithmetic (`₹1.00 = 100 paise`) with zero JavaScript floating-point arithmetic for monetary values
- **PWA & Offline**: `vite-plugin-pwa` (Workbox app-shell caching) + IndexedDB offline queue with idempotent `client_request_id` UUID replay
- **Exports**: UTF-8 CSV (Excel-safe BOM) and multi-sheet `.xlsx` Excel workbooks
- **Deployment**: Vercel (Frontend) + Supabase (Backend/DB)

---

## Features Implemented

### 1. Authentication & Private Invitation-Only Registration
- Public signups are disabled (`enable_signup = false` in `supabase/config.toml` and Supabase Auth).
- One-time administrator bootstrap via `admin-bootstrap` Edge Function.
- Single-use, expiring, SHA-256 token-hashed invitation links via `create-invite` and `accept-invite` Edge Functions (`platform` invites for onboarding friends, `group` invites for joining specific groups).
- Email/password login, password reset (`/reset-password`), session persistence, and user profiles with optional UPI ID.
- Strict Row Level Security (RLS) across all tables and Storage buckets; `SUPABASE_SERVICE_ROLE_KEY` is never exposed in frontend code.

### 2. Group Management
- Categories: `Friends`, `Travel`, `Home`, `Events`, `Custom`
- Create, edit, archive/restore groups
- Role-aware member management (`creator`, `admin`, `member`); prevents removing members with unsettled non-zero balances
- Group balance summary, member list, expense history, and invite management

### 3. Expense Management & Splitting Engine
- **Equal split**: Deterministic remainder paise distribution
- **Exact split**: Exact INR shares validated to equal total expense
- **Percentage split**: Integer basis points (`100.00% = 10000 bps`) + Largest Remainder Method
- **Custom share split**: Integer share weights (`1x, 2x, ...`) + Largest Remainder Method
- Supports different payer vs participants, receipt uploads to private Supabase Storage, expense comments/notes, soft deletion (`deleted_at`), optimistic concurrency control (`version`), and immutable `activity_logs` history.

### 4. Balance Engine, Debt Simplification & Settlements
- Transactional PostgreSQL RPCs (`create_expense_tx`, `update_expense_tx`, `delete_expense_tx`, `record_settlement_tx`, `cancel_settlement_tx`)
- Zero-sum conservation across every group
- Greedy min-cash-flow debt simplification preserving every member's exact net balance without altering historical expenses
- Partial & full settlements (`UPI`, `Cash`, `Bank transfer`, `Other`), optional UPI reference (explicitly treated as user-entered reference only), and soft settlement cancellation with balance reversal and audit trail.

### 5. Dashboard, Realtime, Notifications & Reports
- 1-click **Add Expense** from Desktop Sidebar, Dashboard header, or Mobile bottom FAB
- Light & Dark themes
- Supabase Realtime live sync across devices
- Unread notifications + immutable group activity feed
- Date-range & group-filtered monthly, category, group-wise, individual, and settlement reports with CSV and Excel (`.xlsx`) exports.

---

## Project Structure

```text
├── public/                     # Favicon & PWA SVG icons
├── src/
│   ├── app/                    # Theme provider
│   ├── components/             # UI primitives, layout shell, expense/group/settlement modals
│   ├── features/               # AuthContext & AppDataContext (Realtime + offline sync)
│   ├── lib/
│   │   ├── finance/            # Integer-paise money, splits, balances, simplification
│   │   ├── offline/            # IndexedDB queue & idempotent sync
│   │   ├── analytics/          # Monthly, category, group, member aggregations
│   │   ├── export/             # CSV and Excel (.xlsx) exporters
│   │   ├── supabase.ts
│   │   └── timezone.ts         # Asia/Kolkata helpers
│   ├── pages/                  # Dashboard, Groups, GroupDetail, Activity, Reports, Profile, Auth
│   └── types/                  # TypeScript domain models
├── supabase/
│   ├── config.toml
│   ├── migrations/             # 0001_core_schema.sql .. 0004_realtime_and_storage.sql
│   ├── functions/              # admin-bootstrap, create-invite, accept-invite
│   └── seed.sql
├── tests/                      # Vitest unit & security/invariant tests
├── legacy-streamlit/           # Archived earlier Python/Streamlit prototype
├── .env.example
└── vercel.json
```

---

## Local Development Setup

### 1. Environment Variables
Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Fill in:
```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
VITE_APP_URL=http://localhost:5173
VITE_APP_TIMEZONE=Asia/Kolkata
```

### 2. Install & Run Frontend
```bash
npm install
npm run dev
```

### 3. Run Tests & Production Build
```bash
npm test
npm run build
```

---

## Supabase Backend Setup & Deployment

1. **Create a Supabase project** at https://supabase.com and disable **Allow new users to sign up** in **Authentication → Providers → Email**.
2. **Apply database migrations** (via Supabase CLI or SQL Editor in order `0001` through `0004`):
   ```bash
   supabase link --project-ref <your-project-ref>
   supabase db push
   ```
3. **Set Edge Function secrets** (never put these in `.env` or Vercel!):
   ```bash
   supabase secrets set SUPABASE_URL="https://<ref>.supabase.co" \
     SUPABASE_ANON_KEY="<anon-key>" \
     SUPABASE_SERVICE_ROLE_KEY="<service-role-key>" \
     BOOTSTRAP_ADMIN_SECRET="<long-random-secret>" \
     APP_URL="https://your-app.vercel.app"
   ```
4. **Deploy Edge Functions**:
   ```bash
   supabase functions deploy admin-bootstrap --no-verify-jwt
   supabase functions deploy create-invite
   supabase functions deploy accept-invite --no-verify-jwt
   ```
5. **Bootstrap the initial administrator** (one-time curl):
   ```bash
   curl -X POST "https://<ref>.supabase.co/functions/v1/admin-bootstrap" \
     -H "Content-Type: application/json" \
     -H "x-bootstrap-secret: <long-random-secret>" \
     -d '{"email":"you@example.com","password":"StrongPassword123","full_name":"Your Name","upi_id":"you@upi"}'
   ```
6. **Invite your 5–10 friends**:
   Sign in as the admin, go to **Profile → Admin: Invite Friends to Platform**, or create a group and click **Invite** to generate single-use expiring links.

---

## Vercel Deployment

1. Import this repository in Vercel (`Framework Preset: Vite`).
2. Add environment variables in Vercel Project Settings:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_APP_URL` (your `https://...vercel.app` URL)
   - `VITE_APP_TIMEZONE=Asia/Kolkata`
3. Deploy! `vercel.json` handles SPA client routing rewrites and security headers.
4. Add your Vercel URL to Supabase **Authentication → URL Configuration → Redirect URLs** (`https://your-app.vercel.app/**`).
