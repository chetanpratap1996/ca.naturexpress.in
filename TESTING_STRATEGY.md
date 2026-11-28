# TESTING STRATEGY — Brains & Taxes SaaS

## 1. Current State
- `npx tsc --noEmit`: Passes (`0` errors).
- `npm run lint`: Broken (no ESLint config).
- `scripts/*.js|ts`: Contains ~25 ad-hoc domain scripts (`test-gst-suite.js`, `tax-audit-suite.test.ts`, `test-phase1-billing.js`, `verify-production-readiness.js`, etc.), but no unified automated test suite for multi-tenant isolation, RLS, or API RBAC.

---

## 2. Target Test Pyramid

### A. Static & Build Gates (Run on every PR)
1. `npx tsc --noEmit` — Strict TypeScript check.
2. `npm run lint` — ESLint (`next/core-web-vitals`, non-interactive).
3. `npm run build` — Full Next.js production bundle verification.

### B. Security & Tenant Isolation Tests (Automated)
1. **Fail-Closed Firm Resolution:** Verify `resolveFirmUuid()` throws when `firmId` is missing/invalid rather than returning Firm #1.
2. **Credential Vault Encryption:** Verify AES-256-GCM round-trip encryption/decryption and masked `GET` payloads.
3. **RBAC & `allowedTools` Enforcement:**
   - `CLIENT` blocked from `/api/clients`, `/api/staff`, `/api/credentials`, `/api/dsc`.
   - `ARTICLE`/`TEAM` without `"billing-wip"` blocked from `/api/billing/*`.
   - Deactivated user (`is_active = false`) rejected immediately even with a valid unexpired HMAC cookie.
4. **Cross-Tenant IDOR:** Firm A staff requesting Firm B `entityId`, `invoiceId`, `documentId`, or `taskId` receives `403`/`404`.

### C. Database & RLS Verification (Staging Supabase)
1. Apply all migrations in `supabase/migrations/` in order on a clean database.
2. Execute queries as authenticated JWTs from Firm A vs Firm B and Client Entity 1 vs Client Entity 2 to verify RLS blocks cross-tenant reads/writes on:
   - `firms`, `users`, `client_groups`, `client_entities`, `compliance_tasks`, `documents`, `invoices`, `dsc_vault`, `audit_logs`, `firm_workspace_records`, `wip_jobs`, `payment_allocations`, `retainer_schedules`, `client_rate_cards`, `dunning_logs`, `invoice_series`, `tax_workspaces`.

### D. Critical E2E Workflows
1. Partner onboarding -> Staff creation -> Tool permission toggle -> Staff login.
2. Client creation (GSTIN/PAN/CIN) -> Statutory task generation -> Document upload -> Partner approval -> Invoice -> Client UTR -> Partner reconciliation -> Pay-to-Release unlock.
3. Scale test: 1,000+ client entities pagination (`/api/clients/search`, `/api/clients`, `/api/invoices`).
