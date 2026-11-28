// ============================================================================
// CANONICAL LEDGER & PRIOR-YEAR CARRY-FORWARD LOCK
// Normalizes Tally, Bank, AIS, GST & Prior-Year ITR/3CD JSON into one
// deterministic per-(clientId, assessmentYear) data model.
// ============================================================================

export type FilingVersionState =
  | "DRAFT"
  | "ARTICLE_REVIEW"
  | "PARTNER_APPROVED"
  | "FILED_LOCKED";

export interface CanonicalLedgerEntry {
  id: string;
  source: "TALLY_TB" | "BANK_PARSER" | "AIS_26AS" | "GSTR_2B" | "MANUAL";
  ledgerName: string;
  schedule3HeadId?: string;
  taxRuleTag?: "NONE" | "SEC_37" | "SEC_40A_IA" | "SEC_40A_3" | "SEC_43B" | "SEC_43B_H" | "SEC_269SS_T" | "SEC_115BBH";
  tdsSection?: string;
  gstin?: string;
  amountInr: number;
  balanceType: "DR" | "CR";
  updatedAt: string;
}

export interface PriorYearCarryForward {
  importedFromAy: string;
  importedAt: string;
  openingWdvBlocks: Array<{
    id: string;
    assetClass: string;
    ratePercent: number;
    openingWdv: number;
  }>;
  broughtForwardLosses: Array<{
    lossAy: string;
    head: "BUSINESS" | "UNABSORBED_DEPN" | "STCL" | "LTCL";
    amountInr: number;
  }>;
  matAmtCreditAvailable: number;
  priorForm10ieaOptOuts: string[];
}

export interface AuditOverrideLogEntry {
  id: string;
  timestamp: string;
  userName: string;
  role: string;
  module: "SCHEDULE_3" | "FORM_3CD" | "ITR_ENGINE" | "TDS" | "AIS";
  field: string;
  oldValue: string;
  newValue: string;
  reason: string;
}

export interface PreAuditAlert {
  id: string;
  severity: "CRITICAL" | "WARNING" | "INFO";
  code: string;
  title: string;
  detail: string;
  targetTab: "ais-analyzer" | "pillar-three-audit" | "pillar-five-tds" | "schedule3-audit" | "pillar-two-tax";
  amountImpactInr: number;
}

export interface CbdtValidationIssue {
  code: string;
  severity: "ERROR" | "WARNING";
  field: string;
  message: string;
}

export interface PriorYearParseResult {
  success: boolean;
  carryForward?: PriorYearCarryForward;
  errors: string[];
}

/**
 * Parses an official prior-year ITR JSON or Form 3CD JSON export and extracts
 * Opening WDV (Sec 32), Brought-Forward Losses (Schedule CFL / Clause 32),
 * MAT/AMT credit, and Form 10-IEA history.
 */
export function parsePriorYearTaxJson(rawJson: string, currentAy: string): PriorYearParseResult {
  try {
    const parsed = JSON.parse(rawJson);
    const openingWdvBlocks: PriorYearCarryForward["openingWdvBlocks"] = [];
    const broughtForwardLosses: PriorYearCarryForward["broughtForwardLosses"] = [];
    const priorForm10ieaOptOuts: string[] = [];
    let matAmtCreditAvailable = 0;

    // 1. Direct BrainTaxes / Form 3CD / Schedule DPM structure
    const blocks =
      parsed?.depreciationBlocks ||
      parsed?.scheduleDPM?.blocks ||
      parsed?.ITR?.ITR3?.ScheduleDPM?.Block ||
      parsed?.ITR?.ITR6?.ScheduleDPM?.Block ||
      [];

    if (Array.isArray(blocks)) {
      blocks.forEach((b: any, idx: number) => {
        const closing = Number(b.closingWdv ?? b.WrittenDownValEnd ?? b.wdvEnd ?? 0);
        if (closing > 0 || b.assetClass || b.AssetName) {
          openingWdvBlocks.push({
            id: `py-wdv-${idx}-${Date.now()}`,
            assetClass: String(b.assetClass || b.AssetName || `Asset Block ${idx + 1}`),
            ratePercent: Number(b.ratePercent ?? b.Rate ?? 15),
            openingWdv: Math.max(0, closing),
          });
        }
      });
    }

    // 2. Brought-forward losses (Schedule CFL / Clause 32)
    const losses =
      parsed?.broughtForwardLosses ||
      parsed?.scheduleCFL?.losses ||
      parsed?.clause32?.losses ||
      [];
    if (Array.isArray(losses)) {
      losses.forEach((l: any) => {
        const amt = Number(l.amountInr ?? l.lossCarryForward ?? l.Amount ?? 0);
        if (amt > 0) {
          broughtForwardLosses.push({
            lossAy: String(l.lossAy || l.assessmentYear || "Prior AY"),
            head: (l.head as any) || "BUSINESS",
            amountInr: amt,
          });
        }
      });
    }

    // 3. MAT / AMT Credit
    matAmtCreditAvailable = Number(
      parsed?.matAmtCreditAvailable ??
        parsed?.scheduleMATC?.creditCarriedForward ??
        parsed?.scheduleAMTC?.creditCarriedForward ??
        0
    );

    // 4. Form 10-IEA history
    if (parsed?.form10ieaRecord?.optOut && parsed?.assessmentYear) {
      priorForm10ieaOptOuts.push(String(parsed.assessmentYear));
    }
    if (Array.isArray(parsed?.priorForm10ieaOptOuts)) {
      parsed.priorForm10ieaOptOuts.forEach((y: any) => priorForm10ieaOptOuts.push(String(y)));
    }

    const importedFromAy = String(parsed?.assessmentYear || parsed?.ay || "Prior AY");

    return {
      success: true,
      carryForward: {
        importedFromAy: importedFromAy === currentAy ? "Prior AY" : importedFromAy,
        importedAt: new Date().toISOString(),
        openingWdvBlocks,
        broughtForwardLosses,
        matAmtCreditAvailable,
        priorForm10ieaOptOuts: Array.from(new Set(priorForm10ieaOptOuts)),
      },
      errors: [],
    };
  } catch (err: any) {
    return {
      success: false,
      errors: [err?.message || "Invalid JSON format"],
    };
  }
}
