import { ClientEntity, ComplianceTask, WorkflowStatus } from "@/lib/types";
import { STATUTORY_DEADLINES_MASTER } from "./master";
import { StatutoryPenaltyEngine } from "./penaltyEngine";
import {
  resolveActiveGstCycle,
  getCurrentIndianFy,
  getExpectedReturnPeriodsForFy,
  getExpectedReturnKindsForPeriod,
  getStatutoryGstDueDate,
  computeGstTaskPriority,
  computeSec47LateFee,
  buildGstTaskTitle,
  isQuarterEndMonth,
  periodSortKey,
} from "@/lib/gst/gstComplianceEngine";
import { resolveActiveGstinsForClient } from "@/lib/gst/gstComplianceEngine";

/**
 * Generates an institutional-grade statutory compliance task schedule
 * dynamically customized to an assessee's Entity DNA.
 * GST obligations are computed live from the actual current date — no hardcoded periods.
 */
export function generateAnnualComplianceSchedule(
  client: ClientEntity,
  targetYear: number = 2026
): ComplianceTask[] {
  const tasks: ComplianceTask[] = [];
  const entityId = client.id;
  const entityName = client.name;
  const groupId = client.groupId || "GRP-DIRECT";
  const partner = client.partnerInCharge || "CA Gunjan Jain";
  const article = client.assignedArticle || "Kriti Jain (Article)";
  const pan = client.pan;
  const turnover = client.turnoverCr || 5.0;
  const cleanId = client.id.replace(/[^a-zA-Z0-9]/g, "");

  // ── 1. GST Returns — fully dynamic, respects Monthly / QRMP / Composition ──
  const now = new Date();
  const activeCycle = resolveActiveGstCycle(now);
  const activeCycleKey = periodSortKey(activeCycle.periodLabel);
  const fy = getCurrentIndianFy(now);
  const activeGstins = resolveActiveGstinsForClient(client);

  for (const g of activeGstins) {
    const gstinSuffix = `-${g.gstin.replace(/[^a-zA-Z0-9]/g, "").slice(-6)}`;
    const isComp = g.registrationType === "COMPOSITION";

    // Get all periods for the FY up to and including the active cycle
    const allPeriods = getExpectedReturnPeriodsForFy(fy, now, g.registrationDate, isComp);

    for (const periodLabel of allPeriods) {
      const pk = periodSortKey(periodLabel);
      // Only generate tasks for periods that are due (not future)
      if (pk > activeCycleKey) continue;

      const kinds = getExpectedReturnKindsForPeriod(g, periodLabel);
      for (const kind of kinds) {
        // Skip PMT-06 — it's a payment not a task requiring document collection
        if (kind === "PMT06") continue;

        const dueDate = getStatutoryGstDueDate(periodLabel, kind, g);
        const fee = computeSec47LateFee(dueDate, now);
        const isPast = periodLabel.toLowerCase() !== activeCycle.periodLabel.toLowerCase();
        const priority = computeGstTaskPriority(dueDate, now);
        const title = buildGstTaskTitle(kind, g, isPast && fee.daysLate > 0);

        const missingDocs =
          kind === "GSTR1"
            ? ["B2B Sales Invoices & E-way Bill Summary"]
            : kind === "CMP08"
            ? ["Quarterly Turnover Summary & Exempt Sales Split"]
            : [`Bank Statement (${periodLabel})`, "Purchase Register & GSTR-2B ITC Match"];

        const periodKey = `${periodLabel.replace(/\s+/g, "")}`;
        tasks.push({
          id: `TSK-${kind}-${cleanId}${gstinSuffix}-${periodKey}`,
          entityId,
          entityName: `${entityName} (${g.stateName || g.stateCode})`,
          groupId,
          category: "GST",
          title,
          period: periodLabel,
          dueDate,
          status: "DOCUMENTS_AWAITED",
          assignedTo: article,
          reviewedBy: partner,
          priority,
          penaltyRisk: fee.lateFee,
          accruingDailyPenalty: fee.dailyRate,
          missingDocumentsCount: missingDocs.length,
          missingDocumentsList: missingDocs,
          chaseCount: 0,
          pan,
          gstin: g.gstin,
          clientApprovalStatus: "PENDING",
          penaltyNote:
            kind === "GSTR3B"
              ? "Sec 47 Late Fee (₹50/day) + Sec 50(1) 18% p.a. Cash Interest"
              : "Sec 47 Late Fee (₹50/day) capped by turnover slab",
        });
      }
    }
  }

  // 2. Direct Tax: Advance Tax Q3 (Due 15th Dec)
  tasks.push({
    id: `TSK-ADVTAX-Q3-${cleanId}`,
    entityId,
    entityName,
    groupId,
    category: "INCOME_TAX",
    title: "Advance Tax Q3 Installment (75% Cumulative)",
    period: `FY ${targetYear}-${(targetYear + 1).toString().slice(-2)}`,
    dueDate: `${targetYear}-12-15`,
    status: "DOCUMENTS_AWAITED",
    assignedTo: article,
    reviewedBy: partner,
    priority: "HIGH",
    penaltyRisk: 0,
    accruingDailyPenalty: 0,
    missingDocumentsCount: 1,
    missingDocumentsList: ["Estimated 9-Month P&L / Trial Balance", "Prior Advance Tax Challan Q1 & Q2"],
    chaseCount: 0,
    pan,
    taxPayableAmount: 0,
    clientApprovalStatus: "PENDING",
    penaltyNote: "Sec 208/211: Applicable if estimated tax > ₹10,000; Sec 234C 1%/month on deferment"
  });

  // 3. TDS: Monthly Challan 281 & Quarterly Return Form 26Q (computed dynamically from current date)
  if (client.tan || client.type === "PVT_LTD" || client.type === "PUBLIC_LTD" || client.type === "LLP" || turnover >= 1) {
    const monthNames = [
      "January", "February", "March", "April", "May", "June",
      "July", "August", "September", "October", "November", "December"
    ];
    // TDS deducted in month M is due on the 7th of M+1 (March due April 30)
    const tdsDeductMonthDate = now.getDate() <= 7
      ? new Date(now.getFullYear(), now.getMonth() - 1, 1)
      : new Date(now.getFullYear(), now.getMonth(), 1);
    const tdsMonthIdx = tdsDeductMonthDate.getMonth();
    const tdsYear = tdsDeductMonthDate.getFullYear();
    const tdsDueMonthDate = new Date(tdsYear, tdsMonthIdx + 1, tdsMonthIdx === 2 ? 30 : 7);
    const tdsDueDateStr = `${tdsDueMonthDate.getFullYear()}-${String(tdsDueMonthDate.getMonth() + 1).padStart(2, "0")}-${String(tdsDueMonthDate.getDate()).padStart(2, "0")}`;
    const tdsPeriodLabel = `${monthNames[tdsMonthIdx]} ${tdsYear}`;

    // Latest completed/active quarter for Form 26Q
    const m = now.getMonth(); // 0-11
    const y = now.getFullYear();
    const qtrInfo = m >= 9
      ? { q: "Q2", label: `Q2 (Jul–Sep ${y})`, due: `${y}-10-31` }
      : m >= 6
      ? { q: "Q1", label: `Q1 (Apr–Jun ${y})`, due: `${y}-07-31` }
      : m >= 3
      ? { q: "Q4", label: `Q4 (Jan–Mar ${y})`, due: `${y}-05-31` }
      : { q: "Q3", label: `Q3 (Oct–Dec ${y - 1})`, due: `${y}-01-31` };

    tasks.push({
      id: `TSK-TDS-CHALLAN-${cleanId}-${tdsYear}${String(tdsMonthIdx + 1).padStart(2, "0")}`,
      entityId,
      entityName,
      groupId,
      category: "TDS",
      title: "TDS Monthly Deposit Challan 281",
      period: tdsPeriodLabel,
      dueDate: tdsDueDateStr,
      status: "DOCUMENTS_AWAITED",
      assignedTo: article,
      reviewedBy: partner,
      priority: "CRITICAL",
      penaltyRisk: 5000,
      accruingDailyPenalty: 0,
      missingDocumentsCount: 1,
      missingDocumentsList: ["Contractor & Salary TDS Deduction Register"],
      chaseCount: 0,
      pan,
      tan: client.tan,
      taxPayableAmount: Math.round(turnover * 8000),
      clientApprovalStatus: "PENDING",
      penaltyNote: "Sec 201(1A) 1.5% interest per month from date of deduction to deposit"
    });

    tasks.push({
      id: `TSK-TDS-26Q-${qtrInfo.q}-${cleanId}`,
      entityId,
      entityName,
      groupId,
      category: "TDS",
      title: `Quarterly TDS Return Form 26Q (${qtrInfo.q})`,
      period: qtrInfo.label,
      dueDate: qtrInfo.due,
      status: "DOCUMENTS_AWAITED",
      assignedTo: article,
      reviewedBy: partner,
      priority: "HIGH",
      penaltyRisk: 10000,
      accruingDailyPenalty: 200,
      missingDocumentsCount: 1,
      missingDocumentsList: ["Quarterly TDS Challans & Deductee PAN Summary"],
      chaseCount: 0,
      pan,
      tan: client.tan,
      clientApprovalStatus: "PENDING",
      penaltyNote: "Sec 234E ₹200/day late fee capped at total TDS amount"
    });
  }

  // 4. Tax Audit u/s 44AB (Form 3CD) - if applicable
  const isTaxAuditMandatory = (turnover > 1.0 && (client.digitalTxnPct || 96) < 95) || turnover > 10.0 || client.type === "PVT_LTD" || client.type === "PUBLIC_LTD";
  if (isTaxAuditMandatory) {
    tasks.push({
      id: `TSK-TAXAUDIT-3CD-${cleanId}`,
      entityId,
      entityName,
      groupId,
      category: "TAX_AUDIT",
      title: "Tax Audit Form 3CD Certification u/s 44AB",
      period: `FY ${targetYear - 1}-${targetYear.toString().slice(-2)}`,
      dueDate: `${targetYear}-09-30`,
      status: "IN_PREPARATION",
      assignedTo: article,
      reviewedBy: partner,
      priority: "CRITICAL",
      penaltyRisk: 0,
      accruingDailyPenalty: 0,
      missingDocumentsCount: 2,
      missingDocumentsList: ["Trial Balance (Schedule III)", "Form 26AS / AIS & TDS Reconciliation"],
      chaseCount: 0,
      pan,
      clientApprovalStatus: "PENDING",
      penaltyNote: "Sec 271B: 0.5% turnover capped at ₹1,50,000 for audit delay"
    });
  }

  // 5. Annual Income Tax Return (ITR-6 / ITR-5 / ITR-3)
  const isCorporate = client.type === "PVT_LTD" || client.type === "PUBLIC_LTD";
  tasks.push({
    id: `TSK-ITR-ANNUAL-${cleanId}`,
    entityId,
    entityName,
    groupId,
    category: "INCOME_TAX",
    title: isCorporate ? "ITR-6 Corporate Income Tax Return" : client.type === "LLP" ? "ITR-5 LLP Tax Return" : "ITR-3 Business Tax Return",
    period: `AY ${targetYear}-${(targetYear + 1).toString().slice(-2)}`,
    dueDate: isTaxAuditMandatory ? `${targetYear}-10-31` : `${targetYear}-07-31`,
    status: "DOCUMENTS_AWAITED",
    assignedTo: article,
    reviewedBy: partner,
    priority: "HIGH",
    penaltyRisk: 0,
    accruingDailyPenalty: 0,
    missingDocumentsCount: 2,
    missingDocumentsList: ["AIS / Form 26AS Export", "Final P&L & Balance Sheet"],
    chaseCount: 0,
    pan,
    clientApprovalStatus: "PENDING",
    penaltyNote: "Sec 234F ₹5,000 late fee + Sec 234A 1%/month interest"
  });

  // 6. Corporate Secretarial (MCA/ROC): AOC-4, MGT-7, DIR-3 KYC
  if (isCorporate) {
    tasks.push({
      id: `TSK-ROC-AOC4-${cleanId}`,
      entityId,
      entityName,
      groupId,
      category: "ROC_MCA",
      title: "AOC-4 Financial Statements & Board Report",
      period: `FY ${targetYear - 1}-${targetYear.toString().slice(-2)}`,
      dueDate: `${targetYear}-10-30`,
      status: "PARTNER_SIGN_OFF",
      assignedTo: article,
      reviewedBy: partner,
      priority: "CRITICAL",
      penaltyRisk: 15000,
      accruingDailyPenalty: 100,
      missingDocumentsCount: 1,
      missingDocumentsList: ["Signed Board Report & AGM Minutes"],
      chaseCount: 1,
      lastChaseDate: `${targetYear}-11-04`,
      pan,
      cin: client.cin,
      clientApprovalStatus: "PENDING",
      penaltyNote: "Companies Act Sec 403: ₹100/day continuing default without ceiling"
    });

    tasks.push({
      id: `TSK-ROC-MGT7-${cleanId}`,
      entityId,
      entityName,
      groupId,
      category: "ROC_MCA",
      title: "MGT-7 Annual Secretarial Return",
      period: `FY ${targetYear - 1}-${targetYear.toString().slice(-2)}`,
      dueDate: `${targetYear}-11-29`,
      status: "IN_PREPARATION",
      assignedTo: article,
      reviewedBy: partner,
      priority: "HIGH",
      penaltyRisk: 10000,
      accruingDailyPenalty: 100,
      missingDocumentsCount: 1,
      missingDocumentsList: ["Shareholding Pattern as on March 31"],
      chaseCount: 0,
      pan,
      cin: client.cin,
      clientApprovalStatus: "PENDING",
      penaltyNote: "Companies Act Sec 92: ₹100/day continuing default"
    });

    tasks.push({
      id: `TSK-ROC-DIR3KYC-${cleanId}`,
      entityId,
      entityName,
      groupId,
      category: "ROC_MCA",
      title: "DIR-3 KYC Annual Director Verification",
      period: `${targetYear}`,
      dueDate: `${targetYear}-09-30`,
      status: "FILED_AND_COMPLETED",
      assignedTo: article,
      reviewedBy: partner,
      priority: "HIGH",
      penaltyRisk: 5000,
      accruingDailyPenalty: 0,
      missingDocumentsCount: 0,
      missingDocumentsList: [],
      chaseCount: 0,
      filingDate: `${targetYear}-09-25`,
      pan,
      clientApprovalStatus: "APPROVED",
      penaltyNote: "DIN deactivation + ₹5,000 late fee per director"
    });
  }

  // 7. LLP Secretarial: Form 11 & Form 8
  if (client.type === "LLP") {
    tasks.push({
      id: `TSK-LLP-FORM11-${cleanId}`,
      entityId,
      entityName,
      groupId,
      category: "ROC_MCA",
      title: "LLP Form 11 Annual Return",
      period: `FY ${targetYear - 1}-${targetYear.toString().slice(-2)}`,
      dueDate: `${targetYear}-05-30`,
      status: "FILED_AND_COMPLETED",
      assignedTo: article,
      reviewedBy: partner,
      priority: "MEDIUM",
      penaltyRisk: 5000,
      accruingDailyPenalty: 0,
      missingDocumentsCount: 0,
      missingDocumentsList: [],
      chaseCount: 0,
      filingDate: `${targetYear}-05-24`,
      pan,
      clientApprovalStatus: "APPROVED",
      penaltyNote: "LLP Act Sec 69: ₹100/day continuing default"
    });

    tasks.push({
      id: `TSK-LLP-FORM8-${cleanId}`,
      entityId,
      entityName,
      groupId,
      category: "ROC_MCA",
      title: "LLP Form 8 Statement of Account & Solvency",
      period: `FY ${targetYear - 1}-${targetYear.toString().slice(-2)}`,
      dueDate: `${targetYear}-10-30`,
      status: "PARTNER_SIGN_OFF",
      assignedTo: article,
      reviewedBy: partner,
      priority: "CRITICAL",
      penaltyRisk: 6000,
      accruingDailyPenalty: 100,
      missingDocumentsCount: 1,
      missingDocumentsList: ["Signed Solvency Declaration by Designated Partners"],
      chaseCount: 1,
      lastChaseDate: `${targetYear}-11-04`,
      pan,
      clientApprovalStatus: "PENDING",
      penaltyNote: "LLP Act Sec 69: ₹100/day continuing default"
    });
  }

  return tasks;
}
