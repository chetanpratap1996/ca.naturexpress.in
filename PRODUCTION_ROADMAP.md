# PRODUCTION ROADMAP — Brains & Taxes SaaS

Ordered strictly by **dependency and risk** so each phase builds on verified security and data integrity.

---

## Phase 1: Baseline & Tooling (Immediate)
- [x] Complete full codebase discovery (`PRODUCTION_READINESS_AUDIT.md`).
- [ ] Configure non-interactive ESLint (`eslint.config.mjs`) so `npm run lint` runs cleanly in CI.

## Phase 2: Tenant Isolation & Auth Hardening (Priority 1 — Critical)
1. **Fail-Closed Firm Resolution (`src/lib/server/pgHelpers.ts`):** Remove fallback to `DEFAULT_FIRM_BRANDING.frn` and `ORDER BY created_at ASC LIMIT 1` in `resolveFirmUuid()`. Reject missing/invalid `firmId`.
2. **Live Session Revocation & DB Verification (`src/lib/auth/serverAuth.ts`):** Verify `is_active = true`, `role`, and `firm_id` in PostgreSQL for staff HMAC sessions (and `client_entities` existence for client sessions) so deactivated users are blocked immediately.
3. **Server-Side `allowedTools` Enforcement (`src/lib/auth/serverAuth.ts`, `src/middleware.ts`, module routes):** Enforce per-tool permissions for `ARTICLE` / `TEAM` staff on `/api/gst/*`, `/api/tax-audit/*`, `/api/notices/*`, `/api/billing/*`, `/api/clients/*`.
4. **Lock Down Public Endpoints (`src/middleware.ts`, `src/app/api/entity/*`):** Remove `/api/entity/*` from `isPublicApi` or require auth/rate-limiting before invoking paid `gstinapi.in` lookups.
5. **Fix Tally Ingest (`src/app/api/tally/ingest/route.ts`):** Replace non-existent `public.clients` with `public.client_entities`, scope sync logs by `firm_id` in Postgres (`TALLY_SYNC_LOG` workspace record), and prevent arbitrary `body.firmId` spoofing.
6. **PostgreSQL-Backed Login Rate Limiting (`src/lib/auth/enterpriseAuth.ts`):** Persist login attempt counters in PostgreSQL (`auth_rate_limits` or `firm_workspace_records`) with in-memory fast-path fallback so brute-force protection works across serverless instances.

## Phase 3: Secrets & Durable Storage (Priority 2 — Critical/High)
1. **Encrypt Portal Credentials (`src/app/api/credentials/route.ts` + `src/lib/security/vaultCrypto.ts`):** Encrypt `password` and `tokenPin` with AES-256-GCM before storing in `firm_workspace_records`; mask secrets on `GET` unless explicitly revealed with audit log.
2. **Eliminate Ephemeral `.data/` Dependencies (`src/app/api/growth/consultation/route.ts`, `src/app/api/tax-audit/workspace/route.ts`):** Persist consultations and tax workspace records in PostgreSQL scoped by `firm_id` instead of local `.data/*.json` files.
3. **Supabase Storage Integration Boundary (`src/app/api/documents/route.ts`, `src/app/api/documents/download/route.ts`):** Upload/download document binaries via Supabase Storage `client-documents` private bucket when `SUPABASE_SERVICE_ROLE_KEY` is configured, avoiding `.data/uploads` and large JSONB blobs in production.

## Phase 4: Database RLS, Migrations & Scale (Priority 3 — High)
1. **RLS on All Billing & Tax Workspace Tables:** Add `ENABLE ROW LEVEL SECURITY` and tenant-scoped policies to `20261127_billing_autopilot_ledger.sql` and `20261128_tax_workspaces_scale_foundation.sql`.
2. **Paginate Unbounded Queries:** Add `LIMIT`/`OFFSET` (or `page`/`limit` params with safe max caps) to `/api/clients`, `/api/tasks`, `/api/documents`, `/api/dsc`, `/api/pay-to-release`, and `/api/data`.
3. **Remove Hardcoded Supabase URL Fallback (`src/lib/supabase/client.ts`):** Require `NEXT_PUBLIC_SUPABASE_URL` from environment.

## Phase 5: Verification & Release Gate
1. Add automated verification script (`scripts/verify-enterprise-hardening.ts`) testing:
   - Fail-closed `resolveFirmUuid`
   - AES-256-GCM credential encryption/decryption & masking
   - `allowedTools` RBAC enforcement
   - Multi-tenant isolation checks
2. Run `npx tsc --noEmit`, `npm run lint`, `npm run build`, and verification tests.
3. Update `PRODUCTION_READINESS_AUDIT.md` and `PRODUCTION_DEPLOYMENT_CHECKLIST.md` with final verified results.
