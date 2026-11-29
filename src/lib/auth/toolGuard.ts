import { NextResponse } from "next/server";
import { ServerAuthContext } from "@/lib/auth/serverAuth";
import { getPostgresPool } from "@/lib/server/postgres";
import { resolveFirmUuid } from "@/lib/server/pgHelpers";

export type ModuleToolKey =
  | "tasks"
  | "gst"
  | "tax-audit"
  | "notices-udin"
  | "billing-wip"
  | "client-master";

const DEFAULT_STAFF_TOOLS: ModuleToolKey[] = ["tasks", "gst"];

/**
 * Enforces server-side tool-level RBAC for ARTICLE and TEAM users using
 * authoritative PostgreSQL STAFF_PROFILE records (never trusting client state).
 * PARTNER users have full access to all firm modules.
 */
export async function enforceToolAccess(
  auth: ServerAuthContext,
  requiredTool: ModuleToolKey
): Promise<NextResponse | null> {
  if (!auth.isAuthenticated || !auth.role || !auth.user) {
    return NextResponse.json(
      { success: false, error: "Authentication required.", code: "AUTH_REQUIRED" },
      { status: 401 }
    );
  }

  if (auth.role === "PARTNER") {
    return null;
  }

  if (auth.role === "CLIENT") {
    return NextResponse.json(
      { success: false, error: "Forbidden for client account.", code: "FORBIDDEN" },
      { status: 403 }
    );
  }

  try {
    const pool = getPostgresPool();
    const firmUuid = await resolveFirmUuid(auth);
    const res = await pool.query(
      `SELECT payload->'allowedTools' AS tools
       FROM public.firm_workspace_records
       WHERE firm_id = $1 AND record_type = 'STAFF_PROFILE' AND payload->>'id' = $2
       LIMIT 1`,
      [firmUuid, auth.user.id]
    );
    const tools: string[] = Array.isArray(res.rows[0]?.tools)
      ? res.rows[0].tools
      : DEFAULT_STAFF_TOOLS;

    if (!tools.includes(requiredTool)) {
      return NextResponse.json(
        {
          success: false,
          error: `Module '${requiredTool}' is not enabled for your staff profile.`,
          code: "TOOL_FORBIDDEN",
        },
        { status: 403 }
      );
    }
    return null;
  } catch (err) {
    console.error("[TOOL_GUARD_ERR]", err);
    return NextResponse.json(
      { success: false, error: "Unable to verify module permissions." },
      { status: 503 }
    );
  }
}
