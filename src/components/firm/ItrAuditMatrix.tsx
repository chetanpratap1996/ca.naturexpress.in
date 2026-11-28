"use client";

import React, { useState, useMemo, useEffect } from "react";
import {
  Calculator,
  Search,
  CheckCircle2,
  Clock,
  AlertTriangle,
  FileCheck2,
  Lock,
  RefreshCw,
  ArrowUpRight,
  UploadCloud,
} from "lucide-react";
import { ComplianceTask, ClientEntity, PortalCredential, DscRecord, WorkflowStatus } from "@/lib/types";
import { ContextualFilingDrawer } from "@/components/shared/ContextualFilingDrawer";
import { BulkMultiClientDropzoneModal } from "@/components/shared/BulkMultiClientDropzoneModal";
import { useClientContext } from "@/lib/context/ClientContext";
import { UniversalClientSelector } from "@/components/shared/UniversalClientSelector";
import {
  ClientTaxBridgePayload,
  readClientTaxBridge,
  syncClientTaxBridgeFromServer,
  TAX_BRIDGE_EVENT,
} from "@/lib/taxAudit/clientTaxBridge";
import { PreAuditRadarBar } from "@/components/taxAudit/PreAuditRadarBar";
import { formatCurrencyINR } from "@/lib/utils";

interface ItrAuditMatrixProps {
  tasks: ComplianceTask[];
  clients: ClientEntity[];
  credentials: PortalCredential[];
  dscTokens: DscRecord[];
  onUpdateTask: (taskId: string, data: Partial<ComplianceTask>) => Promise<void>;
  onRefreshData?: () => Promise<void>;
  onNavigateTab?: (tabId: string) => void;
}

function getApplicableItrForm(entityType?: string): string {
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
      return "ITR-3";
  }
}

function getDefaultRegimeLabel(entityType?: string): string {
  if (entityType === "PVT_LTD" || entityType === "PUBLIC_LTD") {
    return "Sec 115BAA (22%)";
  }
  if (entityType === "LLP" || entityType === "PARTNERSHIP") {
    return "Sec 167A (30%)";
  }
  if (entityType === "TRUST_NGO") {
    return "Sec 11 / 12AB";
  }
  return "Sec 115BAC (New)";
}

function getStatutorySectionLabel(task: ComplianceTask, isFiled: boolean, isCritical: boolean): string {
  if (isFiled) return "Filed";
  if (isCritical) return task.category === "TAX_AUDIT" ? "Overdue / Sec 271B" : "Overdue / Sec 234F";
  const lower = task.title.toLowerCase();
  if (lower.includes("advance tax")) return "Sec 208 / 211";
  if (task.category === "TAX_AUDIT" || lower.includes("3cd")) return "Sec 44AB";
  return "Sec 139(1)";
}

export const ItrAuditMatrix: React.FC<ItrAuditMatrixProps> = ({
  tasks,
  clients,
  credentials,
  dscTokens,
  onUpdateTask,
  onRefreshData,
  onNavigateTab,
}) => {
  const { selectedClient, isFirmWideView, selectedAy, selectedFy, selectClient } = useClientContext();
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "PENDING" | "FILED" | "CRITICAL" | "EXCEPTIONS">("ALL");
  const [categoryFilter, setCategoryFilter] = useState<"ALL" | "INCOME_TAX" | "TAX_AUDIT">("ALL");
  const [selectedAyFilter, setSelectedAyFilter] = useState<string>("ALL");
  const [activeFilingTask, setActiveFilingTask] = useState<ComplianceTask | null>(null);
  const [activeClient, setActiveClient] = useState<ClientEntity | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isBulkDropzoneOpen, setIsBulkDropzoneOpen] = useState(false);
  const [bridgeVersion, setBridgeVersion] = useState(0);

  useEffect(() => {
    const onBridge = () => setBridgeVersion((v) => v + 1);
    window.addEventListener(TAX_BRIDGE_EVENT, onBridge);
    return () => window.removeEventListener(TAX_BRIDGE_EVENT, onBridge);
  }, []);

  // Filter only Direct Tax & Audit tasks, scoped to client if selected
  const itTasks = useMemo(() => {
    return tasks.filter((t) => {
      const isTaxCategory = t.category === "INCOME_TAX" || t.category === "TAX_AUDIT";
      if (!isTaxCategory) return false;
      if (selectedClient && !isFirmWideView) {
        return (
          t.entityId === selectedClient.id ||
          t.entityName.toLowerCase() === selectedClient.name.toLowerCase() ||
          t.groupId === selectedClient.groupId
        );
      }
      return true;
    });
  }, [tasks, selectedClient, isFirmWideView]);

  // Sync TaxBridge from server for visible entities
  useEffect(() => {
    const ids = Array.from(new Set(itTasks.map((t) => t.entityId).filter(Boolean))).slice(0, 15);
    ids.forEach((id) => {
      syncClientTaxBridgeFromServer(id, selectedAy).catch(() => {});
    });
  }, [itTasks, selectedAy]);

  const bridgeMap = useMemo(() => {
    void bridgeVersion;
    const map: Record<string, ClientTaxBridgePayload> = {};
    itTasks.forEach((t) => {
      if (t.entityId && !map[t.entityId]) {
        map[t.entityId] = readClientTaxBridge(t.entityId, selectedAy);
      }
    });
    return map;
  }, [itTasks, selectedAy, bridgeVersion]);

  const availablePeriods = useMemo(() => {
    const set = new Set<string>();
    itTasks.forEach((t) => {
      if (t.period) set.add(t.period);
    });
    return Array.from(set);
  }, [itTasks]);

  const filteredTasks = useMemo(() => {
    return itTasks.filter((t) => {
      const client = clients.find((c) => c.id === t.entityId);
      const matchesSearch =
        !searchQuery ||
        t.entityName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        t.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (client?.pan && client.pan.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchesCategory = categoryFilter === "ALL" || t.category === categoryFilter;
      const matchesPeriod = selectedAyFilter === "ALL" || t.period === selectedAyFilter;

      let matchesStatus = true;
      if (statusFilter === "FILED") {
        matchesStatus = t.status === "FILED_AND_COMPLETED";
      } else if (statusFilter === "PENDING") {
        matchesStatus = t.status !== "FILED_AND_COMPLETED";
      } else if (statusFilter === "CRITICAL") {
        matchesStatus = t.priority === "CRITICAL" && t.status !== "FILED_AND_COMPLETED";
      } else if (statusFilter === "EXCEPTIONS") {
        const b = bridgeMap[t.entityId];
        const hasAlerts = Boolean(b?.graphOutput?.preAuditAlerts?.length);
        const needsPartner = b?.versionState === "ARTICLE_REVIEW";
        matchesStatus = (t.priority === "CRITICAL" && t.status !== "FILED_AND_COMPLETED") || hasAlerts || needsPartner;
      }

      return matchesSearch && matchesCategory && matchesPeriod && matchesStatus;
    });
  }, [itTasks, clients, searchQuery, categoryFilter, selectedAyFilter, statusFilter, bridgeMap]);

  const metrics = useMemo(() => {
    const total = itTasks.length;
    const filed = itTasks.filter((t) => t.status === "FILED_AND_COMPLETED").length;
    const audits = itTasks.filter((t) => t.category === "TAX_AUDIT").length;
    const critical = itTasks.filter(
      (t) => t.priority === "CRITICAL" && t.status !== "FILED_AND_COMPLETED"
    ).length;
    const rate = total > 0 ? Math.round((filed / total) * 100) : 0;
    return { total, filed, audits, critical, rate };
  }, [itTasks]);

  const handleOpenFiling = (task: ComplianceTask) => {
    const client = clients.find((c) => c.id === task.entityId) || {
      id: task.entityId,
      groupId: task.groupId,
      groupName: "",
      name: task.entityName,
      type: "PVT_LTD",
      pan: task.pan || "",
      gstin: task.gstin || "",
      turnoverCr: 0,
      partnerInCharge: task.reviewedBy || "",
      assignedArticle: task.assignedTo || "",
      incorporationYear: new Date().getFullYear(),
      penaltyRiskAccrued: 0,
      primaryContact: {
        name: "",
        phone: "",
        email: "",
        designation: "",
      },
    };

    setActiveFilingTask(task);
    setActiveClient(client);
    setIsDrawerOpen(true);
  };

  const handleOpenWorkbench = (task: ComplianceTask, targetTab: string) => {
    const client = clients.find((c) => c.id === task.entityId);
    if (client) {
      selectClient(client);
    }
    onNavigateTab?.(targetTab);
  };

  const handleFilingCompleted = async (taskId: string, arnOrAck: string) => {
    await onUpdateTask(taskId, {
      status: "FILED_AND_COMPLETED" as WorkflowStatus,
      arnNumber: arnOrAck,
      filingDate: new Date().toISOString().split("T")[0],
    });
    if (onRefreshData) {
      await onRefreshData();
    }
  };

  return (
    <div className="space-y-3">
      {/* Compact Enterprise Header & KPI Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-red-600 shrink-0" />
            <span className="text-sm font-bold text-slate-900">Direct Tax &amp; Audit Matrix</span>
            <span className="text-[11px] font-mono font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
              FY {selectedFy} &bull; AY {selectedAy}
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <UniversalClientSelector variant="compact" />
            <button
              onClick={() => setIsBulkDropzoneOpen(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white transition"
              title="Drop multiple AIS, GSTR-2B, Prior-Year JSON, or Tally XML files at once"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Bulk Dropzone</span>
            </button>
            {onRefreshData && (
              <button
                onClick={() => onRefreshData()}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 transition"
                title="Sync Live Records"
              >
                <RefreshCw className="w-3.5 h-3.5 text-slate-600" />
                <span>Sync</span>
              </button>
            )}
          </div>
        </div>

        {/* 4 Metric Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2.5 border-t border-slate-100">
          <div
            onClick={() => setStatusFilter("ALL")}
            className="bg-slate-50/70 hover:bg-slate-100/80 border border-slate-200 px-3 py-2 rounded-lg cursor-pointer transition"
          >
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Total Obligations</span>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className="text-lg font-bold text-slate-900">{metrics.total}</span>
              <span className="text-[10px] text-slate-500">Filings</span>
            </div>
          </div>

          <div
            onClick={() => setStatusFilter("FILED")}
            className="bg-emerald-50/50 hover:bg-emerald-100/60 border border-emerald-200 px-3 py-2 rounded-lg cursor-pointer transition"
          >
            <span className="text-[10px] uppercase font-semibold text-emerald-700 block">ITR &amp; 3CD Filed</span>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className="text-lg font-bold text-emerald-800">{metrics.filed}</span>
              <span className="text-[10px] text-emerald-600 font-mono">{metrics.rate}%</span>
            </div>
          </div>

          <div
            onClick={() => setCategoryFilter("TAX_AUDIT")}
            className="bg-purple-50/50 hover:bg-purple-100/60 border border-purple-200 px-3 py-2 rounded-lg cursor-pointer transition"
          >
            <span className="text-[10px] uppercase font-semibold text-purple-700 block">Sec 44AB Audits</span>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className="text-lg font-bold text-purple-800">{metrics.audits}</span>
              <span className="text-[10px] text-purple-600">Form 3CD</span>
            </div>
          </div>

          <div
            onClick={() => setStatusFilter("CRITICAL")}
            className="bg-red-50/50 hover:bg-red-100/60 border border-red-200 px-3 py-2 rounded-lg cursor-pointer transition"
          >
            <span className="text-[10px] uppercase font-semibold text-red-700 block">Critical Deadlines</span>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className="text-lg font-bold text-red-700">{metrics.critical}</span>
              <span className="text-[10px] text-red-600">Sec 234F / 271B</span>
            </div>
          </div>
        </div>
      </div>

      {/* Compact Pre-Audit Radar when a specific client is selected */}
      {selectedClient && !isFirmWideView && bridgeMap[selectedClient.id] && (
        <PreAuditRadarBar
          graph={bridgeMap[selectedClient.id].graphOutput}
          versionState={bridgeMap[selectedClient.id].versionState || "DRAFT"}
          onNavigateTab={onNavigateTab}
          compact
        />
      )}

      {/* Filter & Search Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-2.5 shadow-xs flex flex-col md:flex-row items-center justify-between gap-2">
        <div className="relative w-full md:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search entity, PAN, obligation..."
            className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-red-500"
          />
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto overflow-x-auto scrollbar-none">
          <div className="flex items-center bg-slate-100 p-0.5 rounded-lg text-xs font-semibold text-slate-600 shrink-0">
            <button
              onClick={() => setCategoryFilter("ALL")}
              className={`px-2.5 py-1 rounded-md transition ${
                categoryFilter === "ALL" ? "bg-white text-slate-900 shadow-xs" : "hover:text-slate-900"
              }`}
            >
              All
            </button>
            <button
              onClick={() => setCategoryFilter("INCOME_TAX")}
              className={`px-2.5 py-1 rounded-md transition ${
                categoryFilter === "INCOME_TAX" ? "bg-white text-slate-900 shadow-xs" : "hover:text-slate-900"
              }`}
            >
              ITR &amp; Adv Tax
            </button>
            <button
              onClick={() => setCategoryFilter("TAX_AUDIT")}
              className={`px-2.5 py-1 rounded-md transition ${
                categoryFilter === "TAX_AUDIT" ? "bg-white text-purple-700 shadow-xs" : "hover:text-slate-900"
              }`}
            >
              Form 3CD
            </button>
          </div>

          <button
            onClick={() => setStatusFilter(statusFilter === "EXCEPTIONS" ? "ALL" : "EXCEPTIONS")}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition shrink-0 ${
              statusFilter === "EXCEPTIONS"
                ? "bg-red-600 text-white border-red-600"
                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            }`}
            title="Show only clients with Pre-Audit Alerts, Critical Deadlines, or Partner Review pending"
          >
            Partner Exceptions Only
          </button>

          {availablePeriods.length > 0 && (
            <select
              value={selectedAyFilter}
              onChange={(e) => setSelectedAyFilter(e.target.value)}
              className="bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 rounded-lg px-2.5 py-1.5 focus:outline-none shrink-0"
            >
              <option value="ALL">All Periods</option>
              {availablePeriods.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Main Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-slate-50 text-slate-500 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5">Assessee &amp; PAN</th>
                <th className="px-4 py-2.5">Obligation &amp; Form</th>
                <th className="px-4 py-2.5">Due Date</th>
                <th className="px-4 py-2.5">Regime &amp; Tax</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {filteredTasks.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-10 text-slate-500">
                    <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto mb-1.5 opacity-60" />
                    <p className="font-semibold text-xs text-slate-700">No obligations matching filter</p>
                  </td>
                </tr>
              ) : (
                filteredTasks.map((t) => {
                  const client = clients.find((c) => c.id === t.entityId);
                  const isFiled = t.status === "FILED_AND_COMPLETED";
                  const isCritical = t.priority === "CRITICAL" && !isFiled;
                  const isAudit = t.category === "TAX_AUDIT";
                  const pan = client?.pan || t.pan || "PAN Pending";
                  const bridge = bridgeMap[t.entityId];
                  const itrForm = bridge?.itrFormType || getApplicableItrForm(client?.type);
                  const hasComputedItr = Boolean(bridge?.itrSyncedAt);
                  const regimeLabel = bridge?.regimeChoice || getDefaultRegimeLabel(client?.type);

                  return (
                    <tr
                      key={t.id}
                      className={`hover:bg-slate-50/80 transition ${isCritical ? "bg-red-50/20" : ""}`}
                    >
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{t.entityName}</div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="font-mono text-[10px] text-slate-600 font-semibold bg-slate-100 px-1.5 py-0.2 rounded">
                            {pan}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {client?.type ? client.type.replace(/_/g, " ") : "Entity"}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                              isAudit ? "bg-purple-100 text-purple-800" : "bg-blue-100 text-blue-800"
                            }`}
                          >
                            {isAudit ? "3CD" : itrForm}
                          </span>
                          <span className="font-semibold text-slate-800">{t.title}</span>
                        </div>
                        <span className="text-[10px] text-slate-500 font-mono mt-0.5 block">{t.period}</span>
                      </td>

                      <td className="px-4 py-3">
                        <span className="font-mono font-bold text-slate-900 block">{t.dueDate}</span>
                        <span
                          className={`text-[10px] font-semibold ${
                            isFiled ? "text-emerald-600" : isCritical ? "text-red-600" : "text-slate-500"
                          }`}
                        >
                          {getStatutorySectionLabel(t, isFiled, isCritical)}
                        </span>
                      </td>

                      <td className="px-4 py-3">
                        <span className="text-[11px] font-semibold text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full inline-block">
                          {regimeLabel}
                        </span>
                        {hasComputedItr ? (
                          <span className="text-[10px] text-emerald-700 block mt-0.5 font-mono font-semibold">
                            {bridge?.regimeTaxSavings && bridge.regimeTaxSavings > 0
                              ? `Saves ${formatCurrencyINR(bridge.regimeTaxSavings)}`
                              : bridge?.itrNetPayableOrRefund !== undefined
                              ? bridge.itrNetPayableOrRefund >= 0
                                ? `Payable ${formatCurrencyINR(bridge.itrNetPayableOrRefund)}`
                                : `Refund ${formatCurrencyINR(Math.abs(bridge.itrNetPayableOrRefund))}`
                              : "Computed"}
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-400 block mt-0.5">
                            Not computed yet
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        {isFiled ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3 text-emerald-700" />
                              <span>FILED</span>
                            </span>
                            {t.arnNumber && (
                              <span className="block font-mono text-[9px] text-slate-500 truncate max-w-[130px]" title={t.arnNumber}>
                                {t.arnNumber}
                              </span>
                            )}
                          </div>
                        ) : isCritical ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-800 border border-red-200">
                            <AlertTriangle className="w-3 h-3 text-red-700" />
                            <span>CRITICAL</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                            <Clock className="w-3 h-3 text-amber-700" />
                            <span>{t.status.replace(/_/g, " ")}</span>
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {onNavigateTab && !isFiled && (
                            <button
                              onClick={() => handleOpenWorkbench(t, isAudit ? "pillar-three-audit" : "pillar-two-tax")}
                              className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-900 hover:bg-slate-800 text-white transition inline-flex items-center gap-1"
                              title={isAudit ? "Open Form 3CD Audit Workbench" : "Open ITR & Tax Computation"}
                            >
                              <span>{isAudit ? "3CD" : "Compute"}</span>
                              <ArrowUpRight className="w-3 h-3" />
                            </button>
                          )}
                          <button
                            onClick={() => handleOpenFiling(t)}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition inline-flex items-center gap-1 ${
                              isFiled
                                ? "bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200"
                                : "bg-red-600 hover:bg-red-700 text-white"
                            }`}
                          >
                            {isFiled ? (
                              <FileCheck2 className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Lock className="w-3 h-3" />
                            )}
                            <span>{isFiled ? "Ack" : "File"}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ContextualFilingDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        task={activeFilingTask}
        client={activeClient}
        credentials={credentials}
        dscTokens={dscTokens}
        onMarkFiled={handleFilingCompleted}
      />

      <BulkMultiClientDropzoneModal
        isOpen={isBulkDropzoneOpen}
        onClose={() => setIsBulkDropzoneOpen(false)}
        clients={clients}
        selectedAy={selectedAy}
        onCommitted={() => setBridgeVersion((v) => v + 1)}
      />
    </div>
  );
};
