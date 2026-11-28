'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Calculator,
  TrendingUp,
  Building2,
  Globe2,
  Coins,
  Printer,
  Lock,
  Plus,
  Trash2,
  Landmark,
  Upload,
  Download,
  Send,
  KeyRound,
} from 'lucide-react';
import { toast } from '@/components/shared/ToastNotification';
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
import { parsePriorYearTaxJson } from '@/lib/taxAudit/canonicalLedger';
import { buildCbdtItrJson } from '@/lib/itr/cbdtSchemaBuilder';
import { PreAuditRadarBar } from '@/components/taxAudit/PreAuditRadarBar';
import { ItrComputationEngine } from '@/components/firm/ItrComputationEngine';
import { formatCurrencyINR } from '@/lib/utils';
import { DEFAULT_FIRM_BRANDING } from '@/lib/config/branding';

type DirectTaxTab =
  | 'ITR_ENGINE'
  | 'CAPITAL_GAINS'
  | 'DEPRECIATION_SEC32'
  | 'FORM_10IEA'
  | 'FOREIGN_ASSETS_FA'
  | 'VDA_CRYPTO'
  | 'ADVANCE_TAX';

interface EditableDepnBlock {
  id: string;
  assetClass: string;
  ratePercent: number;
  openingWdv: number;
  addMore180: number;
  addLess180: number;
  deletions: number;
}

interface EditableCgTxn {
  id: string;
  description: string;
  section: '111A' | '112A' | '112';
  saleValue: number;
  costOfAcq: number;
}

interface EditableForeignAsset {
  id: string;
  entityName: string;
  country: string;
  category: string;
  peakValueInr: number;
  foreignIncomeInr: number;
  foreignTaxPaidInr: number;
}

interface EditableVdaTxn {
  id: string;
  asset: string;
  saleValue: number;
  costOfAcq: number;
  tds194S: number;
}

export function PillarTwoDirectTaxWorkbench() {
  const { selectedClient, isFirmWideView, selectedAy, selectedFy } = useClientContext();
  const [activeTab, setActiveTab] = useState<DirectTaxTab>('ITR_ENGINE');
  const [bridgeVersion, setBridgeVersion] = useState(0);

  // Editable states persisted per (clientId, selectedAy)
  const [cgTxns, setCgTxns] = useState<EditableCgTxn[]>([]);
  const [depnBlocks, setDepnBlocks] = useState<EditableDepnBlock[]>([]);
  const [form10ieaAck, setForm10ieaAck] = useState('');
  const [form10ieaDate, setForm10ieaDate] = useState('');
  const [form10ieaOptOut, setForm10ieaOptOut] = useState(false);
  const [foreignAssets, setForeignAssets] = useState<EditableForeignAsset[]>([]);
  const [vdaTxns, setVdaTxns] = useState<EditableVdaTxn[]>([]);

  // Advance tax paid states
  const [advQ1, setAdvQ1] = useState(0);
  const [advQ2, setAdvQ2] = useState(0);
  const [advQ3, setAdvQ3] = useState(0);
  const [advQ4, setAdvQ4] = useState(0);
  const [saTax, setSaTax] = useState(0);

  // Quick-add form states
  const [newCgDesc, setNewCgDesc] = useState('');
  const [newCgSec, setNewCgSec] = useState<'111A' | '112A' | '112'>('111A');
  const [newCgSale, setNewCgSale] = useState(0);
  const [newCgCost, setNewCgCost] = useState(0);

  const [newAssetClass, setNewAssetClass] = useState('Computers & Software');
  const [newAssetRate, setNewAssetRate] = useState(40);
  const [newAssetOpen, setNewAssetOpen] = useState(0);
  const [newAssetAddMore, setNewAssetAddMore] = useState(0);
  const [newAssetAddLess, setNewAssetAddLess] = useState(0);

  const [newFaEntity, setNewFaEntity] = useState('');
  const [newFaCountry, setNewFaCountry] = useState('USA');
  const [newFaPeak, setNewFaPeak] = useState(0);
  const [newFaTax, setNewFaTax] = useState(0);

  const [newVdaAsset, setNewVdaAsset] = useState('BTC / ETH');
  const [newVdaSale, setNewVdaSale] = useState(0);
  const [newVdaCost, setNewVdaCost] = useState(0);
  const [udinInput, setUdinInput] = useState('');
  const priorYearFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onBridge = () => setBridgeVersion((v) => v + 1);
    window.addEventListener(TAX_BRIDGE_EVENT, onBridge);
    return () => window.removeEventListener(TAX_BRIDGE_EVENT, onBridge);
  }, []);

  useEffect(() => {
    if (!selectedClient || isFirmWideView) return;
    const applyBridge = (b: ReturnType<typeof readClientTaxBridge>) => {
      setCgTxns(Array.isArray(b.capitalGainsTxns) ? b.capitalGainsTxns : []);
      setDepnBlocks(Array.isArray(b.depreciationBlocks) ? b.depreciationBlocks : []);
      setForm10ieaAck(b.form10ieaRecord?.ackNumber || '');
      setForm10ieaDate(b.form10ieaRecord?.filingDate || '');
      setForm10ieaOptOut(Boolean(b.form10ieaRecord?.optOut));
      setForeignAssets(Array.isArray(b.foreignAssets) ? b.foreignAssets : []);
      setVdaTxns(Array.isArray(b.vdaTransactions) ? b.vdaTransactions : []);
      setAdvQ1(b.advanceTaxQ1Paid || 0);
      setAdvQ2(b.advanceTaxQ2Paid || 0);
      setAdvQ3(b.advanceTaxQ3Paid || 0);
      setAdvQ4(b.advanceTaxQ4Paid || 0);
      setSaTax(b.selfAssessmentTaxPaid || 0);
    };
    applyBridge(readClientTaxBridge(selectedClient.id, selectedAy));
    syncClientTaxBridgeFromServer(selectedClient.id, selectedAy).then(applyBridge);
  }, [selectedClient, isFirmWideView, selectedAy]);

  const bridge = useMemo(() => {
    void bridgeVersion;
    if (!selectedClient || isFirmWideView) return null;
    return readClientTaxBridge(selectedClient.id, selectedAy);
  }, [selectedClient, isFirmWideView, selectedAy, bridgeVersion]);

  if (!selectedClient || isFirmWideView) {
    return (
      <ClientGateEmptyState
        moduleTitle="ITR Computation & Statutory Schedules"
        description="Select a client entity above to compute ITR, Capital Gains, Sec 32 Depreciation, Form 10-IEA, Schedule FA, VDA, and Advance Tax."
      />
    );
  }

  // Capital Gains Calculations (Manual + AIS)
  const manualStcg = cgTxns.filter((t) => t.section === '111A').reduce((s, t) => s + (t.saleValue - t.costOfAcq), 0);
  const manualLtcg112a = cgTxns.filter((t) => t.section === '112A').reduce((s, t) => s + (t.saleValue - t.costOfAcq), 0);
  const manualLtcg112 = cgTxns.filter((t) => t.section === '112').reduce((s, t) => s + (t.saleValue - t.costOfAcq), 0);
  const totalStcg = manualStcg + (bridge?.aisStcg111A || 0);
  const totalLtcg112A = manualLtcg112a + (bridge?.aisLtcg112A || 0);
  const taxableLtcg112A = Math.max(0, totalLtcg112A - 125000);
  const totalCgTax = Math.round(Math.max(0, totalStcg) * 0.2 + taxableLtcg112A * 0.125 + Math.max(0, manualLtcg112) * 0.125);

  const saveCg = (next: EditableCgTxn[]) => {
    setCgTxns(next);
    writeClientTaxBridge(selectedClient.id, selectedAy, { capitalGainsTxns: next });
  };

  const saveDepn = (next: EditableDepnBlock[]) => {
    setDepnBlocks(next);
    writeClientTaxBridge(selectedClient.id, selectedAy, { depreciationBlocks: next });
  };

  const saveFa = (next: EditableForeignAsset[]) => {
    setForeignAssets(next);
    writeClientTaxBridge(selectedClient.id, selectedAy, { foreignAssets: next });
  };

  const saveVda = (next: EditableVdaTxn[]) => {
    setVdaTxns(next);
    writeClientTaxBridge(selectedClient.id, selectedAy, { vdaTransactions: next });
  };

  const handleSaveAdvTax = () => {
    writeClientTaxBridge(selectedClient.id, selectedAy, {
      advanceTaxQ1Paid: advQ1,
      advanceTaxQ2Paid: advQ2,
      advanceTaxQ3Paid: advQ3,
      advanceTaxQ4Paid: advQ4,
      selfAssessmentTaxPaid: saTax,
    });
    toast.success('Advance Tax Saved', `Updated Challan 280 payments for AY ${selectedAy}.`);
  };

  const handleImportPriorYearJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parsePriorYearTaxJson(text, selectedAy);
      if (!parsed.success || !parsed.carryForward) {
        toast.error('Import Failed', parsed.errors[0] || 'Invalid prior-year JSON');
        return;
      }
      const cf = parsed.carryForward;
      const mergedBlocks: EditableDepnBlock[] =
        cf.openingWdvBlocks.length > 0
          ? cf.openingWdvBlocks.map((b) => ({
              id: b.id,
              assetClass: b.assetClass,
              ratePercent: b.ratePercent,
              openingWdv: b.openingWdv,
              addMore180: 0,
              addLess180: 0,
              deletions: 0,
            }))
          : depnBlocks;
      setDepnBlocks(mergedBlocks);
      writeClientTaxBridge(selectedClient.id, selectedAy, {
        priorYearCarryForward: cf,
        depreciationBlocks: mergedBlocks,
      });
      logTaxAuditOverride(selectedClient.id, selectedAy, selectedClient.name, {
        userName: DEFAULT_FIRM_BRANDING.managingPartner,
        role: 'PARTNER',
        module: 'ITR_ENGINE',
        field: 'Prior-Year Carry-Forward',
        oldValue: 'None',
        newValue: `${cf.openingWdvBlocks.length} WDV blocks, ${cf.broughtForwardLosses.length} losses`,
        reason: `Imported from ${cf.importedFromAy}`,
      });
      toast.success(
        'Prior-Year Locked',
        `Loaded ${cf.openingWdvBlocks.length} Opening WDV block(s) & ${cf.broughtForwardLosses.length} B/F loss(es).`
      );
    } catch (err: any) {
      toast.error('Import Error', err?.message || 'Failed to read JSON');
    } finally {
      if (priorYearFileRef.current) priorYearFileRef.current.value = '';
    }
  };

  const handleExportValidatedItrJson = () => {
    const built = buildCbdtItrJson({
      pan: selectedClient.pan || '',
      assesseeName: selectedClient.tradeName || selectedClient.name,
      entityType: selectedClient.type || 'INDIVIDUAL_HNI',
      assessmentYear: selectedAy,
      financialYear: selectedFy,
      bridge: bridge || { clientId: selectedClient.id, assessmentYear: selectedAy },
    });
    if (!built.isValid) {
      const firstErr = built.issues.find((i) => i.severity === 'ERROR');
      toast.error('CBDT Schema Error', firstErr?.message || 'Resolve schema errors before export.');
      return;
    }
    const blob = new Blob([JSON.stringify(built.json, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${built.form}_${selectedClient.pan || selectedClient.id}_AY_${selectedAy}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`CBDT ${built.form} JSON Exported`, `Validated payload downloaded for ${selectedClient.name}.`);
  };

  const handleSendAdvTaxWhatsApp = () => {
    const phone = (selectedClient.primaryContact?.phone || '').replace(/\D/g, '');
    if (!phone) {
      toast.error('Phone Missing', 'No primary contact phone found for this client.');
      return;
    }
    const formatted = phone.startsWith('91') ? phone : `91${phone}`;
    const q3Target = Math.round(estimatedAnnualTax * 0.75);
    const q3Due = Math.max(0, q3Target - (advQ1 + advQ2 + advQ3));
    const msg = encodeURIComponent(
      `Dear ${selectedClient.primaryContact?.name || selectedClient.name},\n\n` +
      `Advance Tax Update (FY ${selectedFy} / AY ${selectedAy}):\n` +
      `• Estimated Annual Tax: ${formatCurrencyINR(estimatedAnnualTax)}\n` +
      `• Paid to Date (Q1+Q2+Q3): ${formatCurrencyINR(advQ1 + advQ2 + advQ3)}\n` +
      `• Balance Payable (Challan 280): ${formatCurrencyINR(q3Due)}\n\n` +
      `Please approve for Challan 280 generation.\nRegards,\n${DEFAULT_FIRM_BRANDING.firmName}`
    );
    window.open(`https://wa.me/${formatted}?text=${msg}`, '_blank');
    toast.success('WhatsApp Opened', 'Advance Tax summary ready to send.');
  };

  const estimatedAnnualTax = Math.max(0, bridge?.itrNetPayableOrRefund || 0) + advQ1 + advQ2 + advQ3 + advQ4 + saTax;
  const totalAdvPaid = advQ1 + advQ2 + advQ3 + advQ4;

  const vdaGains = vdaTxns.reduce((s, t) => s + Math.max(0, t.saleValue - t.costOfAcq), 0);
  const vdaLosses = vdaTxns.reduce((s, t) => s + Math.max(0, t.costOfAcq - t.saleValue), 0);
  const vdaTds = vdaTxns.reduce((s, t) => s + t.tds194S, 0);
  const vdaNetTax = Math.max(0, Math.round(vdaGains * 0.3) - vdaTds);

  return (
    <div className="space-y-4">
      {/* Compact Enterprise Context Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <Calculator className="w-4 h-4 text-red-600 shrink-0" />
          <span className="text-sm font-bold text-slate-900">ITR &amp; Direct Tax Schedules</span>
          <span className="text-[11px] font-mono font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
            FY {selectedFy} &bull; AY {selectedAy}
          </span>
          {bridge?.priorYearCarryForward && (
            <span className="text-[10px] font-mono font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
              PY Locked ({bridge.priorYearCarryForward.importedFromAy})
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <UniversalClientSelector variant="compact" />
          <input
            ref={priorYearFileRef}
            type="file"
            accept=".json"
            onChange={handleImportPriorYearJson}
            className="hidden"
          />
          <button
            onClick={() => priorYearFileRef.current?.click()}
            className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition"
            title="Import Prior-Year ITR/3CD JSON to lock Opening WDV & B/F Losses"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Prior-Year JSON</span>
          </button>
          <button
            onClick={handleExportValidatedItrJson}
            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>ITR JSON</span>
          </button>
        </div>
      </div>

      {/* 3-Way Pre-Audit Radar & Version Lock */}
      <PreAuditRadarBar
        graph={bridge?.graphOutput}
        versionState={bridge?.versionState || 'DRAFT'}
        onChangeVersion={(next) => {
          writeClientTaxBridge(selectedClient.id, selectedAy, { versionState: next });
          toast.info('Stage Updated', `ITR moved to ${next.replace(/_/g, ' ')}`);
        }}
      />

      {/* Last-Mile UDIN & Sign-off Strip */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <KeyRound className="w-3.5 h-3.5 text-purple-700" />
          <span className="font-semibold text-slate-700">UDIN:</span>
          {bridge?.udinNumber ? (
            <span className="font-mono font-bold text-emerald-700">{bridge.udinNumber}</span>
          ) : (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                placeholder="18-digit ICAI UDIN"
                value={udinInput}
                onChange={(e) => setUdinInput(e.target.value)}
                className="bg-white border border-slate-300 rounded px-2 py-0.5 text-[11px] font-mono w-40"
              />
              <button
                onClick={() => {
                  if (udinInput.trim().length < 10) {
                    toast.error('Invalid UDIN', 'Enter a valid ICAI UDIN.');
                    return;
                  }
                  writeClientTaxBridge(selectedClient.id, selectedAy, {
                    udinNumber: udinInput.trim().toUpperCase(),
                    udinLoggedAt: new Date().toISOString(),
                    versionState: 'FILED_LOCKED',
                  });
                  toast.success('UDIN Logged & Filing Locked', `UDIN ${udinInput.trim().toUpperCase()} recorded.`);
                }}
                className="px-2 py-0.5 rounded bg-purple-700 text-white text-[11px] font-semibold"
              >
                Lock UDIN
              </button>
            </div>
          )}
        </div>
        {bridge?.priorYearCarryForward && bridge.priorYearCarryForward.broughtForwardLosses.length > 0 && (
          <span className="text-[11px] font-mono text-slate-600">
            B/F Losses: {formatCurrencyINR(bridge.priorYearCarryForward.broughtForwardLosses.reduce((s, l) => s + l.amountInr, 0))}
          </span>
        )}
      </div>

      {/* Sub-Tabs */}
      <div className="flex items-center gap-1.5 border-b border-slate-200 pb-2 overflow-x-auto scrollbar-none">
        {[
          { id: 'ITR_ENGINE', label: 'ITR Computation', icon: Calculator },
          { id: 'ADVANCE_TAX', label: 'Advance Tax & 280', icon: Landmark },
          { id: 'CAPITAL_GAINS', label: `Capital Gains (${cgTxns.length})`, icon: TrendingUp },
          { id: 'DEPRECIATION_SEC32', label: `Sec 32 Depn (${depnBlocks.length})`, icon: Building2 },
          { id: 'FORM_10IEA', label: 'Form 10-IEA', icon: Lock },
          { id: 'FOREIGN_ASSETS_FA', label: `Schedule FA (${foreignAssets.length})`, icon: Globe2 },
          { id: 'VDA_CRYPTO', label: `VDA 115BBH (${vdaTxns.length})`, icon: Coins },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as DirectTaxTab)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 shrink-0 ${
                active ? 'bg-red-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 0: Embedded ITR Computation Engine */}
      {activeTab === 'ITR_ENGINE' && <ItrComputationEngine />}

      {/* TAB 1: Advance Tax & Challan 280 */}
      {activeTab === 'ADVANCE_TAX' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Sec 208 / 211 Advance Tax &amp; Challan 280 Schedule
            </span>
            <span className="text-[11px] font-mono text-slate-500">
              {estimatedAnnualTax > 10000 ? 'Sec 208 Applicable (> ₹10,000)' : 'Sec 208 Exempt (≤ ₹10,000)'}
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              { label: 'Q1 (15% by Jun 15)', target: Math.round(estimatedAnnualTax * 0.15), val: advQ1, set: setAdvQ1 },
              { label: 'Q2 (45% by Sep 15)', target: Math.round(estimatedAnnualTax * 0.45), val: advQ2, set: setAdvQ2 },
              { label: 'Q3 (75% by Dec 15)', target: Math.round(estimatedAnnualTax * 0.75), val: advQ3, set: setAdvQ3 },
              { label: 'Q4 (100% by Mar 15)', target: estimatedAnnualTax, val: advQ4, set: setAdvQ4 },
              { label: 'Self-Assessment (300)', target: Math.max(0, estimatedAnnualTax - totalAdvPaid), val: saTax, set: setSaTax },
            ].map((q) => (
              <div key={q.label} className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5">
                <span className="text-[10px] font-bold text-slate-600 uppercase block">{q.label}</span>
                <span className="text-[10px] font-mono text-slate-400 block">Target: {formatCurrencyINR(q.target)}</span>
                <input
                  type="number"
                  value={q.val}
                  onChange={(e) => q.set(Number(e.target.value) || 0)}
                  className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-xs font-mono font-bold text-slate-900"
                />
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
            <div className="text-xs text-slate-600 font-mono">
              Total Paid: <strong className="text-slate-900">{formatCurrencyINR(totalAdvPaid + saTax)}</strong>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handleSendAdvTaxWhatsApp}
                className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg transition inline-flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5 text-emerald-600" />
                <span>WhatsApp Client</span>
              </button>
              <button
                onClick={handleSaveAdvTax}
                className="px-3.5 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg transition"
              >
                Save Challan 280
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Capital Gains */}
      {activeTab === 'CAPITAL_GAINS' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-3">
              <span className="text-[10px] font-mono text-slate-500 uppercase block">STCG 111A (20%)</span>
              <span className="text-lg font-bold text-slate-900">{formatCurrencyINR(totalStcg)}</span>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3">
              <span className="text-[10px] font-mono text-slate-500 uppercase block">LTCG 112A (12.5%)</span>
              <span className="text-lg font-bold text-emerald-700">{formatCurrencyINR(totalLtcg112A)}</span>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3">
              <span className="text-[10px] font-mono text-slate-500 uppercase block">Other LTCG 112</span>
              <span className="text-lg font-bold text-slate-900">{formatCurrencyINR(manualLtcg112)}</span>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3">
              <span className="text-[10px] font-mono text-slate-500 uppercase block">CG Tax Payable</span>
              <span className="text-lg font-bold text-red-600">{formatCurrencyINR(totalCgTax)}</span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
              <input
                type="text"
                placeholder="Asset / Scrip Name"
                value={newCgDesc}
                onChange={(e) => setNewCgDesc(e.target.value)}
                className="sm:col-span-2 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs"
              />
              <select
                value={newCgSec}
                onChange={(e) => setNewCgSec(e.target.value as any)}
                className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-xs"
              >
                <option value="111A">Sec 111A (STCG 20%)</option>
                <option value="112A">Sec 112A (LTCG 12.5%)</option>
                <option value="112">Sec 112 (Other 12.5%)</option>
              </select>
              <input
                type="number"
                placeholder="Sale Value"
                value={newCgSale || ''}
                onChange={(e) => setNewCgSale(Number(e.target.value) || 0)}
                className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono"
              />
              <div className="flex gap-1.5">
                <input
                  type="number"
                  placeholder="Cost"
                  value={newCgCost || ''}
                  onChange={(e) => setNewCgCost(Number(e.target.value) || 0)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono"
                />
                <button
                  onClick={() => {
                    if (!newCgDesc.trim()) return;
                    saveCg([
                      ...cgTxns,
                      { id: `cg-${Date.now()}`, description: newCgDesc.trim(), section: newCgSec, saleValue: newCgSale, costOfAcq: newCgCost },
                    ]);
                    setNewCgDesc('');
                    setNewCgSale(0);
                    setNewCgCost(0);
                  }}
                  className="px-2.5 py-1.5 bg-slate-900 text-white rounded-lg text-xs font-semibold shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {cgTxns.length > 0 && (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {cgTxns.map((tr) => (
                  <div key={tr.id} className="p-2.5 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-semibold text-slate-900">{tr.description}</span>
                      <span className="ml-2 text-[10px] font-mono bg-slate-100 px-1.5 py-0.5 rounded">Sec {tr.section}</span>
                    </div>
                    <div className="flex items-center gap-3 font-mono">
                      <span>Gain: {formatCurrencyINR(tr.saleValue - tr.costOfAcq)}</span>
                      <button
                        onClick={() => saveCg(cgTxns.filter((x) => x.id !== tr.id))}
                        className="text-red-600 hover:text-red-800"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Section 32 Depreciation Blocks */}
      {activeTab === 'DEPRECIATION_SEC32' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Section 32 Depreciation Schedule (Form 3CD Clause 18)
            </span>
            <button
              onClick={() => window.print()}
              className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
            <input
              type="text"
              placeholder="Asset Block"
              value={newAssetClass}
              onChange={(e) => setNewAssetClass(e.target.value)}
              className="sm:col-span-2 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs"
            />
            <input
              type="number"
              placeholder="Rate %"
              value={newAssetRate || ''}
              onChange={(e) => setNewAssetRate(Number(e.target.value) || 0)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono"
            />
            <input
              type="number"
              placeholder="Opening WDV"
              value={newAssetOpen || ''}
              onChange={(e) => setNewAssetOpen(Number(e.target.value) || 0)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono"
            />
            <input
              type="number"
              placeholder="Add >=180d"
              value={newAssetAddMore || ''}
              onChange={(e) => setNewAssetAddMore(Number(e.target.value) || 0)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono"
            />
            <div className="flex gap-1.5">
              <input
                type="number"
                placeholder="Add <180d"
                value={newAssetAddLess || ''}
                onChange={(e) => setNewAssetAddLess(Number(e.target.value) || 0)}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono"
              />
              <button
                onClick={() => {
                  if (!newAssetClass.trim()) return;
                  saveDepn([
                    ...depnBlocks,
                    {
                      id: `dep-${Date.now()}`,
                      assetClass: newAssetClass.trim(),
                      ratePercent: newAssetRate,
                      openingWdv: newAssetOpen,
                      addMore180: newAssetAddMore,
                      addLess180: newAssetAddLess,
                      deletions: 0,
                    },
                  ]);
                  setNewAssetOpen(0);
                  setNewAssetAddMore(0);
                  setNewAssetAddLess(0);
                }}
                className="px-2.5 py-1.5 bg-red-600 text-white rounded-lg text-xs font-semibold shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border border-slate-200 rounded-lg overflow-hidden font-mono">
              <thead className="bg-slate-50 text-slate-600 text-[10px] uppercase">
                <tr>
                  <th className="p-2.5">Asset Block</th>
                  <th className="p-2.5 text-center">Rate</th>
                  <th className="p-2.5 text-right">Opening WDV</th>
                  <th className="p-2.5 text-right">Additions</th>
                  <th className="p-2.5 text-right">Depreciation</th>
                  <th className="p-2.5 text-right">Closing WDV</th>
                  <th className="p-2.5"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {depnBlocks.map((b) => {
                  const fullBase = Math.max(0, b.openingWdv + b.addMore180 - b.deletions);
                  const depn = Math.round((fullBase * b.ratePercent) / 100 + (b.addLess180 * b.ratePercent) / 200);
                  const closing = Math.max(0, b.openingWdv + b.addMore180 + b.addLess180 - b.deletions - depn);
                  return (
                    <tr key={b.id}>
                      <td className="p-2.5 font-sans font-semibold text-slate-900">{b.assetClass}</td>
                      <td className="p-2.5 text-center">{b.ratePercent}%</td>
                      <td className="p-2.5 text-right">{formatCurrencyINR(b.openingWdv)}</td>
                      <td className="p-2.5 text-right">{formatCurrencyINR(b.addMore180 + b.addLess180)}</td>
                      <td className="p-2.5 text-right text-emerald-700 font-bold">{formatCurrencyINR(depn)}</td>
                      <td className="p-2.5 text-right font-bold text-slate-900">{formatCurrencyINR(closing)}</td>
                      <td className="p-2.5 text-right">
                        <button onClick={() => saveDepn(depnBlocks.filter((x) => x.id !== b.id))} className="text-red-600">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: Form 10-IEA */}
      {activeTab === 'FORM_10IEA' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Form 10-IEA (Sec 115BAC(6) Regime Opt-Out / Re-Entry)
            </span>
            <span className="text-[11px] font-mono text-slate-500">PAN: {selectedClient.pan}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <label className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg p-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={form10ieaOptOut}
                onChange={(e) => setForm10ieaOptOut(e.target.checked)}
              />
              <span className="font-semibold text-slate-800">Opting Out to Old Regime (AY {selectedAy})</span>
            </label>
            <input
              type="text"
              placeholder="Form 10-IEA Ack Number"
              value={form10ieaAck}
              onChange={(e) => setForm10ieaAck(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 font-mono"
            />
            <input
              type="date"
              value={form10ieaDate}
              onChange={(e) => setForm10ieaDate(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 font-mono"
            />
          </div>

          <div className="flex justify-end">
            <button
              onClick={() => {
                writeClientTaxBridge(selectedClient.id, selectedAy, {
                  form10ieaRecord: { optOut: form10ieaOptOut, ackNumber: form10ieaAck, filingDate: form10ieaDate },
                });
                toast.success('Form 10-IEA Saved', `Updated Form 10-IEA record for AY ${selectedAy}.`);
              }}
              className="px-3.5 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg"
            >
              Save Form 10-IEA
            </button>
          </div>
        </div>
      )}

      {/* TAB 5: Schedule FA */}
      {activeTab === 'FOREIGN_ASSETS_FA' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-xs">
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
            <input
              type="text"
              placeholder="Foreign Institution / Company"
              value={newFaEntity}
              onChange={(e) => setNewFaEntity(e.target.value)}
              className="sm:col-span-2 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs"
            />
            <input
              type="text"
              placeholder="Country"
              value={newFaCountry}
              onChange={(e) => setNewFaCountry(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs"
            />
            <input
              type="number"
              placeholder="Peak Value (INR)"
              value={newFaPeak || ''}
              onChange={(e) => setNewFaPeak(Number(e.target.value) || 0)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono"
            />
            <div className="flex gap-1.5">
              <input
                type="number"
                placeholder="Tax Paid"
                value={newFaTax || ''}
                onChange={(e) => setNewFaTax(Number(e.target.value) || 0)}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono"
              />
              <button
                onClick={() => {
                  if (!newFaEntity.trim()) return;
                  saveFa([
                    ...foreignAssets,
                    {
                      id: `fa-${Date.now()}`,
                      entityName: newFaEntity.trim(),
                      country: newFaCountry.trim(),
                      category: 'Foreign Equity / Bank',
                      peakValueInr: newFaPeak,
                      foreignIncomeInr: 0,
                      foreignTaxPaidInr: newFaTax,
                    },
                  ]);
                  setNewFaEntity('');
                  setNewFaPeak(0);
                  setNewFaTax(0);
                }}
                className="px-2.5 py-1.5 bg-slate-900 text-white rounded-lg text-xs font-semibold shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {foreignAssets.length > 0 && (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {foreignAssets.map((a) => (
                <div key={a.id} className="p-2.5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-semibold text-slate-900">{a.entityName}</span>
                    <span className="ml-2 text-slate-500">{a.country}</span>
                  </div>
                  <div className="flex items-center gap-3 font-mono">
                    <span>Peak: {formatCurrencyINR(a.peakValueInr)}</span>
                    <button onClick={() => saveFa(foreignAssets.filter((x) => x.id !== a.id))} className="text-red-600">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 6: VDA Crypto */}
      {activeTab === 'VDA_CRYPTO' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-xs">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <span className="text-[10px] text-slate-500 block">VDA Gains (30%)</span>
              <span className="font-bold text-emerald-700">{formatCurrencyINR(vdaGains)}</span>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <span className="text-[10px] text-slate-500 block">Losses (Disallowed)</span>
              <span className="font-bold text-red-600">{formatCurrencyINR(vdaLosses)}</span>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <span className="text-[10px] text-slate-500 block">Sec 194S TDS</span>
              <span className="font-bold text-slate-900">{formatCurrencyINR(vdaTds)}</span>
            </div>
            <div className="p-2.5 rounded-lg bg-red-50 border border-red-200">
              <span className="text-[10px] text-red-700 block">Net Tax Payable</span>
              <span className="font-bold text-red-700">{formatCurrencyINR(vdaNetTax)}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <input
              type="text"
              placeholder="Token / Exchange"
              value={newVdaAsset}
              onChange={(e) => setNewVdaAsset(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs"
            />
            <input
              type="number"
              placeholder="Sale Value"
              value={newVdaSale || ''}
              onChange={(e) => setNewVdaSale(Number(e.target.value) || 0)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono"
            />
            <input
              type="number"
              placeholder="Cost of Acquisition"
              value={newVdaCost || ''}
              onChange={(e) => setNewVdaCost(Number(e.target.value) || 0)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono"
            />
            <button
              onClick={() => {
                if (!newVdaAsset.trim()) return;
                saveVda([
                  ...vdaTxns,
                  {
                    id: `vda-${Date.now()}`,
                    asset: newVdaAsset.trim(),
                    saleValue: newVdaSale,
                    costOfAcq: newVdaCost,
                    tds194S: Math.round(newVdaSale * 0.01),
                  },
                ]);
                setNewVdaSale(0);
                setNewVdaCost(0);
              }}
              className="px-3 py-1.5 bg-slate-900 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add VDA Trade</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
