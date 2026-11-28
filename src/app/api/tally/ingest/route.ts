import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { authenticateServerRequest } from "@/lib/auth/serverAuth";
import { getPostgresPool } from "@/lib/server/postgres";
import { resolveFirmUuid, listWorkspaceRecords, upsertWorkspaceRecord } from "@/lib/server/pgHelpers";
import { parseTallyXmlContent } from "@/lib/parsers/tallyTbParser";
import { recomputeClientTaxGraph } from "@/lib/taxAudit/taxGraphEngine";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function timingSafeMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function isValidFirmTallyToken(provided: string, masterSecret: string, firmId: string): boolean {
  if (!provided || !masterSecret) return false;
  if (firmId && UUID_REGEX.test(firmId)) {
    const expectedFirmToken = `nxt_${crypto.createHmac("sha256", masterSecret).update(firmId).digest("hex")}`;
    if (timingSafeMatch(provided, expectedFirmToken)) return true;
  }
  return timingSafeMatch(provided, masterSecret);
}

async function resolveClientMatch(
  firmId: string,
  opts: { clientId?: string; pan?: string; gstin?: string; companyName?: string }
): Promise<{ id: string; name: string; pan: string } | null> {
  const cleanGstin = (opts.gstin || "").trim().toUpperCase();
  const cleanPan = (opts.pan || (cleanGstin.length === 15 ? cleanGstin.slice(2, 12) : "")).trim().toUpperCase();
  const cleanName = (opts.companyName || "").trim().toLowerCase();

  try {
    const pool = getPostgresPool();
    const [{ rows }, gstProfileRecs] = await Promise.all([
      pool.query(
        `SELECT id, entity_name, pan, gstin FROM public.client_entities WHERE firm_id = $1`,
        [firmId]
      ),
      listWorkspaceRecords<any>(firmId, "GST_CLIENT_PROFILE"),
    ]);

    const profileByEntity = new Map<string, any>();
    for (const r of gstProfileRecs) {
      const eid = r.entity_id || r.payload?.entityId;
      if (eid) profileByEntity.set(eid, r.payload);
    }

    if (opts.clientId) {
      const byId = rows.find((r: any) => String(r.id) === opts.clientId);
      if (byId) return { id: String(byId.id), name: String(byId.entity_name), pan: String(byId.pan || "") };
    }
    if (cleanGstin) {
      const byGstin = rows.find((r: any) => {
        if (String(r.gstin || "").toUpperCase() === cleanGstin) return true;
        const recs = profileByEntity.get(r.id)?.gstinRecords;
        return Array.isArray(recs) && recs.some((g: any) => String(g.gstin || "").toUpperCase() === cleanGstin);
      });
      if (byGstin) return { id: String(byGstin.id), name: String(byGstin.entity_name), pan: String(byGstin.pan || "") };
    }
    if (cleanPan) {
      const panMatches = rows.filter((r: any) => String(r.pan || "").toUpperCase() === cleanPan);
      if (panMatches.length === 1) {
        return { id: String(panMatches[0].id), name: String(panMatches[0].entity_name), pan: String(panMatches[0].pan || "") };
      }
    }
    if (cleanName.length >= 4) {
      const nameMatches = rows.filter((r: any) => {
        const n = String(r.entity_name || "").toLowerCase();
        const t = String(profileByEntity.get(r.id)?.tradeName || "").toLowerCase();
        return n === cleanName || t === cleanName || n.includes(cleanName) || cleanName.includes(n);
      });
      if (nameMatches.length === 1) {
        return { id: String(nameMatches[0].id), name: String(nameMatches[0].entity_name), pan: String(nameMatches[0].pan || "") };
      }
    }
  } catch (err: any) {
    console.warn("[TALLY_CLIENT_RESOLVE_PG_ERR]", err?.message || err);
  }

  return null;
}

export async function GET(request: NextRequest) {
  const auth = await authenticateServerRequest(request);
  if (!auth.isAuthenticated || auth.role === "CLIENT") {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: auth.isAuthenticated ? 403 : 401 });
  }
  const firmId = await resolveFirmUuid(auth);
  const logRecs = await listWorkspaceRecords<any>(firmId, "TALLY_SYNC_LOG");
  const recentSyncs = logRecs.slice(0, 25).map((r) => r.payload);
  return NextResponse.json({
    success: true,
    secretConfigured: Boolean(process.env.TALLY_BRIDGE_WEBHOOK_SECRET),
    recentSyncs,
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const providedSecret = request.headers.get("x-tally-agent-secret") || "";
    const envSecret = process.env.TALLY_BRIDGE_WEBHOOK_SECRET || "";
    const requestedFirmId = String(body?.firmId || "").trim();
    const hasValidAgentSecret = Boolean(
      envSecret && providedSecret && isValidFirmTallyToken(providedSecret, envSecret, requestedFirmId)
    );

    const auth = hasValidAgentSecret ? null : await authenticateServerRequest(request);
    if (!hasValidAgentSecret && (!auth?.isAuthenticated || auth.role === "CLIENT")) {
      return NextResponse.json(
        { success: false, error: "Unauthorized: valid x-tally-agent-secret or Firm session required." },
        { status: 401 }
      );
    }

    const xmlContent = String(body?.xmlContent || "");
    const companyName = String(body?.companyName || "").trim();
    const pan = String(body?.pan || "").trim().toUpperCase();
    const gstin = String(body?.gstin || "").trim().toUpperCase();
    const assessmentYear = String(body?.assessmentYear || "2027-28").trim();
    const explicitClientId = String(body?.clientId || "").trim();
    const sourceHost = String(body?.sourceHost || "Windows Tally Agent").trim();

    if (!xmlContent || !xmlContent.includes("<")) {
      return NextResponse.json({ success: false, error: "Valid Tally XML payload is required." }, { status: 400 });
    }

    const tb = parseTallyXmlContent(xmlContent);
    if (!tb.success || tb.ledgers.length === 0) {
      return NextResponse.json(
        { success: false, error: tb.errors[0] || "No ledgers extracted from Tally XML." },
        { status: 422 }
      );
    }

    let firmId: string | null = null;
    if (auth) {
      firmId = await resolveFirmUuid(auth);
    } else {
      const requestedFirmId = String(body?.firmId || "").trim();
      if (!requestedFirmId || !UUID_REGEX.test(requestedFirmId)) {
        return NextResponse.json(
          { success: false, error: "Valid firmId UUID is required for agent webhook ingestion." },
          { status: 400 }
        );
      }
      const pool = getPostgresPool();
      const firmCheck = await pool.query(`SELECT id FROM public.firms WHERE id = $1 LIMIT 1`, [requestedFirmId]);
      if (!firmCheck.rows[0]?.id) {
        return NextResponse.json({ success: false, error: "Firm tenant not found." }, { status: 404 });
      }
      firmId = String(firmCheck.rows[0].id);
    }

    const matched = await resolveClientMatch(firmId, {
      clientId: explicitClientId || undefined,
      pan,
      gstin,
      companyName,
    });

    const targetClientId = matched?.id || explicitClientId;
    if (!targetClientId) {
      const logEntry = {
        id: `ts-${Date.now()}`,
        timestamp: new Date().toISOString(),
        companyName: companyName || "Unknown Company",
        pan,
        gstin,
        ledgersCount: tb.totalLedgers,
        isBalanced: tb.isBalanced,
        status: "UNMATCHED_CLIENT",
        sourceHost,
      };
      await upsertWorkspaceRecord({
        firmId,
        recordType: "TALLY_SYNC_LOG",
        matchKey: "id",
        matchValue: logEntry.id,
        payload: logEntry,
      }).catch(() => {});
      return NextResponse.json(
        {
          success: false,
          error: `No matching client found for "${companyName}" (PAN: ${pan || "—"}, GSTIN: ${gstin || "—"}). Add PAN/GSTIN in Client Master first.`,
        },
        { status: 404 }
      );
    }

    const revOps = tb.ledgers
      .filter((l) => l.mappedHeadId === "revenue_from_operations")
      .reduce((s, l) => s + l.closingBalance, 0);
    const plInc = tb.ledgers
      .filter((l) => l.statement === "PROFIT_AND_LOSS" && l.balanceType === "CR")
      .reduce((s, l) => s + l.closingBalance, 0);
    const plExp = tb.ledgers
      .filter((l) => l.statement === "PROFIT_AND_LOSS" && l.balanceType === "DR")
      .reduce((s, l) => s + l.closingBalance, 0);
    const pen37 = tb.ledgers
      .filter((l) => l.anomalies.some((a) => /penalty|fine|234e|late fee/i.test(a)))
      .reduce((s, l) => s + l.closingBalance, 0);

    const nowIso = new Date().toISOString();
    const patch = {
      clientId: targetClientId,
      assessmentYear,
      tbSyncedAt: nowIso,
      tbLedgersCount: tb.totalLedgers,
      revenueFromOperations: revOps,
      netProfitPerBooks: plInc - plExp,
      penaltyDisallowance37: pen37,
      negativeCashCount: tb.anomaliesSummary.negativeCash,
      schedule3Ledgers: tb.ledgers,
      serverUpdatedAt: nowIso,
      serverUpdatedBy: `Tally Agent (${sourceHost})`,
    };

    const pool = getPostgresPool();
    const existingRes = await pool.query(
      `SELECT payload FROM public.tax_workspaces WHERE firm_id = $1 AND client_id = $2 AND assessment_year = $3 LIMIT 1`,
      [firmId, targetClientId, assessmentYear]
    );
    const merged = { ...(existingRes.rows[0]?.payload || {}), ...patch };
    merged.graphOutput = recomputeClientTaxGraph(merged);

    await pool.query(
      `INSERT INTO public.tax_workspaces (firm_id, client_id, assessment_year, version_state, payload, updated_by, updated_at)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, now())
       ON CONFLICT (firm_id, client_id, assessment_year)
       DO UPDATE SET payload = EXCLUDED.payload, updated_by = EXCLUDED.updated_by, updated_at = now()`,
      [firmId, targetClientId, assessmentYear, String(merged.versionState || "DRAFT"), JSON.stringify(merged), patch.serverUpdatedBy]
    );

    const logEntry = {
      id: `ts-${Date.now()}`,
      timestamp: nowIso,
      clientId: targetClientId,
      clientName: matched?.name || companyName,
      companyName,
      pan: matched?.pan || pan,
      gstin,
      ledgersCount: tb.totalLedgers,
      isBalanced: tb.isBalanced,
      netDifference: tb.netDifference,
      status: "SYNCED",
      sourceHost,
    };
    await upsertWorkspaceRecord({
      firmId,
      entityId: UUID_REGEX.test(targetClientId) ? targetClientId : null,
      recordType: "TALLY_SYNC_LOG",
      matchKey: "id",
      matchValue: logEntry.id,
      payload: logEntry,
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      clientId: targetClientId,
      clientName: matched?.name || companyName,
      ledgersCount: tb.totalLedgers,
      isBalanced: tb.isBalanced,
      netDifference: tb.netDifference,
      syncedAt: nowIso,
    });
  } catch (err: any) {
    console.error("[TALLY_INGEST_ERR]", err);
    return NextResponse.json({ success: false, error: err?.message || "Tally ingest failed" }, { status: 500 });
  }
}
