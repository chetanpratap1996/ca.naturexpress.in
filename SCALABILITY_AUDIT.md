# SCALABILITY AUDIT — Brains & Taxes SaaS

**Target Workloads:**
- **Scenario A:** 100 CA firms × 20 staff × 500 clients = 50,000 clients
- **Scenario B:** 500 CA firms × 10–30 staff × 1,000+ clients = 500,000+ clients
- **Scenario C:** Concurrent dashboard loads, document uploads, client searches, and compliance sweeps.

---

## 1. Current Bottlenecks Observed

1. **Monolithic Bootstrap (`GET /api/data`, `src/app/api/data/route.ts`):**
   - Executes 15 parallel queries per page load (up to 1,500 groups, 1,500 entities, 2,500 tasks, 1,000 invoices, 1,000 DSCs, 500 docs, plus 6 `firm_workspace_records` scans).
   - At 1,000+ clients per firm, payload size and serialization latency degrade Time-to-Interactive.
2. **Unbounded `SELECT *` Queries:**
   - `src/app/api/clients/route.ts` (L132-133), `src/app/api/tasks/route.ts` (L62), `src/app/api/documents/route.ts` (L64), `src/app/api/dsc/route.ts` (L46), and `src/app/api/pay-to-release/route.ts` (L44, L47) load entire firm tables without `LIMIT` or pagination.
3. **Ephemeral & JSONB Blob Storage:**
   - `src/app/api/documents/route.ts` (L143-152) stores up to 6.5 MB base64 strings inside `firm_workspace_records` JSONB, inflating Postgres table/WAL size and memory usage.
   - `.data/*.json` files (`growth_leads.json`, `consultations.json`, `tally_sync_log.json`, `tax_bridge_store.json`) do not scale across serverless instances.
4. **Daily Cron Sequential Loop (`src/app/api/cron/practice-sweep/route.ts`):**
   - Iterates `for (const fId of targetFirmIds)` sequentially. At 500 firms, a single Vercel serverless function invocation will hit execution timeout limits (`60s`–`300s`) unless batched/queued.
5. **Connection Pooling (`src/lib/server/postgres.ts`):**
   - `Pool({ max: 10 })` per serverless instance requires Supabase Transaction Pooler (PgBouncer port `6543`) in `DATABASE_URL` when scaling to 500 firms to avoid exhausting Postgres `max_connections`.

---

## 2. Measurable Performance Targets & Recommendations

| Metric | Target (1,000+ Clients/Firm) | Action Required |
|---|---|---|
| `GET /api/clients/search` | < 150 ms p95 | Already paginated (`limit <= 50`); add GIN trigram index on `entity_name`, `pan`, `gstin`. |
| `GET /api/clients`, `/api/tasks`, `/api/documents`, `/api/dsc` | < 300 ms p95 | Add `page` & `limit` query params (default/max cap) + explicit column projections. |
| `GET /api/data` | < 500 ms p95 | Cap initial payload and rely on paginated domain endpoints for large tables. |
| Document Upload/Download | < 1.5 s (10 MB PDF) | Stream to/from Supabase Storage `client-documents` bucket via signed URLs instead of Postgres JSONB base64. |
| Cron Sweep (500 Firms) | < 30 s per batch | Add cursor/batch pagination (`?offset=&limit=25`) or fan-out queue for multi-firm sweeps. |

---

## 3. Load Testing Recommendations
- Simulate 50 concurrent firm logins + `/api/clients/search` + `/api/tasks` + `/api/invoices` using k6 or Artillery against a staging Supabase project seeded with 50 firms × 1,000 clients.
- Verify Supabase PgBouncer (`?pgbouncer=true` / port `6543`) connection reuse under burst traffic.
