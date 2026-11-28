# PRODUCTION READINESS AUDIT — Brains & Taxes SaaS (`G:\CA-firm`)

**Audit Date:** 2026-11-29  
**Target Scale:** 100–500 CA Firms, 10–30 Staff/Firm, 1,000+ Clients/Firm  
**Baseline:** Next.js `15.1.12`, React `19.0.2`, TypeScript `5.7.3` (`npx tsc --noEmit` passes).

---

## 1. Executive Verdict

The platform has strong domain coverage across Indian CA workflows (GST, Tax Audit 3CD/44AB, ITR, TDS, MCA, Billing/WIP, Pay-to-Release, DSC Vault, and Client Portal) and a solid initial security foundation (`src/middleware.ts`, HMAC-SHA256 `bt_session_token` cookies, PBKDF2 password/PIN hashing in `src/lib/auth/enterpriseAuth.ts`, and `supabase/migrations/20261028_auth_scope_and_workspace_storage.sql`).

However, **it is not yet safe for multi-firm commercial onboarding** due to 6 Critical blockers and 4 High-priority gaps identified below.

---

## 2. Critical Findings (Blockers)

| ID | Module / File | Finding | Business Impact | Recommended Fix |
|---|---|---|---|---|
| **C1** | `src/app/api/credentials/route.ts` | Client portal credentials (`username`, `password`, `tokenPin`) stored in plaintext JSONB (`PORTAL_CREDENTIAL` in `firm_workspace_records`) and returned raw on `GET`. | Any DB exposure or staff compromise leaks live GSTN/ITD/MCA/TRACES logins for all clients. | Encrypt `password` & `tokenPin` with AES-256-GCM at rest; mask on `GET` and audit-log explicit reveals. |
| **C2** | `src/lib/auth/serverAuth.ts` | `authenticateServerRequest` validates HMAC cookie statelessly without checking `public.users.is_active` or current `role`. | Deactivated employees or demoted staff retain API access for 24h (staff) / 7d (client). | Re-verify `is_active`, `role`, and `firm_id` in PostgreSQL (with short-TTL cache or session check). |
| **C3** | `src/lib/server/pgHelpers.ts`, `src/app/api/tally/ingest/route.ts` | `resolveFirmUuid()` falls back to `DEFAULT_FIRM_BRANDING.frn` or `ORDER BY created_at ASC LIMIT 1` (Firm #1). `tally/ingest` uses a global webhook secret that accepts arbitrary `body.firmId` or defaults to Firm #1, and `GET` reads a shared `.data/tally_sync_log.json`. | Cross-tenant data leakage or mutation into Firm #1. | Fail closed in `resolveFirmUuid()` when `auth.firmId` is missing/invalid; scope Tally sync logs and secrets per `firm_id` in Postgres. |
| **C4** | `src/app/api/tally/ingest/route.ts` (L58) | Queries `public.clients`, which does not exist in `supabase/schema.sql` or `production_master_setup.sql` (table is `public.client_entities`). | Tally client auto-matching fails in PostgreSQL. | Query `public.client_entities` + `GST_CLIENT_PROFILE` scoped by `firm_id`. |
| **C5** | `src/middleware.ts` (L26), `src/app/api/entity/auto-detect/route.ts`, `src/app/api/entity/gst-timeline/route.ts` | `/api/entity/*` is in `isPublicApi` and invokes paid `lookupGstin()` / `lookupGstReturns()` (`gstinapi.in`) without auth or rate limits. | Unauthenticated callers can drain paid GSTIN API credits. | Require staff auth (or strict rate-limited public mode for offline-only checksums) on `/api/entity/*`. |
| **C6** | `src/app/api/documents/route.ts`, `src/app/api/documents/download/route.ts`, `src/app/api/growth/consultation/route.ts`, `src/lib/intelligence/store/leadStore.ts`, `src/app/api/tax-audit/workspace/route.ts` | Local `.data/` disk storage (`UPLOADS_DIR`, `consultations.json`, `growth_leads.json`, `tax_bridge_store.json`) and up to 6.5 MB base64 `DOCUMENT_BLOB` in Postgres JSONB. | Ephemeral files vanish on Vercel redeploys; `.data/` is not tenant-isolated; Postgres bloats. | Persist consultations/leads in Postgres by `firm_id`; use Supabase Storage `client-documents` bucket when configured. |

---

## 3. High-Priority Findings

1. **H1 — `allowedTools` Not Enforced Server-Side (`src/middleware.ts`, `src/lib/auth/session.ts`):** Tool permissions (`tasks`, `gst`, `tax-audit`, `notices-udin`, `billing-wip`, `client-master`) are only checked in UI; restricted staff can call module APIs directly.
2. **H2 — Unbounded Queries & Heavy `/api/data` Bootstrap:** `/api/data` loads up to 1,500 clients, 2,500 tasks, 1,000 invoices, 1,000 DSCs, 500 docs, and 6 `listWorkspaceRecords` calls in one request; `/api/clients`, `/api/tasks`, `/api/documents`, `/api/dsc`, `/api/pay-to-release` run unbounded `SELECT *` queries.
3. **H3 — In-Memory Login Rate Limiter & Missing RLS on New Tables:** `rateLimitMap` in `enterpriseAuth.ts` is process-local (resets on cold starts); tables in `20261127_billing_autopilot_ledger.sql` and `20261128_tax_workspaces_scale_foundation.sql` lack RLS; `billingSchema.ts` runs DDL at runtime.
4. **H4 — Hardcoded Firm Defaults & TLS Verification Disabled:** `src/lib/server/postgres.ts` sets `ssl: { rejectUnauthorized: false }`; `src/lib/config/branding.ts` and `src/lib/supabase/client.ts` contain hardcoded firm bank/UPI/phone defaults and fallback Supabase URL.

---

## 4. Medium-Priority Findings

1. **M1 — `npm run lint` Fails Interactively:** No ESLint configuration file exists in `G:\CA-firm`.
2. **M2 — `production_master_setup.sql` Policy Drift:** Base setup script defines `USING (true)` RLS policies, relying on `20261028_auth_scope_and_workspace_storage.sql` to replace them.
3. **M3 — No Unified CI Test Runner:** `scripts/*.js|ts` exist as standalone scripts without a unified `npm test` suite for multi-tenant isolation, RBAC, and API workflows.
