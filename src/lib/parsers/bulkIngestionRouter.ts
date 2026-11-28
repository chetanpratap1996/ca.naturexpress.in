// ============================================================================
// BULK MULTI-CLIENT INGESTION ROUTER
// Auto-detects AIS JSON, GSTR-2B JSON, Prior-Year ITR/3CD JSON, and Tally XML/CSV.
// Extracts PAN / GSTIN / Entity Name and routes strictly to matching ClientEntity.
// ============================================================================

import type { ClientEntity } from "@/lib/types";
import { parseOfficialAisJson } from "@/lib/parsers/aisParser";
import { parseOfficialGstr2bJson } from "@/lib/parsers/gstr2bParser";
import { parseTallyXmlContent, parseTabularTbContent } from "@/lib/parsers/tallyTbParser";
import { parsePriorYearTaxJson } from "@/lib/taxAudit/canonicalLedger";
import { writeClientTaxBridge } from "@/lib/taxAudit/clientTaxBridge";

export type BulkFileKind = "AIS_JSON" | "GSTR2B_JSON" | "PRIOR_YEAR_TAX_JSON" | "TALLY_TB" | "UNKNOWN";

export interface BulkRoutedItem {
  id: string;
  fileName: string;
  kind: BulkFileKind;
  extractedPan: string;
  extractedGstin: string;
  matchedClientId: string;
  matchedClientName: string;
  matchMethod: "GSTIN" | "PAN" | "NAME" | "MANUAL" | "UNMATCHED";
  summary: string;
  recordsCount: number;
  error?: string;
  committed?: boolean;
  // Parsed payload ready to commit
  aisRecords?: any[];
  tbLedgers?: any[];
  tbTotals?: { revOps: number; netProfit: number; pen37: number; negCash: number };
  gstr2bSummary?: { gstin: string; returnPeriod: string; totalInvoices: number; totalTax: number };
  priorYearCarryForward?: any;
}

const PAN_RE = /(?:^|[^A-Z0-9])([A-Z]{5}[0-9]{4}[A-Z])(?:[^A-Z0-9]|$)/;
const GSTIN_RE = /(?:^|[^A-Z0-9])([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z])(?:[^A-Z0-9]|$)/;

export function matchClientByIdentifiers(
  clients: ClientEntity[],
  pan: string,
  gstin: string,
  fileName: string
): { client: ClientEntity | null; method: BulkRoutedItem["matchMethod"] } {
  const cleanGstin = (gstin || "").trim().toUpperCase();
  const cleanPan = (pan || (cleanGstin.length === 15 ? cleanGstin.slice(2, 12) : "")).trim().toUpperCase();

  // 1. Exact GSTIN match (most specific for multi-GSTIN entities)
  if (cleanGstin) {
    const byGstin = clients.find(
      (c) =>
        c.gstin?.toUpperCase() === cleanGstin ||
        (c.gstinRecords || []).some((g) => g.gstin?.toUpperCase() === cleanGstin)
    );
    if (byGstin) return { client: byGstin, method: "GSTIN" };
  }

  // 2. Exact PAN match
  if (cleanPan) {
    const panMatches = clients.filter((c) => c.pan?.toUpperCase() === cleanPan);
    if (panMatches.length === 1) return { client: panMatches[0], method: "PAN" };
  }

  // 3. Filename PAN / GSTIN fallback
  const fnUpper = fileName.toUpperCase();
  const fnGstin = fnUpper.match(GSTIN_RE)?.[1] || "";
  if (fnGstin) {
    const byFnGstin = clients.find(
      (c) =>
        c.gstin?.toUpperCase() === fnGstin ||
        (c.gstinRecords || []).some((g) => g.gstin?.toUpperCase() === fnGstin)
    );
    if (byFnGstin) return { client: byFnGstin, method: "GSTIN" };
  }
  const fnPan = fnUpper.match(PAN_RE)?.[1] || "";
  if (fnPan) {
    const panMatches = clients.filter((c) => c.pan?.toUpperCase() === fnPan);
    if (panMatches.length === 1) return { client: panMatches[0], method: "PAN" };
  }

  // 4. Unique normalized name match from filename
  const cleanName = fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").toLowerCase().trim();
  if (cleanName.length >= 4) {
    const nameMatches = clients.filter((c) => {
      const n = (c.tradeName || c.name || "").toLowerCase();
      return n.length >= 4 && (cleanName.includes(n) || n.includes(cleanName));
    });
    if (nameMatches.length === 1) return { client: nameMatches[0], method: "NAME" };
  }

  return { client: null, method: "UNMATCHED" };
}

export function detectAndParseBulkFile(
  fileName: string,
  content: string,
  clients: ClientEntity[],
  selectedAy: string
): BulkRoutedItem {
  const id = `blk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const trimmed = content.trim();

  // 1. JSON files (AIS, GSTR-2B, Prior-Year ITR/3CD)
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const json = JSON.parse(trimmed);

      // A. GSTR-2B JSON
      if (json?.data?.docdata || json?.docdata || (json?.gstin && (json?.b2b || json?.cdnr))) {
        const res = parseOfficialGstr2bJson(json);
        const gstin = (res.gstin || json?.data?.gstin || json?.gstin || "").toUpperCase();
        const pan = gstin.length === 15 ? gstin.slice(2, 12) : "";
        const { client, method } = matchClientByIdentifiers(clients, pan, gstin, fileName);
        return {
          id,
          fileName,
          kind: "GSTR2B_JSON",
          extractedPan: pan,
          extractedGstin: gstin,
          matchedClientId: client?.id || "",
          matchedClientName: client ? client.tradeName || client.name : "",
          matchMethod: method,
          summary: res.success
            ? `GSTR-2B (${res.returnPeriod || "Period"}): ${res.totalInvoices} invoices, Tax ₹${Math.round(res.totalTax).toLocaleString("en-IN")}`
            : res.errors[0] || "Failed to parse GSTR-2B",
          recordsCount: res.totalInvoices,
          error: res.success ? undefined : res.errors[0],
          gstr2bSummary: {
            gstin,
            returnPeriod: res.returnPeriod || "",
            totalInvoices: res.totalInvoices,
            totalTax: res.totalTax,
          },
        };
      }

      // B. Prior-Year ITR / 3CD JSON
      if (
        json?.ITR ||
        json?.depreciationBlocks ||
        json?.scheduleDPM ||
        json?.form === "3CD" ||
        json?.broughtForwardLosses
      ) {
        const pan = (
          json?.pan ||
          json?.PersonalInfo?.PAN ||
          json?.ITR?.ITR3?.PersonalInfo?.PAN ||
          json?.ITR?.ITR6?.PersonalInfo?.PAN ||
          ""
        ).toUpperCase();
        const res = parsePriorYearTaxJson(trimmed, selectedAy);
        const { client, method } = matchClientByIdentifiers(clients, pan, "", fileName);
        const wdvCount = res.carryForward?.openingWdvBlocks.length || 0;
        const lossCount = res.carryForward?.broughtForwardLosses.length || 0;
        return {
          id,
          fileName,
          kind: "PRIOR_YEAR_TAX_JSON",
          extractedPan: pan,
          extractedGstin: "",
          matchedClientId: client?.id || "",
          matchedClientName: client ? client.tradeName || client.name : "",
          matchMethod: method,
          summary: res.success
            ? `Prior-Year Lock: ${wdvCount} WDV blocks, ${lossCount} B/F losses`
            : res.errors[0] || "Invalid Prior-Year JSON",
          recordsCount: wdvCount + lossCount,
          error: res.success ? undefined : res.errors[0],
          priorYearCarryForward: res.carryForward,
        };
      }

      // C. AIS / 26AS JSON
      const aisRes = parseOfficialAisJson(json);
      if (aisRes.success) {
        const { client, method } = matchClientByIdentifiers(clients, aisRes.pan, "", fileName);
        return {
          id,
          fileName,
          kind: "AIS_JSON",
          extractedPan: aisRes.pan,
          extractedGstin: "",
          matchedClientId: client?.id || "",
          matchedClientName: client ? client.tradeName || client.name : "",
          matchMethod: method,
          summary: `AIS (${aisRes.assessmentYear || selectedAy}): ${aisRes.totalRecords} entries, TDS ₹${Math.round(aisRes.totalTaxDeducted).toLocaleString("en-IN")}`,
          recordsCount: aisRes.totalRecords,
          aisRecords: aisRes.records,
        };
      }
    } catch (err: any) {
      return {
        id,
        fileName,
        kind: "UNKNOWN",
        extractedPan: "",
        extractedGstin: "",
        matchedClientId: "",
        matchedClientName: "",
        matchMethod: "UNMATCHED",
        summary: "Invalid JSON syntax",
        recordsCount: 0,
        error: err?.message || "Invalid JSON",
      };
    }
  }

  // 2. Tally XML or Tabular CSV/TSV Trial Balance
  const isXml = trimmed.startsWith("<");
  const tbRes = isXml ? parseTallyXmlContent(trimmed) : parseTabularTbContent(trimmed);
  if (tbRes.ledgers.length > 0) {
    const panMatch = trimmed.toUpperCase().match(PAN_RE)?.[1] || "";
    const gstinMatch = trimmed.toUpperCase().match(GSTIN_RE)?.[1] || "";
    const { client, method } = matchClientByIdentifiers(clients, panMatch, gstinMatch, fileName);

    const revOps = tbRes.ledgers
      .filter((l) => l.mappedHeadId === "revenue_from_operations")
      .reduce((s, l) => s + l.closingBalance, 0);
    const plInc = tbRes.ledgers
      .filter((l) => l.statement === "PROFIT_AND_LOSS" && l.balanceType === "CR")
      .reduce((s, l) => s + l.closingBalance, 0);
    const plExp = tbRes.ledgers
      .filter((l) => l.statement === "PROFIT_AND_LOSS" && l.balanceType === "DR")
      .reduce((s, l) => s + l.closingBalance, 0);
    const pen37 = tbRes.ledgers
      .filter((l) => l.anomalies.some((a) => /penalty|fine|234e|late fee/i.test(a)))
      .reduce((s, l) => s + l.closingBalance, 0);

    return {
      id,
      fileName,
      kind: "TALLY_TB",
      extractedPan: panMatch,
      extractedGstin: gstinMatch,
      matchedClientId: client?.id || "",
      matchedClientName: client ? client.tradeName || client.name : "",
      matchMethod: method,
      summary: `Trial Balance: ${tbRes.totalLedgers} ledgers (${tbRes.isBalanced ? "Balanced" : "Unbalanced"})`,
      recordsCount: tbRes.totalLedgers,
      tbLedgers: tbRes.ledgers,
      tbTotals: {
        revOps,
        netProfit: plInc - plExp,
        pen37,
        negCash: tbRes.anomaliesSummary.negativeCash,
      },
    };
  }

  return {
    id,
    fileName,
    kind: "UNKNOWN",
    extractedPan: "",
    extractedGstin: "",
    matchedClientId: "",
    matchedClientName: "",
    matchMethod: "UNMATCHED",
    summary: "Unrecognized format (supports AIS JSON, GSTR-2B JSON, Prior-Year ITR/3CD JSON, Tally XML/CSV)",
    recordsCount: 0,
    error: "Unsupported format",
  };
}

export function commitBulkRoutedItem(item: BulkRoutedItem, selectedAy: string): boolean {
  if (!item.matchedClientId || item.error) return false;

  if (item.kind === "AIS_JSON" && item.aisRecords) {
    const tdsSum = item.aisRecords.reduce((s, r) => s + (r.taxDeducted || 0), 0);
    const divIntSum = item.aisRecords
      .filter((r) => r.sourceType === "DIVIDEND" || r.sourceType === "INTEREST_SAVINGS_FD")
      .reduce((s, r) => s + (r.reportedAmount || 0), 0);
    const unrepSum = item.aisRecords
      .filter((r) => r.itrStatus === "UNREPORTED_INCOME_RISK" || r.itrStatus === "DISCREPANCY_FLAG")
      .reduce((s, r) => s + (r.reportedAmount || 0), 0);
    const stcgSum = item.aisRecords
      .filter((r) => r.sourceType === "SECURITIES_TRADING" && /stcg|111a|short/i.test(r.description || ""))
      .reduce((s, r) => s + (r.reportedAmount || 0), 0);
    const ltcgSum = item.aisRecords
      .filter((r) => r.sourceType === "SECURITIES_TRADING" && /ltcg|112a|long/i.test(r.description || ""))
      .reduce((s, r) => s + (r.reportedAmount || 0), 0);

    writeClientTaxBridge(item.matchedClientId, selectedAy, {
      aisSyncedAt: new Date().toISOString(),
      aisTdsTotal: tdsSum,
      aisDividendAndInterest: divIntSum,
      aisUnreportedRiskTotal: unrepSum,
      aisStcg111A: stcgSum,
      aisLtcg112A: ltcgSum,
      aisRecords: item.aisRecords,
    });
    return true;
  }

  if (item.kind === "TALLY_TB" && item.tbLedgers && item.tbTotals) {
    writeClientTaxBridge(item.matchedClientId, selectedAy, {
      tbSyncedAt: new Date().toISOString(),
      tbLedgersCount: item.tbLedgers.length,
      revenueFromOperations: item.tbTotals.revOps,
      netProfitPerBooks: item.tbTotals.netProfit,
      penaltyDisallowance37: item.tbTotals.pen37,
      negativeCashCount: item.tbTotals.negCash,
      schedule3Ledgers: item.tbLedgers,
    });
    return true;
  }

  if (item.kind === "PRIOR_YEAR_TAX_JSON" && item.priorYearCarryForward) {
    const blocks = (item.priorYearCarryForward.openingWdvBlocks || []).map((b: any) => ({
      id: b.id,
      assetClass: b.assetClass,
      ratePercent: b.ratePercent,
      openingWdv: b.openingWdv,
      addMore180: 0,
      addLess180: 0,
      deletions: 0,
    }));
    writeClientTaxBridge(item.matchedClientId, selectedAy, {
      priorYearCarryForward: item.priorYearCarryForward,
      ...(blocks.length > 0 ? { depreciationBlocks: blocks } : {}),
    });
    return true;
  }

  if (item.kind === "GSTR2B_JSON" && item.gstr2bSummary) {
    writeClientTaxBridge(item.matchedClientId, selectedAy, {
      gstSyncedAt: new Date().toISOString(),
    });
    return true;
  }

  return false;
}
