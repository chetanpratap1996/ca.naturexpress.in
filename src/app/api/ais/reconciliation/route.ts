import { NextRequest, NextResponse } from "next/server";
import { enforceApiRole } from "@/lib/auth/serverAuth";
import { SftEngine } from "@/lib/ais/sftEngine";
import { AisCrossReconciler, AisRecordInput, BooksIncomeSourceItem } from "@/lib/ais/aisCrossReconciler";
import { InsightNoticeForecaster } from "@/lib/ais/insightNoticeForecaster";
import { getPostgresPool } from "@/lib/server/postgres";
import { resolveFirmUuid, appendPgAuditLog, listWorkspaceRecords, upsertWorkspaceRecord } from "@/lib/server/pgHelpers";
import { executePostgresAutopilotSweep } from "@/lib/automation/postgresAutopilot";

export async function GET(req: NextRequest) {
  const { auth, errorResponse } = await enforceApiRole(req, ["PARTNER", "ARTICLE", "TEAM"]);
  if (errorResponse || !auth) return errorResponse!;
  try {
    const { searchParams } = new URL(req.url);
    const pan = (searchParams.get("pan") || "").trim().toUpperCase();
    const ay = searchParams.get("ay") || "";
    const fy = searchParams.get("fy") || "";

    const firmId = await resolveFirmUuid(auth);
    const recs = await listWorkspaceRecords<any>(firmId, "AIS_RECONCILIATION");
    const match = recs.find((r) => {
      const p = r.payload;
      if (!p) return false;
      const panMatch = !pan || String(p.pan || "").toUpperCase() === pan;
      const ayMatch = !ay || String(p.assessmentYear || "") === ay;
      return panMatch && ayMatch;
    });

    if (!match) {
      return NextResponse.json({
        success: true,
        found: false,
        report: null,
        forecast: null,
      });
    }

    const saved = match.payload;
    const forecast = InsightNoticeForecaster.forecastNoticeExposure({
      pan: saved.pan || pan,
      taxpayerName: saved.clientName || "Assessee",
      financialYear: fy || "FY 2025-26",
      assessmentYear: saved.assessmentYear || ay || "AY 2026-27",
      totalUnreportedIncomeInr: Number(saved.unreconciledAmountInr || 0),
      totalDiscrepancyAmountInr: Number(saved.unreconciledAmountInr || 0),
      hasUnexplainedCashSft: Number(saved.sftEntriesCount || 0) > 0,
      unexplainedCashAmountInr: Number(saved.unreconciledAmountInr || 0),
      unclaimedTdsInr: Number(saved.totalTds26asInr || 0),
      discrepantItems: Array.isArray(saved.discrepantItems) ? saved.discrepantItems : [],
    });

    return NextResponse.json({
      success: true,
      found: true,
      report: saved.report || saved,
      forecast,
    });
  } catch (error: any) {
    return NextResponse.json({
      success: false,
      error: error.message || "Failed to process AIS cross-reconciliation"
    }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const { auth, errorResponse } = await enforceApiRole(req, ["PARTNER", "ARTICLE", "TEAM"]);
  if (errorResponse || !auth) return errorResponse!;
  try {
    const body = await req.json();
    const { pan, assessmentYear, financialYear, isSeniorCitizen, aisRecords, booksItems, clientAnnualTurnoverInr } = body;

    if (!pan || !Array.isArray(aisRecords) || !Array.isArray(booksItems)) {
      return NextResponse.json({
        success: false,
        error: "Missing mandatory fields: pan, aisRecords, booksItems"
      }, { status: 400 });
    }

    const report = AisCrossReconciler.reconcile({
      pan,
      assessmentYear: assessmentYear || "AY 2026-27",
      financialYear: financialYear || "FY 2025-26",
      isSeniorCitizen: !!isSeniorCitizen,
      aisRecords,
      booksItems,
      clientAnnualTurnoverInr: clientAnnualTurnoverInr || 0
    });

    // Persist AIS reconciliation state directly into PostgreSQL
      const firmId = await resolveFirmUuid(auth);
      const pool = getPostgresPool();
      const { rows: entRows } = await pool.query(
        "SELECT id, entity_name FROM public.client_entities WHERE firm_id = $1 AND UPPER(pan) = UPPER($2) LIMIT 1",
        [firmId, pan]
      );
      const entity = entRows[0];
      const entityId = entity?.id || null;
      const clientName = entity?.entity_name || `Client ${pan}`;

      const totalSft = aisRecords
        .filter((r: any) => r.sourceType === "SFT_HIGH_VALUE")
        .reduce((acc: number, r: any) => acc + (r.reportedAmount || 0), 0);
      const totalTds = aisRecords
        .filter((r: any) => r.sourceType === "TDS_26AS")
        .reduce((acc: number, r: any) => acc + (r.taxDeducted || 0), 0);

      const ayValue = assessmentYear || "AY 2026-27";
      const sftCount = aisRecords.filter((r: any) => r.sourceType === "SFT_HIGH_VALUE").length;
      const discrepancyRiskCount = report.reconciledItems.filter((i) => i.recoStatus !== "MATCHED_IN_ITR").length;

      const aisItem = {
        id: `ais-${pan}-${ayValue}`.replace(/\s+/g, "_"),
        clientId: entityId || `CLI-${pan}`,
        clientName,
        pan,
        assessmentYear: ayValue,
        updatedAt: new Date().toISOString(),
        totalSftAmount: totalSft,
        sftItemCount: sftCount,
        totalTdsAmount: totalTds,
        discrepancyRiskCount,
        records: aisRecords,
      };

      await upsertWorkspaceRecord({
        firmId,
        entityId,
        recordType: "AIS_RECONCILIATION",
        matchKey: "id",
        matchValue: aisItem.id,
        payload: aisItem,
      });

      if (entityId) {
        const docName = `AIS_26AS_Forensic_Report_${pan}_${ayValue.replace(/\s+/g, "_")}.pdf`;
        await pool.query(
          `INSERT INTO public.documents (
            firm_id, entity_id, category, file_name, file_size_bytes, financial_year, review_status, reviewed_at
          ) VALUES ($1, $2, 'TAX_COMPUTATION', $3, 419840, $4, 'APPROVED', now())`,
          [firmId, entityId, docName, financialYear || "FY 2025-26"]
        );

        await upsertWorkspaceRecord({
          firmId,
          entityId,
          recordType: "NOTIFICATION",
          matchKey: "idKey",
          matchValue: `ais-reco-${aisItem.id}-${new Date().toISOString().split("T")[0]}`,
          payload: {
            id: `NOTIF-AIS-${Date.now()}`,
            idKey: `ais-reco-${aisItem.id}-${new Date().toISOString().split("T")[0]}`,
            title: "AIS & 26AS Forensic Analysis Completed",
            message: `Analyzed ${sftCount} SFT transactions (₹${totalSft.toLocaleString("en-IN")}) and TDS credits for ${ayValue}.`,
            category: "COMPLIANCE",
            priority: discrepancyRiskCount > 0 ? "HIGH" : "NORMAL",
            recipientRole: "CLIENT",
            recipientEntityId: entityId,
            targetTab: "vault",
            isRead: false,
            createdAt: new Date().toISOString(),
          },
        });
      }

      await appendPgAuditLog({
        firmId,
        actorId: auth.user?.id,
        actorName: auth.userName || "Autonomous AIS Engine",
        actorRole: auth.role || "PARTNER",
        entityId,
        entityName: clientName,
        action: "AIS_RECONCILIATION_COMPLETED",
        details: `Forensic reconciliation finished for PAN ${pan} (${ayValue}). ${sftCount} SFT entries, ₹${totalTds.toLocaleString("en-IN")} TDS, ${discrepancyRiskCount} discrepancies.`,
        category: "COMPLIANCE",
      });

      executePostgresAutopilotSweep(firmId, "AIS Forensic Reconciliation").catch(() => null);

    return NextResponse.json({
      success: true,
      report
    });
  } catch (error: any) {
    return NextResponse.json({
      success: false,
      error: error.message || "Failed to process custom AIS reconciliation"
    }, { status: 500 });
  }
}
