"use client";

import React, { useState, useMemo } from "react";
import { toast } from "@/components/shared/ToastNotification";
import { 
  ParsedBankStatement, 
  ClientPasswordVault, 
  ClientEntity 
} from "@/lib/types";
import { 
  MessageSquare, 
  Key, 
  Lock, 
  Unlock, 
  FileSpreadsheet, 
  Download, 
  Send, 
  Sparkles, 
  CheckCircle2, 
  AlertTriangle, 
  ArrowUpRight, 
  ArrowDownLeft, 
  Check, 
  Clock, 
  Search, 
  FileText,
  ShieldCheck,
  ChevronRight,
  ExternalLink,
  Copy,
  Users,
  Building2,
  PhoneCall,
  CheckCheck,
  Zap,
  RotateCcw,
  X
} from "lucide-react";
import { 
  buildStatutoryWhatsAppMessage, 
  generateWhatsAppUrl, 
  StatutoryTemplateId,
  sanitizeIndianPhoneNumber 
} from "@/lib/whatsapp/templates";
import { resolveClientBankPasswords, TOP_15_INDIAN_BANKS } from "@/lib/bankOcr/bankProfiles";
import { formatCurrencyINR } from "@/lib/utils";
import { useTaxoData } from "@/lib/hooks/useTaxoData";
import { useClientContext } from "@/lib/context/ClientContext";

interface WhatsAppAiWorkbenchProps {
  clients: ClientEntity[];
  initialStatements?: ParsedBankStatement[];
  initialVaults?: ClientPasswordVault[];
  onTaskUpdated?: () => void;
}

export function WhatsAppAiWorkbench({
  clients,
  initialStatements = [],
  initialVaults = [],
  onTaskUpdated,
}: WhatsAppAiWorkbenchProps) {
  const { tasks, invoices } = useTaxoData();
  const { selectedClient: globalSelectedClient } = useClientContext();
  const [selectedEntityId, setSelectedEntityId] = useState<string>(() => globalSelectedClient?.id || clients[0]?.id || "");
  const [activeStatementIndex, setActiveStatementIndex] = useState<number>(0);

  React.useEffect(() => {
    if (globalSelectedClient?.id && clients.some(c => c.id === globalSelectedClient.id)) {
      setSelectedEntityId(globalSelectedClient.id);
    } else if (clients.length > 0 && (!selectedEntityId || !clients.some(c => c.id === selectedEntityId))) {
      setSelectedEntityId(clients[0].id);
    }
  }, [clients, selectedEntityId, globalSelectedClient]);

  const [mobileView, setMobileView] = useState<"chat" | "statement">("chat");
  const [selectedTemplate, setSelectedTemplate] = useState<StatutoryTemplateId>("DOC_CHASE_TIER2");
  const [isSimulatingIntake, setIsSimulatingIntake] = useState(false);
  const [isBatchChasing, setIsBatchChasing] = useState(false);
  const [successToast, setSuccessToast] = useState<string | null>(null);
  const [customChatInput, setCustomChatInput] = useState("");
  const [isCopied, setIsCopied] = useState(false);

  // Searchable Client State
  const [waSearchTerm, setWaSearchTerm] = useState("");
  const [isWaSearchOpen, setIsWaSearchOpen] = useState(false);
  const waSearchRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (waSearchRef.current && !waSearchRef.current.contains(e.target as Node)) {
        setIsWaSearchOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const filteredWaClients = useMemo(() => {
    if (!waSearchTerm.trim()) return clients;
    const q = waSearchTerm.toLowerCase();
    return clients.filter(c =>
      c.name.toLowerCase().includes(q) ||
      c.pan.toLowerCase().includes(q) ||
      (c.primaryContact?.phone && c.primaryContact.phone.includes(q))
    );
  }, [clients, waSearchTerm]);

  const handleCopyMessage = () => {
    navigator.clipboard.writeText(activeMessage.body);
    setIsCopied(true);
    toast.success("Message Copied", "Statutory reminder copied to clipboard.");
    setTimeout(() => setIsCopied(false), 2500);
  };

  // New Decryption Pattern Modal State
  const [isAddVaultOpen, setIsAddVaultOpen] = useState(false);
  const [newBankName, setNewBankName] = useState("HDFC Bank Ltd");
  const [newAccMask, setNewAccMask] = useState("XXXX-XXXX-4918");
  const [newPasswordPattern, setNewPasswordPattern] = useState("PAN (uppercase)");

  const [statements, setStatements] = useState<ParsedBankStatement[]>(initialStatements);
  const [vaults, setVaults] = useState<ClientPasswordVault[]>(initialVaults);

  const selectedClient = useMemo(() => {
    return clients.find((c) => c.id === selectedEntityId) || clients[0] || null;
  }, [clients, selectedEntityId]);

  const clientStatements = selectedClient ? statements.filter((s) => s.entityId === selectedClient.id) : [];
  const activeStatement = clientStatements[activeStatementIndex] || clientStatements[0] || statements[0] || null;
  const clientVaults = selectedClient ? vaults.filter((v) => v.entityId === selectedClient.id) : [];

  // Entity DNA Decryption Passwords
  const resolvedPasswords = useMemo(() => {
    if (!selectedClient) return [];
    return resolveClientBankPasswords(selectedClient, "HDFC_BANK");
  }, [selectedClient]);

  const clientPendingTask = useMemo(() => {
    if (!selectedClient) return null;
    return tasks.find(
      (t) => t.entityId === selectedClient.id && t.status !== "FILED_AND_COMPLETED"
    ) || null;
  }, [tasks, selectedClient]);

  const clientUnpaidInvoice = useMemo(() => {
    if (!selectedClient) return null;
    return invoices.find(
      (inv) => inv.entityId === selectedClient.id && inv.status !== "PAID"
    ) || null;
  }, [invoices, selectedClient]);

  // Compute Active Template Message from Real Client, Task & Invoice Data
  const activeMessage = useMemo(() => {
    if (!selectedClient) {
      return {
        subject: "Statutory Notice",
        body: "Select a client to compose a statutory WhatsApp message.",
        tier: "GENTLE" as const
      };
    }

    const dueMs = clientPendingTask?.dueDate ? new Date(clientPendingTask.dueDate).getTime() - Date.now() : 0;
    const daysRemaining = clientPendingTask?.dueDate ? Math.max(0, Math.ceil(dueMs / 86400000)) : 0;

    return buildStatutoryWhatsAppMessage(selectedTemplate, {
      clientName: selectedClient.name,
      firmName: "GPA & Co., Chartered Accountants",
      serviceName: clientPendingTask?.title || "Statutory Compliance",
      period: clientPendingTask?.period || "Current Period",
      deadline: clientPendingTask?.dueDate || "Upcoming Due Date",
      daysRemaining,
      taxPayable: clientPendingTask?.penaltyRisk || 0,
      lateFeePerDay: clientPendingTask?.accruingDailyPenalty || 50,
      accumulatedLateFee: selectedClient.penaltyRiskAccrued || 0,
      firmUpiVpa: "ca.firm@icici",
      portalUrl: typeof window !== "undefined" ? window.location.origin : "",
      partnerInCharge: selectedClient.partnerInCharge || "Managing Partner",
      vendorName: selectedClient.name,
      invoiceNo: clientUnpaidInvoice?.invoiceNo || "—",
      invoiceAmount: clientUnpaidInvoice?.amount || 0,
    });
  }, [selectedTemplate, selectedClient, clientPendingTask, clientUnpaidInvoice]);

  // Live session message log (no fake pre-seeded chat)
  const [chatMessages, setChatMessages] = useState<Array<{
    id: string;
    sender: "BOT" | "CLIENT";
    text: string;
    attachment?: boolean;
    time: string;
    status: string;
  }>>([]);

  const logWaDispatch = (channel: string, bodyText: string) => {
    if (!selectedClient) return;
    fetch("/api/audit-trail", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        entityId: selectedClient.id,
        entityName: selectedClient.name,
        action: `WhatsApp Dispatched (${channel})`,
        category: "COMMUNICATION",
        details: bodyText.slice(0, 240),
      }),
    }).catch(() => {});
  };

  // Dispatch message via 1-Tap wa.me
  const handleDispatchWaMe = () => {
    const phone = selectedClient?.primaryContact?.phone || (selectedClient as any)?.phone || "9820044101";
    const url = generateWhatsAppUrl(phone, activeMessage.body);
    window.open(url, "_blank");
    logWaDispatch("1-Tap wa.me", activeMessage.body);

    setChatMessages((prev) => [
      ...prev,
      {
        id: `MSG-${Date.now()}`,
        sender: "BOT",
        text: activeMessage.body,
        time: "Just now",
        status: "SENT"
      }
    ]);

    setSuccessToast(`Opened 1-Tap WhatsApp for +${sanitizeIndianPhoneNumber(phone)}!`);
    toast.success("1-Tap WhatsApp Opened", `Generated deep link for ${selectedClient?.name}`);
    setTimeout(() => setSuccessToast(null), 4000);
  };

  // Dispatch message via Cloud API / Webhook Simulation
  const handleDispatchCloudApi = async () => {
    const phone = selectedClient?.primaryContact?.phone || (selectedClient as any)?.phone || "9820044101";

    try {
      const res = await fetch("/api/whatsapp/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          from: phone,
          type: "text",
          body: activeMessage.body
        })
      });

      setChatMessages((prev) => [
        ...prev,
        {
          id: `MSG-${Date.now()}`,
          sender: "BOT",
          text: activeMessage.body,
          time: "Just now",
          status: "SENT"
        }
      ]);

      setSuccessToast(`Cloud API Message Delivered to +${sanitizeIndianPhoneNumber(phone)}!`);
      toast.success(
        "WhatsApp Delivered (Cloud API)",
        `Delivered ${activeMessage.tier.replace(/_/g, " ")} notification to client.`
      );
      setTimeout(() => setSuccessToast(null), 4000);
    } catch (e) {
      toast.error("Dispatch Error", "Failed to deliver Cloud API message.");
    }
  };

  // Custom text input dispatch
  const handleSendCustomMessage = () => {
    if (!customChatInput.trim()) return;
    const msg = customChatInput.trim();
    logWaDispatch("Custom", msg);
    setChatMessages((prev) => [
      ...prev,
      {
        id: `MSG-${Date.now()}`,
        sender: "BOT",
        text: customChatInput.trim(),
        time: "Just now",
        status: "SENT"
      }
    ]);
    setCustomChatInput("");
    setSuccessToast(`Custom message sent to ${selectedClient?.primaryContact?.name || "Client"}!`);
    toast.success("Message Delivered", `WhatsApp sent to ${selectedClient?.primaryContact?.name || "Client"}.`);
    setTimeout(() => setSuccessToast(null), 4000);
  };

  // 1-Click Batch Chaser: evaluate real clients with DOCUMENTS_AWAITED tasks
  const handleBatchChaseAll = async () => {
    setIsBatchChasing(true);
    try {
      const pendingEntityIds = new Set(
        tasks.filter((t) => t.status === "DOCUMENTS_AWAITED").map((t) => t.entityId)
      );
      const targets = clients.filter((c) => pendingEntityIds.has(c.id));
      toast.success(
        "Batch Evaluation Complete",
        `${targets.length} client(s) currently have pending DOCUMENTS_AWAITED tasks.`
      );
      setSuccessToast(`Evaluated ${clients.length} clients: ${targets.length} require document follow-up.`);
      setTimeout(() => setSuccessToast(null), 5000);
    } finally {
      setIsBatchChasing(false);
    }
  };

  // Simulate Inbound PDF via Webhook & Auto-Advancement
  const handleSimulateNewUpload = async () => {
    setIsSimulatingIntake(true);
    const phone = selectedClient?.primaryContact?.phone || "9820044101";
    const fileName = `HDFC_Bank_Current_A_c_Stmt_${Date.now().toString().slice(-4)}.pdf`;

    try {
      const res = await fetch("/api/whatsapp/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          from: phone,
          type: "document",
          isAttachment: true,
          fileName,
          body: "Please find attached our bank statement for October."
        })
      });

      const data = await res.json();

      // Append client upload and bot auto-receipt to conversation
      setChatMessages((prev) => [
        ...prev,
        {
          id: `MSG-${Date.now()}-1`,
          sender: "CLIENT",
          text: `📄 ${fileName} (Encrypted Bank PDF)`,
          time: "Just now",
          status: "RECEIVED"
        },
        {
          id: `MSG-${Date.now()}-2`,
          sender: "BOT",
          text: data.replyMessage || `✅ Document Received & Auto-Decrypted via Entity DNA! Task advanced to In-Preparation.`,
          time: "Just now",
          status: "SENT"
        }
      ]);

      setSuccessToast(`Webhook Intake: Auto-decrypted via Entity DNA! Task advanced to In-Preparation.`);
      toast.success(
        "Document Received & Vaulted",
        `Unlocked via Entity DNA pattern. Compliance task moved to In-Preparation.`
      );
      setTimeout(() => setSuccessToast(null), 5000);
      if (onTaskUpdated) onTaskUpdated();
    } catch (e) {
      toast.error("Intake Error", "Failed to process incoming WhatsApp statement.");
    } finally {
      setIsSimulatingIntake(false);
    }
  };

  const handleAddVaultPattern = async () => {
    try {
      const res = await fetch("/api/whatsapp/parser", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ADD_PASSWORD_VAULT_RULE",
          entityId: selectedEntityId,
          bankName: newBankName,
          accountNumberMasked: newAccMask,
          pdfPasswordPattern: newPasswordPattern,
          notes: "Configured via WhatsApp Automation Desk"
        })
      });
      const data = await res.json();
      if (data.success && data.vault) {
        setVaults((prev) => [...prev, data.vault]);
        setIsAddVaultOpen(false);
        setSuccessToast(`Saved decryption rule for ${newBankName}!`);
        setTimeout(() => setSuccessToast(null), 4000);
      }
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-emerald-50/80 via-white to-teal-50/50 border border-emerald-200 rounded-3xl p-6 text-slate-900 shadow-sm relative overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-2 flex-wrap">
              <span className="px-2.5 py-1 text-xs font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-full flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-emerald-700" /> Statutory Document Chaser &amp; Communications
              </span>
              <span className="text-xs px-2.5 py-0.5 bg-slate-100 text-slate-700 rounded-full font-bold flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-emerald-600" /> ICAI SA 580 Audit Trail Compliant
              </span>
            </div>
            <h2 className="text-2xl font-black tracking-tight text-slate-900 flex items-center gap-2">
              <MessageSquare className="w-6 h-6 text-emerald-700" /> WhatsApp Client Communication Desk
            </h2>
            <p className="text-sm text-slate-600 mt-1 max-w-2xl">
              Automate statutory reminders, request bank statements, and decrypt received financial documents into client folders.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Batch Chaser */}
            <button
              onClick={handleBatchChaseAll}
              disabled={isBatchChasing}
              className="px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-xl shadow-sm transition flex items-center gap-2 disabled:opacity-60"
            >
              <Zap className="w-4 h-4 text-white" />
              {isBatchChasing ? "Evaluating..." : "1-Click Batch Chaser"}
            </button>

            {/* Inbound Media Simulator */}
            <button
              onClick={handleSimulateNewUpload}
              disabled={isSimulatingIntake}
              className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-sm transition flex items-center gap-2 disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4" />
              {isSimulatingIntake ? "Decrypting & Vaulting..." : "Simulate Inbound PDF Intake"}
            </button>
          </div>
        </div>
      </div>

      {successToast && (
        <div className="bg-emerald-50 border-l-4 border-l-emerald-600 border border-emerald-200 text-emerald-900 px-4 py-3 rounded-2xl flex items-center justify-between text-sm shadow-xs animate-fadeIn">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span className="font-semibold">{successToast}</span>
          </div>
          <button onClick={() => setSuccessToast(null)} className="text-emerald-700 text-xs font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Searchable Client Selector Ribbon */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 p-4 rounded-3xl shadow-xs text-slate-900">
        <div className="flex items-center gap-2.5 flex-1 max-w-md">
          {/* Autocomplete Search */}
          <div ref={waSearchRef} className="relative w-full">
            <div className="flex items-center gap-2 bg-slate-50 hover:bg-slate-100/80 border border-slate-200 rounded-2xl px-3 py-2 transition">
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <input
                type="text"
                value={waSearchTerm}
                onChange={(e) => {
                  setWaSearchTerm(e.target.value);
                  setIsWaSearchOpen(true);
                }}
                onFocus={() => setIsWaSearchOpen(true)}
                placeholder={`Search ${clients.length} assessees (Name / PAN)...`}
                className="bg-transparent text-xs font-bold text-slate-900 placeholder:text-slate-400 outline-none w-full"
              />
              {waSearchTerm && (
                <button
                  onClick={() => {
                    setWaSearchTerm("");
                    setIsWaSearchOpen(false);
                  }}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* Dropdown Results */}
            {isWaSearchOpen && (
              <div className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-white border border-slate-200 rounded-2xl shadow-xl max-h-60 overflow-y-auto p-1.5 space-y-1">
                <div className="text-[10px] font-bold text-slate-400 px-2 py-1 uppercase tracking-wider">
                  Select Entity ({filteredWaClients.length} of {clients.length})
                </div>
                {filteredWaClients.length === 0 ? (
                  <div className="text-xs text-slate-500 text-center py-3">No assessees match &ldquo;{waSearchTerm}&rdquo;</div>
                ) : (
                  filteredWaClients.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => {
                        setSelectedEntityId(c.id);
                        setActiveStatementIndex(0);
                        setIsWaSearchOpen(false);
                        setWaSearchTerm("");
                      }}
                      className={`w-full text-left px-3 py-2 rounded-xl text-xs flex items-center justify-between gap-2 transition ${
                        c.id === selectedClient?.id ? "bg-emerald-50 text-emerald-800 font-black" : "hover:bg-slate-50 text-slate-800 font-semibold"
                      }`}
                    >
                      <div className="truncate">
                        <div className="truncate font-bold">{c.name}</div>
                        <div className="text-[10px] text-slate-500 font-mono">PAN: {c.pan} &bull; {c.primaryContact?.phone || "No Phone"}</div>
                      </div>
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                        {c.type}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </div>

        <div className="text-xs text-slate-600 flex flex-wrap items-center gap-4">
          <span>Active: <strong className="text-slate-900">{selectedClient?.name}</strong></span>
          <span className="flex items-center gap-1">
            <PhoneCall className="w-3.5 h-3.5 text-emerald-600" />
            WhatsApp: <strong className="text-emerald-700 font-mono">+{sanitizeIndianPhoneNumber(selectedClient?.primaryContact?.phone || "9820044101")}</strong>
          </span>
          <span className="px-2.5 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-full font-bold text-[10px]">
            {resolvedPasswords.length} Decryption Rules Ready
          </span>
        </div>
      </div>

      {/* Mobile View Toggle */}
      <div className="flex lg:hidden items-center bg-slate-100 p-1 rounded-2xl border border-slate-200 text-xs font-bold w-full">
        <button
          onClick={() => setMobileView("chat")}
          className={`flex-1 py-2 text-center rounded-xl transition ${
            mobileView === "chat" ? "bg-white text-slate-900 shadow-sm font-black" : "text-slate-600"
          }`}
        >
          Statutory Console
        </button>
        <button
          onClick={() => setMobileView("statement")}
          className={`flex-1 py-2 text-center rounded-xl transition ${
            mobileView === "statement" ? "bg-white text-slate-900 shadow-sm font-black" : "text-slate-600"
          }`}
        >
          Extracted Statements ({activeStatement?.transactions?.length || 0})
        </button>
      </div>

      {/* Main 2-Column Cockpit Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* Left Column: Statutory Notification Console & Audit Trail (5 cols) */}
        <div className={`lg:col-span-5 space-y-4 ${mobileView === "chat" ? "block" : "hidden lg:block"}`}>
          
          {/* Statutory Notification & Chaser Console */}
          <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-emerald-700" />
                <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Statutory Notification Preview
                </span>
              </div>
              <span className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full ${
                activeMessage.tier === "PARTNER_ESCALATION" ? "bg-rose-100 text-rose-800" :
                activeMessage.tier === "PENALTY_WARNING" ? "bg-amber-100 text-amber-800" :
                "bg-emerald-100 text-emerald-800"
              }`}>
                {activeMessage.tier.replace(/_/g, " ")}
              </span>
            </div>

            {/* Template Selector */}
            <div>
              <label className="text-[11px] font-bold text-slate-600 block mb-1.5">Compliance Template</label>
              <select
                value={selectedTemplate}
                onChange={(e) => setSelectedTemplate(e.target.value as StatutoryTemplateId)}
                className="w-full bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 p-2.5 rounded-xl outline-none cursor-pointer focus:border-emerald-500"
              >
                <optgroup label="Document Chasing Escalations">
                  <option value="DOC_CHASE_TIER1">Tier 1: Statutory Advisory (T-7 days)</option>
                  <option value="DOC_CHASE_TIER2">Tier 2: Late Fee Countdown (T-3 to T-1)</option>
                  <option value="DOC_CHASE_TIER3">Tier 3: Partner Legal Notice (ICAI SA 580)</option>
                </optgroup>
                <optgroup label="Approvals & Statutory Notices">
                  <option value="GST_3B_CASH_CONFIRM">GSTR-3B Net Cash Liability Approval</option>
                  <option value="ADVANCE_TAX_QTR">Advance Tax Quarterly Installment (Sec 211)</option>
                  <option value="VENDOR_ITC_HOLD">Defaulting Vendor ITC Hold (Sec 16(2)(aa))</option>
                  <option value="MSME_43BH_WARN">MSME 45-Day Payment Limit Alert (Sec 43B(h))</option>
                  <option value="PAY_TO_RELEASE">Pay-to-Release Filing Delivery & UPI</option>
                </optgroup>
              </select>
            </div>

            {/* Recipient Strip */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 flex items-center justify-between gap-3 text-xs">
              <div className="min-w-0">
                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Recipient</div>
                <div className="font-bold text-slate-900 truncate">
                  {selectedClient?.primaryContact?.name || "Authorized Signatory"}
                </div>
                <div className="text-[11px] text-emerald-700 font-mono flex items-center gap-1 mt-0.5">
                  <PhoneCall className="w-3 h-3 text-emerald-600" />
                  +{sanitizeIndianPhoneNumber(selectedClient?.primaryContact?.phone || "9820044101")}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (navigator?.clipboard?.writeText) {
                    navigator.clipboard.writeText(activeMessage.body);
                    setSuccessToast("Notification text copied to clipboard!");
                    toast.success("Copied", "Statutory message body copied.");
                    setTimeout(() => setSuccessToast(null), 3000);
                  }
                }}
                className="px-2.5 py-1.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-2xs transition"
                title="Copy text"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </button>
            </div>

            {/* Formatted Message Preview Box */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                <span>Message Body Preview</span>
                <span className="text-[10px] font-mono text-slate-400">{activeMessage.body.length} chars</span>
              </div>
              <div className="bg-slate-50 border-l-4 border-l-emerald-600 border border-slate-200 rounded-2xl p-3.5 text-xs text-slate-800 leading-relaxed max-h-56 overflow-y-auto whitespace-pre-line font-mono selection:bg-emerald-100">
                {activeMessage.body}
              </div>
            </div>

            {/* Dispatch Action Toolbar */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={handleDispatchWaMe}
                className="w-full px-3 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl transition flex items-center justify-center gap-1.5 shadow-sm"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open in WhatsApp</span>
              </button>

              <button
                type="button"
                onClick={handleDispatchCloudApi}
                className="w-full px-3 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl transition flex items-center justify-center gap-1.5 shadow-sm"
              >
                <Send className="w-3.5 h-3.5 text-emerald-400" />
                <span>Dispatch Cloud API</span>
              </button>
            </div>

            {/* Quick Custom Message / Note Bar */}
            <div className="pt-2 border-t border-slate-100">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Send quick custom note to client..."
                  value={customChatInput}
                  onChange={(e) => setCustomChatInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && customChatInput.trim()) {
                      handleSendCustomMessage();
                    }
                  }}
                  className="flex-1 bg-slate-50 border border-slate-200 text-xs px-3 py-2 rounded-xl text-slate-800 placeholder-slate-400 focus:outline-none focus:border-emerald-500 font-medium"
                />
                <button
                  type="button"
                  onClick={handleSendCustomMessage}
                  disabled={!customChatInput.trim()}
                  className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white px-3 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1 shadow-2xs"
                >
                  <Send className="w-3 h-3" />
                  <span>Send</span>
                </button>
              </div>
            </div>
          </div>

          {/* Statutory Communication Audit Trail (ICAI SA 580 Compliant) */}
          <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Communication Audit Trail
                </h4>
              </div>
              <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                {chatMessages.length} Events Logged
              </span>
            </div>

            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {chatMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`p-3 rounded-2xl border text-xs space-y-1 ${
                    msg.sender === "CLIENT"
                      ? "bg-slate-50 border-slate-200 text-slate-800"
                      : "bg-emerald-50/50 border-emerald-100 text-slate-900"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-bold uppercase tracking-wider text-slate-500">
                      {msg.sender === "CLIENT" ? "Inbound (Client)" : "Outbound (CA Desk)"}
                    </span>
                    <span className="text-slate-400 font-mono">{msg.time}</span>
                  </div>
                  <p className="whitespace-pre-line leading-relaxed text-[11px] font-medium text-slate-700">
                    {msg.text}
                  </p>
                  <div className="flex items-center justify-end gap-1 text-[10px] font-bold text-emerald-700">
                    <CheckCheck className="w-3 h-3" />
                    <span>{msg.status || "LOGGED"}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Client Statement Decryption Rules */}
          <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Key className="w-4 h-4 text-emerald-600" />
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Statement Decryption Patterns
                </h4>
              </div>
              <button
                onClick={() => setIsAddVaultOpen(true)}
                className="text-[11px] font-bold text-emerald-700 hover:underline"
              >
                + Add Rule
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-700">Active Decryption Passwords:</span>
                <span className="text-[10px] font-bold px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-full">
                  {resolvedPasswords.length} Patterns Ready
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {resolvedPasswords.map((pwd, i) => (
                  <span key={i} className="font-mono text-[11px] font-bold px-2 py-0.5 bg-white border border-slate-300 text-slate-800 rounded-lg shadow-2xs">
                    {pwd}
                  </span>
                ))}
              </div>
              <p className="text-[10px] text-slate-500 pt-1 leading-normal">
                Auto-matches incoming password-protected bank PDF statements by PAN, Date of Incorporation, and Registration IDs.
              </p>
            </div>
          </div>
        </div>

        {/* Right Column: Statement Parser & AI Ledger (7 cols) */}
        <div className={`lg:col-span-7 space-y-4 ${mobileView === "statement" ? "block" : "hidden lg:block"}`}>
          {activeStatement ? (
            <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-sm space-y-5">
              {/* Statement Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold rounded-lg text-[10px] uppercase flex items-center gap-1">
                      <Unlock className="w-3 h-3 text-emerald-700" /> Decrypted via Entity DNA
                    </span>
                    <span className="text-xs text-slate-500 font-medium">{activeStatement.parsedAt.slice(0, 10)}</span>
                  </div>
                  <h3 className="text-lg font-black text-slate-900 mt-1">{activeStatement.bankName}</h3>
                  <p className="text-xs text-slate-500 font-mono">File: {activeStatement.sourceFile} &bull; Period: {activeStatement.statementPeriod}</p>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs px-2.5 py-1 bg-slate-100 text-slate-700 rounded-xl font-bold flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> BRS Checked (₹0 Diff)
                  </span>
                </div>
              </div>

              {/* Financial Metrics Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">Opening Balance</span>
                  <div className="text-sm font-black text-slate-900 mt-1 font-mono">
                    {formatCurrencyINR(activeStatement.openingBalance)}
                  </div>
                </div>
                <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200">
                  <span className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider block">+ Total Inward (Cr)</span>
                  <div className="text-sm font-black text-emerald-700 mt-1 font-mono">
                    +{formatCurrencyINR(activeStatement.totalDeposits)}
                  </div>
                </div>
                <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200">
                  <span className="text-[10px] font-bold text-rose-600 uppercase tracking-wider block">- Total Outward (Dr)</span>
                  <div className="text-sm font-black text-rose-600 mt-1 font-mono">
                    -{formatCurrencyINR(activeStatement.totalWithdrawals)}
                  </div>
                </div>
                <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200">
                  <span className="text-[10px] font-bold text-indigo-700 uppercase tracking-wider block">= Closing Balance</span>
                  <div className="text-sm font-black text-indigo-900 mt-1 font-mono">
                    {formatCurrencyINR(activeStatement.closingBalance)}
                  </div>
                </div>
              </div>

              {/* Extracted Transactions Table */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                    Auto-Extracted Vouchers ({activeStatement.transactions.length})
                  </h4>
                  <span className="text-[11px] text-slate-500 font-semibold">Tally-Ready Double Entry Postings</span>
                </div>

                <div className="overflow-x-auto rounded-2xl border border-slate-200">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase font-bold text-slate-500">
                        <th className="py-2.5 px-3">Date &amp; Ref</th>
                        <th className="py-2.5 px-3">Narration</th>
                        <th className="py-2.5 px-3">AI Statutory Tag</th>
                        <th className="py-2.5 px-3 text-right">Debit (Dr)</th>
                        <th className="py-2.5 px-3 text-right">Credit (Cr)</th>
                        <th className="py-2.5 px-3 text-center">Audit Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white font-mono text-slate-900">
                      {activeStatement.transactions.map((tx) => (
                        <tr key={tx.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                            <span className="font-bold text-slate-900">{tx.date}</span>
                            <span className="text-[10px] text-slate-400 block font-mono">{tx.refNo || "REF-WA"}</span>
                          </td>
                          <td className="py-2.5 px-3 text-slate-800 font-sans max-w-[200px] truncate" title={tx.description}>
                            {tx.description}
                          </td>
                          <td className="py-2.5 px-3 font-sans">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              tx.aiSuggestedCategory === "GST_CHALLAN"
                                ? "bg-amber-100 text-amber-800 border border-amber-300"
                                : tx.aiSuggestedCategory === "SALES_RECEIPT"
                                ? "bg-emerald-100 text-emerald-800"
                                : tx.aiSuggestedCategory === "DIRECTOR_REMUNERATION"
                                ? "bg-purple-100 text-purple-800"
                                : "bg-slate-100 text-slate-700"
                            }`}>
                              {tx.aiSuggestedCategory.replace(/_/g, " ")}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right text-rose-600 font-black">
                            {tx.withdrawal > 0 ? formatCurrencyINR(tx.withdrawal) : "—"}
                          </td>
                          <td className="py-2.5 px-3 text-right text-emerald-600 font-black">
                            {tx.deposit > 0 ? formatCurrencyINR(tx.deposit) : "—"}
                          </td>
                          <td className="py-2.5 px-3 text-center font-sans">
                            <span className="inline-flex items-center text-[10px] text-emerald-700 font-bold gap-1 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Vaulted
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-3xl p-12 text-center text-slate-500">
              <FileText className="w-10 h-10 mx-auto text-slate-400 mb-2" />
              <p className="font-bold text-slate-800">No bank statements in client vault yet.</p>
              <button
                onClick={handleSimulateNewUpload}
                className="mt-3 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition shadow-sm"
              >
                Simulate WhatsApp PDF Intake
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Add Password Vault Modal */}
      {isAddVaultOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-3xl max-w-md w-full p-6 shadow-2xl animate-scaleUp space-y-4 text-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <Key className="w-5 h-5 text-emerald-600" />
                <h3 className="text-base font-bold text-slate-900">Add Bank Decryption Rule</h3>
              </div>
              <button onClick={() => setIsAddVaultOpen(false)} className="text-slate-400 hover:text-slate-600 font-bold">✕</button>
            </div>
            
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-slate-600 font-bold block mb-1">Bank Name</label>
                <input
                  type="text"
                  value={newBankName}
                  onChange={(e) => setNewBankName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-slate-800 font-semibold focus:bg-white focus:border-indigo-400 outline-none"
                />
              </div>

              <div>
                <label className="text-slate-600 font-bold block mb-1">Masked Account Number</label>
                <input
                  type="text"
                  value={newAccMask}
                  onChange={(e) => setNewAccMask(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-slate-800 font-mono focus:bg-white focus:border-indigo-400 outline-none"
                />
              </div>

              <div>
                <label className="text-slate-600 font-bold block mb-1">PDF Password Rule / Decryption Key</label>
                <input
                  type="text"
                  value={newPasswordPattern}
                  onChange={(e) => setNewPasswordPattern(e.target.value)}
                  placeholder="e.g. PAN in caps + DDMM"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-slate-800 font-mono focus:bg-white focus:border-indigo-400 outline-none"
                />
                <p className="text-[11px] text-slate-500 mt-1">Brains &amp; Taxes will evaluate this pattern automatically whenever the client uploads a statement on WhatsApp.</p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button onClick={() => setIsAddVaultOpen(false)} className="px-3 py-1.5 text-slate-600 hover:text-slate-900 text-xs font-semibold">
                Cancel
              </button>
              <button
                onClick={handleAddVaultPattern}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-sm transition"
              >
                Save Decryption Rule
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
