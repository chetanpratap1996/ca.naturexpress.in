import { EntityType } from "@/lib/types";

export interface ComplianceRequirement {
  code: string;
  title: string;
  governingAct: string;
  frequency: "MONTHLY" | "QUARTERLY" | "ANNUAL" | "EVENT_BASED";
  dueDateDescription: string;
  penaltyClause: string;
}

export interface VaultCategoryConfig {
  id: string;
  name: string;
  description: string;
  requiredFileTypes: string[];
  mandatoryForFiling: boolean;
}

export interface EntityDnaProfile {
  type: EntityType;
  label: string;
  governingBody: string;
  primaryIdentifierLabel: string; // CIN, LLPIN, PAN, REG_NO
  taxReturnForm: string; // ITR-6, ITR-5, ITR-3, ITR-7
  mandatoryRequirements: ComplianceRequirement[];
  vaultCategories: VaultCategoryConfig[];
  caroApplicability: boolean;
  statutoryAuditMandatory: boolean;
}

export const ENTITY_DNA_REGISTRY: Record<EntityType, EntityDnaProfile> = {
  PVT_LTD: {
    type: "PVT_LTD",
    label: "Private Limited Company",
    governingBody: "Ministry of Corporate Affairs (MCA) & Income Tax Dept",
    primaryIdentifierLabel: "CIN (Corporate Identification Number)",
    taxReturnForm: "ITR-6",
    caroApplicability: true,
    statutoryAuditMandatory: true,
    mandatoryRequirements: [
      {
        code: "ROC_AOC4",
        title: "AOC-4 (Financial Statements & Board Report)",
        governingAct: "Section 137, Companies Act 2013",
        frequency: "ANNUAL",
        dueDateDescription: "Within 30 days of AGM (30th October)",
        penaltyClause: "₹100/day per form continuing default for company + directors"
      },
      {
        code: "ROC_MGT7",
        title: "MGT-7 / MGT-7A (Annual Return)",
        governingAct: "Section 92, Companies Act 2013",
        frequency: "ANNUAL",
        dueDateDescription: "Within 60 days of AGM (29th November)",
        penaltyClause: "₹100/day continuing default without ceiling"
      },
      {
        code: "ROC_DIR3_KYC",
        title: "DIR-3 KYC / Web-KYC (Director Identification Number)",
        governingAct: "Rule 12A, Companies (Appointment and Qualification) Rules",
        frequency: "ANNUAL",
        dueDateDescription: "30th September every year",
        penaltyClause: "DIN deactivation + ₹5,000 late fee per director"
      },
      {
        code: "ROC_DPT3",
        title: "DPT-3 (Return of Deposits / Non-Deposit Loans)",
        governingAct: "Rule 16, Companies (Acceptance of Deposits) Rules",
        frequency: "ANNUAL",
        dueDateDescription: "30th June every year",
        penaltyClause: "Minimum ₹1 Lakh up to ₹10 Lakhs fine on company"
      },
      {
        code: "ROC_MSME1",
        title: "MSME-1 (Half-Yearly Overdue Return)",
        governingAct: "Order 2019 under Section 405, Companies Act 2013",
        frequency: "QUARTERLY",
        dueDateDescription: "30th April & 31st October",
        penaltyClause: "₹20,000 fine on company and directors"
      }
    ],
    vaultCategories: [
      {
        id: "ROC_DOCS",
        name: "ROC & Secretarial Registers",
        description: "Incorporation Cert, MOA/AOA, Statutory Registers, Share Certificates",
        requiredFileTypes: [".pdf"],
        mandatoryForFiling: true
      },
      {
        id: "BOARD_MINUTES",
        name: "Board & AGM Minute Books",
        description: "Signed minutes of all quarterly board meetings and AGM notices",
        requiredFileTypes: [".pdf"],
        mandatoryForFiling: true
      },
      {
        id: "FINANCIALS",
        name: "Audited Financials & CARO Notes",
        description: "Balance sheet, P&L, Notes to Accounts with UDIN certification",
        requiredFileTypes: [".pdf", ".xlsx"],
        mandatoryForFiling: true
      },
      {
        id: "DIRECTOR_KYC",
        name: "Director KYC & DSC Register",
        description: "PAN, Aadhaar, Passport copies and DSC expiry records",
        requiredFileTypes: [".pdf", ".jpg"],
        mandatoryForFiling: true
      }
    ]
  },

  LLP: {
    type: "LLP",
    label: "Limited Liability Partnership",
    governingBody: "Ministry of Corporate Affairs (MCA)",
    primaryIdentifierLabel: "LLPIN (LLP Identification Number)",
    taxReturnForm: "ITR-5",
    caroApplicability: false,
    statutoryAuditMandatory: false, // Mandatory only if turnover > 40L or contribution > 25L
    mandatoryRequirements: [
      {
        code: "LLP_FORM_11",
        title: "Form 11 (Annual Return of LLP)",
        governingAct: "Rule 25(1), LLP Rules 2009",
        frequency: "ANNUAL",
        dueDateDescription: "30th May every year (within 60 days of FY close)",
        penaltyClause: "₹100/day continuing default per day"
      },
      {
        code: "LLP_FORM_8",
        title: "Form 8 (Statement of Account & Solvency)",
        governingAct: "Rule 24, LLP Rules 2009",
        frequency: "ANNUAL",
        dueDateDescription: "30th October (within 30 days from 6 months of FY end)",
        penaltyClause: "₹100/day continuing default"
      },
      {
        code: "ROC_DIR3_KYC",
        title: "DIR-3 KYC for Designated Partners (DPIN)",
        governingAct: "Rule 12A, Appointment Rules",
        frequency: "ANNUAL",
        dueDateDescription: "30th September",
        penaltyClause: "DPIN deactivation + ₹5,000 late fee"
      }
    ],
    vaultCategories: [
      {
        id: "LLP_AGREEMENT",
        name: "LLP Agreement & Supplemental Deeds",
        description: "Original agreement stamped by state government & subsequent amendments",
        requiredFileTypes: [".pdf"],
        mandatoryForFiling: true
      },
      {
        id: "PARTNER_CONTRIBUTION",
        name: "Partner Capital Accounts & Profit Ratios",
        description: "Capital ledgers, drawing schedules, and profit-sharing ratios",
        requiredFileTypes: [".xlsx", ".pdf"],
        mandatoryForFiling: true
      }
    ]
  },

  PARTNERSHIP: {
    type: "PARTNERSHIP",
    label: "Traditional Partnership Firm",
    governingBody: "Registrar of Firms (ROF) & Income Tax Department",
    primaryIdentifierLabel: "Firm PAN & RoF Registration Number",
    taxReturnForm: "ITR-5",
    caroApplicability: false,
    statutoryAuditMandatory: false,
    mandatoryRequirements: [
      {
        code: "TAX_AUDIT_3CB",
        title: "Form 3CB-3CD (Tax Audit u/s 44AB)",
        governingAct: "Section 44AB, Income Tax Act 1961",
        frequency: "ANNUAL",
        dueDateDescription: "30th September (or 31st October if audit applies)",
        penaltyClause: "0.5% of turnover or ₹1,50,000 u/s 271B"
      },
      {
        code: "SEC_40B_CHECK",
        title: "Section 40(b) Partner Remuneration Limiter",
        governingAct: "Section 40(b), Income Tax Act 1961",
        frequency: "ANNUAL",
        dueDateDescription: "Prior to finalizing partnership tax computation",
        penaltyClause: "Excess partner remuneration disallowed and added to firm taxable income"
      }
    ],
    vaultCategories: [
      {
        id: "PARTNERSHIP_DEED",
        name: "Notarized Partnership Deed",
        description: "Deed clearly specifying interest rate (<= 12%) and remuneration clauses",
        requiredFileTypes: [".pdf"],
        mandatoryForFiling: true
      },
      {
        id: "PARTNER_TAX_PACKS",
        name: "Partner Individual Returns & Capital Statements",
        description: "Schedule of interest and remuneration credited to individual partner PANs",
        requiredFileTypes: [".pdf"],
        mandatoryForFiling: false
      }
    ]
  },

  TRUST_NGO: {
    type: "TRUST_NGO",
    label: "Charitable Trust / Section 8 NGO",
    governingBody: "Income Tax Exemptions Wing & Charity Commissioner",
    primaryIdentifierLabel: "12AB Unique Registration Number (URN)",
    taxReturnForm: "ITR-7",
    caroApplicability: false,
    statutoryAuditMandatory: true,
    mandatoryRequirements: [
      {
        code: "FORM_10B_10BB",
        title: "Form 10B / Form 10BB (Audit Report for Charitable Trusts)",
        governingAct: "Section 12A(1)(b) / 10(23C), Income Tax Act",
        frequency: "ANNUAL",
        dueDateDescription: "One month prior to ITR due date (30th September)",
        penaltyClause: "Loss of Section 11/12 tax exemption, taxed at Maximum Marginal Rate (30%+)"
      },
      {
        code: "FORM_10BD",
        title: "Form 10BD (Statement of Donations for 80G Certificates)",
        governingAct: "Section 80G(5)(viii), Income Tax Act",
        frequency: "ANNUAL",
        dueDateDescription: "31st May following the financial year",
        penaltyClause: "₹200/day late fee u/s 234G + penalty up to ₹1,00,000 u/s 271K"
      },
      {
        code: "FCRA_RETURN",
        title: "FC-4 Return (Foreign Contribution Regulation Act)",
        governingAct: "Section 18, FCRA 2010 (Ministry of Home Affairs)",
        frequency: "ANNUAL",
        dueDateDescription: "31st December",
        penaltyClause: "Cancellation of FCRA license and freezing of SBI New Delhi FCRA A/c"
      }
    ],
    vaultCategories: [
      {
        id: "TRUST_REGISTRATION",
        name: "12AB & 80G Final Orders",
        description: "Form 10AC/10AD orders issued by CIT (Exemptions) with 5-year validity",
        requiredFileTypes: [".pdf"],
        mandatoryForFiling: true
      },
      {
        id: "DONOR_REGISTRY",
        name: "Donor PAN & Donation Vouchers",
        description: "Clean CSV/Excel of all 80G donors with PAN, address, and amount for Form 10BD",
        requiredFileTypes: [".xlsx", ".csv", ".pdf"],
        mandatoryForFiling: true
      },
      {
        id: "UTILIZATION_CERT",
        name: "Project Utilization Certificates",
        description: "Program-wise vouchers proving 85% application of trust income u/s 11(1)",
        requiredFileTypes: [".pdf"],
        mandatoryForFiling: true
      }
    ]
  },

  PROPRIETORSHIP: {
    type: "PROPRIETORSHIP",
    label: "Sole Proprietorship Enterprise",
    governingBody: "Income Tax Department & GST Council",
    primaryIdentifierLabel: "Proprietor PAN & GSTIN",
    taxReturnForm: "ITR-3 / ITR-4 (Sugam)",
    caroApplicability: false,
    statutoryAuditMandatory: false,
    mandatoryRequirements: [
      {
        code: "PRESUMPTIVE_44AD",
        title: "Section 44AD / 44ADA Presumptive Eligibility",
        governingAct: "Section 44AD/ADA, Income Tax Act",
        frequency: "ANNUAL",
        dueDateDescription: "31st July (if non-audit) or 31st October",
        penaltyClause: "Mandatory books of accounts maintenance u/s 44AA if profit declared < 6%/8%"
      },
      {
        code: "GST_3B_MONTHLY",
        title: "GSTR-3B & GSTR-1 Monthly Return",
        governingAct: "CGST Act 2017",
        frequency: "MONTHLY",
        dueDateDescription: "11th (GSTR-1) and 20th (GSTR-3B)",
        penaltyClause: "₹50/day late fee + 18% p.a. interest on cash tax liability"
      }
    ],
    vaultCategories: [
      {
        id: "BANK_ACCOUNTS",
        name: "Business & Personal Current Accounts",
        description: "12 months bank statements with clear segregation of personal drawings",
        requiredFileTypes: [".pdf", ".xlsx"],
        mandatoryForFiling: true
      },
      {
        id: "PURCHASE_SALES_BILLS",
        name: "GST Invoices & Purchase Registers",
        description: "Tax invoices supporting ITC claim and e-way bill references",
        requiredFileTypes: [".pdf", ".zip"],
        mandatoryForFiling: true
      }
    ]
  },

  INDIVIDUAL_HNI: {
    type: "INDIVIDUAL_HNI",
    label: "High-Net-Worth Individual (HNWI)",
    governingBody: "Income Tax Department",
    primaryIdentifierLabel: "Individual PAN",
    taxReturnForm: "ITR-2 / ITR-3",
    caroApplicability: false,
    statutoryAuditMandatory: false,
    mandatoryRequirements: [
      {
        code: "AIS_TIS_RECON",
        title: "Annual Information Statement (AIS) Reconciliation",
        governingAct: "Rule 114-I, Income Tax Rules",
        frequency: "ANNUAL",
        dueDateDescription: "Prior to ITR submission (31st July)",
        penaltyClause: "High risk of automated Section 143(1)(a) adjustment demand"
      },
      {
        code: "SCHEDULE_FA",
        title: "Schedule FA (Foreign Assets Disclosure)",
        governingAct: "Black Money Act 2015",
        frequency: "ANNUAL",
        dueDateDescription: "Concurrent with ITR filing",
        penaltyClause: "Flat ₹10 Lakh penalty u/s 43 of Black Money Act for non-disclosure"
      }
    ],
    vaultCategories: [
      {
        id: "CAPITAL_GAINS",
        name: "Mutual Fund & Demat Capital Gain Packs",
        description: "CAMS/KFintech statements, Zerodha/Groww P&L packs for 112A/111A calculation",
        requiredFileTypes: [".xlsx", ".pdf"],
        mandatoryForFiling: true
      },
      {
        id: "FOREIGN_ASSETS",
        name: "Foreign Stock / ESOP / US Account Statements",
        description: "Vested RSU details, Morgan Stanley / Charles Schwab statements",
        requiredFileTypes: [".pdf"],
        mandatoryForFiling: false
      }
    ]
  },

  PUBLIC_LTD: {
    type: "PUBLIC_LTD",
    label: "Public Limited Company",
    governingBody: "MCA & SEBI (if listed)",
    primaryIdentifierLabel: "CIN",
    taxReturnForm: "ITR-6",
    caroApplicability: true,
    statutoryAuditMandatory: true,
    mandatoryRequirements: [
      {
        code: "ROC_AOC4_XBRL",
        title: "AOC-4 XBRL (Mandatory XBRL Filing)",
        governingAct: "Rule 3, Companies (Filing of Documents and Forms in XBRL) Rules",
        frequency: "ANNUAL",
        dueDateDescription: "30 days from AGM",
        penaltyClause: "Severe MCA compounding penalties"
      }
    ],
    vaultCategories: [
      {
        id: "SECRETARIAL_AUDIT",
        name: "Secretarial Audit Report (Form MR-3)",
        description: "Certified report by practicing Company Secretary",
        requiredFileTypes: [".pdf"],
        mandatoryForFiling: true
      }
    ]
  }
};

export type ThresholdStatus = "APPLICABLE" | "EXEMPT" | "NEEDS_VERIFICATION";

export interface EntityThresholdEvaluation {
  fyApplied: string;
  turnoverCr: number;
  effectiveTurnoverForEInvoiceCr: number;
  isDigital: boolean | null;
  auditThresholdCr: number | null;
  taxAuditApplicable: boolean;
  taxAuditStatus: ThresholdStatus;
  taxAuditReason: string;
  msmeDisallowanceRisk: boolean;
  msmeStatus: ThresholdStatus;
  eInvoicingMandatory: boolean;
  eInvoicingStatus: ThresholdStatus;
  eInvoicingReason: string;
  caroApplicable: boolean;
  caroStatus: ThresholdStatus;
  caroReason: string;
}

export interface ThresholdEvalOptions {
  fy?: string;
  digitalTxnPct?: number;
  isProfession?: boolean;
  paidUpCapitalCr?: number;
  totalBorrowingsCr?: number;
  isHoldingOrSubsidiaryOfPublic?: boolean;
  historicalMaxTurnoverCr?: number;
  hasMsmeSuppliers?: boolean;
}

/**
 * Dynamic Statutory Threshold Rules Evaluator (Zero-Guesswork)
 */
export function evaluateEntityThresholds(
  turnoverCr: number,
  cashReceiptsPct?: number,
  hasMsmeSuppliers?: boolean,
  entityType: EntityType = "PVT_LTD",
  opts: ThresholdEvalOptions = {}
): EntityThresholdEvaluation {
  const effectiveMsme = opts.hasMsmeSuppliers ?? hasMsmeSuppliers;
  const resolvedCashPct =
    cashReceiptsPct !== undefined && Number.isFinite(cashReceiptsPct)
      ? cashReceiptsPct
      : opts.digitalTxnPct !== undefined && Number.isFinite(opts.digitalTxnPct)
      ? 100 - opts.digitalTxnPct
      : undefined;

  // 1. Tax Audit u/s 44AB
  let taxAuditStatus: ThresholdStatus = "NEEDS_VERIFICATION";
  let taxAuditApplicable = false;
  let auditThresholdCr: number | null = null;
  let taxAuditReason = "Verify cash vs digital receipt % to determine ₹1 Cr vs ₹10 Cr limit";
  const isDigital = resolvedCashPct !== undefined ? resolvedCashPct <= 5 : null;

  if (opts.isProfession) {
    auditThresholdCr = isDigital === true ? 0.75 : 0.5;
    if (turnoverCr > 0.75) {
      taxAuditApplicable = true;
      taxAuditStatus = "APPLICABLE";
      taxAuditReason = "Professional receipts > ₹75L (Sec 44AB(b))";
    } else if (turnoverCr <= 0.5 && turnoverCr > 0) {
      taxAuditApplicable = false;
      taxAuditStatus = "EXEMPT";
      taxAuditReason = "Professional receipts ≤ ₹50L";
    } else if (resolvedCashPct === undefined) {
      taxAuditStatus = "NEEDS_VERIFICATION";
      taxAuditReason = "Verify 95% digital receipts for ₹75L limit";
    } else {
      taxAuditApplicable = turnoverCr > auditThresholdCr;
      taxAuditStatus = taxAuditApplicable ? "APPLICABLE" : "EXEMPT";
      taxAuditReason = `Limit: ₹${auditThresholdCr} Cr (${isDigital ? "≥95% digital" : ">5% cash"})`;
    }
  } else if (turnoverCr > 10) {
    auditThresholdCr = isDigital === true ? 10 : 1;
    taxAuditApplicable = true;
    taxAuditStatus = "APPLICABLE";
    taxAuditReason = "Turnover > ₹10 Cr (Mandatory u/s 44AB)";
  } else if (resolvedCashPct !== undefined) {
    auditThresholdCr = isDigital ? 10 : 1;
    taxAuditApplicable = turnoverCr > auditThresholdCr;
    taxAuditStatus = taxAuditApplicable ? "APPLICABLE" : "EXEMPT";
    taxAuditReason = `Limit: ₹${auditThresholdCr} Cr (${isDigital ? "≥95% digital" : ">5% cash"})`;
  } else if (turnoverCr > 1) {
    taxAuditStatus = "NEEDS_VERIFICATION";
    taxAuditReason = "Turnover ₹1–10 Cr: verify cash receipts ≤ 5% for ₹10 Cr limit";
  } else if (turnoverCr > 0) {
    auditThresholdCr = 1;
    taxAuditApplicable = false;
    taxAuditStatus = "EXEMPT";
    taxAuditReason = "Turnover ≤ ₹1 Cr";
  } else {
    taxAuditStatus = "NEEDS_VERIFICATION";
    taxAuditReason = "Enter verified turnover & digital %";
  }

  // 2. Section 43B(h) MSME applicability
  const msmeDisallowanceRisk = effectiveMsme === true;
  const msmeStatus: ThresholdStatus =
    effectiveMsme === true ? "APPLICABLE" : effectiveMsme === false ? "EXEMPT" : "NEEDS_VERIFICATION";

  // 3. e-Invoicing threshold (Rule 48(4): ₹5 Cr aggregate PAN turnover in any FY from 2017-18)
  const effectiveTurnoverForEInvoiceCr = Math.max(turnoverCr || 0, opts.historicalMaxTurnoverCr || 0);
  const isGstBusinessEntity =
    entityType === "PVT_LTD" ||
    entityType === "LLP" ||
    entityType === "PARTNERSHIP" ||
    entityType === "PUBLIC_LTD" ||
    entityType === "PROPRIETORSHIP";
  let eInvoicingMandatory = false;
  let eInvoicingStatus: ThresholdStatus = "NEEDS_VERIFICATION";
  let eInvoicingReason = "Enter current & prior FY aggregate turnover";

  if (!isGstBusinessEntity) {
    eInvoicingStatus = "EXEMPT";
    eInvoicingReason = "Non-business entity";
  } else if (effectiveTurnoverForEInvoiceCr >= 5) {
    eInvoicingMandatory = true;
    eInvoicingStatus = "APPLICABLE";
    eInvoicingReason = `Aggregate turnover ₹${effectiveTurnoverForEInvoiceCr} Cr ≥ ₹5 Cr`;
  } else if (turnoverCr > 0) {
    eInvoicingMandatory = false;
    eInvoicingStatus = opts.historicalMaxTurnoverCr !== undefined ? "EXEMPT" : "NEEDS_VERIFICATION";
    eInvoicingReason =
      opts.historicalMaxTurnoverCr !== undefined
        ? `Max historical turnover ₹${effectiveTurnoverForEInvoiceCr} Cr < ₹5 Cr`
        : "Confirm prior FYs since 2017-18 never crossed ₹5 Cr";
  }

  // 4. CARO 2020 (Para 1(2): Companies only; Pvt Ltd exempt only if Cap+Res <= 1Cr, Borrowings <= 1Cr, Rev <= 10Cr, not Hold/Sub of Public)
  let caroApplicable = false;
  let caroStatus: ThresholdStatus = "EXEMPT";
  let caroReason = "Applies to Companies only";

  if (entityType === "PUBLIC_LTD") {
    caroApplicable = true;
    caroStatus = "APPLICABLE";
    caroReason = "Public Limited Company (Mandatory)";
  } else if (entityType === "PVT_LTD") {
    const capExceeded = (opts.paidUpCapitalCr || 0) > 1;
    const borrowExceeded = (opts.totalBorrowingsCr || 0) > 1;
    const revExceeded = turnoverCr > 10;
    const holdSubPublic = opts.isHoldingOrSubsidiaryOfPublic === true;

    if (capExceeded || borrowExceeded || revExceeded || holdSubPublic) {
      caroApplicable = true;
      caroStatus = "APPLICABLE";
      caroReason = revExceeded
        ? "Revenue > ₹10 Cr"
        : capExceeded
        ? "Paid-up Capital + Reserves > ₹1 Cr"
        : borrowExceeded
        ? "Borrowings > ₹1 Cr"
        : "Holding/Subsidiary of Public Co.";
    } else if (
      opts.paidUpCapitalCr !== undefined &&
      opts.totalBorrowingsCr !== undefined &&
      turnoverCr > 0
    ) {
      caroApplicable = false;
      caroStatus = "EXEMPT";
      caroReason = "Small/Private Co. within 1Cr/1Cr/10Cr limits";
    } else {
      caroApplicable = false;
      caroStatus = "NEEDS_VERIFICATION";
      caroReason = "Verify Paid-up Capital ≤ ₹1 Cr & Borrowings ≤ ₹1 Cr";
    }
  }

  return {
    fyApplied: opts.fy || "2026-27",
    turnoverCr,
    effectiveTurnoverForEInvoiceCr,
    isDigital,
    auditThresholdCr,
    taxAuditApplicable,
    taxAuditStatus,
    taxAuditReason,
    msmeDisallowanceRisk,
    msmeStatus,
    eInvoicingMandatory,
    eInvoicingStatus,
    eInvoicingReason,
    caroApplicable,
    caroStatus,
    caroReason,
  };
}

/**
 * State code dictionary for 15-digit GSTIN validation & decoding
 */
export const GST_STATE_CODES: Record<string, string> = {
  "01": "Jammu & Kashmir",
  "02": "Himachal Pradesh",
  "03": "Punjab",
  "04": "Chandigarh",
  "05": "Uttarakhand",
  "06": "Haryana",
  "07": "Delhi",
  "08": "Rajasthan",
  "09": "Uttar Pradesh",
  "10": "Bihar",
  "11": "Sikkim",
  "12": "Arunachal Pradesh",
  "13": "Nagaland",
  "14": "Manipur",
  "15": "Mizoram",
  "16": "Tripura",
  "17": "Meghalaya",
  "18": "Assam",
  "19": "West Bengal",
  "20": "Jharkhand",
  "21": "Odisha",
  "22": "Chhattisgarh",
  "23": "Madhya Pradesh",
  "24": "Gujarat",
  "25": "Daman and Diu",
  "26": "Dadra & Nagar Haveli",
  "27": "Maharashtra",
  "28": "Andhra Pradesh (Old)",
  "29": "Karnataka",
  "30": "Goa",
  "31": "Lakshadweep",
  "32": "Kerala",
  "33": "Tamil Nadu",
  "34": "Puducherry",
  "35": "Andaman & Nicobar Islands",
  "36": "Telangana",
  "37": "Andhra Pradesh (New)",
  "38": "Ladakh"
};

export interface PanConstitutionInference {
  isValid: boolean;
  pan: string;
  fourthChar: string;
  entityType: EntityType;
  legalConstitution: string;
  statutoryTaxReturnForm: string;
  governingAct: string;
  rocApplicable: boolean;
  caroApplicable: boolean;
  defaultCategory: string;
}

/**
 * Algorithmic Decoder for PAN 4th Character (CBDT Standard)
 */
export function inferConstitutionFromPan(rawPan: string): PanConstitutionInference {
  const pan = (rawPan || "").trim().toUpperCase();
  const panRegex = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
  const isValid = panRegex.test(pan);

  if (!isValid) {
    return {
      isValid: false,
      pan,
      fourthChar: "",
      entityType: "PVT_LTD",
      legalConstitution: "Invalid PAN Format",
      statutoryTaxReturnForm: "ITR-6",
      governingAct: "Income Tax Act, 1961",
      rocApplicable: false,
      caroApplicable: false,
      defaultCategory: "CORPORATE"
    };
  }

  const fourthChar = pan.charAt(3);
  switch (fourthChar) {
    case "C":
      return {
        isValid: true,
        pan,
        fourthChar,
        entityType: "PVT_LTD",
        legalConstitution: "Company (Private Limited / Public Limited)",
        statutoryTaxReturnForm: "ITR-6",
        governingAct: "Companies Act, 2013 & Income Tax Act, 1961",
        rocApplicable: true,
        caroApplicable: true,
        defaultCategory: "CORPORATE"
      };
    case "F":
      return {
        isValid: true,
        pan,
        fourthChar,
        entityType: "LLP",
        legalConstitution: "Limited Liability Partnership / Partnership Firm",
        statutoryTaxReturnForm: "ITR-5",
        governingAct: "LLP Act, 2008 / Indian Partnership Act, 1932",
        rocApplicable: true,
        caroApplicable: false,
        defaultCategory: "FIRMS"
      };
    case "P":
      return {
        isValid: true,
        pan,
        fourthChar,
        entityType: "PROPRIETORSHIP",
        legalConstitution: "Individual / Sole Proprietorship Enterprise",
        statutoryTaxReturnForm: "ITR-3 / ITR-4",
        governingAct: "Income Tax Act, 1961 & CGST Act, 2017",
        rocApplicable: false,
        caroApplicable: false,
        defaultCategory: "NON_CORPORATE"
      };
    case "H":
      return {
        isValid: true,
        pan,
        fourthChar,
        entityType: "INDIVIDUAL_HNI",
        legalConstitution: "Hindu Undivided Family (HUF)",
        statutoryTaxReturnForm: "ITR-2 / ITR-3",
        governingAct: "Hindu Succession Act & Income Tax Act, 1961",
        rocApplicable: false,
        caroApplicable: false,
        defaultCategory: "NON_CORPORATE"
      };
    case "T":
      return {
        isValid: true,
        pan,
        fourthChar,
        entityType: "TRUST_NGO",
        legalConstitution: "Charitable / Religious Trust / Sec 8 Company",
        statutoryTaxReturnForm: "ITR-7",
        governingAct: "Section 12AB/80G, Income Tax Act & Charity Commissioner",
        rocApplicable: false,
        caroApplicable: false,
        defaultCategory: "EXEMPT_ENTITIES"
      };
    case "A":
    case "B":
      return {
        isValid: true,
        pan,
        fourthChar,
        entityType: "PARTNERSHIP",
        legalConstitution: fourthChar === "A" ? "Association of Persons (AOP)" : "Body of Individuals (BOI)",
        statutoryTaxReturnForm: "ITR-5",
        governingAct: "Income Tax Act, 1961",
        rocApplicable: false,
        caroApplicable: false,
        defaultCategory: "NON_CORPORATE"
      };
    case "G":
    case "L":
    case "J":
      return {
        isValid: true,
        pan,
        fourthChar,
        entityType: "PUBLIC_LTD",
        legalConstitution: fourthChar === "G" ? "Government Agency" : fourthChar === "L" ? "Local Authority" : "Artificial Juridical Person",
        statutoryTaxReturnForm: "ITR-7",
        governingAct: "Constitution of India & Special Statutes",
        rocApplicable: false,
        caroApplicable: false,
        defaultCategory: "GOVERNMENT"
      };
    default:
      return {
        isValid: true,
        pan,
        fourthChar,
        entityType: "PVT_LTD",
        legalConstitution: "Corporate Assessee",
        statutoryTaxReturnForm: "ITR-6",
        governingAct: "Income Tax Act, 1961",
        rocApplicable: true,
        caroApplicable: true,
        defaultCategory: "CORPORATE"
      };
  }
}

export interface HealthDeductionItem {
  id: string;
  label: string;
  points: number;
  targetTab: "overview" | "gstins" | "mca" | "banking" | "dsc" | "thresholds";
}

/**
 * Explains every deduction from 100% so CA staff can click and fix the exact gap.
 */
export function getHealthScoreBreakdown(client: any): HealthDeductionItem[] {
  const items: HealthDeductionItem[] = [];
  const isCorporateOrLlp =
    client.type === "PVT_LTD" || client.type === "PUBLIC_LTD" || client.type === "LLP";

  if (isCorporateOrLlp && (!Array.isArray(client.directors) || client.directors.length === 0)) {
    items.push({ id: "missing-directors", label: "No Directors / DINs recorded", points: -15, targetTab: "mca" });
  }
  if (isCorporateOrLlp && (!Array.isArray(client.dscVault) || client.dscVault.length === 0)) {
    items.push({ id: "missing-dsc", label: "No DSC token linked in Vault", points: -15, targetTab: "dsc" });
  }
  if (!Array.isArray(client.bankAccounts) || client.bankAccounts.length === 0) {
    items.push({ id: "missing-bank", label: "No bank account registered", points: -10, targetTab: "banking" });
  }
  if (typeof client.portalCredentialsCount === "number" && client.portalCredentialsCount === 0) {
    items.push({ id: "missing-portals", label: "No portal credentials in Vault", points: -10, targetTab: "banking" });
  }
  if (client.digitalTxnPct === undefined || client.digitalTxnPct === null) {
    items.push({ id: "unverified-digital", label: "Digital vs cash % unverified (44AB)", points: -5, targetTab: "thresholds" });
  }
  if (client.penaltyRiskAccrued > 10000) {
    items.push({ id: "penalty-high", label: "High accrued penalty risk (> ₹10,000)", points: -20, targetTab: "overview" });
  } else if (client.penaltyRiskAccrued > 1000) {
    items.push({ id: "penalty-med", label: "Accrued penalty risk (> ₹1,000)", points: -10, targetTab: "overview" });
  } else if (client.penaltyRiskAccrued > 0) {
    items.push({ id: "penalty-low", label: "Minor penalty risk accrued", points: -5, targetTab: "overview" });
  }
  if (Array.isArray(client.gstinRecords)) {
    if (client.gstinRecords.some((g: any) => g.status === "CANCELLED")) {
      items.push({ id: "gstin-cancelled", label: "Cancelled GSTIN present", points: -20, targetTab: "gstins" });
    }
    if (client.gstinRecords.some((g: any) => g.status === "SUSPENDED")) {
      items.push({ id: "gstin-suspended", label: "Suspended GSTIN present", points: -15, targetTab: "gstins" });
    }
  }
  if (Array.isArray(client.directors)) {
    if (client.directors.some((d: any) => d.dir3KycStatus === "DEACTIVATED")) {
      items.push({ id: "din-deactivated", label: "Director DIN deactivated (DIR-3 KYC)", points: -25, targetTab: "mca" });
    } else if (client.directors.some((d: any) => d.dir3KycStatus === "OVERDUE")) {
      items.push({ id: "din-overdue", label: "Director DIR-3 KYC overdue", points: -15, targetTab: "mca" });
    }
  }
  if (Array.isArray(client.dscVault)) {
    const now = new Date();
    const hasExpiredDsc = client.dscVault.some((dsc: any) => {
      try {
        return dsc.expiryDate && new Date(dsc.expiryDate) < now;
      } catch {
        return false;
      }
    });
    if (hasExpiredDsc) {
      items.push({ id: "dsc-expired", label: "Expired DSC token in Vault", points: -15, targetTab: "dsc" });
    }
  }
  if (Array.isArray(client.bankAccounts) && client.bankAccounts.some((b: any) => !b.statementPassword)) {
    items.push({ id: "bank-pwd", label: "Bank statement PDF password missing", points: -5, targetTab: "banking" });
  }
  return items;
}

/**
 * Calculates deterministic client compliance health score (0–100)
 * Penalizes missing statutory master data so incomplete records never falsely show 100%.
 */
export function calculateEntityHealthScore(client: any): number {
  const deductions = getHealthScoreBreakdown(client).reduce((sum, item) => sum + item.points, 0);
  return Math.max(10, Math.min(100, 100 + deductions));
}
