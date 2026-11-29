import { NextRequest, NextResponse } from "next/server";
import { enforceApiRole } from "@/lib/auth/serverAuth";
import { enforceToolAccess } from "@/lib/auth/toolGuard";
import { getPostgresPool } from "@/lib/server/postgres";
import { resolveFirmUuid, listWorkspaceRecords } from "@/lib/server/pgHelpers";
import { Msme43BhClauseItem, NoticeRecord } from "@/lib/types";

export interface PredictiveNoticeRisk {
  id: string;
  clientId: string;
  clientName: string;
  pan: string;
  gstin?: string;
  category: "GST_RULE_88C" | "GST_RULE_88D" | "ITD_143_1_AIS" | "MSME_43B_H";
  sectionCode: string;
  riskSeverity: "CRITICAL" | "HIGH" | "MEDIUM";
  potentialExposureInr: number;
  triggerCondition: string;
  rootCauseAnalysis: string;
  preemptiveRemedy: string;
  actionRequiredByDays: number;
}

export async function GET(req: NextRequest) {
  const { auth, errorResponse } = await enforceApiRole(req, ["PARTNER", "ARTICLE", "TEAM"]);
  if (errorResponse || !auth) return errorResponse!;
  const toolError = await enforceToolAccess(auth, "notices-udin");
  if (toolError) return toolError;
  try {
    const firmId = await resolveFirmUuid(auth);
    const rawEntityId = req.nextUrl.searchParams.get("entityId");
    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (rawEntityId && !UUID_RE.test(rawEntityId)) {
      return NextResponse.json({ success: false, error: "Invalid entityId format." }, { status: 400 });
    }
    const entityIdParam = rawEntityId || null;
    const pool = getPostgresPool();

    const [{ rows }, msmeRecs, gstRecoRecs, aisRecoRecs, openNotices] = await Promise.all([
      entityIdParam
        ? pool.query("SELECT id, entity_name, pan, gstin, type FROM public.client_entities WHERE firm_id = $1 AND id = $2", [firmId, entityIdParam])
        : pool.query("SELECT id, entity_name, pan, gstin, type FROM public.client_entities WHERE firm_id = $1", [firmId]),
      listWorkspaceRecords<Msme43BhClauseItem>(firmId, "MSME_43BH_RECORD", entityIdParam),
      listWorkspaceRecords<any>(firmId, "GST_RECONCILIATION", entityIdParam),
      listWorkspaceRecords<any>(firmId, "AIS_RECONCILIATION", entityIdParam),
      listWorkspaceRecords<NoticeRecord>(firmId, "NOTICE_RECORD", entityIdParam),
    ]);

    const clientMap = new Map<string, any>(rows.map((e: any) => [e.id, e]));
    const risks: PredictiveNoticeRisk[] = [];

    // 1. Real MSME Section 43B(h) disallowances recorded in Tax Audit / Peer Review workpapers
    const msmeByEntity = new Map<string, { totalDisallowed: number; count: number }>();
    for (const rec of msmeRecs) {
      const item = rec.payload;
      const eid = rec.entity_id || "";
      if (!eid || !item?.disallowedUnder43Bh) continue;
      const prev = msmeByEntity.get(eid) || { totalDisallowed: 0, count: 0 };
      prev.totalDisallowed += Number(item.amount || 0);
      prev.count += 1;
      msmeByEntity.set(eid, prev);
    }
    for (const [eid, agg] of msmeByEntity.entries()) {
      const c = clientMap.get(eid);
      if (!c || agg.totalDisallowed <= 0) continue;
      risks.push({
        id: `RISK-MSME-${eid}`,
        clientId: eid,
        clientName: c.entity_name,
        pan: c.pan,
        category: "MSME_43B_H",
        sectionCode: "Section 43B(h) Disallowance",
        riskSeverity: agg.totalDisallowed > 500000 ? "CRITICAL" : "HIGH",
        potentialExposureInr: Math.round(agg.totalDisallowed * 0.3),
        triggerCondition: `${agg.count} overdue MSME invoice(s) totaling ₹${agg.totalDisallowed.toLocaleString("en-IN")} flagged under Sec 43B(h).`,
        rootCauseAnalysis: "Invoices unpaid beyond 45-day MSMED Act limit.",
        preemptiveRemedy: "Settle principal before year-end or disclose disallowance in Form 3CD Clause 22.",
        actionRequiredByDays: 15,
      });
    }

    // 2. Real GSTR-2B vs 3B ITC variances saved in GST Suite
    for (const rec of gstRecoRecs) {
      const p = rec.payload;
      const eid = rec.entity_id || p?.entityId;
      const c = eid ? clientMap.get(eid) : null;
      const variance = Number(p?.excessItcClaimed || p?.itcVarianceInr || p?.missingItcInr || p?.ineligible17_5ItcInr || 0);
      if (!c || variance <= 0) continue;
      risks.push({
        id: `RISK-88D-${eid}-${rec.id}`,
        clientId: eid,
        clientName: c.entity_name,
        pan: c.pan,
        gstin: c.gstin || undefined,
        category: "GST_RULE_88D",
        sectionCode: "Rule 88D / Form GST DRC-01C",
        riskSeverity: variance > 250000 ? "CRITICAL" : "HIGH",
        potentialExposureInr: variance,
        triggerCondition: `Recorded GSTR-3B vs 2B ITC variance of ₹${variance.toLocaleString("en-IN")}.`,
        rootCauseAnalysis: "ITC claimed exceeds auto-drafted GSTR-2B in saved reconciliation.",
        preemptiveRemedy: "Obtain supplier GSTR-1 confirmations or reverse excess ITC via DRC-03.",
        actionRequiredByDays: 7,
      });
    }

    // 3. Real AIS / 26AS vs Books variances saved in Tax Audit / AIS Inspector
    for (const rec of aisRecoRecs) {
      const p = rec.payload;
      const eid = rec.entity_id || p?.entityId;
      const c = eid ? clientMap.get(eid) : null;
      const variance = Number(p?.unreconciledAmountInr || p?.varianceInr || 0);
      if (!c || variance <= 0) continue;
      risks.push({
        id: `RISK-AIS-${eid}-${rec.id}`,
        clientId: eid,
        clientName: c.entity_name,
        pan: c.pan,
        category: "ITD_143_1_AIS",
        sectionCode: "Section 143(1)(a) / AIS Mismatch",
        riskSeverity: variance > 500000 ? "CRITICAL" : "MEDIUM",
        potentialExposureInr: variance,
        triggerCondition: `Unreconciled AIS/26AS receipt variance of ₹${variance.toLocaleString("en-IN")}.`,
        rootCauseAnalysis: "Reported SFT/TDS receipts differ from ITR schedule.",
        preemptiveRemedy: "Submit AIS feedback or attach reconciliation note prior to processing.",
        actionRequiredByDays: 14,
      });
    }

    // 4. Urgent open notices approaching statutory limitation (<= 7 days)
    for (const rec of openNotices) {
      const n = rec.payload;
      if (!n || n.status === "SUBMITTED" || n.status === "CLOSED") continue;
      const daysLeft = Math.ceil((new Date(n.statutoryDeadline).getTime() - Date.now()) / 86400000);
      if (daysLeft <= 7) {
        risks.push({
          id: `RISK-NTC-${n.id}`,
          clientId: n.entityId,
          clientName: n.entityName,
          pan: n.pan || "",
          gstin: n.gstin,
          category: n.authority === "INCOME_TAX" ? "ITD_143_1_AIS" : "GST_RULE_88C",
          sectionCode: n.section,
          riskSeverity: "CRITICAL",
          potentialExposureInr: Number(n.demandAmount || 0),
          triggerCondition: `Active notice (${n.dinNumber}) due in ${Math.max(0, daysLeft)} day(s).`,
          rootCauseAnalysis: n.summary,
          preemptiveRemedy: "File response or log adjournment immediately.",
          actionRequiredByDays: Math.max(0, daysLeft),
        });
      }
    }

    const totalExposure = risks.reduce((sum, r) => sum + r.potentialExposureInr, 0);

    return NextResponse.json({
      success: true,
      totalRisksIdentified: risks.length,
      criticalRisks: risks.filter((r) => r.riskSeverity === "CRITICAL").length,
      totalTaxExposureInr: totalExposure,
      risks,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to compute notice risks." },
      { status: 500 }
    );
  }
}
