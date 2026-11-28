# PRODUCTION DEPLOYMENT CHECKLIST — Brains & Taxes SaaS

## 1. Required Environment Variables (Vercel Production)
- [ ] `AUTH_SECRET` (or `NEXTAUTH_SECRET`): Cryptographically random >= 32 chars (must NOT contain `generate-secure`).
- [ ] `CREDENTIALS_ENCRYPTION_KEY`: 32-byte hex or base64 key for AES-256-GCM encryption of client portal credentials.
- [ ] `DATABASE_URL`: Supabase Transaction Pooler URL (port `6543`, `?sslmode=require`) for serverless scalability.
- [ ] `DIRECT_URL`: Supabase Direct connection URL (port `5432`) for running migrations.
- [ ] `NEXT_PUBLIC_SUPABASE_URL` & `NEXT_PUBLIC_SUPABASE_ANON_KEY`: Production Supabase project URL & anon key.
- [ ] `SUPABASE_SERVICE_ROLE_KEY`: Server-only service role key (for Supabase Storage `client-documents` bucket operations).
- [ ] `CRON_SECRET`: Strong bearer secret for `/api/cron/practice-sweep` and `/api/growth/cron`.
- [ ] `TALLY_BRIDGE_WEBHOOK_SECRET`: Strong secret for Windows Tally Connector (or per-firm connector keys).
- [ ] `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` (if Meta WhatsApp Cloud API is enabled).
- [ ] `GSTIN_API_KEY` (optional, for live GSTIN lookup; offline Mod-36 checksum works without it).

## 2. Supabase Database & Storage Setup
- [ ] Run `supabase/production_master_setup.sql` (on fresh DB) followed by all `supabase/migrations/*.sql` in chronological order:
  1. `20261028_auth_scope_and_workspace_storage.sql`
  2. `20261118_enterprise_dual_track_knowledge_engine.sql`
  3. `20261127_billing_autopilot_ledger.sql`
  4. `20261127_billing_wip_scale_foundation.sql`
  5. `20261128_tax_workspaces_scale_foundation.sql`
- [ ] Confirm `RLS` is enabled on every tenant table (`client_entities`, `compliance_tasks`, `documents`, `invoices`, `dsc_vault`, `audit_logs`, `firm_workspace_records`, `wip_jobs`, `payment_allocations`, `retainer_schedules`, `client_rate_cards`, `dunning_logs`, `invoice_series`, `tax_workspaces`).
- [ ] Confirm `client-documents` Storage bucket is `public = false` with `file_size_limit = 10485760`.
- [ ] Enable Supabase Point-in-Time Recovery (PITR) & daily automated backups.

## 3. Application & Security Gates
- [ ] `npx tsc --noEmit` passes with 0 errors.
- [ ] `npm run lint` passes with 0 errors.
- [ ] `npm run build` succeeds.
- [ ] `GET /api/health` returns `200 OK` with `database: "connected"` and `authSecretConfigured: true`.
- [ ] No `.data/` local filesystem reliance for production documents, consultations, or tax workspaces.
- [ ] Verified Firm A cannot read/write Firm B data via API or direct Supabase access.
