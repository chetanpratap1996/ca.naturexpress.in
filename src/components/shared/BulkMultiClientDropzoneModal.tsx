"use client";

import React, { useState, useRef } from "react";
import { UploadCloud, X, CheckCircle2, AlertTriangle, FileJson, Trash2 } from "lucide-react";
import type { ClientEntity } from "@/lib/types";
import {
  BulkRoutedItem,
  commitBulkRoutedItem,
  detectAndParseBulkFile,
} from "@/lib/parsers/bulkIngestionRouter";
import { toast } from "@/components/shared/ToastNotification";

interface BulkMultiClientDropzoneModalProps {
  isOpen: boolean;
  onClose: () => void;
  clients: ClientEntity[];
  selectedAy: string;
  onCommitted?: () => void;
}

const KIND_BADGES: Record<BulkRoutedItem["kind"], { label: string; cls: string }> = {
  AIS_JSON: { label: "AIS / 26AS", cls: "bg-teal-50 text-teal-700 border-teal-200" },
  GSTR2B_JSON: { label: "GSTR-2B", cls: "bg-purple-50 text-purple-700 border-purple-200" },
  PRIOR_YEAR_TAX_JSON: { label: "Prior-Year JSON", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  TALLY_TB: { label: "Tally TB", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  UNKNOWN: { label: "Unknown", cls: "bg-red-50 text-red-700 border-red-200" },
};

export const BulkMultiClientDropzoneModal: React.FC<BulkMultiClientDropzoneModalProps> = ({
  isOpen,
  onClose,
  clients,
  selectedAy,
  onCommitted,
}) => {
  const [items, setItems] = useState<BulkRoutedItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const processFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setIsParsing(true);
    try {
      const files = Array.from(fileList);
      const parsed: BulkRoutedItem[] = [];
      for (const f of files) {
        const text = await f.text();
        parsed.push(detectAndParseBulkFile(f.name, text, clients, selectedAy));
      }
      setItems((prev) => [...parsed, ...prev]);
    } finally {
      setIsParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleManualClientSelect = (itemId: string, clientId: string) => {
    const c = clients.find((x) => x.id === clientId);
    setItems((prev) =>
      prev.map((it) =>
        it.id === itemId
          ? {
              ...it,
              matchedClientId: c?.id || "",
              matchedClientName: c ? c.tradeName || c.name : "",
              matchMethod: c ? "MANUAL" : "UNMATCHED",
            }
          : it
      )
    );
  };

  const readyToCommit = items.filter((i) => !i.committed && i.matchedClientId && !i.error);

  const handleCommitAll = () => {
    let count = 0;
    const next = items.map((it) => {
      if (!it.committed && it.matchedClientId && !it.error) {
        if (commitBulkRoutedItem(it, selectedAy)) {
          count++;
          return { ...it, committed: true };
        }
      }
      return it;
    });
    setItems(next);
    if (count > 0) {
      toast.success("Bulk Ingestion Complete", `Synced ${count} client file(s) for AY ${selectedAy}.`);
      onCommitted?.();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileJson className="w-4 h-4 text-red-600" />
            <span className="text-sm font-bold text-slate-900">Bulk Multi-Client Dropzone</span>
            <span className="text-[11px] font-mono bg-slate-100 text-slate-600 px-2 py-0.5 rounded">
              AY {selectedAy}
            </span>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 p-1">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              processFiles(e.dataTransfer.files);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition ${
              isDragging
                ? "border-red-500 bg-red-50/50"
                : "border-slate-300 hover:border-slate-400 bg-slate-50/60"
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".json,.xml,.csv,.tsv"
              onChange={(e) => processFiles(e.target.files)}
              className="hidden"
            />
            <UploadCloud className="w-7 h-7 text-slate-500 mx-auto mb-2" />
            <p className="text-xs font-bold text-slate-800">
              {isParsing
                ? "Parsing & matching PAN / GSTIN..."
                : "Drop 1 to 100+ AIS JSON, GSTR-2B JSON, Prior-Year ITR/3CD JSON, or Tally XML/CSV files"}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Auto-routes each file to its matching client by GSTIN, PAN, or Entity Name.
            </p>
          </div>

          {items.length > 0 && (
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 font-bold uppercase text-[10px] border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2">File</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">PAN / GSTIN</th>
                    <th className="px-3 py-2">Matched Client</th>
                    <th className="px-3 py-2">Summary</th>
                    <th className="px-3 py-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((it) => {
                    const badge = KIND_BADGES[it.kind];
                    return (
                      <tr key={it.id} className="hover:bg-slate-50/60">
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-800 max-w-[160px] truncate" title={it.fileName}>
                          {it.fileName}
                        </td>
                        <td className="px-3 py-2">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-600">
                          {it.extractedGstin || it.extractedPan || "—"}
                        </td>
                        <td className="px-3 py-2">
                          {it.committed ? (
                            <span className="font-semibold text-slate-900">{it.matchedClientName}</span>
                          ) : (
                            <select
                              value={it.matchedClientId}
                              onChange={(e) => handleManualClientSelect(it.id, e.target.value)}
                              className={`w-full max-w-[190px] border rounded px-2 py-1 text-[11px] font-semibold ${
                                it.matchedClientId
                                  ? "bg-white border-slate-200 text-slate-900"
                                  : "bg-amber-50 border-amber-300 text-amber-900"
                              }`}
                            >
                              <option value="">-- Select Client --</option>
                              {clients.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.tradeName || c.name} ({c.pan || "No PAN"})
                                </option>
                              ))}
                            </select>
                          )}
                        </td>
                        <td className="px-3 py-2 text-[11px] text-slate-600">{it.summary}</td>
                        <td className="px-3 py-2 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {it.committed ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                                <CheckCircle2 className="w-3 h-3" />
                                Synced
                              </span>
                            ) : it.error || !it.matchedClientId ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                                <AlertTriangle className="w-3 h-3" />
                                {it.error ? "Error" : "Assign"}
                              </span>
                            ) : (
                              <span className="text-[10px] font-mono text-blue-700 font-bold">
                                Ready ({it.matchMethod})
                              </span>
                            )}
                            {!it.committed && (
                              <button
                                onClick={() => setItems((prev) => prev.filter((x) => x.id !== it.id))}
                                className="text-slate-400 hover:text-red-600"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
          <span className="text-xs text-slate-500 font-mono">
            {readyToCommit.length} ready &bull; {items.filter((i) => i.committed).length} synced
          </span>
          <div className="flex items-center gap-2">
            {items.length > 0 && (
              <button
                onClick={() => setItems([])}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-200 transition"
              >
                Clear
              </button>
            )}
            <button
              disabled={readyToCommit.length === 0}
              onClick={handleCommitAll}
              className="px-4 py-1.5 rounded-lg text-xs font-bold bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white transition"
            >
              Commit Matched ({readyToCommit.length})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
