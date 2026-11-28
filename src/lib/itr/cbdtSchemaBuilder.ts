// ============================================================================
// OFFICIAL CBDT SCHEMA BUILDER & PRE-FILING VALIDATOR (ITR-1..7 & FORM 3CD)
// Generates structured CBDT-aligned JSON and catches schema errors before upload.
// ============================================================================

import type { ClientTaxBridgePayload } from "@/lib/taxAudit/clientTaxBridge";
import type { CbdtValidationIssue } from "@/lib/taxAudit/canonicalLedger";

export type CbdtItrFormType = "ITR-1" | "ITR-2" | "ITR-3" | "ITR-4" | "ITR-5" | "ITR-6" | "ITR-7";

export interface CbdtSchemaBuildInput {
  pan: string;
  assesseeName: string;
  entityType: string;
  assessmentYear: string;
  financialYear: string;
  bridge: ClientTaxBridgePayload;
}

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

export function resolveCbdtItrForm(entityType: string, bridge: ClientTaxBridgePayload): CbdtItrFormType {
  if (bridge.itrFormType && /^ITR-[1-7]$/.test(bridge.itrFormType)) {
    return bridge.itrFormType as CbdtItrFormType;
  }
  switch (entityType) {
    case "PVT_LTD":
    case "PUBLIC_LTD":
      return "ITR-6";
    case "LLP":
    case "PARTNERSHIP":
      return "ITR-5";
    case "TRUST_NGO":
      return "ITR-7";
    default:
      return Number(bridge.netProfitPerBooks || 0) !== 0 || Number(bridge.revenueFromOperations || 0) > 0
        ? "ITR-3"
        : "ITR-2";
  }
}

export function validateCbdtItrInput(input: CbdtSchemaBuildInput): CbdtValidationIssue[] {
  const issues: CbdtValidationIssue[] = [];
  const pan = (input.pan || "").trim().toUpperCase();

  if (!PAN_REGEX.test(pan)) {
    issues.push({
      code: "INVALID_PAN",
      severity: "ERROR",
      field: "Assessee PAN",
      message: `PAN "${input.pan || "EMPTY"}" does not match CBDT 10-character format (AAAAA9999A).`,
    });
  }

  if (!/^\d{4}-\d{2}$/.test(input.assessmentYear)) {
    issues.push({
      code: "INVALID_AY",
      severity: "ERROR",
      field: "Assessment Year",
      message: `Assessment Year "${input.assessmentYear}" must be YYYY-YY (e.g. 2027-28).`,
    });
  }

  if (!input.bridge.itrSyncedAt && !input.bridge.tbSyncedAt) {
    issues.push({
      code: "NO_COMPUTATION",
      severity: "ERROR",
      field: "Income Computation",
      message: "Run and lock ITR computation or Trial Balance before generating CBDT JSON.",
    });
  }

  const ledgers = Array.isArray(input.bridge.schedule3Ledgers) ? input.bridge.schedule3Ledgers : [];
  if (ledgers.length > 0) {
    const dr = ledgers.filter((l: any) => l.balanceType === "DR").reduce((s: number, l: any) => s + Number(l.closingBalance || 0), 0);
    const cr = ledgers.filter((l: any) => l.balanceType === "CR").reduce((s: number, l: any) => s + Number(l.closingBalance || 0), 0);
    if (Math.abs(dr - cr) >= 1) {
      issues.push({
        code: "TB_UNBALANCED",
        severity: "ERROR",
        field: "Schedule III Trial Balance",
        message: `Trial Balance is out of balance by ₹${Math.abs(dr - cr).toLocaleString("en-IN")}.`,
      });
    }
  }

  if (Number(input.bridge.aisUnreportedRiskTotal || 0) > 0) {
    issues.push({
      code: "AIS_UNRESOLVED",
      severity: "WARNING",
      field: "AIS / SFT Reconciliation",
      message: `₹${Number(input.bridge.aisUnreportedRiskTotal).toLocaleString("en-IN")} flagged in AIS may cause Sec 143(1)(a) adjustment.`,
    });
  }

  return issues;
}

export function buildCbdtItrJson(input: CbdtSchemaBuildInput) {
  const form = resolveCbdtItrForm(input.entityType, input.bridge);
  const issues = validateCbdtItrInput(input);
  const b = input.bridge;

  const formKey = form.replace("-", "");
  const json = {
    ITR: {
      [formKey]: {
        CreationInfo: {
          SWVersionNo: "2.0",
          SWCreatedBy: "SW_BRAINS_AND_TAXES",
          XMLCreatedBy: "SW_BRAINS_AND_TAXES",
          XMLCreationDate: new Date().toISOString().split("T")[0],
          IntermediaryCity: "India",
        },
        Form_ITR: {
          FormName: form,
          Description: `Official CBDT ${form} Schema Payload`,
          AssessmentYear: input.assessmentYear,
          SchemaVer: "Ver1.0",
        },
        PersonalInfo: {
          AssesseeName: { FirstName: input.assesseeName },
          PAN: (input.pan || "").trim().toUpperCase(),
          Status: input.entityType,
        },
        FilingStatus: {
          ReturnFileSec: 11,
          OptOutNewTaxRegime: b.form10ieaRecord?.optOut ? "Y" : "N",
          Form10IEAAckNo: b.form10ieaRecord?.ackNumber || undefined,
          Form10IEADate: b.form10ieaRecord?.filingDate || undefined,
        },
        ScheduleBP: {
          ProfitBeforeTax: Number(b.netProfitPerBooks || 0),
          Disallowances3CD: Number(b.form3cdTotalDisallowances || 0),
          Sec32Depreciation: Number(b.graphOutput?.totalSec32Depreciation || 0),
          NetPGBP: Number(b.graphOutput?.adjustedBusinessProfit || 0),
        },
        ScheduleDPM: {
          Blocks: Array.isArray(b.depreciationBlocks) ? b.depreciationBlocks : [],
        },
        ScheduleCG: {
          Transactions: Array.isArray(b.capitalGainsTxns) ? b.capitalGainsTxns : [],
          TotalCapitalGainsTax: Number(b.graphOutput?.totalCgTax || 0),
        },
        ScheduleFA: {
          ForeignAssets: Array.isArray(b.foreignAssets) ? b.foreignAssets : [],
        },
        ScheduleVDA: {
          Transactions: Array.isArray(b.vdaTransactions) ? b.vdaTransactions : [],
          NetVdaTax: Number(b.graphOutput?.totalVdaTax || 0),
        },
        ScheduleIT: {
          AdvanceTaxQ1: Number(b.advanceTaxQ1Paid || 0),
          AdvanceTaxQ2: Number(b.advanceTaxQ2Paid || 0),
          AdvanceTaxQ3: Number(b.advanceTaxQ3Paid || 0),
          AdvanceTaxQ4: Number(b.advanceTaxQ4Paid || 0),
          SelfAssessmentTax: Number(b.selfAssessmentTaxPaid || 0),
        },
        ScheduleTDS: {
          TotalTdsClaimed: Number(b.aisTdsTotal || 0),
        },
        PartB_TI_TTI: {
          TotalIncome: Number(b.itrTotalIncome || 0),
          NetPayableOrRefund: Number(b.itrNetPayableOrRefund || 0),
          Regime: b.regimeChoice || "Sec 115BAC",
        },
        Verification: {
          UDIN: b.udinNumber || undefined,
        },
      },
    },
  };

  return { form, issues, isValid: issues.every((i) => i.severity !== "ERROR"), json };
}
