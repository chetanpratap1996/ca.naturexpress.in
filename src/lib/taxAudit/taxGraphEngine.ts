// ============================================================================
// DETERMINISTIC TAX COMPUTATION DAG (Directed Acyclic Graph)
// Any change to Schedule III TB, Bank, AIS, TDS, Sec 32, or Form 3CD
// automatically recomputes downstream nodes & 3-Way Pre-Audit Alerts.
// ============================================================================

import type { ClientTaxBridgePayload } from "./clientTaxBridge";
import type { CbdtValidationIssue, PreAuditAlert } from "./canonicalLedger";

export interface TaxGraphOutput {
  recomputedAt: string;
  totalSec32Depreciation: number;
  total3cdDisallowances: number;
  adjustedBusinessProfit: number;
  totalCgTax: number;
  totalVdaTax: number;
  aisVsBooksRevenueDelta: number;
  preAuditAlerts: PreAuditAlert[];
  cbdtValidationIssues: CbdtValidationIssue[];
  isCbdtSchemaReady: boolean;
}

/**
 * Pure deterministic DAG evaluation over ClientTaxBridgePayload.
 * Runs in < 5ms whenever any upstream node mutates.
 */
export function recomputeClientTaxGraph(payload: ClientTaxBridgePayload): TaxGraphOutput {
  // Node 1: Sec 32 Depreciation
  const depnBlocks = Array.isArray(payload.depreciationBlocks) ? payload.depreciationBlocks : [];
  const totalSec32Depreciation = depnBlocks.reduce((sum: number, b: any) => {
    const open = Number(b.openingWdv || 0);
    const addMore = Number(b.addMore180 || 0);
    const addLess = Number(b.addLess180 || 0);
    const del = Number(b.deletions || 0);
    const rate = Number(b.ratePercent || 0);
    const fullBase = Math.max(0, open + addMore - del);
    return sum + Math.round((fullBase * rate) / 100 + (addLess * rate) / 200);
  }, 0);

  // Node 2: Form 3CD Disallowances
  const clauses = Array.isArray(payload.form3cdClauses) ? payload.form3cdClauses : [];
  const clauseSum = clauses.reduce((sum: number, c: any) => sum + (Number(c.disallowanceAmount) || 0), 0);
  const total3cdDisallowances =
    clauses.length > 0
      ? clauseSum
      : Number(payload.form3cdTotalDisallowances || 0) ||
        Number(payload.penaltyDisallowance37 || 0) + Number(payload.bankCashOver10k40A3 || 0);

  // Node 3: Adjusted PGBP
  const bookProfit = Number(payload.netProfitPerBooks || 0);
  const adjustedBusinessProfit = bookProfit + total3cdDisallowances - totalSec32Depreciation;

  // Node 4: Capital Gains & VDA
  const cgTxns = Array.isArray(payload.capitalGainsTxns) ? payload.capitalGainsTxns : [];
  const manualStcg = cgTxns.filter((t: any) => t.section === "111A").reduce((s: number, t: any) => s + (Number(t.saleValue || 0) - Number(t.costOfAcq || 0)), 0);
  const manualLtcg112a = cgTxns.filter((t: any) => t.section === "112A").reduce((s: number, t: any) => s + (Number(t.saleValue || 0) - Number(t.costOfAcq || 0)), 0);
  const manualLtcg112 = cgTxns.filter((t: any) => t.section === "112").reduce((s: number, t: any) => s + (Number(t.saleValue || 0) - Number(t.costOfAcq || 0)), 0);
  const totalStcg = Math.max(0, manualStcg + Number(payload.aisStcg111A || 0));
  const totalLtcg112A = Math.max(0, manualLtcg112a + Number(payload.aisLtcg112A || 0) - 125000);
  const totalCgTax = Math.round(totalStcg * 0.2 + totalLtcg112A * 0.125 + Math.max(0, manualLtcg112) * 0.125);

  const vdaTxns = Array.isArray(payload.vdaTransactions) ? payload.vdaTransactions : [];
  const vdaGains = vdaTxns.reduce((s: number, t: any) => s + Math.max(0, Number(t.saleValue || 0) - Number(t.costOfAcq || 0)), 0);
  const vdaTds = vdaTxns.reduce((s: number, t: any) => s + Number(t.tds194S || 0), 0);
  const totalVdaTax = Math.max(0, Math.round(vdaGains * 0.3) - vdaTds);

  // Node 5: Autonomous 3-Way Pre-Audit Alerts (Books vs AIS/26AS vs Bank vs TDS)
  const preAuditAlerts: PreAuditAlert[] = [];
  const aisRecords = Array.isArray(payload.aisRecords) ? payload.aisRecords : [];
  const aisGrossReported = aisRecords
    .filter((r: any) => r.sourceType === "TDS_26AS")
    .reduce((s: number, r: any) => s + Number(r.reportedAmount || 0), 0);
  const booksRev = Number(payload.revenueFromOperations || 0);
  const aisVsBooksRevenueDelta = aisGrossReported > 0 && booksRev > 0 ? Math.abs(aisGrossReported - booksRev) : 0;

  if (aisVsBooksRevenueDelta > 1000) {
    preAuditAlerts.push({
      id: "ALERT-3WAY-AIS-BOOKS",
      severity: "CRITICAL",
      code: "AIS_BOOKS_DELTA",
      title: "AIS / 26AS vs Books Turnover Mismatch",
      detail: `26AS/AIS receipts (${aisGrossReported.toLocaleString("en-IN")}) differ from Schedule III Revenue (${booksRev.toLocaleString("en-IN")}) by ₹${aisVsBooksRevenueDelta.toLocaleString("en-IN")}.`,
      targetTab: "ais-analyzer",
      amountImpactInr: aisVsBooksRevenueDelta,
    });
  }

  if (Number(payload.aisUnreportedRiskTotal || 0) > 0) {
    preAuditAlerts.push({
      id: "ALERT-AIS-UNREPORTED",
      severity: "CRITICAL",
      code: "AIS_UNREPORTED_INCOME",
      title: "Unreported AIS / SFT Income Flagged",
      detail: `₹${Number(payload.aisUnreportedRiskTotal).toLocaleString("en-IN")} flagged in AIS/SFT requires reconciliation before ITR filing.`,
      targetTab: "ais-analyzer",
      amountImpactInr: Number(payload.aisUnreportedRiskTotal),
    });
  }

  if (Number(payload.bankCashOver10k40A3 || 0) > 0) {
    preAuditAlerts.push({
      id: "ALERT-40A3-CASH",
      severity: "WARNING",
      code: "SEC_40A3_CASH",
      title: "Sec 40A(3) Cash Payments > ₹10,000",
      detail: `₹${Number(payload.bankCashOver10k40A3).toLocaleString("en-IN")} detected in Bank/Cash statements. Verify Clause 21(d) disallowance.`,
      targetTab: "pillar-three-audit",
      amountImpactInr: Number(payload.bankCashOver10k40A3),
    });
  }

  if (Number(payload.bankCashLoans269SS_T || 0) > 0) {
    preAuditAlerts.push({
      id: "ALERT-269SS-T",
      severity: "CRITICAL",
      code: "SEC_269SS_269T",
      title: "Sec 269SS / 269T Cash Loan Risk",
      detail: `₹${Number(payload.bankCashLoans269SS_T).toLocaleString("en-IN")} cash loan/repayment >= ₹20,000 detected for Clause 31.`,
      targetTab: "pillar-three-audit",
      amountImpactInr: Number(payload.bankCashLoans269SS_T),
    });
  }

  const tracesDefaults = Array.isArray(payload.tracesDefaults) ? payload.tracesDefaults : [];
  const uncuredDefaults = tracesDefaults.filter((d: any) => !d.isCured);
  if (uncuredDefaults.length > 0) {
    const demandSum = uncuredDefaults.reduce((s: number, d: any) => s + Number(d.demandAmount || 0), 0);
    preAuditAlerts.push({
      id: "ALERT-TRACES-DEFAULTS",
      severity: "WARNING",
      code: "TRACES_DEFAULT_OPEN",
      title: `${uncuredDefaults.length} Open TRACES Default(s)`,
      detail: `Resolve C1/C2/C9 defaults (Demand: ₹${demandSum.toLocaleString("en-IN")}) before Form 3CD Clause 34 sign-off.`,
      targetTab: "pillar-five-tds",
      amountImpactInr: demandSum,
    });
  }

  if (Number(payload.negativeCashCount || 0) > 0) {
    preAuditAlerts.push({
      id: "ALERT-NEG-CASH",
      severity: "CRITICAL",
      code: "NEGATIVE_CASH_LEDGER",
      title: "Negative Cash Balance Detected in TB",
      detail: `${payload.negativeCashCount} cash ledger anomaly detected in Schedule III Trial Balance.`,
      targetTab: "schedule3-audit",
      amountImpactInr: 0,
    });
  }

  // Node 6: CBDT Pre-Filing Schema Validator
  const cbdtValidationIssues: CbdtValidationIssue[] = [];
  if (!payload.tbSyncedAt && !payload.itrSyncedAt) {
    cbdtValidationIssues.push({
      code: "MISSING_COMPUTATION",
      severity: "ERROR",
      field: "ITR / Trial Balance",
      message: "Complete ITR Computation or Trial Balance ingestion before JSON export.",
    });
  }
  if (payload.form3cdSyncedAt && clauses.some((c: any) => c.status === "QUALIFIED" && !String(c.notes || "").trim())) {
    cbdtValidationIssues.push({
      code: "3CD_NOTE_REQUIRED",
      severity: "ERROR",
      field: "Form 3CD Qualified Clauses",
      message: "Every qualified Form 3CD clause must include an audit working-paper note.",
    });
  }
  if (Number(payload.aisUnreportedRiskTotal || 0) > 0) {
    cbdtValidationIssues.push({
      code: "AIS_MISMATCH_WARNING",
      severity: "WARNING",
      field: "AIS / 26AS",
      message: "Unresolved AIS/SFT discrepancy may trigger Sec 143(1)(a) intimation.",
    });
  }

  return {
    recomputedAt: new Date().toISOString(),
    totalSec32Depreciation,
    total3cdDisallowances,
    adjustedBusinessProfit,
    totalCgTax,
    totalVdaTax,
    aisVsBooksRevenueDelta,
    preAuditAlerts,
    cbdtValidationIssues,
    isCbdtSchemaReady: cbdtValidationIssues.every((i) => i.severity !== "ERROR"),
  };
}
