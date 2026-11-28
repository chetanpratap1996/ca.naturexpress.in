"use client";

import React, { useEffect, useState } from "react";
import { Building2, Landmark, Save, ShieldCheck, X } from "lucide-react";
import { toast } from "@/components/shared/ToastNotification";

interface FirmSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved?: (firm: {
    firmName: string;
    frn: string;
    firmUpiVpa: string;
  }) => void;
}

export const FirmSettingsModal: React.FC<FirmSettingsModalProps> = ({
  isOpen,
  onClose,
  onSaved,
}) => {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    firmName: "",
    frn: "",
    constitution: "PARTNERSHIP",
    pan: "",
    gstin: "",
    headOfficeAddress: "",
    bankName: "",
    bankAccountNumber: "",
    bankIfsc: "",
    firmUpiVpa: "",
  });

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setLoading(true);
    fetch("/api/practice/settings", { credentials: "include" })
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (data?.success && data.firm) {
          setForm({
            firmName: data.firm.firmName || "",
            frn: data.firm.frn || "",
            constitution: data.firm.constitution || "PARTNERSHIP",
            pan: data.firm.pan || "",
            gstin: data.firm.gstin || "",
            headOfficeAddress: data.firm.headOfficeAddress || "",
            bankName: data.firm.bankName || "",
            bankAccountNumber: data.firm.bankAccountNumber || "",
            bankIfsc: data.firm.bankIfsc || "",
            firmUpiVpa: data.firm.firmUpiVpa || "",
          });
        }
      })
      .catch(() => {
        if (active) toast.error("Load Failed", "Could not fetch current firm settings.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/practice/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error("Save Failed", data.error || "Could not update firm settings.");
        return;
      }

      try {
        const stored = localStorage.getItem("bt_firm_branding_v3");
        const parsed = stored ? JSON.parse(stored) : {};
        localStorage.setItem(
          "bt_firm_branding_v3",
          JSON.stringify({
            ...parsed,
            firmName: data.firm.firmName,
            frn: data.firm.frn,
            gstin: data.firm.gstin,
            headOffice: data.firm.headOfficeAddress,
            firmUpiVpa: data.firm.firmUpiVpa,
            bankDetails: {
              ...(parsed.bankDetails || {}),
              bankName: data.firm.bankName,
              accountNumber: data.firm.bankAccountNumber,
              ifsc: data.firm.bankIfsc,
            },
          })
        );
      } catch {
        // Ignore storage errors
      }

      toast.success("Firm Settings Saved", "Your practice profile, bank details, and UPI VPA are updated.");
      if (onSaved) {
        onSaved({
          firmName: data.firm.firmName,
          frn: data.firm.frn,
          firmUpiVpa: data.firm.firmUpiVpa,
        });
      }
      onClose();
    } catch {
      toast.error("Network Error", "Could not save firm settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="max-w-2xl w-full bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-red-50 border border-red-200 text-btred-logo">
              <Building2 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-black text-slate-900">Practice Profile, Bank &amp; UPI Settings</h2>
              <p className="text-[11px] text-slate-500">
                Configure your CA firm identity, statutory registration, and fee collection endpoint
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white border border-slate-200 text-slate-500 hover:text-slate-900"
            aria-label="Close Firm Settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {loading ? (
          <div className="p-10 text-center text-xs font-bold text-slate-500">
            Loading practice configuration...
          </div>
        ) : (
          <form onSubmit={handleSave} className="p-6 space-y-5 overflow-y-auto">
            <div className="space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800 uppercase tracking-wider">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>Statutory Firm Identity</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">CA Firm Name *</label>
                  <input
                    type="text"
                    value={form.firmName}
                    onChange={(e) => setForm({ ...form, firmName: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">ICAI FRN *</label>
                  <input
                    type="text"
                    value={form.frn}
                    onChange={(e) => setForm({ ...form, frn: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900 uppercase"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Constitution</label>
                  <select
                    value={form.constitution}
                    onChange={(e) => setForm({ ...form, constitution: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                  >
                    <option value="PROPRIETORSHIP">Proprietorship</option>
                    <option value="PARTNERSHIP">Partnership</option>
                    <option value="LLP">LLP</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Firm PAN *</label>
                  <input
                    type="text"
                    maxLength={10}
                    value={form.pan}
                    onChange={(e) => setForm({ ...form, pan: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900 uppercase"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Firm GSTIN (Optional)</label>
                  <input
                    type="text"
                    maxLength={15}
                    value={form.gstin}
                    onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900 uppercase"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Head Office Address *</label>
                <input
                  type="text"
                  value={form.headOfficeAddress}
                  onChange={(e) => setForm({ ...form, headOfficeAddress: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                  required
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800 uppercase tracking-wider">
                <Landmark className="w-3.5 h-3.5 text-blue-600" />
                <span>Fee Collection &amp; Pay-to-Release Settlement</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Firm UPI VPA *</label>
                  <input
                    type="text"
                    value={form.firmUpiVpa}
                    onChange={(e) => setForm({ ...form, firmUpiVpa: e.target.value })}
                    placeholder="yourfirm@icici"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Bank Name *</label>
                  <input
                    type="text"
                    value={form.bankName}
                    onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Current Account Number *</label>
                  <input
                    type="text"
                    value={form.bankAccountNumber}
                    onChange={(e) => setForm({ ...form, bankAccountNumber: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">IFSC Code *</label>
                  <input
                    type="text"
                    value={form.bankIfsc}
                    onChange={(e) => setForm({ ...form, bankIfsc: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900 uppercase"
                    required
                  />
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-btred-logo hover:bg-red-700 text-white text-xs font-black flex items-center gap-1.5 disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? "Saving..." : "Save Firm Settings"}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
