import { NextRequest, NextResponse } from "next/server";
import { authenticateServerRequest } from "@/lib/auth/serverAuth";
import { enforceToolAccess } from "@/lib/auth/toolGuard";
import { getPostgresPool } from "@/lib/server/postgres";
import {
  resolveFirmUuid,
  appendPgAuditLog,
  listWorkspaceRecords,
  upsertWorkspaceRecord,
} from "@/lib/server/pgHelpers";
import { NoticeRecord } from "@/lib/types";
import { DEFAULT_FIRM_BRANDING } from "@/lib/config/branding";

function computeDaysRemaining(deadline: string): number {
  const diff = new Date(deadline).getTime() - new Date().setHours(0, 0, 0, 0);
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

export async function GET(request: NextRequest) {
  try {
    const auth = await authenticateServerRequest(request);
    if (!auth.isAuthenticated || !["PARTNER", "ARTICLE", "TEAM"].includes(auth.role || "")) {
      return NextResponse.json(
        { success: false, error: "Firm staff authorization required." },
        { status: auth.isAuthenticated ? 403 : 401 }
      );
    }
    const toolError = await enforceToolAccess(auth, "notices-udin");
    if (toolError) return toolError;

    const firmId = await resolveFirmUuid(auth);
    const entityId = request.nextUrl.searchParams.get("entityId");
    const recs = await listWorkspaceRecords<NoticeRecord>(firmId, "NOTICE_RECORD", entityId);

    const notices = recs.map((r) => ({
      ...r.payload,
      daysRemaining: r.payload?.statutoryDeadline
        ? computeDaysRemaining(r.payload.statutoryDeadline)
        : r.payload?.daysRemaining ?? 0,
    }));

    return NextResponse.json({
      success: true,
      notices,
      portalCapabilities: {
        gstinPublicApiConfigured: Boolean(process.env.GSTIN_API_KEY),
        gspLiveSyncConfigured: false,
        itdEriConfigured: false,
        mcaV3ApiConfigured: false,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message || "Failed to load notices." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await authenticateServerRequest(request);
    if (!auth.isAuthenticated || !["PARTNER", "ARTICLE", "TEAM"].includes(auth.role || "")) {
      return NextResponse.json(
        { success: false, error: "Firm staff authorization required." },
        { status: auth.isAuthenticated ? 403 : 401 }
      );
    }
    const toolError = await enforceToolAccess(auth, "notices-udin");
    if (toolError) return toolError;

    const firmId = await resolveFirmUuid(auth);
    const pool = getPostgresPool();
    const body = await request.json();
    const { action } = body;

    if (action === "CREATE_NOTICE") {
      const {
        entityId,
        authority = "INCOME_TAX",
        section,
        dinNumber,
        demandAmount = 0,
        issueDate,
        statutoryDeadline,
        assessmentYear,
        issuingOfficer,
        summary,
        riskLevel = "HIGH",
      } = body;

      if (!entityId || !section || !statutoryDeadline) {
        return NextResponse.json(
          { success: false, error: "Client entity, section, and statutory deadline are required." },
          { status: 400 }
        );
      }

      const { rows: entRows } = await pool.query(
        "SELECT id, entity_name, group_id, pan, gstin FROM public.client_entities WHERE id = $1 AND firm_id = $2 LIMIT 1",
        [entityId, firmId]
      );
      const client = entRows[0];
      if (!client) {
        return NextResponse.json({ success: false, error: "Client entity not found." }, { status: 404 });
      }

      const id = `NTC-${Date.now().toString(36).toUpperCase()}`;
      const deadlineStr = String(statutoryDeadline).split("T")[0];
      const notice: NoticeRecord = {
        id,
        entityId: client.id,
        entityName: client.entity_name,
        groupId: client.group_id || "",
        authority,
        section: String(section).trim(),
        dinNumber: dinNumber ? String(dinNumber).trim() : "NO_DIN_LOGGED",
        demandAmount: Number(demandAmount) || 0,
        issueDate: issueDate ? String(issueDate).split("T")[0] : new Date().toISOString().split("T")[0],
        statutoryDeadline: deadlineStr,
        daysRemaining: computeDaysRemaining(deadlineStr),
        status: "PENDING_TRIAGE",
        riskLevel,
        assignedPartner: auth.userName || DEFAULT_FIRM_BRANDING.managingPartner,
        summary: summary ? String(summary).trim() : `Statutory notice under ${section}`,
        assessmentYear: assessmentYear ? String(assessmentYear).trim() : undefined,
        issuingOfficer: issuingOfficer ? String(issuingOfficer).trim() : undefined,
        pan: client.pan || undefined,
        gstin: client.gstin || undefined,
      };

      await upsertWorkspaceRecord({
        firmId,
        entityId: client.id,
        recordType: "NOTICE_RECORD",
        matchKey: "id",
        matchValue: id,
        payload: notice,
      });

      await appendPgAuditLog({
        firmId,
        actorId: auth.user?.id,
        actorName: auth.userName || "Staff",
        actorRole: auth.role || "TEAM",
        entityId: client.id,
        entityName: client.entity_name,
        action: "NOTICE_LOGGED",
        details: `Logged ${authority} notice (${section}, DIN: ${notice.dinNumber}), deadline ${deadlineStr}.`,
        category: "COMPLIANCE",
      });

      return NextResponse.json({ success: true, notice });
    }

    const { noticeId } = body;
    if (!noticeId) {
      return NextResponse.json({ success: false, error: "noticeId is required." }, { status: 400 });
    }

    const existingRecs = await listWorkspaceRecords<NoticeRecord>(firmId, "NOTICE_RECORD");
    const match = existingRecs.find((r) => r.payload?.id === noticeId);
    if (!match) {
      return NextResponse.json({ success: false, error: "Notice record not found." }, { status: 404 });
    }

    const current = match.payload;

    if (action === "REQUEST_ADJOURNMENT") {
      const requestedDays = Math.min(Math.max(Number(body.requestedDays) || 15, 1), 60);
      const reason = String(body.adjournmentReason || "Collation of supporting records underway.").trim();
      const baseDate = new Date(current.statutoryDeadline || Date.now());
      baseDate.setDate(baseDate.getDate() + requestedDays);
      const newDeadline = baseDate.toISOString().split("T")[0];

      const updated: NoticeRecord = {
        ...current,
        status: "ADJOURNMENT_REQUESTED",
        statutoryDeadline: newDeadline,
        daysRemaining: computeDaysRemaining(newDeadline),
        adjournmentHistory: [
          ...(current.adjournmentHistory || []),
          {
            requestedDate: new Date().toISOString().split("T")[0],
            reason,
            grantStatus: "PENDING",
          },
        ],
      };

      await upsertWorkspaceRecord({
        firmId,
        entityId: current.entityId,
        recordType: "NOTICE_RECORD",
        matchKey: "id",
        matchValue: current.id,
        payload: updated,
      });

      await appendPgAuditLog({
        firmId,
        actorId: auth.user?.id,
        actorName: auth.userName || "Partner",
        actorRole: auth.role || "PARTNER",
        entityId: current.entityId,
        entityName: current.entityName,
        action: "NOTICE_ADJOURNMENT_LOGGED",
        details: `Logged +${requestedDays}d adjournment for ${current.dinNumber}. Target deadline: ${newDeadline}.`,
        category: "COMPLIANCE",
      });

      return NextResponse.json({ success: true, notice: updated });
    }

    if (action === "MARK_FILED" || action === "SIGN_AND_SUBMIT_REPLY") {
      const ackNo = body.acknowledgementNo ? String(body.acknowledgementNo).trim() : undefined;
      const updated: NoticeRecord = {
        ...current,
        status: "SUBMITTED",
        submittedAt: new Date().toISOString(),
        acknowledgementNo: ackNo || current.acknowledgementNo,
      };

      await upsertWorkspaceRecord({
        firmId,
        entityId: current.entityId,
        recordType: "NOTICE_RECORD",
        matchKey: "id",
        matchValue: current.id,
        payload: updated,
      });

      await appendPgAuditLog({
        firmId,
        actorId: auth.user?.id,
        actorName: auth.userName || "Partner",
        actorRole: auth.role || "PARTNER",
        entityId: current.entityId,
        entityName: current.entityName,
        action: "NOTICE_REPLY_FILED",
        details: `Marked notice ${current.dinNumber} (${current.section}) as SUBMITTED.${ackNo ? ` ARN/Ack: ${ackNo}` : ""}`,
        category: "COMPLIANCE",
      });

      return NextResponse.json({ success: true, notice: updated });
    }

    if (action === "UPDATE_STATUS") {
      const nextStatus = body.status as NoticeRecord["status"];
      const nextOutcome = body.outcome as NoticeRecord["outcome"];
      const updated: NoticeRecord = {
        ...current,
        status: nextStatus || current.status,
        outcome: nextOutcome || current.outcome,
      };
      await upsertWorkspaceRecord({
        firmId,
        entityId: current.entityId,
        recordType: "NOTICE_RECORD",
        matchKey: "id",
        matchValue: current.id,
        payload: updated,
      });
      return NextResponse.json({ success: true, notice: updated });
    }

    return NextResponse.json({ success: false, error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message || "Notice update failed." }, { status: 500 });
  }
}
