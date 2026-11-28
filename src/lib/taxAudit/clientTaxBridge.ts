// ============================================================================
// UNIFIED PER-CLIENT + AY TAX & AUDIT AUTOMATION BRIDGE (LOCAL + SERVER SYNC)
// Automatically flows data between:
//   Schedule III (TB/P&L) + Bank Parser + GSTR-2B -> Form 3CD -> AIS -> ITR -> UDIN
// Scoped strictly by (clientId, assessmentYear) with zero dummy data.
// ============================================================================

import type {
  AuditOverrideLogEntry,
  CanonicalLedgerEntry,
  FilingVersionState,
  PriorYearCarryForward,
} from "./canonicalLedger";
import { recomputeClientTaxGraph, type TaxGraphOutput } from "./taxGraphEngine";

export interface ClientTaxBridgePayload {
  clientId: string;
  assessmentYear: string;
  // From Schedule III Trial Balance
  tbSyncedAt?: string;
  tbLedgersCount?: number;
  revenueFromOperations?: number;
  netProfitPerBooks?: number;
  penaltyDisallowance37?: number;
  negativeCashCount?: number;
  schedule3Ledgers?: any[];
  // From Bank Statement Parser (40A(3) & 269SS/T)
  bankSyncedAt?: string;
  bankCashOver10k40A3?: number;
  bankCashLoans269SS_T?: number;
  // From GSTR-2B / Purchase Register (Clause 44)
  gstSyncedAt?: string;
  gstRegisteredExpense44?: number;
  gstUnregisteredExpense44?: number;
  // From AIS / 26AS
  aisSyncedAt?: string;
  aisTdsTotal?: number;
  aisDividendAndInterest?: number;
  aisSavingsInterest?: number;
  aisStcg111A?: number;
  aisLtcg112A?: number;
  aisUnreportedRiskTotal?: number;
  aisRecords?: any[];
  // From TDS & TRACES
  tdsSyncedAt?: string;
  tdsChallans?: any[];
  tdsDeductees?: any[];
  tracesDefaults?: any[];
  // From Form 3CD
  form3cdSyncedAt?: string;
  form3cdTotalDisallowances?: number;
  form3cdStatus?: "NOT_STARTED" | "IN_PROGRESS" | "FINALIZED";
  form3cdClauses?: any[];
  form3cdIcds?: any;
  form3cdClause26?: any;
  form3cdClause32?: any;
  // From ITR & Direct Tax Schedules
  itrSyncedAt?: string;
  itrFormType?: string;
  itrTotalIncome?: number;
  itrNetPayableOrRefund?: number;
  regimeChoice?: string;
  regimeTaxSavings?: number;
  depreciationBlocks?: any[];
  capitalGainsTxns?: any[];
  form10ieaRecord?: any;
  foreignAssets?: any[];
  vdaTransactions?: any[];
  // Advance Tax & Challan 280
  advanceTaxQ1Paid?: number;
  advanceTaxQ2Paid?: number;
  advanceTaxQ3Paid?: number;
  advanceTaxQ4Paid?: number;
  selfAssessmentTaxPaid?: number;
  // Engagement Letters (SA 210)
  engagementLetters?: any[];
  // Canonical Ledger, Prior-Year Lock, DAG & SQC-1 Governance
  versionState?: FilingVersionState;
  priorYearCarryForward?: PriorYearCarryForward;
  canonicalLedger?: CanonicalLedgerEntry[];
  graphOutput?: TaxGraphOutput;
  auditOverrides?: AuditOverrideLogEntry[];
  clientSignedOffAt?: string;
  udinNumber?: string;
  udinLoggedAt?: string;
}

const BRIDGE_STORAGE_PREFIX = "bt_tax_bridge_v1::";
export const TAX_BRIDGE_EVENT = "bt_tax_bridge_updated";

function getBridgeKey(clientId: string, ay: string): string {
  return `${BRIDGE_STORAGE_PREFIX}${clientId}::${ay}`;
}

export function readClientTaxBridge(clientId: string, ay: string): ClientTaxBridgePayload {
  if (typeof window === "undefined" || !clientId) {
    return { clientId, assessmentYear: ay };
  }
  try {
    const raw = localStorage.getItem(getBridgeKey(clientId, ay));
    if (!raw) return { clientId, assessmentYear: ay };
    return { clientId, assessmentYear: ay, ...JSON.parse(raw) };
  } catch {
    return { clientId, assessmentYear: ay };
  }
}

export function writeClientTaxBridge(
  clientId: string,
  ay: string,
  patch: Partial<ClientTaxBridgePayload>
): ClientTaxBridgePayload {
  const existing = readClientTaxBridge(clientId, ay);
  const merged: ClientTaxBridgePayload = {
    ...existing,
    ...patch,
    clientId,
    assessmentYear: ay,
  };
  const next: ClientTaxBridgePayload = {
    ...merged,
    graphOutput: recomputeClientTaxGraph(merged),
  };
  if (typeof window !== "undefined" && clientId) {
    try {
      localStorage.setItem(getBridgeKey(clientId, ay), JSON.stringify(next));
      window.dispatchEvent(
        new CustomEvent(TAX_BRIDGE_EVENT, { detail: { clientId, assessmentYear: ay, payload: next } })
      );
      // Persist to server asynchronously for cross-machine Article -> Partner sync
      fetch("/api/tax-audit/workspace", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(next),
      }).catch(() => {});
    } catch {}
  }
  return next;
}

export async function syncClientTaxBridgeFromServer(
  clientId: string,
  ay: string
): Promise<ClientTaxBridgePayload> {
  const local = readClientTaxBridge(clientId, ay);
  if (typeof window === "undefined" || !clientId) return local;
  try {
    const res = await fetch(
      `/api/tax-audit/workspace?clientId=${encodeURIComponent(clientId)}&ay=${encodeURIComponent(ay)}`,
      { credentials: "include" }
    );
    if (!res.ok) return local;
    const json = await res.json();
    if (json?.success && json.payload) {
      const merged = { ...local, ...json.payload, clientId, assessmentYear: ay };
      localStorage.setItem(getBridgeKey(clientId, ay), JSON.stringify(merged));
      window.dispatchEvent(
        new CustomEvent(TAX_BRIDGE_EVENT, { detail: { clientId, assessmentYear: ay, payload: merged } })
      );
      return merged;
    }
  } catch {}
  return local;
}

export function logTaxAuditOverride(
  clientId: string,
  ay: string,
  entityName: string,
  entry: Omit<AuditOverrideLogEntry, "id" | "timestamp">
): void {
  const existing = readClientTaxBridge(clientId, ay);
  const fullEntry: AuditOverrideLogEntry = {
    ...entry,
    id: `ovr-${Date.now()}`,
    timestamp: new Date().toISOString(),
  };
  const prevLogs = Array.isArray(existing.auditOverrides) ? existing.auditOverrides : [];
  writeClientTaxBridge(clientId, ay, {
    auditOverrides: [fullEntry, ...prevLogs].slice(0, 100),
  });
  if (typeof window !== "undefined") {
    fetch("/api/audit-trail", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        entityId: clientId,
        entityName,
        action: `TAX_OVERRIDE_${entry.module}`,
        details: `${entry.field}: ${entry.oldValue} -> ${entry.newValue} (${entry.reason || "Manual Review"})`,
        category: "TAX_AUDIT",
      }),
    }).catch(() => {});
  }
}
