# SECURITY AUDIT — Brains & Taxes SaaS

**Scope:** Authentication, Session Management, Multi-Tenant Isolation, RBAC, Secrets Management, File Storage, API Surface, and OWASP Top 10.

---

## 1. Controls Already Present
- **HttpOnly Signed Cookies (`src/app/api/auth/login/route.ts`, `src/lib/auth/serverAuth.ts`):** HMAC-SHA256 (`bt_v5_`) tokens with `httpOnly: true`, `sameSite: "lax"`, `secure` in production, and mandatory `AUTH_SECRET`/`NEXTAUTH_SECRET` (>=16 chars) in production.
- **PBKDF2 Secret Hashing (`src/lib/auth/enterpriseAuth.ts`):** Salted PBKDF2-SHA256 (10,000 iterations) with `crypto.timingSafeEqual` for staff passwords and client PINs.
- **Private-by-Default Middleware (`src/middleware.ts`):** Blocks unauthenticated `/api/*` except explicit public endpoints; enforces `PARTNER` on `/admin` and partner APIs, staff roles on firm routes, and strict allowlist for `CLIENT`.
- **Security Headers (`next.config.mjs`):** `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`, and `Content-Security-Policy`.
- **Webhook Signature Verification (`src/app/api/whatsapp/webhook/route.ts`):** HMAC-SHA256 `x-hub-signature-256` verification via `verifyWhatsAppWebhookSignature`.
- **No `dangerouslySetInnerHTML` / `eval()`:** Zero occurrences found in `src/` scan.

---

## 2. Vulnerabilities & Remediation Plan

| Severity | Issue | File / Line | Remediation |
|---|---|---|---|
| **CRITICAL** | Plaintext client portal passwords (`password`, `tokenPin`) in DB & API responses | `src/app/api/credentials/route.ts` (L46-47, L98, L148) | AES-256-GCM encryption at rest; masked `GET` response; audited reveal action. |
| **CRITICAL** | Stateless HMAC cookie ignores `users.is_active` and role changes | `src/lib/auth/serverAuth.ts` (L194-234) | Query `public.users` (`is_active`, `role`, `firm_id`) during `authenticateServerRequest`. |
| **CRITICAL** | Cross-tenant fallback to Firm #1 in `resolveFirmUuid()` & `tally/ingest` | `src/lib/server/pgHelpers.ts` (L10-25), `src/app/api/tally/ingest/route.ts` (L145-152) | Fail closed if `auth.firmId` is missing/invalid; remove Firm #1 fallback. |
| **CRITICAL** | Unauthenticated `/api/entity/*` drains paid `gstinapi.in` credits | `src/middleware.ts` (L26), `src/app/api/entity/auto-detect/route.ts` | Require staff authentication on `/api/entity/*`. |
| **HIGH** | `allowedTools` not enforced server-side for `ARTICLE`/`TEAM` | `src/middleware.ts`, `src/lib/auth/serverAuth.ts` | Enforce `allowedTools` per module in server auth / API routes. |
| **HIGH** | In-memory `rateLimitMap` ineffective across serverless instances | `src/lib/auth/enterpriseAuth.ts` (L53) | Back rate-limiter with PostgreSQL persistence. |
| **HIGH** | Missing RLS on `20261127_billing_autopilot_ledger.sql` & `20261128_tax_workspaces_scale_foundation.sql` | `supabase/migrations/` | Enable RLS and add `firm_id` tenant policies on all new tables. |
| **HIGH** | `ssl: { rejectUnauthorized: false }` in Postgres pool | `src/lib/server/postgres.ts` (L20) | Document/support `PG_SSL_CA` or strict TLS verification when CA is provided. |
| **MEDIUM** | Hardcoded Supabase URL fallback & firm bank details | `src/lib/supabase/client.ts` (L3), `src/lib/config/branding.ts` | Remove hardcoded Supabase URL fallback; load firm branding from `public.firms`. |
| **MEDIUM** | 3 npm vulnerabilities (2 high, 1 moderate) | `package.json` / `package-lock.json` | Run `npm audit fix` in connected environment before release. |
