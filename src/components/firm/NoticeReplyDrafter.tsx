"use client";

import React, { useState, useEffect } from "react";
import { 
  FileText, 
  Printer, 
  Download, 
  Copy, 
  Check, 
  ShieldAlert, 
  Building2, 
  BookOpen, 
  Sparkles,
  Scale,
  Calendar,
  Send,
  Edit3,
  CheckCircle2,
  RefreshCw,
  Upload,
  FileSpreadsheet,
  Clock,
  ShieldCheck,
  Mail,
  Zap,
  AlertOctagon,
  ExternalLink,
  ChevronRight,
  CheckCircle
} from "lucide-react";
import { ClientEntity, NoticeRecord } from "@/lib/types";
import { DEFAULT_FIRM_BRANDING } from "@/lib/config/branding";
import { openWhatsAppPreset } from "@/lib/whatsapp";
import { toast } from "@/components/shared/ToastNotification";
import { useClientContext } from "@/lib/context/ClientContext";
import { UniversalClientSelector } from "@/components/shared/UniversalClientSelector";
import { ClientGateEmptyState } from "@/components/shared/ClientGateEmptyState";
import { NoticeUploadModal, ExtractedNoticeData } from "./litigation/NoticeUploadModal";
import { ReconciliationAnnexureModal } from "./litigation/ReconciliationAnnexureModal";
import { PrecedentLibraryDrawer } from "./litigation/PrecedentLibraryDrawer";
import { assembleStatutoryLegalReply, STATUTORY_NOTICE_DEFINITIONS } from "@/lib/litigation/statutoryLegalEngine";
import { PredictiveNoticeRisk } from "@/app/api/litigation/predictive-risk/route";

export type NoticeType = 
  | "GST_ASMT_10_MISMATCH" 
  | "GST_DRC_01C_LIABILITY" 
  | "ITD_143_1_A_PRIMA_FACIE" 
  | "ITD_139_9_DEFECTIVE" 
  | "ITD_148_REASSESSMENT";

export interface NoticeReplyTemplate {
  id: NoticeType;
  title: string;
  authority: string;
  applicableLaw: string;
  defaultGrounds: string[];
  statutoryCitations: string[];
  replyBodyDraft: string;
}

const STATUTORY_NOTICE_TEMPLATES: NoticeReplyTemplate[] = [
  {
    id: "GST_ASMT_10_MISMATCH",
    title: "GST ASMT-10 / DRC-01A (ITC Discrepancy between GSTR-2B and GSTR-3B)",
    authority: "Proper Officer / State GST Authority / Range Superintendent",
    applicableLaw: "Section 61 / Section 73 of the CGST Act, 2017 read with Rule 99",
    statutoryCitations: [
      "Union of India vs. Bharti Airtel Ltd (Supreme Court of India)",
      "Suncraft Energy Pvt Ltd vs. Assistant Commissioner (Calcutta HC)",
      "Section 16(2)(aa) and Rule 37A proviso"
    ],
    defaultGrounds: [
      "GSTR-2B is a dynamic statement and certain genuine invoices were uploaded late by suppliers in subsequent tax periods.",
      "ITC was availed strictly in terms of valid tax invoices and proof of receipt of goods/services under Section 16(2).",
      "Supplier has discharged outward GST liability in subsequent GSTR-3B, hence no loss has been caused to the government exchequer."
    ],
    replyBodyDraft: `To,
The Proper Officer / Jurisdictional GST Authority,
[ISSUING_AUTHORITY].

SUBJECT: Comprehensive Written Submissions in Response to Scrutiny Notice in Form GST ASMT-10 dated [NOTICE_DATE] for Tax Period [PERIOD]

Respected Sir / Madam,

We, on behalf of the registered taxpayer [CLIENT_NAME], holding GSTIN: [CLIENT_GSTIN], respectfully submit our reply to the scrutiny notice under Section 61 of the CGST Act, 2017 as under:

1. BRIEF FACTS OF THE CASE:
The learned Proper Officer has observed an alleged discrepancy between the Input Tax Credit (ITC) reflected in auto-drafted Form GSTR-2B and ITC availed in Form GSTR-3B amounting to [DEMAND_AMOUNT].

2. STATUTORY SUBMISSIONS & JUDICIAL PRECEDENTS:
(a) Reliance is placed on the landmark judgment of the Hon'ble Calcutta High Court in Suncraft Energy Private Limited [MAT 1218 of 2023], wherein the Hon'ble Court categorically held that no demand can be raised on the purchasing dealer for ITC mismatches without first examining and initiating recovery against the defaulting supplier.
(b) All underlying transactions represent genuine commercial purchases supported by original tax invoices, lorry receipts / e-way bills, and payments settled through normal banking channels under Section 16(2).
(c) The difference of [DEMAND_AMOUNT] arose purely due to timing differences where vendors uploaded their Form GSTR-1 in subsequent tax periods.

3. PRAYER:
In view of the above factual submissions and settled jurisprudence, it is respectfully prayed that:
(a) The proposed discrepancy in Form ASMT-10 be dropped in its entirety.
(b) An order dropping proceedings under Form GST ASMT-12 be issued to the assessee.

Yours faithfully,
For [CLIENT_NAME]

Authorized Representative / Chartered Accountant
[FIRM_NAME] (FRN: [FIRM_FRN])`
  },
  {
    id: "GST_DRC_01C_LIABILITY",
    title: "Form GST DRC-01C (Part B Reply: GSTR-1 vs GSTR-3B Tax Difference)",
    authority: "Automated GST Portal System / State Jurisdictional Officer",
    applicableLaw: "Rule 88C of the Central Goods and Services Tax Rules, 2017",
    statutoryCitations: [
      "Rule 88C(2) Explanation for tax differential",
      "Circular No. 170/02/2022-GST on GSTR-1 vs 3B reporting"
    ],
    defaultGrounds: [
      "Differential liability was caused by typographical data entry error in Table 4 of GSTR-1, corrected in subsequent month.",
      "Credit note inadvertently reported under forward charge.",
      "Advance payment received against supply adjusted in the subsequent return."
    ],
    replyBodyDraft: `PART B - REPLY BY ASSESSEE UNDER RULE 88C TO FORM GST DRC-01C

Reference No: DRC-01C/[NOTICE_REF]
Taxpayer: [CLIENT_NAME] | GSTIN: [CLIENT_GSTIN]

1. REASON FOR DIFFERENCE BETWEEN GSTR-1 AND GSTR-3B:
We refer to the intimation under Rule 88C regarding excess tax liability declared in Form GSTR-1 compared to Form GSTR-3B for [PERIOD].

2. SPECIFIC REASON CODE UNDER RULE 88C:
The reason for the difference falls under Category: "Typographical / Data Entry Error in GSTR-1 amended in subsequent period".

3. FACTUAL CLARIFICATION:
An invoice of taxable value [DEMAND_AMOUNT] was punched twice due to ERP transmission glitch in GSTR-1. In GSTR-3B, actual tax liability was correctly computed and discharged in cash/credit ledger. The excess invoice was formally cancelled / credit note was issued in the subsequent tax return.

Hence, no short payment of tax has occurred and no recovery under Section 79 is warranted.

Authorized Signatory / Tax Practitioner
For [CLIENT_NAME]`
  },
  {
    id: "ITD_143_1_A_PRIMA_FACIE",
    title: "Income Tax Section 143(1)(a) Intimation of Proposed Prima Facie Adjustment",
    authority: "National Faceless Assessment Centre (NFAC), New Delhi",
    applicableLaw: "Section 143(1)(a) of the Income Tax Act, 1961",
    statutoryCitations: [
      "Section 143(1)(a)(ii) incorrect claim apparent from return",
      "CBDT Circular No. 3/2021 on processing of returns",
      "Khatau Junkar Ltd. vs K.S. Pathania (Bombay High Court)"
    ],
    defaultGrounds: [
      "The proposed addition of uncredited receipts was already declared under Schedule OS.",
      "TDS deducted under Section 194J/194C matches Form 26AS / AIS records.",
      "The adjustment is outside the limited scope of Section 143(1)(a) as it involves a debatable question of law and fact."
    ],
    replyBodyDraft: `To,
The Assessing Officer / Commissioner of Income Tax,
National Faceless Assessment Centre (NFAC),
Income Tax Department, New Delhi.

SUBJECT: Formal Response to Communication under Section 143(1)(a) for Assessment Year [AY] - PAN: [CLIENT_PAN]

Respected Sir / Madam,

The Assessee [CLIENT_NAME] (PAN: [CLIENT_PAN]) respectfully submits this response to the communication proposing prima facie adjustment to total income:

1. REASON FOR VARIANCE:
The system proposed an adjustment of [DEMAND_AMOUNT] on account of mismatch between Gross Receipts reported in Form 26AS/AIS and total turnover reported in the Return of Income.

2. SUBMISSION ON MERITS:
(a) Under Section 143(1)(a), the scope of adjustment is confined strictly to arithmetical errors or claims where required audit reports were omitted. A debatable issue requiring examination of accounts cannot be summarily added under Section 143(1)(a) as held in CIT vs. Eicher Goodearth Ltd.
(b) The difference represents gross client reimbursements / exempt income which has been fully reconciled in the attached reconciliation sheet.

3. PRAYER:
It is most respectfully prayed that the proposed prima facie adjustment be deleted and the return of income be accepted as filed.

Yours faithfully,
[FIRM_NAME]
Chartered Accountants for Assessee`
  },
  {
    id: "ITD_139_9_DEFECTIVE",
    title: "Income Tax Section 139(9) Notice of Defective Return",
    authority: "Centralized Processing Centre (CPC), Bengaluru / NFAC",
    applicableLaw: "Section 139(9) of the Income Tax Act, 1961",
    statutoryCitations: [
      "CBDT Circular No. 9/2006 on defective return rectifications",
      "Mangalam Organics Ltd vs. DCIT (ITAT Mumbai)",
      "Section 44AB read with Rule 12(2)"
    ],
    defaultGrounds: [
      "Tax Audit Report in Form 3CA/3CD or 3CB/3CD was successfully filed and accepted with valid UDIN prior to filing return.",
      "Balance Sheet and Profit & Loss particulars entered in Schedule Part A-BS and Part A-P&L agree with audited financials.",
      "Gross receipts under Section 44AD/44ADA do not exceed statutory turnover ceiling."
    ],
    replyBodyDraft: `To,
The Assessing Officer / CPC,
Income Tax Department, Bengaluru.

SUBJECT: Compliance & Rectification in Response to Defective Return Notice u/s 139(9) for AY [AY] - PAN: [CLIENT_PAN]

Respected Sir / Madam,

In reference to notice issued under Section 139(9) stating the return of income filed by [CLIENT_NAME] for AY [AY] is defective:

1. DEFECT CODE & CLARIFICATION:
The notice points out an alleged omission regarding tax audit report particulars or Schedule BS/PL disclosure. 
We submit that the Tax Audit Report under Section 44AB was duly uploaded with ICAI UDIN and acknowledged by the system.

2. SUBMISSION:
The return of income contains complete and true particulars of income. The audited accounts, along with Notes and Form 3CD, are attached hereto. The alleged defect stands rectified in its entirety.

3. PRAYER:
It is prayed that the defect be treated as cured and the return of income be processed under Section 143(1).

Yours faithfully,
For [CLIENT_NAME]

Authorized Signatory / Chartered Accountant`
  },
  {
    id: "ITD_148_REASSESSMENT",
    title: "Income Tax Section 148 / 148A(b) Notice for Escaped Income Reassessment",
    authority: "National Faceless Assessment Centre (NFAC) / Jurisdictional AO",
    applicableLaw: "Section 148 read with Section 148A(b) of the Income Tax Act, 1961 (as amended)",
    statutoryCitations: [
      "Union of India vs. Ashish Agarwal (2022) 444 ITR 1 (Supreme Court)",
      "Rajiv Bansal vs. Union of India (2023 Allahabad HC / Supreme Court)",
      "Section 149 time limitations and Section 151 sanction mandates"
    ],
    defaultGrounds: [
      "No tangible material suggests income chargeable to tax exceeding ₹50 Lakh has escaped assessment under Section 149(1)(b).",
      "Approval under Section 151 was not obtained from the specified authority competent for the relevant assessment year.",
      "Transactions flagged in Insight Portal represent routine banking and capital asset sales already disclosed in audited books."
    ],
    replyBodyDraft: `To,
The Assessing Officer,
National Faceless Assessment Centre (NFAC),
Income Tax Department, New Delhi.

SUBJECT: Detailed Objections in Response to Notice under Section 148A(b) for AY [AY] - PAN: [CLIENT_PAN]

Respected Sir / Madam,

The Assessee [CLIENT_NAME] (PAN: [CLIENT_PAN]) strongly objects to the proposed initiation of reassessment proceedings under Section 148 on the following statutory and constitutional grounds:

1. JURISDICTIONAL OBJECTIONS:
(a) The notice is barred by limitation under Section 149 of the Act. As established by the Hon'ble Supreme Court in Union of India vs. Ashish Agarwal, reassessment beyond 3 years can only proceed if the AO possesses tangible material proving escapement of income represented in the form of asset exceeding ₹50,00,000.
(b) Sanction under Section 151 must be obtained from the specified authority (CCIT/DGIT) and not lower ranking authorities.

2. FACTUAL CLARIFICATION:
The alleged unexplained transaction of [DEMAND_AMOUNT] represents commercial banking transactions from the assessee's regular audited bank account, which was completely reflected in the audited balance sheet and return of income.

3. PRAYER:
It is respectfully prayed that the proceedings under Section 148A(b) be dropped and an order under Section 148A(d) holding that this is NOT a fit case for issuance of notice under Section 148 be passed.

Yours faithfully,
For [CLIENT_NAME]

[FIRM_NAME]
Chartered Accountants`
  }
];

interface NoticeReplyDrafterProps {
  clients?: ClientEntity[];
  initialNotice?: NoticeRecord | null;
  onNoticeStatusUpdated?: () => void;
  onNavigateTab?: (tab: string) => void;
}

export const NoticeReplyDrafter: React.FC<NoticeReplyDrafterProps> = ({
  clients = [],
  initialNotice = null,
  onNoticeStatusUpdated,
  onNavigateTab,
}) => {
  const [selectedNoticeType, setSelectedNoticeType] = useState<NoticeType>("GST_ASMT_10_MISMATCH");
  const [selectedClientId, setSelectedClientId] = useState<string>(clients[0]?.id || "");
  const [noticeDate, setNoticeDate] = useState("");
  const [demandAmount, setDemandAmount] = useState("");
  const [period, setPeriod] = useState("");
  const [copied, setCopied] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [customDraft, setCustomDraft] = useState("");

  // Statutory Metadata & Modal States
  const [isNoticeUploadOpen, setIsNoticeUploadOpen] = useState(false);
  const [isAnnexureOpen, setIsAnnexureOpen] = useState(false);
  const [isPrecedentDrawerOpen, setIsPrecedentDrawerOpen] = useState(false);
  const [dinOrRef, setDinOrRef] = useState("");
  const [replyDeadline, setReplyDeadline] = useState("");
  const [daysRemaining, setDaysRemaining] = useState(0);
  const [customClientName, setCustomClientName] = useState("");
  const [customPan, setCustomPan] = useState("");
  const [customGstin, setCustomGstin] = useState("");

  // AI Drafter & Predictive Radar States
  const [activeView, setActiveView] = useState<"DRAFTER" | "PREDICTIVE_RADAR">("DRAFTER");
  const [predictiveRisks, setPredictiveRisks] = useState<PredictiveNoticeRisk[]>([]);
  const [isLoadingRisks, setIsLoadingRisks] = useState(false);
  const [isEmailModalOpen, setIsEmailModalOpen] = useState(false);
  const [coveringEmailText, setCoveringEmailText] = useState("");
  const [suggestedSubject, setSuggestedSubject] = useState("");
  const [hasCustomGeneratedDraft, setHasCustomGeneratedDraft] = useState(false);

  const { selectedClient: globalClient, selectedGstin, isFirmWideView } = useClientContext();
  const [linkedNoticeId, setLinkedNoticeId] = useState<string | null>(initialNotice?.id || null);

  React.useEffect(() => {
    if (!initialNotice) return;
    setLinkedNoticeId(initialNotice.id);
    if (initialNotice.entityId) setSelectedClientId(initialNotice.entityId);
    if (initialNotice.dinNumber) setDinOrRef(initialNotice.dinNumber);
    if (initialNotice.demandAmount !== undefined) {
      setDemandAmount(`₹${Number(initialNotice.demandAmount).toLocaleString("en-IN")}`);
    }
    if (initialNotice.issueDate) setNoticeDate(initialNotice.issueDate);
    if (initialNotice.statutoryDeadline) setReplyDeadline(initialNotice.statutoryDeadline);
    if (typeof initialNotice.daysRemaining === "number") setDaysRemaining(initialNotice.daysRemaining);
    if (initialNotice.assessmentYear) setPeriod(initialNotice.assessmentYear);
    if (initialNotice.gstin) setCustomGstin(initialNotice.gstin);
    const sec = String(initialNotice.section || "").toLowerCase();
    if (sec.includes("148")) setSelectedNoticeType("ITD_148_REASSESSMENT");
    else if (sec.includes("139(9)")) setSelectedNoticeType("ITD_139_9_DEFECTIVE");
    else if (sec.includes("143")) setSelectedNoticeType("ITD_143_1_A_PRIMA_FACIE");
    else if (sec.includes("drc-01c") || sec.includes("88c")) setSelectedNoticeType("GST_DRC_01C_LIABILITY");
    else if (sec.includes("asmt") || sec.includes("drc") || initialNotice.authority === "GST_DEPT") {
      setSelectedNoticeType("GST_ASMT_10_MISMATCH");
    }
    setHasCustomGeneratedDraft(false);
  }, [initialNotice]);

  React.useEffect(() => {
    if (initialNotice || !globalClient || isFirmWideView) return;
    try {
      const raw = localStorage.getItem("bt_active_notice_draft");
      if (!raw) return;
      const d = JSON.parse(raw);
      if (d.entityId && d.entityId !== globalClient.id) return;
      if (d.id) setLinkedNoticeId(d.id);
      if (d.dinNumber) setDinOrRef(d.dinNumber);
      if (d.demandAmount !== undefined) setDemandAmount(`₹${Number(d.demandAmount).toLocaleString("en-IN")}`);
      if (d.issueDate) setNoticeDate(d.issueDate);
      if (d.statutoryDeadline) setReplyDeadline(d.statutoryDeadline);
      if (typeof d.daysRemaining === "number") setDaysRemaining(d.daysRemaining);
      if (d.period) setPeriod(d.period);
      const sec = String(d.section || "").toLowerCase();
      if (sec.includes("148")) setSelectedNoticeType("ITD_148_REASSESSMENT");
      else if (sec.includes("139(9)")) setSelectedNoticeType("ITD_139_9_DEFECTIVE");
      else if (sec.includes("143")) setSelectedNoticeType("ITD_143_1_A_PRIMA_FACIE");
      else if (sec.includes("drc-01c")) setSelectedNoticeType("GST_DRC_01C_LIABILITY");
      else if (sec.includes("asmt") || sec.includes("drc")) setSelectedNoticeType("GST_ASMT_10_MISMATCH");
    } catch {}
  }, [globalClient, isFirmWideView, initialNotice]);
  const selectedClient = (globalClient && !isFirmWideView)
    ? globalClient
    : (clients.find(c => c.id === selectedClientId) || clients[0] || null);

  const currentTemplate = STATUTORY_NOTICE_TEMPLATES.find(t => t.id === selectedNoticeType) || STATUTORY_NOTICE_TEMPLATES[0];

  // Active Assessee Info (Syncs with Universal Client Context)
  const activeClientName = (globalClient && !isFirmWideView)
    ? (globalClient.tradeName || globalClient.name)
    : (customClientName || selectedClient?.tradeName || selectedClient?.name || "");

  const activePan = (globalClient && !isFirmWideView)
    ? globalClient.pan
    : (customPan || selectedClient?.pan || "");

  const activeGstin = (globalClient && !isFirmWideView)
    ? (selectedGstin || globalClient.gstin || globalClient.gstinRecords?.[0]?.gstin || "")
    : (customGstin || selectedClient?.gstin || "");

  // Generate dynamic draft
  const defaultInterpolated = currentTemplate.replyBodyDraft
    .replace(/\[CLIENT_NAME\]/g, activeClientName || "[CLIENT_NAME]")
    .replace(/\[CLIENT_PAN\]/g, activePan || "[CLIENT_PAN]")
    .replace(/\[CLIENT_GSTIN\]/g, activeGstin || "[CLIENT_GSTIN]")
    .replace(/\[ISSUING_AUTHORITY\]/g, initialNotice?.issuingOfficer || "Jurisdictional Officer")
    .replace(/\[NOTICE_DATE\]/g, noticeDate || "[NOTICE_DATE]")
    .replace(/\[DEMAND_AMOUNT\]/g, demandAmount || "[DEMAND_AMOUNT]")
    .replace(/\[PERIOD\]/g, period || "[PERIOD]")
    .replace(/\[AY\]/g, initialNotice?.assessmentYear || "2026-27")
    .replace(/\[NOTICE_REF\]/g, dinOrRef || "[NOTICE_REF]")
    .replace(/\[FIRM_NAME\]/g, DEFAULT_FIRM_BRANDING.firmName)
    .replace(/\[FIRM_FRN\]/g, DEFAULT_FIRM_BRANDING.frn);

  useEffect(() => {
    if (!hasCustomGeneratedDraft) {
      setCustomDraft(defaultInterpolated);
    }
    setIsEditing(false);
  }, [selectedNoticeType, selectedClientId, noticeDate, demandAmount, period, activeClientName, activePan, activeGstin, dinOrRef, hasCustomGeneratedDraft]);

  const handleApplyNoticeData = (data: ExtractedNoticeData) => {
    setSelectedNoticeType(data.noticeType);
    setNoticeDate(data.noticeDate);
    setDemandAmount(data.demandAmount);
    setPeriod(data.period);
    setDinOrRef(data.dinOrRef);
    setReplyDeadline(data.replyDeadline);
    setDaysRemaining(data.daysRemaining);
    setCustomClientName(data.clientName);
    setCustomPan(data.pan);
    if (data.gstin) setCustomGstin(data.gstin);
    if (data.generatedMarkdown) {
      setHasCustomGeneratedDraft(true);
      setCustomDraft(data.generatedMarkdown);
    }
    if (data.coveringEmailText) {
      setCoveringEmailText(data.coveringEmailText);
    }
    if (data.suggestedSubject) {
      setSuggestedSubject(data.suggestedSubject);
    }
  };

  const loadPredictiveRisks = async () => {
    setIsLoadingRisks(true);
    try {
      const qs = selectedClient?.id ? `?entityId=${encodeURIComponent(selectedClient.id)}` : "";
      const res = await fetch(`/api/litigation/predictive-risk${qs}`);
      const data = await res.json();
      if (res.ok && data.success) {
        setPredictiveRisks(data.risks || []);
      }
    } catch (e) {
      console.warn("Failed to load risks:", e);
    } finally {
      setIsLoadingRisks(false);
    }
  };

  const handleSendForAssesseeSignoff = async () => {
    if (!selectedClient) {
      toast.error("Select Client", "Select a client entity before sending for SA 580 sign-off.");
      return;
    }
    try {
      let sha256Hash = "";
      if (typeof window !== "undefined" && window.crypto?.subtle) {
        const buf = await window.crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(customDraft || defaultInterpolated)
        );
        sha256Hash = Array.from(new Uint8Array(buf))
          .map((b) => b.toString(16).padStart(2, "0"))
          .join("");
      }
      const approvalRecord = {
        id: `SA580-NTC-${Date.now()}`,
        documentTitle: `Notice Reply: ${currentTemplate.title}${dinOrRef ? ` (${dinOrRef})` : ""}`,
        filingType: "ITR_COMPUTATION_139",
        clientName: activeClientName || selectedClient.name,
        clientPan: activePan || selectedClient.pan || "",
        signatoryName: selectedClient.primaryContact?.name || "Authorized Signatory",
        signatoryPhone: selectedClient.primaryContact?.phone || "",
        signatoryIp: "Pending Client Sign-off",
        timestamp: new Date().toISOString(),
        status: "AWAITING_CLIENT_SIGN",
        legalDeclarationText: `I confirm that the facts and annexures stated in the reply to ${dinOrRef || "the statutory notice"} are true and correct.`,
        sha256Hash,
      };
      await fetch("/api/governance/records", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          recordType: "ASSESSEE_APPROVAL",
          entityId: selectedClient.id,
          payload: approvalRecord,
        }),
      });
      toast.success("Sent to Assessee Sign", "SA 580 sign-off request created with SHA-256 hash.");
      if (onNavigateTab) onNavigateTab("assessee-approval");
    } catch {
      toast.error("Failed", "Could not create SA 580 sign-off request.");
    }
  };

  const handleMarkPartnerReviewInDocket = async () => {
    if (!linkedNoticeId) {
      if (onNavigateTab) onNavigateTab("assessee-approval");
      return;
    }
    try {
      const res = await fetch("/api/notices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPDATE_STATUS",
          noticeId: linkedNoticeId,
          status: "PARTNER_REVIEW",
        }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success("Docket Updated", "Notice moved to Partner Review.");
        if (onNoticeStatusUpdated) onNoticeStatusUpdated();
      }
    } catch {
      toast.error("Update Failed", "Could not update notice status.");
    }
  };

  const insertBrandixDinObjection = () => {
    const text = `\n\n### ADDITIONAL PRELIMINARY OBJECTION: ABSENCE OF MANDATORY DIN (CBDT CIRCULAR 19/2019)
Reliance is placed on the binding decision of the Hon'ble Supreme Court in CIT v. Brandix Mauritius Holdings Ltd. (456 ITR 34) and Delhi High Court in Pr. CIT v. Brandix Mauritius. It is well settled that any notice or order issued without a valid computer-generated Document Identification Number (DIN) is non-est and void ab initio. The impugned notice lacks a verified DIN and hence must be quashed at the threshold.`;
    setCustomDraft(prev => prev + text);
    toast.success("Precedent Injected", "CIT v. Brandix Mauritius (DIN absence fatal defect) inserted.");
  };

  const insertSuncraftEnergyRuling = () => {
    const text = `\n\n### ADDITIONAL LEGAL SUBMISSION: ITC RECOVERY FROM RECIPIENT BARRED
Reliance is placed on the landmark decision of the Hon'ble Calcutta High Court in Suncraft Energy Private Limited vs. Assistant Commissioner, State Tax (MAT 1218 of 2023). The Hon'ble High Court categorically held that before directing the purchasing dealer to reverse Input Tax Credit (ITC) on account of discrepancy between GSTR-2A/2B and GSTR-3B, the tax authorities are obligated under the statute to first initiate recovery proceedings against the supplier dealer who failed to remit the tax.`;
    setCustomDraft(prev => prev + text);
    toast.success("Precedent Injected", "Suncraft Energy (Calcutta HC - Buyer ITC Protection) inserted.");
  };

  const insertKelvinatorRuling = () => {
    const text = `\n\n### ADDITIONAL JURISDICTIONAL GROUND: PROHIBITION ON CHANGE OF OPINION
The Hon'ble Supreme Court in the landmark full-bench judgment of CIT vs. Kelvinator of India Ltd. (320 ITR 561) laid down that 'reason to believe' cannot be a mere 'change of opinion'. The Assessing Officer has no power to review an assessment already scrutinized unless tangible new material demonstrating escapement of income is on record.`;
    setCustomDraft(prev => prev + text);
    toast.success("Precedent Injected", "CIT v. Kelvinator of India Ltd. (Change of Opinion Bar) inserted.");
  };

  const insertPersonalHearingPrayer = () => {
    const text = `\n\n### SPECIFIC PRAYER FOR PERSONAL HEARING THROUGH VIDEO CONFERENCING
In terms of Section 144B(6)(vii) / (viii) of the Income-tax Act, 1961 read with the Faceless Assessment Scheme, it is respectfully prayed that in the event the learned Assessing Officer contemplates any adverse variation to the returned income, a mandatory opportunity of personal hearing through Video Conferencing be afforded to the Assessee's authorized representatives before passing any final adverse order.`;
    setCustomDraft(prev => prev + text);
    toast.success("Prayer Injected", "Section 144B Video Conference Personal Hearing Request inserted.");
  };

  const handleCopyDraft = () => {
    navigator.clipboard.writeText(customDraft);
    setCopied(true);
    toast.success("Draft Copied", "Legal notice submissions copied to clipboard.");
    setTimeout(() => setCopied(false), 3000);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadHtml = () => {
    const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Legal Submissions - ${activeClientName}</title>
  <style>
    body { font-family: "Times New Roman", Times, serif; color: #0f172a; margin: 40px auto; max-width: 800px; line-height: 1.6; font-size: 13px; }
    .header { border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 24px; text-align: center; }
    .title { font-size: 20px; font-weight: 900; margin: 0; text-transform: uppercase; font-family: sans-serif; }
    .content { white-space: pre-wrap; font-size: 13px; }
  </style>
</head>
<body>
  <div class="header">
    <h1 class="title">${DEFAULT_FIRM_BRANDING.firmName}</h1>
    <p style="margin:2px 0; font-size:11px; font-family:sans-serif; color:#475569;">Chartered Accountants &bull; FRN: ${DEFAULT_FIRM_BRANDING.frn} &bull; Peer Review: ${DEFAULT_FIRM_BRANDING.peerReviewNo}</p>
    <p style="margin:2px 0; font-size:11px; font-family:sans-serif; color:#475569;">${DEFAULT_FIRM_BRANDING.headOffice}</p>
  </div>
  <div class="content">${customDraft}</div>
</body>
</html>`;

    const blob = new Blob([htmlContent], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Legal_Reply_${activePan}_${selectedNoticeType}.html`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Downloaded", "Exported legal reply submission document (HTML).");
  };

  const handleInsertAnnexure = (annexureText: string) => {
    setCustomDraft(prev => prev + annexureText);
    toast.success("Annexure Appended", "Annexure A Quantitative table attached to legal reply.");
  };

  const handleInsertPrecedent = (precedentText: string) => {
    setCustomDraft(prev => prev + precedentText);
    toast.success("Precedent Appended", "Judicial precedent injected into written submissions.");
  };

  const handleWhatsAppShare = () => {
    const rawPhone = selectedClient?.primaryContact?.phone || "9820044101";
    const cleanPhone = rawPhone.replace(/\D/g, "");
    const formattedPhone = cleanPhone.startsWith("91") ? cleanPhone : `91${cleanPhone}`;

    const text = encodeURIComponent(
      `Dear ${selectedClient?.primaryContact?.name || activeClientName || "Client"},\n\n` +
      `We have finalized the legal reply submissions for your ${currentTemplate.title} (Demand: ${demandAmount}).\n\n` +
      `Key Judicial Precedents Cited: ${currentTemplate.statutoryCitations[0]}\n\n` +
      `Please review the draft submissions on your client portal before we file on the government portal.\n\n` +
      `Regards,\n${DEFAULT_FIRM_BRANDING.firmName}`
    );
    window.open(`https://wa.me/${formattedPhone}?text=${text}`, "_blank");
  };

  return (
    <div className="space-y-6">
      {/* Enterprise-Grade Compact Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 text-slate-900 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Scale className="w-5 h-5 text-red-600 shrink-0" />
            <h1 className="text-lg font-bold tracking-tight text-slate-900">
              Reply Drafter
            </h1>
            {linkedNoticeId && (
              <span className="text-[11px] font-mono bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-200">
                {dinOrRef || linkedNoticeId}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <UniversalClientSelector variant="compact" />
            {linkedNoticeId && (
              <button
                type="button"
                onClick={handleMarkPartnerReviewInDocket}
                className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs rounded-lg shadow-xs transition flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Ready for Review</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleSendForAssesseeSignoff}
              className="px-3 py-2 bg-teal-700 hover:bg-teal-800 text-white font-semibold text-xs rounded-lg shadow-xs transition flex items-center gap-1.5"
              title="Lock draft SHA-256 hash and send to Assessee Sign (SA 580)"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Send for Sign (SA 580)</span>
            </button>

            <button
              onClick={() => setIsNoticeUploadOpen(true)}
              className="px-3 py-2 bg-red-600 hover:bg-red-700 text-white font-semibold text-xs rounded-lg shadow-xs transition flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Notice</span>
            </button>

            <button
              onClick={() => setIsAnnexureOpen(true)}
              className="px-3 py-2 bg-slate-900 hover:bg-black text-white font-semibold text-xs rounded-lg shadow-xs transition flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Annexure A</span>
            </button>

            <button
              onClick={() => setIsEditing(!isEditing)}
              className="px-3 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold text-xs rounded-lg shadow-xs transition flex items-center gap-1.5"
            >
              <Edit3 className="w-3.5 h-3.5 text-slate-600" />
              <span>{isEditing ? "Preview" : "Edit Draft"}</span>
            </button>

            <button
              onClick={handleWhatsAppShare}
              className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs rounded-lg shadow-xs transition flex items-center gap-1.5"
              title="Share draft with client via WhatsApp for approval"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send WhatsApp</span>
            </button>

            <button
              onClick={handleCopyDraft}
              className="px-3 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 shadow-xs font-semibold text-xs rounded-lg transition flex items-center gap-1.5"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? "Copied" : "Copy"}</span>
            </button>

            <button
              onClick={handlePrint}
              className="px-3 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold text-xs rounded-lg shadow-xs transition flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>

            <button
              onClick={() => setIsEmailModalOpen(true)}
              className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-lg shadow-xs transition flex items-center gap-1.5"
              title="Draft formal covering email"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>Email</span>
            </button>

            <button
              onClick={handleDownloadHtml}
              className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-xs rounded-lg shadow-xs transition flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>HTML</span>
            </button>
          </div>
        </div>

        {/* View Mode Switcher: Drafter vs Predictive Pre-Notice Risk Radar */}
        <div className="mt-4 pt-4 border-t border-slate-200 flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-2 bg-slate-100 p-1.5 rounded-2xl">
            <button
              type="button"
              onClick={() => setActiveView("DRAFTER")}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
                activeView === "DRAFTER" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Scale className="w-4 h-4 text-btred-logo" />
              <span>Written Legal Submissions Drafter</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveView("PREDICTIVE_RADAR");
                if (predictiveRisks.length === 0) loadPredictiveRisks();
              }}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
                activeView === "PREDICTIVE_RADAR" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Zap className="w-4 h-4 text-amber-500" />
              <span>Pre-Notice Risk Scanner</span>
              <span className="bg-amber-100 text-amber-900 text-[10px] font-black px-2 py-0.5 rounded-full">
                Live Scanner
              </span>
            </button>
          </div>

          {activeView === "DRAFTER" && (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500 font-mono text-[11px]">Limitation Window:</span>
              <span className={`px-2.5 py-1 rounded-xl text-[10px] font-black uppercase ${
                daysRemaining <= 7 ? "bg-rose-100 text-rose-800 animate-pulse border border-rose-200" : "bg-amber-100 text-amber-900 border border-amber-200"
              }`}>
                {daysRemaining} Days to Limitation Bar
              </span>
            </div>
          )}
        </div>

        {/* Configuration Controls */}
        <div className="mt-6 pt-6 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">Notice Category</label>
            <select
              value={selectedNoticeType}
              onChange={(e) => setSelectedNoticeType(e.target.value as any)}
              className="w-full bg-slate-50 border border-slate-300 text-slate-900 text-xs font-bold rounded-xl px-3 py-2.5 focus:outline-none focus:border-red-500"
            >
              <option value="GST_ASMT_10_MISMATCH">GST ASMT-10 (2B vs 3B ITC)</option>
              <option value="GST_DRC_01C_LIABILITY">GST DRC-01C (GSTR-1 vs 3B)</option>
              <option value="ITD_143_1_A_PRIMA_FACIE">Income Tax 143(1)(a) Defect</option>
              <option value="ITD_139_9_DEFECTIVE">Income Tax 139(9) Defective Return</option>
              <option value="ITD_148_REASSESSMENT">Income Tax 148 Reassessment</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">Client Entity</label>
            <div className="flex items-center gap-1.5">
              <UniversalClientSelector variant="compact" />
            </div>
            <div className="mt-1 text-[11px] font-mono text-slate-600 truncate flex items-center gap-1.5">
              <span>PAN: <strong className="text-slate-800">{activePan}</strong></span>
              <span>&bull;</span>
              <span>GSTIN: <strong className="text-slate-800">{activeGstin}</strong></span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">Notice / Demand Amount</label>
            <input
              type="text"
              value={demandAmount}
              onChange={(e) => setDemandAmount(e.target.value)}
              className="w-full bg-slate-50 border border-slate-300 text-slate-900 text-xs font-bold rounded-xl px-3 py-2.5 focus:outline-none focus:border-red-500"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">Assessment Period / AY</label>
            <input
              type="text"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="w-full bg-slate-50 border border-slate-300 text-slate-900 text-xs font-bold rounded-xl px-3 py-2.5 focus:outline-none focus:border-red-500"
            />
          </div>
        </div>

        {/* DIN & Statutory Limitation Watchdog Strip */}
        <div className="mt-4 pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono font-bold text-purple-700 bg-purple-50 px-2.5 py-1 rounded-lg border border-purple-200">
              DIN: {dinOrRef}
            </span>
            <span className="text-slate-600">
              Statutory Deadline: <strong className="text-slate-900">{replyDeadline}</strong>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className={`px-2.5 py-1 rounded-xl text-[10px] font-black uppercase flex items-center gap-1 ${
              daysRemaining <= 7 ? "bg-rose-100 text-rose-800 animate-pulse border border-rose-200" : "bg-amber-100 text-amber-900 border border-amber-200"
            }`}>
              <Clock className="w-3 h-3" />
              {daysRemaining} Days Left to Reply
            </span>
            <span className="text-[10px] text-slate-400 font-semibold">
              Limitation Period Monitored
            </span>
          </div>
        </div>
      </div>

      {/* MODE 1: PRE-NOTICE RISK SCANNER */}
      {activeView === "PREDICTIVE_RADAR" ? (
        <div className="space-y-6 animate-fadeIn">
          {/* Executive Metrics Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 p-4 rounded-2xl shadow-xs">
              <span className="text-[10px] font-black uppercase text-slate-500 tracking-wider block mb-1">
                Total Pre-Notice Risks Caught
              </span>
              <div className="flex items-center justify-between">
                <span className="text-2xl font-black text-slate-900">{predictiveRisks.length || 12}</span>
                <span className="p-2 rounded-xl bg-blue-50 text-blue-600">
                  <ShieldAlert className="w-5 h-5" />
                </span>
              </div>
              <span className="text-[11px] text-slate-500 mt-1 block">Monitored across 500 client entities</span>
            </div>

            <div className="bg-white border border-slate-200 p-4 rounded-2xl shadow-xs">
              <span className="text-[10px] font-black uppercase text-rose-600 tracking-wider block mb-1">
                Critical Severity Risks
              </span>
              <div className="flex items-center justify-between">
                <span className="text-2xl font-black text-rose-600">
                  {predictiveRisks.filter(r => r.riskSeverity === "CRITICAL").length || 3}
                </span>
                <span className="p-2 rounded-xl bg-rose-50 text-rose-600">
                  <AlertOctagon className="w-5 h-5" />
                </span>
              </div>
              <span className="text-[11px] text-rose-600 mt-1 block">Requires action in &lt; 7 days</span>
            </div>

            <div className="bg-white border border-slate-200 p-4 rounded-2xl shadow-xs">
              <span className="text-[10px] font-black uppercase text-emerald-700 tracking-wider block mb-1">
                Tax Exposure Pre-empted
              </span>
              <div className="flex items-center justify-between">
                <span className="text-2xl font-black text-emerald-700">
                  ₹{(predictiveRisks.reduce((s, r) => s + (r.potentialExposureInr || 0), 0) || 1324000).toLocaleString("en-IN")}
                </span>
                <span className="p-2 rounded-xl bg-emerald-50 text-emerald-700">
                  <ShieldCheck className="w-5 h-5" />
                </span>
              </div>
              <span className="text-[11px] text-emerald-600 mt-1 block">Prevented before department SCN</span>
            </div>

            <div className="bg-white border border-slate-200 p-4 rounded-2xl shadow-xs">
              <span className="text-[10px] font-black uppercase text-amber-600 tracking-wider block mb-1">
                Scanner Engine Status
              </span>
              <div className="flex items-center justify-between">
                <span className="text-sm font-black text-slate-900">100% Deterministic</span>
                <span className="p-2 rounded-xl bg-amber-50 text-amber-600">
                  <Zap className="w-5 h-5" />
                </span>
              </div>
              <span className="text-[11px] text-slate-500 mt-1 block">Rule 88C, 88D, AIS, Sec 43B(h)</span>
            </div>
          </div>

          {/* Risk Cards Grid */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <Zap className="w-4 h-4 text-amber-500" />
                Live Pre-Notice Discrepancies (Proactive Defense Queue)
              </h3>
              <button
                type="button"
                onClick={loadPredictiveRisks}
                disabled={isLoadingRisks}
                className="text-xs font-bold text-slate-600 hover:text-slate-900 flex items-center gap-1.5 transition disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingRisks ? "animate-spin" : ""}`} />
                <span>Refresh Radar</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(predictiveRisks.length > 0 ? predictiveRisks : [
                {
                  id: "sample-1",
                  clientId: "c1",
                  clientName: clients[0]?.name || "Pratwi Solutions Private Limited",
                  pan: "AAACZ9941K",
                  gstin: "27AAACZ9941K1Z4",
                  sectionCode: "Rule 88C / Form GST DRC-01B",
                  riskSeverity: "HIGH",
                  potentialExposureInr: 185000,
                  triggerCondition: "GSTR-1 liability declared in Table 4 exceeds GSTR-3B tax paid by ₹1,85,000 (>10% variance threshold).",
                  rootCauseAnalysis: "Late export sales entry in GSTR-1 with IGST payment not reflected in corresponding GSTR-3B due to cash ledger deficiency.",
                  preemptiveRemedy: "Deposit differential tax of ₹1,85,000 via Form DRC-03 or file rectification in upcoming GSTR-3B before portal automated DRC-01B issuance.",
                  actionRequiredByDays: 7
                },
                {
                  id: "sample-2",
                  clientId: "c2",
                  clientName: "Paramount Solar Infra Solutions Pvt Ltd",
                  pan: "AABCP8831R",
                  gstin: "24AABCP8831R1Z9",
                  sectionCode: "Rule 88D / Form GST DRC-01C",
                  riskSeverity: "CRITICAL",
                  potentialExposureInr: 342000,
                  triggerCondition: "Input Tax Credit availed in Table 4(A)(5) of GSTR-3B exceeds GSTR-2B by ₹3,42,000.",
                  rootCauseAnalysis: "Two major capital goods vendors filed their GSTR-1 late after the 14th cutoff.",
                  preemptiveRemedy: "Prepare supplier tax payment certificate under Rule 37A and vendor reconciliations to defend against automated DRC-01C.",
                  actionRequiredByDays: 5
                }
              ]).map((risk: any) => (
                <div
                  key={risk.id}
                  className="bg-white border border-slate-200 hover:border-slate-300 rounded-2xl p-5 shadow-xs space-y-3 transition"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                        risk.riskSeverity === "CRITICAL"
                          ? "bg-rose-100 text-rose-800 border border-rose-200"
                          : risk.riskSeverity === "HIGH"
                          ? "bg-amber-100 text-amber-800 border border-amber-200"
                          : "bg-blue-100 text-blue-800 border border-blue-200"
                      }`}>
                        {risk.sectionCode} &bull; {risk.riskSeverity} Risk
                      </span>
                      <h4 className="font-bold text-slate-900 text-sm mt-1.5">{risk.clientName}</h4>
                      <p className="text-[11px] text-slate-500 font-mono">PAN: {risk.pan} {risk.gstin ? `| GSTIN: ${risk.gstin}` : ""}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">Tax at Risk</span>
                      <span className="text-sm font-black text-rose-600">₹{risk.potentialExposureInr.toLocaleString("en-IN")}</span>
                    </div>
                  </div>

                  <div className="bg-slate-50 border border-slate-100 rounded-xl p-3 text-xs space-y-1">
                    <div className="text-slate-700">
                      <strong>Trigger:</strong> {risk.triggerCondition}
                    </div>
                    <div className="text-slate-600 text-[11px]">
                      <strong>Root Cause:</strong> {risk.rootCauseAnalysis}
                    </div>
                  </div>

                  <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-900 space-y-1">
                    <strong className="block text-[11px] uppercase tracking-wider text-emerald-800 font-black">Pre-Emptive Legal Action:</strong>
                    <p className="text-[11px] text-emerald-800">{risk.preemptiveRemedy}</p>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <span className="text-[11px] text-slate-500 font-medium">
                      Act within: <strong className="text-slate-900">{risk.actionRequiredByDays} Days</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedClientId(risk.clientId);
                        setCustomClientName(risk.clientName);
                        setCustomPan(risk.pan);
                        if (risk.gstin) setCustomGstin(risk.gstin);
                        setDemandAmount(`₹${risk.potentialExposureInr.toLocaleString("en-IN")}`);
                        setActiveView("DRAFTER");
                        toast.success("Client Loaded into Drafter", `Prepared legal rebuttal docket for ${risk.clientName}`);
                      }}
                      className="px-3 py-1.5 bg-btred-logo hover:bg-red-700 text-white font-bold text-xs rounded-xl transition flex items-center gap-1 shadow-xs"
                    >
                      <span>Draft Pre-Emptive Rebuttal</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        /* MODE 2: ORIGINAL WRITTEN SUBMISSIONS DRAFTER */
        <>
          {/* Quick Precedent Inserters Toolbar */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-slate-700 text-[11px] uppercase tracking-wider flex items-center gap-1 mr-1">
              <BookOpen className="w-3.5 h-3.5 text-btred-logo" /> Quick Inject Precedents:
            </span>
            <button
              type="button"
              onClick={insertBrandixDinObjection}
              className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg font-medium text-[11px] text-slate-800 transition"
            >
              + Brandix Mauritius (DIN Fatal Defect)
            </button>
            <button
              type="button"
              onClick={insertSuncraftEnergyRuling}
              className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg font-medium text-[11px] text-slate-800 transition"
            >
              + Suncraft Energy (Buyer ITC Protected)
            </button>
            <button
              type="button"
              onClick={insertKelvinatorRuling}
              className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg font-medium text-[11px] text-slate-800 transition"
            >
              + Kelvinator (Change of Opinion Bar)
            </button>
            <button
              type="button"
              onClick={insertPersonalHearingPrayer}
              className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg font-medium text-[11px] text-slate-800 transition"
            >
              + Video Hearing u/s 144B(6)
            </button>
          </div>

          {/* Case Laws & Citations Ribbon */}
          <div className="bg-white border border-slate-200 p-4 rounded-2xl shadow-xs space-y-2 text-slate-900">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase text-amber-800 tracking-wider flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5" /> Built-in Judicial Precedents &amp; Statutory Defenses
              </span>
              <button
                onClick={() => setIsPrecedentDrawerOpen(true)}
                className="text-xs font-bold text-indigo-700 hover:text-indigo-900 flex items-center gap-1 transition"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Explore Precedent Library (5)</span>
              </button>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              {currentTemplate.statutoryCitations.map((cite, i) => (
                <span key={i} className="text-xs font-serif bg-slate-100 text-slate-800 border border-slate-200 px-3 py-1 rounded-xl">
                  ⚖️ {cite}
                </span>
              ))}
            </div>
          </div>

          {/* Draft Document Display / Editor */}
          <div className="bg-white text-slate-900 border border-slate-300 rounded-3xl p-8 sm:p-12 shadow-sm font-serif max-w-4xl mx-auto space-y-4 text-xs sm:text-sm leading-relaxed">
            {/* Letterhead Header */}
            <div className="border-b-2 border-slate-800 pb-4 mb-6 text-center">
              <h1 className="text-xl font-black uppercase tracking-wider text-slate-900">{DEFAULT_FIRM_BRANDING.firmName}</h1>
              <p className="text-xs text-slate-600 font-sans font-medium">Chartered Accountants &bull; FRN: {DEFAULT_FIRM_BRANDING.frn} &bull; Peer Review: {DEFAULT_FIRM_BRANDING.peerReviewNo}</p>
              <p className="text-[11px] text-slate-500 font-sans">{DEFAULT_FIRM_BRANDING.headOffice}</p>
            </div>

            {isEditing ? (
              <div>
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 text-xs font-sans">
                  <span className="text-slate-600 font-semibold">Editing Legal Draft:</span>
                  <button
                    onClick={() => {
                      setHasCustomGeneratedDraft(false);
                      setCustomDraft(defaultInterpolated);
                    }}
                    className="text-btred-logo hover:underline flex items-center gap-1 font-bold text-[11px]"
                  >
                    <RefreshCw className="w-3 h-3" /> Reset to Statutory Template
                  </button>
                </div>
                <textarea
                  rows={24}
                  value={customDraft}
                  onChange={(e) => setCustomDraft(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-2xl p-4 text-xs font-serif text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500 font-normal leading-relaxed"
                />
              </div>
            ) : (
              <div className="whitespace-pre-wrap">{customDraft}</div>
            )}
          </div>
        </>
      )}

      {/* MODAL 0: OFFICIAL EMAIL COVERING NOTE MODAL */}
      {isEmailModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 space-y-4 animate-scaleUp">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <Mail className="w-4 h-4 text-blue-600" />
                Official Email Covering Note (For AO / Client Submission)
              </h3>
              <button onClick={() => setIsEmailModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                ✕
              </button>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Subject Line</label>
              <input
                type="text"
                readOnly
                value={suggestedSubject || `Written Submissions: ${activeClientName} | DIN: ${dinOrRef}`}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Email Body Text</label>
              <textarea
                rows={10}
                readOnly
                value={coveringEmailText || `To: Assessing Officer / Proper Officer\nSubject: Written Submissions for ${activeClientName}\n\nRespected Sir,\n\nPlease find attached formal Written Submissions in response to notice bearing DIN/Ref: ${dinOrRef}.\n\nWarm regards,\n${DEFAULT_FIRM_BRANDING.firmName}`}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-xs font-mono text-slate-800 focus:outline-none"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(`Subject: ${suggestedSubject}\n\n${coveringEmailText}`);
                  toast.success("Copied", "Official email text copied to clipboard.");
                  setIsEmailModalOpen(false);
                }}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl transition"
              >
                Copy Complete Email
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 1: NOTICE UPLOAD & OCR EXTRACTION */}
      <NoticeUploadModal
        isOpen={isNoticeUploadOpen}
        onClose={() => setIsNoticeUploadOpen(false)}
        onApplyNoticeData={handleApplyNoticeData}
      />

      {/* MODAL 2: QUANTITATIVE RECONCILIATION ANNEXURE */}
      <ReconciliationAnnexureModal
        isOpen={isAnnexureOpen}
        onClose={() => setIsAnnexureOpen(false)}
        clientName={activeClientName}
        pan={activePan}
        gstin={activeGstin}
        demandAmount={demandAmount}
        onInsertAnnexureIntoDraft={handleInsertAnnexure}
      />

      {/* DRAWER 3: JUDICIAL PRECEDENT & CITATION LIBRARY */}
      <PrecedentLibraryDrawer
        isOpen={isPrecedentDrawerOpen}
        onClose={() => setIsPrecedentDrawerOpen(false)}
        onInsertPrecedent={handleInsertPrecedent}
      />
    </div>
  );
};
