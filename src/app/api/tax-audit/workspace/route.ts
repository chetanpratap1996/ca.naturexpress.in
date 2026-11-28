import { NextRequest, NextResponse } from "next/server";
import { authenticateServerRequest } from "@/lib/auth/serverAuth";
import { enforceToolAccess } from "@/lib/auth/toolGuard";
import { getPostgresPool } from "@/lib/server/postgres";
import { resolveFirmUuid } from "@/lib/server/pgHelpers";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let tableEnsured = false;

async function ensureTaxWorkspacesTable() {
  if (tableEnsured) return;
  const pool = getPostgresPool();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public.tax_workspaces (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      firm_id uuid NOT NULL,
      client_id text NOT NULL,
      assessment_year text NOT NULL,
      version_state text NOT NULL DEFAULT 'DRAFT',
      udin_number text,
      payload jsonb NOT NULL DEFAULT '{}'::jsonb,
      updated_by text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT uq_tax_workspaces_firm_client_ay UNIQUE (firm_id, client_id, assessment_year)
    );
  `);
  tableEnsured = true;
}

export async function GET(request: NextRequest) {
  try {
    const auth = await authenticateServerRequest(request);
    if (!auth.isAuthenticated) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    const { searchParams } = new URL(request.url);
    const clientId = searchParams.get("clientId") || "";
    const ay = searchParams.get("ay") || "";
    if (!clientId) {
      return NextResponse.json({ success: false, error: "clientId required" }, { status: 400 });
    }
    if (auth.role === "CLIENT") {
      if (!auth.clientEntityId || auth.clientEntityId !== clientId) {
        return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
      }
    } else {
      const toolError = await enforceToolAccess(auth, "tax-audit");
      if (toolError) return toolError;
    }

    await ensureTaxWorkspacesTable();
    const firmId = await resolveFirmUuid(auth);
    const pool = getPostgresPool();
    const { rows } = await pool.query(
      `SELECT payload FROM public.tax_workspaces WHERE firm_id = $1 AND client_id = $2 AND assessment_year = $3 LIMIT 1`,
      [firmId, clientId, ay]
    );
    return NextResponse.json({
      success: true,
      payload: rows[0]?.payload || null,
      storage: "postgres",
    });
  } catch {
    return NextResponse.json({ success: false, error: "Failed to read tax workspace" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await authenticateServerRequest(request);
    if (!auth.isAuthenticated || auth.role === "CLIENT") {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }
    const toolError = await enforceToolAccess(auth, "tax-audit");
    if (toolError) return toolError;
    const body = await request.json();
    const clientId = String(body?.clientId || "").trim();
    const ay = String(body?.assessmentYear || "").trim();
    if (!clientId) {
      return NextResponse.json({ success: false, error: "clientId required" }, { status: 400 });
    }

    const updatedBy = auth.user?.name || auth.user?.email || "Firm Staff";
    const nowIso = new Date().toISOString();

    await ensureTaxWorkspacesTable();
    const firmId = await resolveFirmUuid(auth);
    const pool = getPostgresPool();
    const existingRes = await pool.query(
      `SELECT payload FROM public.tax_workspaces WHERE firm_id = $1 AND client_id = $2 AND assessment_year = $3 LIMIT 1`,
      [firmId, clientId, ay]
    );
    const existingPayload = existingRes.rows[0]?.payload || {};
    const merged = {
      ...existingPayload,
      ...body,
      clientId,
      assessmentYear: ay,
      serverUpdatedAt: nowIso,
      serverUpdatedBy: updatedBy,
    };
    const versionState = String(merged.versionState || "DRAFT");
    const udinNumber = merged.udinNumber ? String(merged.udinNumber) : null;

    await pool.query(
      `INSERT INTO public.tax_workspaces (firm_id, client_id, assessment_year, version_state, udin_number, payload, updated_by, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, now())
       ON CONFLICT (firm_id, client_id, assessment_year)
       DO UPDATE SET
         version_state = EXCLUDED.version_state,
         udin_number = COALESCE(EXCLUDED.udin_number, public.tax_workspaces.udin_number),
         payload = EXCLUDED.payload,
         updated_by = EXCLUDED.updated_by,
         updated_at = now()`,
      [firmId, clientId, ay, versionState, udinNumber, JSON.stringify(merged), updatedBy]
    );

    return NextResponse.json({ success: true, payload: merged, storage: "postgres" });
  } catch (err: any) {
    console.error("[TAX_WORKSPACE_PG_PUT_ERR]", err?.message || err);
    return NextResponse.json({ success: false, error: "Failed to save tax workspace" }, { status: 500 });
  }
}
