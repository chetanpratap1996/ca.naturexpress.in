"use client";

import React from "react";
import { AlertTriangle, ShieldAlert, CheckCircle2, ArrowUpRight, ShieldCheck } from "lucide-react";
import type { TaxGraphOutput } from "@/lib/taxAudit/taxGraphEngine";
import type { FilingVersionState } from "@/lib/taxAudit/canonicalLedger";

interface PreAuditRadarBarProps {
  graph?: TaxGraphOutput | null;
  versionState?: FilingVersionState;
  onChangeVersion?: (next: FilingVersionState) => void;
  onNavigateTab?: (tabId: string) => void;
  compact?: boolean;
}

const VERSION_LABELS: Record<FilingVersionState, { label: string; cls: string }> = {
  DRAFT: { label: "Draft", cls: "bg-slate-100 text-slate-700 border-slate-300" },
  ARTICLE_REVIEW: { label: "Article Review", cls: "bg-amber-50 text-amber-800 border-amber-300" },
  PARTNER_APPROVED: { label: "Partner Approved", cls: "bg-blue-50 text-blue-800 border-blue-300" },
  FILED_LOCKED: { label: "Filed & Locked", cls: "bg-emerald-50 text-emerald-800 border-emerald-300" },
};

export const PreAuditRadarBar: React.FC<PreAuditRadarBarProps> = ({
  graph,
  versionState = "DRAFT",
  onChangeVersion,
  onNavigateTab,
  compact = false,
}) => {
  const alerts = graph?.preAuditAlerts || [];
  const cbdtIssues = graph?.cbdtValidationIssues || [];
  const criticalCount = alerts.filter((a) => a.severity === "CRITICAL").length;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {criticalCount > 0 ? (
            <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
          ) : (
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          )}
          <span className="text-xs font-bold text-slate-900">
            3-Way Pre-Audit Radar
          </span>
          <span className="text-[11px] font-mono text-slate-500">
            {alerts.length === 0
              ? "Clean (0 discrepancies)"
              : `${alerts.length} flag(s) • ${criticalCount} critical`}
          </span>
          {graph && (
            <span
              className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${
                graph.isCbdtSchemaReady
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-red-50 text-red-700 border-red-200"
              }`}
            >
              {graph.isCbdtSchemaReady ? "CBDT Schema Ready" : `${cbdtIssues.filter((i) => i.severity === "ERROR").length} Schema Error(s)`}
            </span>
          )}
        </div>

        {/* Maker-Checker-Partner Version Lock */}
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-semibold uppercase text-slate-400">Stage:</span>
          {onChangeVersion ? (
            <select
              value={versionState}
              onChange={(e) => onChangeVersion(e.target.value as FilingVersionState)}
              className={`text-[11px] font-bold px-2 py-1 rounded-lg border cursor-pointer ${VERSION_LABELS[versionState].cls}`}
            >
              <option value="DRAFT">Draft</option>
              <option value="ARTICLE_REVIEW">Article Review</option>
              <option value="PARTNER_APPROVED">Partner Approved</option>
              <option value="FILED_LOCKED">Filed &amp; Locked</option>
            </select>
          ) : (
            <span className={`text-[11px] font-bold px-2 py-0.5 rounded-lg border ${VERSION_LABELS[versionState].cls}`}>
              {VERSION_LABELS[versionState].label}
            </span>
          )}
        </div>
      </div>

      {!compact && alerts.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1.5 border-t border-slate-100">
          {alerts.map((a) => (
            <div
              key={a.id}
              className={`p-2.5 rounded-lg border text-xs flex items-start justify-between gap-2 ${
                a.severity === "CRITICAL"
                  ? "bg-red-50/60 border-red-200 text-red-900"
                  : "bg-amber-50/60 border-amber-200 text-amber-900"
              }`}
            >
              <div className="space-y-0.5">
                <div className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{a.title}</span>
                </div>
                <p className="text-[11px] opacity-85">{a.detail}</p>
              </div>
              {onNavigateTab && (
                <button
                  onClick={() => onNavigateTab(a.targetTab)}
                  className="px-2 py-1 rounded bg-white border border-slate-200 text-[10px] font-bold text-slate-800 hover:bg-slate-50 shrink-0 inline-flex items-center gap-0.5"
                >
                  <span>Fix</span>
                  <ArrowUpRight className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {!compact && alerts.length === 0 && (
        <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 pt-1 border-t border-slate-100">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>Books, AIS/26AS, Bank 40A(3)/269SS, and TRACES defaults are reconciled.</span>
        </div>
      )}
    </div>
  );
};
