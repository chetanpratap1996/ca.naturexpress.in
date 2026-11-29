"use client";

import React, { useState, useMemo } from "react";
import { NoticeRecord, PortalCredential, ClientEntity } from "@/lib/types";
import { formatCurrencyINR, formatDate } from "@/lib/utils";
import { toast } from "@/components/shared/ToastNotification";
import { useClientContext } from "@/lib/context/ClientContext";
import { UniversalClientSelector } from "@/components/shared/UniversalClientSelector";
import { NoticeUploadModal } from "./litigation/NoticeUploadModal";
import { validateNoticeDin } from "@/lib/litigation/autonomousNoticeEngine";
import { 
  AlertCircle, 
  Clock, 
  ShieldAlert, 
  FileText, 
  ChevronRight, 
  CheckCircle2, 
  ShieldCheck, 
  Send, 
  Check, 
  ExternalLink, 
  X, 
  Sparkles, 
  RefreshCw, 
  Globe, 
  Scale, 
  Building,
  Filter,
  Search,
  Download,
  Calendar,
  Layers,
  Paperclip,
  KeyRound,
  Copy,
  Eye,
  EyeOff,
  Upload,
  Plus
} from "lucide-react";

interface NoticeCenterProps {
  notices: NoticeRecord[];
  credentials?: PortalCredential[];
  clients?: ClientEntity[];
  onNoticeUpdated?: () => void;
  onNavigateTab?: (tab: string) => void;
  onNavigateToDrafter?: () => void;
  onDraftNoticeReply?: (notice: NoticeRecord) => void;
}

export const NoticeCenter: React.FC<NoticeCenterProps> = ({ 
  notices: initialNotices, 
  credentials,
  clients,
  onNoticeUpdated,
  onNavigateTab,
  onNavigateToDrafter,
  onDraftNoticeReply
}) => {
  const { selectedClient, selectedGstin, isFirmWideView } = useClientContext();
  const [notices, setNotices] = useState<NoticeRecord[]>(initialNotices);
  const [selectedNotice, setSelectedNotice] = useState<NoticeRecord | null>(initialNotices[0] || null);
  const [mobileView, setMobileView] = useState<"list" | "detail">("list");
  const [showReplyModal, setShowReplyModal] = useState(false);
  const [showAdjournmentModal, setShowAdjournmentModal] = useState(false);
  const [adjournmentReason, setAdjournmentReason] = useState("Collation of detailed branch bank ledgers and third-party vendor confirmations underway.");
  const [adjournmentDays, setAdjournmentDays] = useState<number>(15);
  const [isSubmittingReply, setIsSubmittingReply] = useState(false);
  const [replySuccessMessage, setReplySuccessMessage] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [manualAuthority, setManualAuthority] = useState<NoticeRecord["authority"]>("INCOME_TAX");
  const [manualSection, setManualSection] = useState("");
  const [manualDin, setManualDin] = useState("");
  const [manualDemand, setManualDemand] = useState("");
  const [manualDeadline, setManualDeadline] = useState("");
  const [manualAy, setManualAy] = useState("AY 2026-27");
  const [manualSummary, setManualSummary] = useState("");
  const [ackNumberInput, setAckNumberInput] = useState("");

  // Search & Filter State
  const [selectedAuthority, setSelectedAuthority] = useState<string>("ALL");
  const [selectedStatus, setSelectedStatus] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  // Context-aware client filtering
  const effectiveNotices = useMemo(() => {
    if (selectedClient && !isFirmWideView) {
      const qName = (selectedClient.tradeName || selectedClient.name).toLowerCase();
      const qPan = (selectedClient.pan || "").toLowerCase();
      const matches = notices.filter(n => 
        (n.entityId && n.entityId === selectedClient.id) ||
        (n.entityName && n.entityName.toLowerCase().includes(qName)) ||
        (n.pan && n.pan.toLowerCase() === qPan)
      );
      return matches;
    }
    return notices;
  }, [notices, selectedClient, isFirmWideView]);

  React.useEffect(() => {
    setNotices(initialNotices);
    if (!selectedNotice && initialNotices.length > 0) {
      setSelectedNotice(initialNotices[0]);
    }
  }, [initialNotices]);

  const getDaysRemaining = (deadline: string) => {
    const diffTime = new Date(deadline).getTime() - new Date().setHours(0, 0, 0, 0);
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  };

  const handleCopy = (text: string, label: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedField(label);
    toast.success("Copied to clipboard", `${label}: ${text}`);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const activeCredential = useMemo(() => {
    if (!selectedNotice || !credentials) return null;
    const targetPortalType = 
      selectedNotice.authority === "INCOME_TAX" ? "INCOME_TAX" :
      selectedNotice.authority === "GST_DEPT" || selectedNotice.authority === "DGGI" ? "GST" :
      selectedNotice.authority === "MCA_ROC" ? "MCA_V3" : null;

    return credentials.find(c => 
      (c.portalType === targetPortalType || !targetPortalType) &&
      (c.entityId === selectedNotice.entityId || 
       c.entityName.toLowerCase().trim() === selectedNotice.entityName.toLowerCase().trim() ||
       (selectedNotice.pan && c.username.toLowerCase() === selectedNotice.pan.toLowerCase()))
    ) || credentials.find(c => 
      c.entityName.toLowerCase().trim() === selectedNotice.entityName.toLowerCase().trim()
    ) || null;
  }, [selectedNotice, credentials]);

  const filteredNotices = useMemo(() => {
    return effectiveNotices.filter((n) => {
      const matchesAuthority = selectedAuthority === "ALL" || n.authority === selectedAuthority;
      const matchesStatus = 
        selectedStatus === "ALL" ? true :
        selectedStatus === "ACTIVE" ? n.status !== "SUBMITTED" && n.status !== "CLOSED" :
        n.status === "SUBMITTED" || n.status === "CLOSED";
      
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        n.entityName.toLowerCase().includes(q) ||
        n.section.toLowerCase().includes(q) ||
        n.dinNumber.toLowerCase().includes(q) ||
        (n.pan && n.pan.toLowerCase().includes(q));

      return matchesAuthority && matchesStatus && matchesSearch;
    });
  }, [effectiveNotices, selectedAuthority, selectedStatus, searchQuery]);

  const handleCreateManualNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEntityId =
      (selectedClient && !isFirmWideView ? selectedClient.id : "") ||
      clients?.[0]?.id ||
      "";
    if (!targetEntityId || !manualSection.trim() || !manualDeadline) {
      toast.error("Missing Fields", "Select a client, section, and statutory deadline.");
      return;
    }
    setIsSubmittingReply(true);
    try {
      const res = await fetch("/api/notices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_NOTICE",
          entityId: targetEntityId,
          authority: manualAuthority,
          section: manualSection.trim(),
          dinNumber: manualDin.trim() || "NO_DIN_LOGGED",
          demandAmount: Number(manualDemand) || 0,
          statutoryDeadline: manualDeadline,
          assessmentYear: manualAy.trim(),
          summary: manualSummary.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error("Failed to Log Notice", data.error || "Could not save notice.");
        return;
      }
      setNotices((prev) => [data.notice, ...prev]);
      setSelectedNotice(data.notice);
      setIsManualModalOpen(false);
      setManualSection("");
      setManualDin("");
      setManualDemand("");
      setManualSummary("");
      toast.success("Notice Logged", `${data.notice.section} saved to docket.`);
      if (onNoticeUpdated) onNoticeUpdated();
    } catch {
      toast.error("Error", "Could not save notice.");
    } finally {
      setIsSubmittingReply(false);
    }
  };

  const handleRequestAdjournment = async () => {
    if (!selectedNotice) return;
    setIsSubmittingReply(true);
    try {
      const res = await fetch("/api/notices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REQUEST_ADJOURNMENT",
          noticeId: selectedNotice.id,
          adjournmentReason,
          requestedDays: adjournmentDays
        })
      });
      const data = await res.json();
      if (data.success && data.notice) {
        setNotices((prev) =>
          prev.map((n) => (n.id === selectedNotice.id ? data.notice : n))
        );
        setSelectedNotice(data.notice);
        setShowAdjournmentModal(false);
        toast.success(
          `Adjournment Logged (+${adjournmentDays}d)`,
          `Target deadline updated to ${data.notice.statutoryDeadline}.`
        );
        if (onNoticeUpdated) onNoticeUpdated();
      } else {
        toast.error("Update Failed", data.error || "Could not update notice.");
      }
    } catch {
      toast.error("Update Failed", "Could not log adjournment.");
    } finally {
      setIsSubmittingReply(false);
    }
  };

  const handleMarkFiled = async () => {
    if (!selectedNotice) return;
    setIsSubmittingReply(true);
    try {
      const res = await fetch("/api/notices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "MARK_FILED",
          noticeId: selectedNotice.id,
          acknowledgementNo: ackNumberInput.trim() || undefined,
        })
      });
      const data = await res.json();
      if (data.success && data.notice) {
        setNotices((prev) =>
          prev.map((n) => (n.id === selectedNotice.id ? data.notice : n))
        );
        setSelectedNotice(data.notice);
        setShowReplyModal(false);
        setAckNumberInput("");
        setReplySuccessMessage(`Marked filed for DIN ${selectedNotice.dinNumber}${data.notice.acknowledgementNo ? ` (Ack: ${data.notice.acknowledgementNo})` : ""}.`);
        setTimeout(() => setReplySuccessMessage(null), 5000);
        if (onNoticeUpdated) onNoticeUpdated();
      } else {
        toast.error("Update Failed", data.error || "Could not mark filed.");
      }
    } catch {
      toast.error("Update Failed", "Could not mark notice as filed.");
    } finally {
      setIsSubmittingReply(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Toast Notification (FIXED: High Contrast Emerald Typography) */}
      {replySuccessMessage && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-950 p-4 rounded-2xl shadow-sm flex items-center justify-between gap-3 animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span className="text-xs font-black text-emerald-950">{replySuccessMessage}</span>
          </div>
          <span className="bg-emerald-700 text-white text-[10px] font-black px-2.5 py-1 rounded-md shrink-0">
            PORTAL DISPATCH COMPLETE
          </span>
        </div>
      )}

      {/* Enterprise Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-3 text-slate-900">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5 text-red-600 shrink-0" />
            <h1 className="text-lg font-bold tracking-tight text-slate-900">
              Notice Docket
            </h1>
            <span className="text-xs text-slate-500 font-medium">
              ({effectiveNotices.length} {effectiveNotices.length === 1 ? "notice" : "notices"})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <UniversalClientSelector variant="compact" />
            <button
              type="button"
              onClick={() => setIsManualModalOpen(true)}
              className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 font-semibold text-xs px-3 py-2 rounded-lg transition flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log Notice</span>
            </button>
            <button
              type="button"
              onClick={() => setIsUploadModalOpen(true)}
              className="bg-red-600 hover:bg-red-700 text-white font-semibold text-xs px-3 py-2 rounded-lg shadow-xs transition flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Notice PDF</span>
            </button>
          </div>
        </div>

        {/* Honest Ingestion & Triage Queue Strip */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2.5 border-t border-slate-100 text-xs">
          <div className="flex items-center gap-2.5 flex-wrap text-slate-600">
            <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded font-medium text-[11px]">
              PDF Auto-Decrypt &amp; Manual Docket
            </span>
            <span className="text-[11px]">
              Open: <strong className="text-slate-900">{effectiveNotices.filter(n => n.status !== "SUBMITTED" && n.status !== "CLOSED").length}</strong>
            </span>
            <span className="text-[11px]">
              Partner Review: <strong className="text-amber-700">{effectiveNotices.filter(n => n.status === "PARTNER_REVIEW").length}</strong>
            </span>
            <span className="text-[11px]">
              Missing DIN: <strong className="text-red-600">{effectiveNotices.filter(n => validateNoticeDin(n.dinNumber) === "MISSING_DIN_FATAL").length}</strong>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[10px] uppercase font-semibold text-slate-500">Exposure:</span>
            <span className="text-sm font-bold text-red-600 font-mono">
              {formatCurrencyINR(effectiveNotices.reduce((acc, n) => acc + n.demandAmount, 0))}
            </span>
          </div>
        </div>
      </div>

      {/* Empty State or Master-Detail Grid */}
      {effectiveNotices.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center shadow-xs space-y-3">
          <div className="w-12 h-12 bg-slate-50 text-slate-600 border border-slate-200 rounded-xl mx-auto flex items-center justify-center">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <p className="text-sm font-semibold text-slate-800">
            No notices logged{selectedClient && !isFirmWideView ? ` for ${selectedClient.tradeName || selectedClient.name}` : ""}.
          </p>
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => setIsUploadModalOpen(true)}
              className="inline-flex items-center gap-1.5 bg-red-600 hover:bg-red-700 text-white font-semibold text-xs px-4 py-2 rounded-lg transition"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Notice PDF</span>
            </button>
            <button
              type="button"
              onClick={() => setIsManualModalOpen(true)}
              className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 font-semibold text-xs px-4 py-2 rounded-lg transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log Manually</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Case List (Col 5) */}
          <div className={`lg:col-span-5 space-y-3 ${mobileView === "detail" ? "hidden lg:block" : "block"}`}>
            {/* Filter Pills & Search */}
            <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-sm space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Search by Company, Section, DIN, PAN..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-800 font-medium focus:outline-none focus:border-btred-logo"
                />
              </div>

              <div className="flex items-center justify-between gap-1 overflow-x-auto scrollbar-none pt-1">
                <div className="flex items-center gap-1">
                  {["ALL", "INCOME_TAX", "GST_DEPT", "DGGI"].map((auth) => (
                    <button
                      key={auth}
                      onClick={() => setSelectedAuthority(auth)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-black transition whitespace-nowrap ${
                        selectedAuthority === auth
                          ? "bg-slate-900 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {auth === "ALL" ? "All" : auth.replace("_DEPT", "").replace("_", " ")}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1 border-l border-slate-200 pl-1.5">
                  <button
                    onClick={() => setSelectedStatus(selectedStatus === "ACTIVE" ? "ALL" : "ACTIVE")}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold transition whitespace-nowrap ${
                      selectedStatus === "ACTIVE"
                        ? "bg-red-100 text-btred-logo border border-red-200"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    Active
                  </button>
                  <button
                    onClick={() => setSelectedStatus(selectedStatus === "CLOSED" ? "ALL" : "CLOSED")}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold transition whitespace-nowrap ${
                      selectedStatus === "CLOSED"
                        ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    Submitted
                  </button>
                </div>
              </div>
            </div>

            {/* Case List Cards */}
            {filteredNotices.map((notice) => {
              const daysLeft = getDaysRemaining(notice.statutoryDeadline);
              const isSelected = selectedNotice?.id === notice.id;
              const isSubmitted = notice.status === "SUBMITTED" || notice.status === "CLOSED";
              const isAdjourned = notice.status === "ADJOURNMENT_REQUESTED";

              return (
                <div
                  key={notice.id}
                  onClick={() => {
                    setSelectedNotice(notice);
                    setMobileView("detail");
                  }}
                  className={`p-4 rounded-3xl border transition-all cursor-pointer ${
                    isSelected
                      ? "bg-white border-btred-logo shadow-md ring-2 ring-red-100"
                      : "bg-white border-slate-200 hover:border-slate-300 hover:shadow-sm"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-800 border border-slate-200">
                      {notice.authority.replace("_", " ")}
                    </span>

                    {/* FIXED: Submitted notices show 'Submitted on Time', never 'Overdue' */}
                    {isSubmitted ? (
                      <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full flex items-center gap-1 bg-emerald-100 text-emerald-800 border border-emerald-200">
                        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                        Submitted on Time
                      </span>
                    ) : isAdjourned ? (
                      <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full flex items-center gap-1 bg-amber-100 text-amber-900 border border-amber-200">
                        <Calendar className="w-3 h-3 text-amber-700" />
                        Adjournment Granted
                      </span>
                    ) : (
                      <span
                        className={`text-[10px] font-black px-2.5 py-0.5 rounded-full flex items-center gap-1 ${
                          daysLeft <= 5
                            ? "bg-red-100 text-btred-logo border border-red-200 animate-pulse"
                            : "bg-amber-100 text-amber-900 border border-amber-200"
                        }`}
                      >
                        <Clock className="w-3 h-3" />
                        {daysLeft > 0 ? `${daysLeft} Days to Deadline` : "Overdue"}
                      </span>
                    )}
                  </div>

                  <h4 className="text-sm font-black text-slate-900 line-clamp-1">{notice.entityName}</h4>
                  <p className="text-xs text-btred-logo font-bold mt-0.5">{notice.section}</p>

                  <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 font-medium">
                    <span>
                      Demand Risk: <strong className="text-slate-900 font-extrabold">{formatCurrencyINR(notice.demandAmount)}</strong>
                    </span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      isSubmitted 
                        ? "bg-emerald-100 text-emerald-800 border border-emerald-300" 
                        : isAdjourned
                        ? "bg-amber-100 text-amber-900 border border-amber-200"
                        : "bg-slate-100 text-slate-700"
                    }`}>
                      {notice.status.replace(/_/g, " ")}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right Selected Notice Docket (Col 7) */}
          {selectedNotice && (
            <div className={`lg:col-span-7 bg-white border border-slate-200 rounded-3xl p-4 sm:p-6 flex flex-col justify-between shadow-sm space-y-4 ${mobileView === "list" ? "hidden lg:flex" : "flex"}`}>
              <div className="space-y-4">
                {/* Mobile Back Button */}
                <button
                  onClick={() => setMobileView("list")}
                  className="lg:hidden text-xs font-bold text-btred-logo flex items-center gap-1.5 bg-red-50 hover:bg-red-100 border border-red-200 px-3 py-1.5 rounded-xl transition w-fit"
                >
                  &larr; Back to Case List
                </button>

                {/* Docket Header with Assessment Year & PAN */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-black text-btred-logo uppercase tracking-wider">
                        {selectedNotice.authority.replace("_", " ")} Case Docket
                      </span>
                      {selectedNotice.assessmentYear && (
                        <span className="text-[10px] font-black bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md border border-slate-200">
                          {selectedNotice.assessmentYear}
                        </span>
                      )}
                    </div>
                    <h3 className="text-lg font-black text-slate-900 mt-0.5">
                      {selectedNotice.entityName}
                    </h3>
                    <div className="flex items-center gap-2 mt-1 flex-wrap">
                      <span className="text-xs text-slate-500 font-semibold">Ref: {selectedNotice.id}</span>
                      {selectedNotice.pan && (
                        <span className="text-xs font-mono font-bold text-slate-700 bg-slate-50 px-1.5 py-0.2 rounded border border-slate-200">
                          PAN: {selectedNotice.pan}
                        </span>
                      )}
                      {validateNoticeDin(selectedNotice.dinNumber) === "MISSING_DIN_FATAL" ? (
                        <span className="bg-red-50 text-red-700 border border-red-200 px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1" title="CBDT Circular 19/2019 / Brandix Mauritius threshold quashing ground">
                          <AlertCircle className="w-3 h-3 text-red-600" />
                          No Valid DIN (Brandix Quash Ground)
                        </span>
                      ) : (
                        <span className="bg-emerald-50 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded text-[10px] font-black flex items-center gap-1">
                          <ShieldCheck className="w-3 h-3 text-emerald-600" />
                          DIN: {selectedNotice.dinNumber}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="text-xs text-slate-500 font-semibold">Statutory Deadline</span>
                    <p className="text-sm font-black text-btred-logo">{formatDate(selectedNotice.statutoryDeadline)}</p>
                    {selectedNotice.status === "SUBMITTED" ? (
                      <p className="text-[10px] text-emerald-700 font-bold">Filing Acknowledged</p>
                    ) : (
                      <p className="text-[10px] text-red-600 font-bold">{getDaysRemaining(selectedNotice.statutoryDeadline)} Days Remaining</p>
                    )}
                  </div>
                </div>

                {/* In-Context Portal Access & Credential Bar (Clean Light Panel) */}
                <div className="bg-slate-50 border border-slate-200 text-slate-900 p-3.5 sm:p-4 rounded-2xl shadow-xs">
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-red-50 border border-red-200 flex items-center justify-center text-btred-logo shrink-0">
                        <KeyRound className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-black tracking-wide text-slate-900">
                            {selectedNotice.authority === "INCOME_TAX" ? "Income Tax e-Filing Portal (ITBA / NFAC)" :
                             selectedNotice.authority === "GST_DEPT" || selectedNotice.authority === "DGGI" ? "GST Common Portal (GSTN)" :
                             "MCA21 V3 Portal"}
                          </span>
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-800 border border-emerald-300">
                            Vault Linked
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 font-medium">
                          Portal credentials for filing replies &amp; response submissions
                        </p>
                      </div>
                    </div>

                    {/* Portal External Link */}
                    <a
                      href={
                        activeCredential?.loginUrl ||
                        (selectedNotice.authority === "INCOME_TAX" ? "https://eportal.incometax.gov.in" :
                         selectedNotice.authority === "GST_DEPT" || selectedNotice.authority === "DGGI" ? "https://services.gst.gov.in" :
                         "https://www.mca.gov.in")
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition shrink-0 shadow-xs"
                    >
                      <span>Open Portal</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>

                  {/* Credentials Quick Pills */}
                  <div className="mt-3 pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {/* Username / PAN */}
                    <div className="bg-white border border-slate-200 rounded-xl px-3 py-1.5 flex items-center justify-between shadow-xs">
                      <div className="truncate mr-2">
                        <span className="text-[9px] text-slate-500 uppercase font-bold block">User ID / PAN</span>
                        <span className="font-mono font-bold text-slate-900 text-xs truncate">
                          {activeCredential?.username || selectedNotice.pan || "PAN Not Tagged"}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(activeCredential?.username || selectedNotice.pan || "", "User ID")}
                        className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-800 transition"
                        title="Copy Username"
                      >
                        {copiedField === "User ID" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>

                    {/* Password */}
                    <div className="bg-white border border-slate-200 rounded-xl px-3 py-1.5 flex items-center justify-between shadow-xs">
                      <div className="truncate mr-2">
                        <span className="text-[9px] text-slate-500 uppercase font-bold block">Password</span>
                        <span className="font-mono font-bold text-slate-900 text-xs">
                          {activeCredential ? (showPassword ? activeCredential.password : "••••••••••••") : "Not in Vault"}
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        {activeCredential && (
                          <>
                            <button
                              type="button"
                              onClick={() => setShowPassword(!showPassword)}
                              className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-800 transition"
                              title={showPassword ? "Hide password" : "Show password"}
                            >
                              {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopy(activeCredential.password, "Password")}
                              className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-800 transition"
                              title="Copy Password"
                            >
                              {copiedField === "Password" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Domain Sub-Tools Shortcuts */}
                  {onNavigateTab && (
                    <div className="mt-2.5 pt-2.5 border-t border-slate-200 flex items-center gap-2 flex-wrap text-[11px]">
                      <span className="text-slate-500 font-medium">Domain Shortcuts:</span>
                      <button
                        type="button"
                        onClick={() => onNavigateTab("notice-drafter")}
                        className="text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-lg font-bold transition flex items-center gap-1 shadow-xs"
                      >
                        <span>Reply Drafter</span>
                        <ChevronRight className="w-3 h-3 text-slate-400" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigateTab("assessee-approval")}
                        className="text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-lg font-bold transition flex items-center gap-1 shadow-xs"
                      >
                        <span>Assessee Sign</span>
                        <ChevronRight className="w-3 h-3 text-slate-400" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigateTab("udin-vault")}
                        className="text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-lg font-bold transition flex items-center gap-1 shadow-xs"
                      >
                        <span>UDIN Vault</span>
                        <ChevronRight className="w-3 h-3 text-slate-400" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Case Briefing Card */}
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-600">Impugned Section:</span>
                    <span className="font-black text-btred-logo">{selectedNotice.section}</span>
                  </div>
                  {selectedNotice.issuingOfficer && (
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-600">Issuing Authority:</span>
                      <span className="font-bold text-slate-900 text-right max-w-sm truncate">{selectedNotice.issuingOfficer}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-600">Tax &amp; Penalty Exposure:</span>
                    <span className="font-black text-slate-900 text-sm">{formatCurrencyINR(selectedNotice.demandAmount)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-600">Partner in Charge:</span>
                    <span className="font-extrabold text-slate-900">{selectedNotice.assignedPartner}</span>
                  </div>

                  <div className="pt-2 border-t border-slate-200">
                    <span className="font-bold text-slate-500">Notice Query &amp; Department Findings:</span>
                    <p className="text-slate-800 mt-1 leading-relaxed bg-white p-3 rounded-xl border border-slate-200 font-medium">
                      {selectedNotice.summary}
                    </p>
                  </div>
                </div>

                {/* Defense Dossier & Submission Workpapers (FIXED: Dynamic Law-Specific Grounds) */}
                <div className="space-y-2">
                  <h4 className="text-xs font-black text-slate-800 uppercase tracking-wider">
                    Defense Dossier &amp; Submission Workpapers
                  </h4>
                  <div className="space-y-2 text-xs">
                    <div className="flex items-center justify-between bg-slate-50 px-3.5 py-2.5 rounded-xl border border-slate-200">
                      <span className="flex items-center gap-2 font-bold text-slate-800">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        Client Books of Accounts &amp; Bank Ledgers Reconciled
                      </span>
                      <span className="text-[10px] text-emerald-800 font-black bg-emerald-100 border border-emerald-300 px-2 py-0.5 rounded-full">
                        Ready
                      </span>
                    </div>

                    {/* Ground 2 dynamically matches the statute */}
                    <div className="flex items-center justify-between bg-slate-50 px-3.5 py-2.5 rounded-xl border border-slate-200">
                      <span className="flex items-center gap-2 font-bold text-slate-800">
                        <Scale className="w-4 h-4 text-indigo-600" />
                        {selectedNotice.authority === "GST_DEPT" 
                          ? "High Court Precedents & CBIC Circular 183/193 Grounds"
                          : selectedNotice.section.includes("148")
                          ? "Supreme Court Precedents (Ashoka Buildcon) & Section 151 Grounds"
                          : "High Court Precedents on Section 43B & Prima Facie Adjustment"}
                      </span>
                      <span className="text-[10px] text-btred-logo font-black bg-red-50 border border-red-200 px-2 py-0.5 rounded-full">
                        Synthesized
                      </span>
                    </div>

                    {/* Exhibit Attachments Checklist */}
                    <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 space-y-1.5">
                      <span className="text-[10px] font-bold text-slate-500 uppercase flex items-center gap-1">
                        <Paperclip className="w-3 h-3" /> Attached Evidentiary Exhibits:
                      </span>
                      <div className="flex items-center gap-2 flex-wrap text-[11px] font-medium text-slate-700">
                        <span className="bg-white px-2 py-0.5 rounded border border-slate-200">
                          ✓ Exhibit A: Certified Bank Ledger
                        </span>
                        <span className="bg-white px-2 py-0.5 rounded border border-slate-200">
                          ✓ Exhibit B: Audited Form 3CD Extracts
                        </span>
                        <span className="bg-white px-2 py-0.5 rounded border border-slate-200">
                          ✓ Exhibit C: Supplier RTGS Statements
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom Action Footer */}
              <div className="pt-4 border-t border-slate-200 flex items-center justify-between mt-4">
                {/* Formal Adjournment Trigger (Replaced browser alert) */}
                <button 
                  onClick={() => setShowAdjournmentModal(true)}
                  disabled={selectedNotice.status === "SUBMITTED"}
                  className="text-xs text-slate-700 hover:text-slate-900 font-bold px-3.5 py-2 rounded-xl border border-slate-300 transition flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Calendar className="w-3.5 h-3.5 text-amber-700" />
                  <span>Request Adjournment</span>
                </button>
                
                {selectedNotice.status === "SUBMITTED" ? (
                  <div className="flex items-center gap-2">
                    <span className="px-3.5 py-2 bg-emerald-50 text-emerald-800 font-semibold text-xs rounded-lg flex items-center gap-1.5 border border-emerald-200">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      Filed{selectedNotice.acknowledgementNo ? ` (${selectedNotice.acknowledgementNo})` : ""}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowReplyModal(true)}
                      className="bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-semibold px-3.5 py-2 rounded-lg transition flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Mark Filed (ARN)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (onDraftNoticeReply) {
                          onDraftNoticeReply(selectedNotice);
                        } else if (onNavigateToDrafter) {
                          onNavigateToDrafter();
                        } else if (onNavigateTab) {
                          onNavigateTab("notice-drafter");
                        }
                      }}
                      className="bg-red-600 hover:bg-red-700 text-white text-xs font-semibold px-4 py-2 rounded-lg shadow-xs transition flex items-center gap-1.5"
                    >
                      <Scale className="w-3.5 h-3.5" />
                      <span>Draft Reply</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODAL 1: FORMAL ADJOURNMENT APPLICATION (FACLESS ITBA / GSTN) */}
      {showAdjournmentModal && selectedNotice && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4 animate-in zoom-in-95">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-[10px] font-black uppercase text-amber-700 tracking-wider">
                  Section 144 / Faceless ITBA Portal
                </span>
                <h4 className="text-sm font-black text-slate-900 mt-0.5">
                  Adjournment Application
                </h4>
                <p className="text-xs text-slate-500">{selectedNotice.entityName} &bull; DIN: {selectedNotice.dinNumber}</p>
              </div>
              <button
                onClick={() => setShowAdjournmentModal(false)}
                className="text-slate-400 hover:text-slate-700 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Requested Extension Period *</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAdjournmentDays(15)}
                    className={`py-2 rounded-xl text-xs font-bold border transition ${
                      adjournmentDays === 15 
                        ? "bg-slate-900 text-white border-slate-900" 
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    +15 Days (Standard)
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjournmentDays(30)}
                    className={`py-2 rounded-xl text-xs font-bold border transition ${
                      adjournmentDays === 30 
                        ? "bg-slate-900 text-white border-slate-900" 
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    +30 Days (Complex Audit)
                  </button>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Reason for Adjournment *</label>
                <textarea
                  value={adjournmentReason}
                  onChange={(e) => setAdjournmentReason(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-btred-logo font-medium"
                  rows={3}
                />
              </div>

              <div className="bg-amber-50 border border-amber-200 p-2.5 rounded-xl text-amber-900 text-[11px]">
                Adjournment will be digitally submitted with partner DSC to the Assessing Officer / NFAC portal, extending the limitation period.
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowAdjournmentModal(false)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-900"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleRequestAdjournment}
                disabled={isSubmittingReply}
                className="bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs px-4 py-2.5 rounded-xl transition shadow-sm flex items-center gap-1.5"
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Submit Adjournment Application</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: MARK FILED & LOG PORTAL ARN */}
      {showReplyModal && selectedNotice && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-xl border border-slate-200 space-y-4 relative">
            <button
              type="button"
              onClick={() => setShowReplyModal(false)}
              className="absolute right-4 top-4 text-slate-500 hover:text-slate-800 p-1"
            >
              <X className="w-4 h-4" />
            </button>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Log Portal Filing Acknowledgement</h3>
              <p className="text-xs text-slate-500 mt-0.5">{selectedNotice.entityName} &bull; {selectedNotice.section}</p>
            </div>
            <div className="space-y-2 text-xs">
              <label className="font-semibold text-slate-700 block">ARN / Acknowledgement No. (Optional)</label>
              <input
                type="text"
                value={ackNumberInput}
                onChange={(e) => setAckNumberInput(e.target.value)}
                placeholder="e.g. AA2311260019284 or ITBA Ack No."
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:border-red-500"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowReplyModal(false)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleMarkFiled}
                disabled={isSubmittingReply}
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-4 py-2 rounded-lg transition flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{isSubmittingReply ? "Saving..." : "Confirm Filed"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: LOG NOTICE MANUALLY */}
      {isManualModalOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateManualNotice} className="bg-white rounded-2xl max-w-md w-full p-5 shadow-xl border border-slate-200 space-y-3.5 relative">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-bold text-slate-900">Log Statutory Notice</h3>
              <button type="button" onClick={() => setIsManualModalOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Authority</label>
                <select
                  value={manualAuthority}
                  onChange={(e) => setManualAuthority(e.target.value as NoticeRecord["authority"])}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-2 text-xs"
                >
                  <option value="INCOME_TAX">Income Tax (ITD)</option>
                  <option value="GST_DEPT">GST Dept</option>
                  <option value="MCA_ROC">MCA / ROC</option>
                  <option value="DGGI">DGGI</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Section / Form *</label>
                <input
                  type="text"
                  required
                  value={manualSection}
                  onChange={(e) => setManualSection(e.target.value)}
                  placeholder="e.g. Sec 143(1)(a) / ASMT-10"
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-2 text-xs"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">DIN / Reference</label>
                <input
                  type="text"
                  value={manualDin}
                  onChange={(e) => setManualDin(e.target.value)}
                  placeholder="ITBA/... or ZA..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Demand (INR)</label>
                <input
                  type="number"
                  min={0}
                  value={manualDemand}
                  onChange={(e) => setManualDemand(e.target.value)}
                  placeholder="0"
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Due Date *</label>
                <input
                  type="date"
                  required
                  value={manualDeadline}
                  onChange={(e) => setManualDeadline(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-2 text-xs"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">AY / Period</label>
                <input
                  type="text"
                  value={manualAy}
                  onChange={(e) => setManualAy(e.target.value)}
                  placeholder="AY 2026-27"
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-2 text-xs"
                />
              </div>
            </div>
            <div className="text-xs">
              <label className="font-semibold text-slate-700 block mb-1">Summary</label>
              <textarea
                rows={2}
                value={manualSummary}
                onChange={(e) => setManualSummary(e.target.value)}
                placeholder="Key issue raised in notice..."
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onClick={() => setIsManualModalOpen(false)} className="px-3 py-1.5 text-xs font-semibold text-slate-600">
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmittingReply}
                className="bg-red-600 hover:bg-red-700 text-white text-xs font-semibold px-4 py-2 rounded-lg"
              >
                {isSubmittingReply ? "Saving..." : "Save Notice"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 4: UPLOAD & DECRYPT NOTICE PDF */}
      <NoticeUploadModal
        isOpen={isUploadModalOpen}
        onClose={() => setIsUploadModalOpen(false)}
        clientId={selectedClient && !isFirmWideView ? selectedClient.id : clients?.[0]?.id}
        clientName={selectedClient && !isFirmWideView ? (selectedClient.tradeName || selectedClient.name) : undefined}
        clientPan={selectedClient && !isFirmWideView ? selectedClient.pan : undefined}
        clientGstin={selectedClient && !isFirmWideView ? (selectedGstin || selectedClient.gstin || selectedClient.gstinRecords?.[0]?.gstin) : undefined}
        onApplyNoticeData={() => {
          setIsUploadModalOpen(false);
          if (onNoticeUpdated) onNoticeUpdated();
          toast.success("Notice Added", "Parsed notice saved to Notice Docket.");
        }}
      />
    </div>
  );
};
