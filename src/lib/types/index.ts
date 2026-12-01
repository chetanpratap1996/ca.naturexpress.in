export type EntityType = 
  | "PVT_LTD"
  | "PUBLIC_LTD"
  | "LLP"
  | "PARTNERSHIP"
  | "PROPRIETORSHIP"
  | "INDIVIDUAL_HNI"
  | "TRUST_NGO";

export type ComplianceCategory = 
  | "GST"
  | "INCOME_TAX"
  | "TAX_AUDIT"
  | "TDS"
  | "ROC_MCA"
  | "TRANSFER_PRICING";

export type WorkflowStatus = 
  | "DOCUMENTS_AWAITED"
  | "IN_PREPARATION"
  | "MANAGER_REVIEW"
  | "PARTNER_SIGN_OFF"
  | "FILED_AND_COMPLETED";

export interface ClientGroup {
  id: string;
  name: string;
  promoterName: string;
  promoterPhone: string;
  promoterEmail: string;
  totalEntities: number;
  totalTurnoverCr: number;
  unbilledWipTotal: number;
  overdueFeesTotal: number;
  entityIds: string[];
}

export interface GstinRecordItem {
  gstin: string;
  stateCode: string;
  stateName: string;
  tradeName: string;
  legalName?: string;
  registrationType: "REGULAR" | "COMPOSITION" | "ISD" | "CASUAL" | "SEZ" | "TDS_TCS";
  filingFrequency: "MONTHLY" | "QRMP";
  qrmpStateGroup?: "22ND" | "24TH";
  status: "ACTIVE" | "CANCELLED" | "SUSPENDED";
  registrationDate?: string;
  cancellationDate?: string;
  principalAddress?: string;
  jurisdictionCenter?: string;
  jurisdictionState?: string;
  eWayBillEnabled?: boolean;
  eInvoiceApplicable?: boolean;
  isdEnabled?: boolean;
  authorizedSignatory?: string;
  otpMobile?: string;
  lastGstnVerifiedAt?: string;
  openingCreditLedger?: { igst: number; cgst: number; sgst: number; cess: number };
  openingCashLedger?: { igst: number; cgst: number; sgst: number; cess: number };
}

export interface DirectorRecordItem {
  din: string;
  name: string;
  pan?: string;
  designation: string;
  appointmentDate: string;
  dir3KycStatus: "COMPLIANT" | "OVERDUE" | "DEACTIVATED";
  dscValidityEnd?: string;
}

export interface TanRecordItem {
  tan: string;
  deductorType: string;
  circle: string;
  branchCode: string;
}

export interface BankAccountRecordItem {
  id: string;
  bankName: string;
  accountNumber: string;
  accountType: "CURRENT" | "SAVINGS" | "CASH_CREDIT" | "OVERDRAFT";
  ifsc: string;
  branch: string;
  statementPassword?: string;
  isPrimary: boolean;
  autoTallySync?: boolean;
}

export interface DscVaultRecordItem {
  id: string;
  holderName: string;
  holderPan: string;
  holderDin?: string;
  lockerSlot: string;
  expiryDate: string;
  tokenType?: string;
  tokenProvider: string;
  custodyStatus: "IN_LOCKER" | "CHECKED_OUT_TO_ARTICLE" | "DELIVERED_TO_CLIENT";
}

export interface ComplianceBaselineItem {
  assessmentYear: string;
  formType: string;
  acknowledgementNo: string;
  filingDate: string;
  taxPaidAmount: number;
  refundClaimedAmount: number;
  status: "PROCESSED_143_1" | "SCRUTINY_143_2" | "DEFECTIVE_139_9" | "RECTIFICATION_154" | "PENDING";
}

export interface GstComplianceHistoryItem {
  period: string;
  returnType: "GSTR_1" | "GSTR_3B";
  arn: string;
  filingDate: string;
  taxLiabilityCash: number;
  itcClaimed: number;
  delayDays: number;
  lateFeePaid: number;
}

export type GstFilingFrequency = "MONTHLY" | "QRMP" | "COMPOSITION" | "UNREGISTERED";
export type OnboardingMode = "EXISTING_CLIENT" | "CA_TAKEOVER" | "NEW_BUSINESS";
export type ServiceScopeKey = "GST" | "INCOME_TAX" | "TAX_AUDIT" | "TDS" | "ROC_MCA" | "VCFO";

export interface LastFiledPeriods {
  gst?: string;        // e.g. "October 2026"
  itrAy?: string;      // e.g. "AY 2026-27"
  tdsQuarter?: string; // e.g. "FY 2026-27 Q2 (Jul-Sep)"
  rocFy?: string;      // e.g. "FY 2025-26"
}

export interface ClientEntity {
  id: string;
  groupId: string;
  groupName: string;
  name: string;
  tradeName?: string;
  type: EntityType;
  pan: string;
  gstin?: string;
  gstFilingFrequency?: GstFilingFrequency;
  onboardingMode?: OnboardingMode;
  serviceScope?: ServiceScopeKey[];
  cutoverDate?: string;
  lastFiledPeriods?: LastFiledPeriods;
  onboardingChecklist?: {
    completedPortals: string[];
    takeoverChecklistDone?: string[];
    lastBaselineSyncAt?: string;
  };
  cin?: string;
  tan?: string;
  turnoverCr: number;
  historicalMaxTurnoverCr?: number;
  digitalTxnPct?: number;
  isProfession?: boolean;
  hasMsmeSuppliers?: boolean;
  totalBorrowingsCr?: number;
  isHoldingOrSubsidiaryOfPublic?: boolean;
  portalCredentialsCount?: number;
  partnerInCharge: string;
  partnerInChargeId?: string;
  assignedArticle: string;
  assignedArticleId?: string;
  incorporationYear: number;
  penaltyRiskAccrued: number;
  primaryContact: {
    name: string;
    phone: string;
    email: string;
    designation: string;
  };
  // Universal Entity DNA Spine Extensions
  gstinRecords?: GstinRecordItem[];
  directors?: DirectorRecordItem[];
  tanRecords?: TanRecordItem[];
  bankAccounts?: BankAccountRecordItem[];
  dscVault?: DscVaultRecordItem[];
  complianceBaselines?: ComplianceBaselineItem[];
  gstHistory?: GstComplianceHistoryItem[];
  healthScore?: number;
  registeredAddress?: string;
  authorizedCapitalCr?: number;
  paidUpCapitalCr?: number;
}

export type TaskWorkType =
  | "STATUTORY_FILING"
  | "GOVT_VISIT"
  | "CLIENT_VISIT"
  | "DRAFTING_NOTICE"
  | "FOLLOW_UP"
  | "OTHER";

export interface TaskTimeLog {
  id: string;
  staffName: string;
  minutes: number;
  loggedAt: string;
  notes?: string;
}

export interface ComplianceTask {
  id: string;
  entityId: string;
  entityName: string;
  groupId: string;
  category: ComplianceCategory;
  title: string;
  period: string; // e.g., "September 2026" or "FY 2025-26"
  dueDate: string;
  status: WorkflowStatus;
  assignedTo: string;
  assignedStaffId?: string;
  reviewedBy: string;
  priority: "HIGH" | "CRITICAL" | "MEDIUM" | "LOW";
  penaltyRisk: number; // Potential penalty in INR if delayed
  accruingDailyPenalty: number; // e.g. ₹50/day for GST, ₹200/day TDS
  missingDocumentsCount: number;
  missingDocumentsList?: string[];
  chaseCount: number;
  lastChaseDate?: string;
  arnNumber?: string;
  officialUdin?: string;
  udinGeneratedAt?: string;
  filingDate?: string;
  pan?: string;
  gstin?: string;
  cin?: string;
  tan?: string;
  challanCin?: string;
  taxPayableAmount?: number;
  section50Interest?: number;
  lateFeeAmount?: number;
  isNilReturn?: boolean;
  outwardTaxBreakdown?: { igst: number; cgst: number; sgst: number; cess: number };
  rcmTax?: number;
  itcUtilized?: { igst: number; cgst: number; sgst: number; cess: number };
  closingCreditLedger?: { igst: number; cgst: number; sgst: number; cess: number };
  cashPaid?: number;
  clientApprovalStatus?: 'APPROVED' | 'PENDING' | 'NOT_REQUIRED';
  penaltyNote?: string;
  docsReceivedAt?: string;
  prepStartedAt?: string;
  reviewSubmittedAt?: string;
  activePrepDurationMinutes?: number;
  portalSessionMinutes?: number;
  taskType?: "STATUTORY" | "MANUAL";
  workType?: TaskWorkType;
  totalMinutesSpent?: number;
  timeLogs?: TaskTimeLog[];
  createdByName?: string;
  createdByRole?: string;
}

export interface NoticeRecord {
  id: string;
  entityId: string;
  entityName: string;
  groupId: string;
  authority: "INCOME_TAX" | "GST_DEPT" | "MCA_ROC" | "DGGI";
  section: string; // e.g., "Section 142(1)", "Section 148", "ASMT-10", "DRC-01A"
  dinNumber: string; // CBDT/CBIC Document Identification Number
  demandAmount: number;
  issueDate: string;
  statutoryDeadline: string;
  daysRemaining: number;
  status: "PENDING_TRIAGE" | "DRAFTING_RESPONSE" | "PARTNER_REVIEW" | "SUBMITTED" | "CLOSED" | "ADJOURNMENT_REQUESTED";
  riskLevel: "HIGH" | "CRITICAL" | "MEDIUM";
  assignedPartner: string;
  summary: string;
  assessmentYear?: string;
  issuingOfficer?: string;
  pan?: string;
  gstin?: string;
  submittedAt?: string;
  acknowledgementNo?: string;
  outcome?: "PENDING" | "DROPPED" | "PARTIAL_RELIEF" | "APPEAL_FILED";
  adjournmentHistory?: { requestedDate: string; reason: string; grantStatus: "PENDING" | "GRANTED" }[];
}

export type InvoiceDocType = "TAX_INVOICE" | "PROFORMA" | "CREDIT_NOTE" | "ADVANCE_RECEIPT";

export interface InvoiceLineItem {
  id: string;
  description: string;
  sacCode: string;
  quantity: number;
  unitRate: number;
  discount: number;
  isPureAgent: boolean; // Rule 33: 0% GST statutory challan / reimbursement
  taxableValue: number;
  gstRate: number; // 18 or 0
  gstAmount: number;
  lineTotal: number;
}

export interface InvoiceItem {
  id: string;
  invoiceNo: string;
  documentType?: InvoiceDocType;
  parentInvoiceId?: string;
  entityId: string;
  entityName: string;
  groupId: string;
  serviceDescription: string;
  lineItems?: InvoiceLineItem[];
  pureAgentAmount?: number;
  taxableAmount: number;
  gstRate: number; // e.g. 18
  gstAmount: number;
  roundOff?: number;
  amount: number; // Total amount inclusive of GST + Pure Agent
  paidAmount?: number;
  tdsClaimedAmount?: number;
  tds26asVerified?: boolean;
  dueDate: string;
  status: "PENDING" | "UTR_SUBMITTED" | "PAID" | "OVERDUE";
  sacCode: string; // e.g., "998231"
  serviceCategory?: string;
  financialYear?: string;
  tdsRate?: number;
  tdsAmount?: number;
  isInterState?: boolean;
  placeOfSupply?: string;
  firmGstin?: string;
  irn?: string;
  irnAckNo?: string;
  wipJobId?: string;
  promissoryDate?: string;
  dunningPaused?: boolean;
  lastDunningStage?: string;
  clientUtrNumber?: string;
  clientPaymentMode?: "UPI" | "NEFT_RTGS" | "IMPS" | "CHEQUE";
  clientPaymentDate?: string;
  clientPayerNote?: string;
  reconciledBy?: string;
  reconciledAt?: string;
}

export interface PaymentAllocationItem {
  id: string;
  entityId: string | null;
  entityName?: string;
  invoiceId: string | null;
  invoiceNo?: string;
  receiptRef: string;
  paymentMode: "UPI" | "NEFT_RTGS" | "IMPS" | "CHEQUE";
  cashAmount: number;
  tdsAmount: number;
  allocationDate: string;
  status: "APPLIED" | "BOUNCED" | "SUSPENSE";
  notes?: string;
  createdBy?: string;
}

export interface RetainerScheduleItem {
  id: string;
  entityId: string;
  entityName: string;
  title: string;
  sacCode: string;
  billingCycle: "MONTHLY" | "QUARTERLY" | "ANNUAL";
  baseFee: number;
  autoIssue: boolean;
  autoDispatch: boolean;
  nextRunDate: string;
  lastRunDate?: string | null;
  maxMonthlyInvoices: number;
  maxTurnoverCr: number;
  isActive: boolean;
}

export interface ClientRateCardItem {
  id: string;
  entityId?: string | null;
  entityName?: string;
  entityType?: string | null;
  turnoverMinCr: number;
  turnoverMaxCr: number;
  serviceCategory: string;
  sacCode: string;
  standardFee: number;
  defaultHours: number;
}

export interface WipJobItem {
  id: string;
  entityId: string;
  entityName: string;
  clientPan?: string;
  taskId?: string | null;
  financialYear: string;
  serviceTitle: string;
  sacCode: string;
  assignedStaff: string;
  hoursSpent: number;
  estimatedFee: number;
  completionDate: string;
  status: "READY_FOR_BILLING" | "IN_PROGRESS" | "BILLED" | "WRITTEN_OFF";
  invoiceId?: string | null;
}

export interface BillingSummaryMetrics {
  totalBilled: number;
  totalInvoicesCount: number;
  collected: number;
  pending: number;
  utrReviewCount: number;
  overdue45Count: number;
  realizationRate: number;
  wipTotal: number;
  wipCount: number;
}

export interface DscRecord {
  id: string;
  entityId: string;
  entityName: string;
  groupId: string;
  holderName: string;
  pan: string;
  serialNumber: string;
  tokenType: "ePass2003" | "ProxKey" | "mToken" | "Cloud-DSC";
  validTill: string;
  daysToExpiry: number;
  expiryStatus: "ACTIVE" | "EXPIRING_SOON" | "EXPIRED";
  currentCustodian: string;
  vaultSlot: string;
  checkedOutAt?: string;
  checkedOutPurpose?: string;
  tokenPin?: string;
}

export type PortalType = "GST" | "GST_DEDUCTOR" | "INCOME_TAX" | "MCA_V3" | "TRACES" | "EPFO" | "ESIC" | "ICEGATE" | "OTHER";

export interface PortalCredential {
  id: string;
  entityId: string;
  entityName: string;
  groupId?: string;
  portalType: PortalType;
  portalName: string;
  loginUrl?: string;
  username: string;
  password: string;
  secondaryIdentifier?: string; // e.g. TAN, GSTIN, DIN
  registeredMobile?: string;
  registeredEmail?: string;
  tokenPin?: string;
  notes?: string;
  lastVerifiedAt?: string;
  lastChangedDate?: string;
}

export interface DocumentItem {
  id: string;
  entityId: string;
  entityName: string;
  category: "BANK_STATEMENT" | "GST_INVOICES" | "TAX_COMPUTATION" | "AUDIT_REPORT" | "NOTICE_REPLY" | "CHALLAN";
  fileName: string;
  fileSize: string;
  uploadedAt: string;
  uploadedBy: "CLIENT_PWA" | "WHATSAPP_LINK" | "FIRM_STAFF";
  isPasswordProtected: boolean;
  isUnlocked: boolean;
  financialYear: string;
  taskId?: string;
  reviewStatus: "PENDING_REVIEW" | "APPROVED" | "CORRECTION_NEEDED";
  reviewNotes?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  fileContentBase64?: string;
  storagePath?: string;
}

export interface AuditTrailLog {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: "PARTNER" | "TEAM" | "ARTICLE" | "CLIENT" | "SYSTEM";
  entityName: string;
  action: string;
  details: string;
  category: "COMPLIANCE" | "DOCUMENT" | "INVOICE" | "UDIN" | "WHATSAPP" | "SECURITY" | "PEER_REVIEW" | "PAY_RELEASE" | "SYSTEM";
  previousHash?: string;
  hash?: string;
}

// -------------------------------------------------------------
// ENTERPRISE EXTENSIONS FOR CA FIRM OPERATING SYSTEM
// -------------------------------------------------------------

export type NotificationCategory = 
  | "COMPLIANCE"
  | "BILLING"
  | "DOCUMENT"
  | "NOTICE"
  | "UDIN"
  | "SECURITY"
  | "SYSTEM";

export type NotificationPriority = "LOW" | "NORMAL" | "MEDIUM" | "HIGH" | "URGENT" | "CRITICAL";

export interface NotificationItem {
  id: string;
  recipientRole?: "PARTNER" | "ARTICLE" | "CLIENT" | "ALL";
  recipientEntityId?: string;
  recipientUserId?: string;
  title: string;
  message: string;
  category: NotificationCategory;
  priority: NotificationPriority;
  targetTab?: string;
  actionUrl?: string;
  isRead: boolean;
  createdAt: string;
  metadata?: Record<string, any>;
}

export interface NotificationPreferences {
  browserPushEnabled: boolean;
  soundEnabled: boolean;
  notifyDeadlines: boolean;
  notifyPayments: boolean;
  notifyDocuments: boolean;
  notifyNotices: boolean;
}

// 1. Pay-to-Release Fee Gatekeeper
export type BlockedDeliverableType = 
  | "ITR_ACKNOWLEDGMENT" 
  | "FORM_3CD_PDF" 
  | "BALANCE_SHEET_SIGNED" 
  | "GSTR_FILED_RECEIPT"
  | "ROC_MGT7_AOC4"
  | "STATUTORY_AUDIT_REPORT"
  | "TRANSFER_PRICING_3CEB"
  | "15CA_CB_CERTIFICATE";

export interface PayToReleaseConfig {
  entityId: string;
  isLocked: boolean;
  totalOutstandingAmount: number;
  oldestInvoiceDays: number;
  gracePeriodDays: number;
  blockedDeliverables: Array<BlockedDeliverableType | string>;
  instantUpiVpa: string;
  merchantName: string;
  lockReason: string;
  partnerOverrideUntil?: string | null;
  partnerOverrideReason?: string | null;
  partnerOverrideBy?: string | null;
  appliedTdsRate?: number; // e.g. 10 for 10% TDS u/s 194J
  netPayableAmount?: number;
  lastReminderSentAt?: string | null;
  reminderCount?: number;
  msmeDaysRemaining?: number;
}

export interface UtrReconciliationRecord {
  id: string;
  entityId: string;
  clientName: string;
  invoiceId: string;
  invoiceNo: string;
  amount: number;
  clientUtrNumber: string;
  clientPaymentMode: string;
  clientPaymentDate: string;
  clientPayerNote?: string;
  status: "PENDING" | "RECONCILED" | "REJECTED";
  submittedAt: string;
  reconciledBy?: string;
  reconciledAt?: string;
  rejectionReason?: string;
}

export interface WhatsAppDispatchRecipient {
  entityId: string;
  clientName: string;
  contactName: string;
  phone: string;
  email?: string;
  invoiceNo: string;
  amount: number;
  overdueDays: number;
  status: "READY" | "SENT" | "FAILED" | "SKIPPED";
  customMessage?: string;
}

export interface PaymentReleaseReceipt {
  transactionId: string;
  invoiceIds: string[];
  amountPaid: number;
  paymentMode: "UPI_DYNAMIC" | "NET_BANKING" | "NEFT_IMPS";
  utrRef: string;
  releasedAt: string;
  releasedDeliverables: string[];
  autoReceiptPdfUrl: string;
}

// 2. WhatsApp Bot & Automated Bank Statement Parser
export interface ClientPasswordVault {
  id: string;
  entityId: string;
  bankName: string;
  accountNumberMasked: string; // e.g. "XXXX-XXXX-4819"
  pdfPasswordPattern: string; // e.g. "PAN(uppercase) + DOB(DDMM)" or custom password
  lastDecryptionSuccess: boolean;
  notes?: string;
}

export interface BankTransactionItem {
  id: string;
  date: string;
  description: string;
  refNo: string;
  withdrawal: number;
  deposit: number;
  balance: number;
  aiSuggestedCategory: "SALES_RECEIPT" | "VENDOR_PAYMENT" | "GST_CHALLAN" | "DIRECTOR_REMUNERATION" | "LOAN_REPAYMENT" | "INTEREST" | "UNIDENTIFIED";
  confidenceScore: number;
  verified: boolean;
}

export interface ParsedBankStatement {
  id: string;
  entityId: string;
  bankName: string;
  statementPeriod: string;
  openingBalance: number;
  closingBalance: number;
  totalDeposits: number;
  totalWithdrawals: number;
  transactionCount: number;
  transactions: BankTransactionItem[];
  parsedAt: string;
  passwordBypassed: boolean;
  sourceFile: string;
}

export interface WhatsAppMessageThread {
  id: string;
  entityId: string;
  entityName: string;
  promoterPhone: string;
  promoterName: string;
  messages: Array<{
    id: string;
    sender: "CLIENT" | "TAXOBRAIN_BOT" | "PARTNER";
    timestamp: string;
    text: string;
    attachmentType?: "PDF_BANK_STATEMENT" | "IMAGE_CHALLAN" | "EXCEL_PURCHASE";
    attachmentName?: string;
    status: "SENT" | "DELIVERED" | "READ" | "PROCESSING" | "COMPLETED";
    metadata?: Record<string, any>;
  }>;
  activeEscalationLevel: "NONE" | "REMINDER_1" | "PENALTY_WARNING" | "PARTNER_ESCALATION";
}

// 3. Govt Portal Sync & Headless Notice Engine
export interface GovtPortalSyncProfile {
  id: string;
  entityId: string;
  portal: "GST_COMMON_PORTAL" | "INCOME_TAX_2_0" | "MCA_V3_ROC" | "TRACES_TDS";
  portalUserId: string;
  lastSuccessfulSync: string;
  syncStatus: "CONNECTED" | "REQUIRES_OTP" | "SESSION_EXPIRED" | "FAILED";
  lastScrapedNoticesCount: number;
  pendingReturnsDetected: number;
  autoSyncEnabled: boolean;
}

export interface AutomatedScrapedNotice {
  id: string;
  entityId: string;
  portal: "GST" | "INCOME_TAX" | "MCA";
  din: string;
  noticeSection: string;
  issueDate: string;
  replyDeadline: string;
  daysRemaining: number;
  allegedDiscrepancyAmount: number;
  autoDraftReplyUrl?: string;
  sourcePortalUrl: string;
  status: "DETECTED" | "TRIAGED" | "REPLY_IN_DRAFT" | "SUBMITTED";
}

// 4. Advanced GSTR-2B Reconciler & 17(5) / 16(4) Rules
export interface Gstr2bEnhancedRecord {
  id: string;
  supplierGstin: string;
  supplierTradeName: string;
  invoiceNumber: string;
  invoiceType: "REGULAR" | "CREDIT_NOTE" | "DEBIT_NOTE" | "ISD";
  invoiceDate: string;
  invoiceValue: number;
  taxableAmount: number;
  integratedTax: number;
  centralTax: number;
  stateTax: number;
  gstr2bPeriod: string;
  filingStatus2B: "FILED" | "NOT_FILED";
  matchingStatus: "EXACT_MATCH" | "FUZZY_MATCHED" | "ONLY_IN_2B" | "ONLY_IN_BOOKS" | "TAX_MISMATCH";
  section17_5Blocked: boolean;
  blockedReason?: "MOTOR_VEHICLE" | "FOOD_BEVERAGE" | "WORKS_CONTRACT_IMMOVABLE" | "PERSONAL_USE";
  section16_4TimeBarred: boolean; // Overdue beyond Nov 30 of next FY
  rule37aRisk: boolean; // Supplier did not file GSTR-3B
  vendorActionStatus: "NONE" | "CHASE_WHATSAPP_SENT" | "PAYMENT_HELD";
}

// 5. ICAI SQC-1 Peer Review & SA 230 Workpaper Dossier
export interface Msme43BhClauseItem {
  id: string;
  vendorName: string;
  udyamRegistrationNo: string;
  vendorCategory: "MICRO" | "SMALL" | "MEDIUM";
  invoiceNumber: string;
  invoiceDate: string;
  amount: number;
  paymentDueDate: string; // 15 days if no agreement, max 45 days if written
  actualPaymentDate?: string;
  disallowedUnder43Bh: boolean;
  interestUnderMsmedAct: number; // 3x RBI bank rate compounded monthly
}

export interface Section40A2bSampleItem {
  id: string;
  relatedPartyName: string;
  relationship: "DIRECTOR" | "RELATIVE_OF_DIRECTOR" | "SUBSTANTIAL_INTEREST_ENTITY";
  natureOfPayment: "REMUNERATION" | "RENT" | "INTEREST" | "PURCHASE_OF_GOODS";
  amountPaid: number;
  fairMarketValueEstimated: number;
  excessPaymentDisallowable: number;
  justificationWorkpaperRef: string;
  articleVerifiedBy: string;
  partnerSigned: boolean;
}

export interface PeerReviewDossier {
  id: string;
  entityId: string;
  financialYear: string;
  sqc1ComplianceScore: number; // e.g. 98%
  permanentAuditFileStatus: "COMPLETE" | "DEFICIENT";
  currentAuditFileStatus: "COMPLETE" | "DEFICIENT";
  udinVerified: boolean;
  udinNumber: string;
  keyWorkpapers: Array<{
    title: string;
    standard: "SA_230" | "SA_315" | "SA_500" | "SA_505" | "SA_570";
    status: "ATTACHED_AND_SIGNED" | "PENDING_REVIEW";
    verifiedBy: string;
    signedDate: string;
  }>;
  mrlAttached: boolean; // Management Representation Letter
  samplingReportUrl: string;
}

// 6. Anti-Poaching Security & Partner Realization
export interface StaffDataSecurityAudit {
  id: string;
  staffName: string;
  staffRole: "ARTICLE" | "PAID_CA" | "MANAGER";
  action: "VIEW_PAN" | "EXPORT_CLIENT_LIST_BLOCKED" | "WATERMARKED_PDF_DOWNLOAD" | "UNMASK_PROMOTER_PHONE_ATTEMPT";
  entityName: string;
  timestamp: string;
  ipAddress: string;
  status: "AUTHORIZED" | "FLAGGED_RESTRICTED" | "CRITICAL_SECURITY_ALERT";
}

export interface PartnerRealizationMetrics {
  partnerName: string;
  assignedClientsCount: number;
  billableHoursThisMonth: number;
  unbilledWipAmount: number;
  billedThisMonth: number;
  recoveredThisMonth: number;
  realizationPercentage: number; // (Recovered / Billed) * 100
  agingAbove90DaysAmount: number;
  atRiskPenaltyClients: number;
}

// 7. Staff & Article Trainee Management Master (2035 Autonomous Practice)
export type StaffRole = "MANAGING_PARTNER" | "PAID_CHARTERED_ACCOUNTANT" | "ARTICLE_TRAINEE" | "TAX_EXECUTIVE";
export type CompetencyTier = 1 | 2 | 3 | 4; // Tier 1: Junior/Fresher, Tier 2: Intermediate, Tier 3: Senior Article, Tier 4: Manager/Partner
export type StaffSpecialization = "GST" | "INCOME_TAX" | "TAX_AUDIT" | "MCA_ROC" | "TDS" | "BOOKKEEPING";

export interface StaffMember {
  id: string;                         // e.g. "STF-2026-001"
  firmId: string;                     // e.g. "FRM-024310C"
  fullName: string;
  email: string;
  phone: string;                      // 10-digit mobile for login and WhatsApp invites
  icaiRegistrationNo?: string;        // CRO/NRO/WRO number or ICAI Membership number
  role: StaffRole;
  competencyTier: CompetencyTier;     // 1 to 4 ranking (1: Associate Yr 1, 2: Senior Associate Yr 2-3, 3: Manager/CA, 4: Partner)
  specializations: StaffSpecialization[];
  allowedTools?: string[];            // Allowed practice tools (e.g. ["tasks", "gst", "tax-audit", "notices-udin", "billing-wip", "client-master"])
  maxDailyTaskCapacity: number;       // Default: Tier 1: 8, Tier 2: 12, Tier 3: 16, Tier 4: 20
  status: "ACTIVE" | "ON_LEAVE" | "EXAM_LEAVE" | "DEACTIVATED";
  pinHash?: string;
  pinSalt?: string;
  tempPin?: string;                   // Initial default PIN (e.g. last 4 digits of phone)
  joinedDate: string;
  articleshipEndDate?: string;
  activeOpenTasksCount?: number;
  completedTasksThisMonth?: number;
  averageVelocityMinutes?: number;
}


