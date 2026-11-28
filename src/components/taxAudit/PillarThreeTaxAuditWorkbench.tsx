'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  ClipboardCheck,
  ShieldAlert,
  Layers,
  TrendingUp,
  Download,
  CheckCircle2,
  Save,
} from 'lucide-react';
import { useClientContext } from '@/lib/context/ClientContext';
import { UniversalClientSelector } from '@/components/shared/UniversalClientSelector';
import { ClientGateEmptyState } from '@/components/shared/ClientGateEmptyState';
import {
  readClientTaxBridge,
  syncClientTaxBridgeFromServer,
  writeClientTaxBridge,
  logTaxAuditOverride,
  TAX_BRIDGE_EVENT,
} from '@/lib/taxAudit/clientTaxBridge';
import { PreAuditRadarBar } from '@/components/taxAudit/PreAuditRadarBar';
import { Form3cdClause31Workbench } from '@/components/taxAudit/Form3cdClause31Workbench';
import { toast } from '@/components/shared/ToastNotification';
import { formatCurrencyINR } from '@/lib/utils';
import { DEFAULT_FIRM_BRANDING } from '@/lib/config/branding';

interface EditableClause {
  clauseNo: string;
  title: string;
  section: string;
  status: 'COMPLIANT' | 'QUALIFIED' | 'NOT_APPLICABLE';
  disallowanceAmount: number;
  notes: string;
}

const DEFAULT_3CD_CLAUSES: EditableClause[] = [
  { clauseNo: '13(d)', title: 'ICDS Adjustments (I to X)', section: 'Sec 145', status: 'COMPLIANT', disallowanceAmount: 0, notes: '' },
  { clauseNo: '21(a)', title: 'Penalties, Fines & Personal Expenses', section: 'Sec 37(1)', status: 'COMPLIANT', disallowanceAmount: 0, notes: '' },
  { clauseNo: '21(b)', title: 'TDS Non-Deduction Disallowance (30%)', section: 'Sec 40(a)(ia)', status: 'COMPLIANT', disallowanceAmount: 0, notes: '' },
  { clauseNo: '21(d)', title: 'Cash Expenditure > ₹10,000', section: 'Sec 40A(3)', status: 'COMPLIANT', disallowanceAmount: 0, notes: '' },
  { clauseNo: '22', title: 'MSME Micro & Small Enterprise Dues > 45d', section: 'Sec 43B(h)', status: 'COMPLIANT', disallowanceAmount: 0, notes: '' },
  { clauseNo: '26', title: 'Statutory Dues Paid Post Due Date', section: 'Sec 43B', status: 'COMPLIANT', disallowanceAmount: 0, notes: '' },
  { clauseNo: '34', title: 'TDS/TCS Compliance & Late Interest', section: 'Sec 201(1A)', status: 'COMPLIANT', disallowanceAmount: 0, notes: '' },
  { clauseNo: '44', title: 'GST Registered vs Unregistered Breakup', section: 'Clause 44', status: 'COMPLIANT', disallowanceAmount: 0, notes: '' },
];

export function PillarThreeTaxAuditWorkbench() {
  const { selectedClient, selectedAy, selectedFy, isFirmWideView } = useClientContext();
  const [activeTab, setActiveTab] = useState<'CLAUSES' | 'CLAUSE_31' | 'CLAUSE_44' | 'RATIOS' | 'AUDIT_TRAIL'>('CLAUSES');
  const [bridgeVersion, setBridgeVersion] = useState(0);
  const [clauses, setClauses] = useState<EditableClause[]>(DEFAULT_3CD_CLAUSES);
  const [regExp44, setRegExp44] = useState(0);
  const [unregExp44, setUnregExp44] = useState(0);

  useEffect(() => {
    const onBridge = () => setBridgeVersion((v) => v + 1);
    window.addEventListener(TAX_BRIDGE_EVENT, onBridge);
    return () => window.removeEventListener(TAX_BRIDGE_EVENT, onBridge);
  }, []);

  useEffect(() => {
    if (!selectedClient || isFirmWideView) return;
    const applyBridge = (b: ReturnType<typeof readClientTaxBridge>) => {
      if (Array.isArray(b.form3cdClauses) && b.form3cdClauses.length > 0) {
        setClauses(b.form3cdClauses);
      } else {
        // Seed initial auto-detected disallowances from Schedule III + Bank Parser
        setClauses(
          DEFAULT_3CD_CLAUSES.map((c) => {
            if (c.clauseNo === '21(a)' && b.penaltyDisallowance37) {
              return { ...c, disallowanceAmount: b.penaltyDisallowance37, status: 'QUALIFIED', notes: 'Auto-pulled from Schedule III TB' };
            }
            if (c.clauseNo === '21(d)' && b.bankCashOver10k40A3) {
              return { ...c, disallowanceAmount: b.bankCashOver10k40A3, status: 'QUALIFIED', notes: 'Auto-pulled from Bank Statement Parser' };
            }
            return c;
          })
        );
      }
      setRegExp44(b.gstRegisteredExpense44 || 0);
      setUnregExp44(b.gstUnregisteredExpense44 || 0);
    };
    applyBridge(readClientTaxBridge(selectedClient.id, selectedAy));
    syncClientTaxBridgeFromServer(selectedClient.id, selectedAy).then(applyBridge);
  }, [selectedClient, isFirmWideView, selectedAy]);

  const bridge = useMemo(() => {
    void bridgeVersion;
    if (!selectedClient || isFirmWideView) return null;
    return readClientTaxBridge(selectedClient.id, selectedAy);
  }, [selectedClient, isFirmWideView, selectedAy, bridgeVersion]);

  const totalDisallowances = useMemo(
    () => clauses.reduce((s, c) => s + (Number(c.disallowanceAmount) || 0), 0),
    [clauses]
  );

  if (!selectedClient || isFirmWideView) {
    return (
      <ClientGateEmptyState
        moduleTitle="Form 3CD Tax Audit (Sec 44AB)"
        description="Select a client entity above to prepare, edit, and export their Form 3CD workpapers."
      />
    );
  }

  const updateClause = (clauseNo: string, patch: Partial<EditableClause>) => {
    setClauses((prev) =>
      prev.map((c) => {
        if (c.clauseNo !== clauseNo) return c;
        const updated = { ...c, ...patch };
        if (patch.disallowanceAmount !== undefined && patch.disallowanceAmount !== c.disallowanceAmount) {
          logTaxAuditOverride(selectedClient.id, selectedAy, selectedClient.name, {
            userName: DEFAULT_FIRM_BRANDING.managingPartner,
            role: 'PARTNER',
            module: 'FORM_3CD',
            field: `Clause ${clauseNo} Disallowance`,
            oldValue: String(c.disallowanceAmount),
            newValue: String(patch.disallowanceAmount),
            reason: updated.notes || 'Form 3CD workpaper edit',
          });
        }
        return updated;
      })
    );
  };

  const handleSave3Cd = () => {
    writeClientTaxBridge(selectedClient.id, selectedAy, {
      form3cdSyncedAt: new Date().toISOString(),
      form3cdTotalDisallowances: totalDisallowances,
      form3cdStatus: 'IN_PROGRESS',
      form3cdClauses: clauses,
      gstRegisteredExpense44: regExp44,
      gstUnregisteredExpense44: unregExp44,
    });
    toast.success('Form 3CD Saved & Synced', `Disallowances (${formatCurrencyINR(totalDisallowances)}) synced to ITR Engine.`);
  };

  const handleExportForm3CdJson = () => {
    const pan = selectedClient.pan || 'PENDING_PAN';
    const payload = {
      form: '3CD',
      assessmentYear: selectedAy,
      financialYear: selectedFy,
      pan,
      assesseeName: selectedClient.tradeName || selectedClient.name,
      section44AB: true,
      totalDisallowances,
      clauses,
      clause44: {
        registeredGstExpenditure: regExp44,
        unregisteredExpenditure: unregExp44,
        totalExpenditure: regExp44 + unregExp44,
      },
      auditCertification: {
        auditorName: DEFAULT_FIRM_BRANDING.managingPartner,
        frn: DEFAULT_FIRM_BRANDING.frn,
        timestamp: new Date().toISOString(),
      },
    };
    const jsonString = `data:text/json;charset=utf-8,${encodeURIComponent(JSON.stringify(payload, null, 2))}`;
    const a = document.createElement('a');
    a.setAttribute('href', jsonString);
    a.setAttribute('download', `Form3CD_${pan}_AY_${selectedAy}.json`);
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast.success('Form 3CD JSON Exported', `Downloaded Form3CD_${pan}_AY_${selectedAy}.json`);
  };

  return (
    <div className="space-y-4">
      {/* Compact Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <ClipboardCheck className="w-4 h-4 text-purple-700 shrink-0" />
          <span className="text-sm font-bold text-slate-900">Form 3CD Tax Audit (Sec 44AB)</span>
          <span className="text-[11px] font-mono font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
            FY {selectedFy} &bull; AY {selectedAy}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <UniversalClientSelector variant="compact" />
          <button
            onClick={handleSave3Cd}
            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save &amp; Sync to ITR</span>
          </button>
          <button
            onClick={handleExportForm3CdJson}
            className="px-3 py-1.5 rounded-lg bg-purple-700 hover:bg-purple-800 text-white text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>3CD JSON</span>
          </button>
        </div>
      </div>

      {/* 3-Way Pre-Audit Radar & Version Lock */}
      <PreAuditRadarBar
        graph={bridge?.graphOutput}
        versionState={bridge?.versionState || 'DRAFT'}
        onChangeVersion={(next) => {
          writeClientTaxBridge(selectedClient.id, selectedAy, { versionState: next });
          toast.info('Stage Updated', `Form 3CD moved to ${next.replace(/_/g, ' ')}`);
        }}
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="bg-white border border-slate-200 rounded-xl p-3">
          <span className="text-[10px] font-mono text-slate-500 uppercase block">Total 3CD Disallowances</span>
          <span className="text-lg font-bold text-red-600 font-mono">{formatCurrencyINR(totalDisallowances)}</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3">
          <span className="text-[10px] font-mono text-slate-500 uppercase block">Revenue (Schedule III)</span>
          <span className="text-lg font-bold text-slate-900 font-mono">{formatCurrencyINR(bridge?.revenueFromOperations || 0)}</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3">
          <span className="text-[10px] font-mono text-slate-500 uppercase block">Sec 269SS/T Cash Loans</span>
          <span className="text-lg font-bold text-slate-900 font-mono">{formatCurrencyINR(bridge?.bankCashLoans269SS_T || 0)}</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3">
          <span className="text-[10px] font-mono text-slate-500 uppercase block">Qualified Clauses</span>
          <span className="text-lg font-bold text-purple-700 font-mono">
            {clauses.filter((c) => c.status === 'QUALIFIED').length} / {clauses.length}
          </span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1.5 border-b border-slate-200 pb-2 overflow-x-auto">
        {[
          { id: 'CLAUSES', label: 'Clauses 13, 21, 22, 26, 34', icon: Layers },
          { id: 'CLAUSE_31', label: 'Clause 31 (269SS/T)', icon: ShieldAlert },
          { id: 'CLAUSE_44', label: 'Clause 44 (GST Breakup)', icon: CheckCircle2 },
          { id: 'RATIOS', label: 'Clause 40 Ratios', icon: TrendingUp },
          { id: 'AUDIT_TRAIL', label: `SQC-1 Trail (${bridge?.auditOverrides?.length || 0})`, icon: ClipboardCheck },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id as any)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 shrink-0 ${
                activeTab === t.id ? 'bg-red-600 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Editable Clauses */}
      {activeTab === 'CLAUSES' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-bold uppercase text-[10px] border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5">Clause</th>
                <th className="px-3 py-2.5">Particulars</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-right">Disallowance (₹)</th>
                <th className="px-3 py-2.5">Audit Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {clauses.map((c) => (
                <tr key={c.clauseNo} className="hover:bg-slate-50/70">
                  <td className="px-3 py-2.5 font-mono font-bold text-slate-900">{c.clauseNo}</td>
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-slate-900">{c.title}</div>
                    <div className="text-[10px] text-slate-400 font-mono">{c.section}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <select
                      value={c.status}
                      onChange={(e) => updateClause(c.clauseNo, { status: e.target.value as any })}
                      className="bg-slate-50 border border-slate-200 rounded px-2 py-1 text-[11px] font-semibold"
                    >
                      <option value="COMPLIANT">Compliant</option>
                      <option value="QUALIFIED">Qualified</option>
                      <option value="NOT_APPLICABLE">N/A</option>
                    </select>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <input
                      type="number"
                      value={c.disallowanceAmount}
                      onChange={(e) => updateClause(c.clauseNo, { disallowanceAmount: Number(e.target.value) || 0 })}
                      className="w-28 text-right bg-slate-50 border border-slate-200 rounded px-2 py-1 text-xs font-mono font-bold"
                    />
                  </td>
                  <td className="px-3 py-2.5">
                    <input
                      type="text"
                      placeholder="Working paper remark..."
                      value={c.notes}
                      onChange={(e) => updateClause(c.clauseNo, { notes: e.target.value })}
                      className="w-full bg-slate-50 border border-slate-200 rounded px-2 py-1 text-xs"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 2: Clause 31 */}
      {activeTab === 'CLAUSE_31' && <Form3cdClause31Workbench />}

      {/* TAB 3: Clause 44 */}
      {activeTab === 'CLAUSE_44' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase block">GST Registered Entities Exp (₹)</span>
              <input
                type="number"
                value={regExp44}
                onChange={(e) => setRegExp44(Number(e.target.value) || 0)}
                className="w-full bg-white border border-slate-300 rounded px-2 py-1.5 font-mono font-bold"
              />
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase block">Unregistered Entities Exp (₹)</span>
              <input
                type="number"
                value={unregExp44}
                onChange={(e) => setUnregExp44(Number(e.target.value) || 0)}
                className="w-full bg-white border border-slate-300 rounded px-2 py-1.5 font-mono font-bold"
              />
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase block">Total Expenditure (Clause 44)</span>
              <span className="text-base font-bold font-mono text-slate-900 block pt-1">
                {formatCurrencyINR(regExp44 + unregExp44)}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Clause 40 Ratios */}
      {activeTab === 'RATIOS' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 text-xs font-mono space-y-2">
          <div className="flex justify-between py-1.5 border-b border-slate-100">
            <span className="text-slate-600">Total Turnover (Schedule III)</span>
            <span className="font-bold text-slate-900">{formatCurrencyINR(bridge?.revenueFromOperations || 0)}</span>
          </div>
          <div className="flex justify-between py-1.5 border-b border-slate-100">
            <span className="text-slate-600">Net Profit Before Tax</span>
            <span className="font-bold text-slate-900">{formatCurrencyINR(bridge?.netProfitPerBooks || 0)}</span>
          </div>
          <div className="flex justify-between py-1.5">
            <span className="text-slate-600">Net Profit Ratio (%)</span>
            <span className="font-bold text-emerald-700">
              {bridge?.revenueFromOperations
                ? `${(((bridge.netProfitPerBooks || 0) / bridge.revenueFromOperations) * 100).toFixed(2)}%`
                : '0.00%'}
            </span>
          </div>
        </div>
      )}

      {/* TAB 5: SQC-1 Override Audit Trail */}
      {activeTab === 'AUDIT_TRAIL' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
          {(!bridge?.auditOverrides || bridge.auditOverrides.length === 0) ? (
            <p className="text-slate-500">No manual overrides logged yet for AY {selectedAy}.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {bridge.auditOverrides.map((log) => (
                <div key={log.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-slate-900">{log.field}</span>
                    <span className="ml-2 font-mono text-slate-600">{log.oldValue} → {log.newValue}</span>
                    <span className="block text-[10px] text-slate-400">{log.userName} ({log.role}) &bull; {log.reason}</span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 shrink-0">{log.timestamp.slice(0, 16).replace('T', ' ')}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
