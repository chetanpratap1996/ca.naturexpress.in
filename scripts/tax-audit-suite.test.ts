import test from "node:test";
import assert from "node:assert/strict";
import { recomputeClientTaxGraph } from "../src/lib/taxAudit/taxGraphEngine.ts";
import { parsePriorYearTaxJson } from "../src/lib/taxAudit/canonicalLedger.ts";
import { buildCbdtItrJson, resolveCbdtItrForm } from "../src/lib/itr/cbdtSchemaBuilder.ts";
import { detectAndParseBulkFile, matchClientByIdentifiers } from "../src/lib/parsers/bulkIngestionRouter.ts";
import { parseTallyXmlContent } from "../src/lib/parsers/tallyTbParser.ts";

test("Sec 32 Depreciation: >=180d gets full rate, <180d gets 50% pro-rata", () => {
  const out = recomputeClientTaxGraph({
    clientId: "c1",
    assessmentYear: "2027-28",
    netProfitPerBooks: 1000000,
    depreciationBlocks: [
      { id: "b1", assetClass: "Computers", ratePercent: 40, openingWdv: 100000, addMore180: 50000, addLess180: 100000, deletions: 0 },
    ],
  });
  // Full base: 150,000 * 40% = 60,000; <180d: 100,000 * 20% = 20,000 -> Total 80,000
  assert.equal(out.totalSec32Depreciation, 80000);
  assert.equal(out.adjustedBusinessProfit, 920000);
});

test("3-Way Pre-Audit Radar flags AIS vs Books Turnover mismatch & Sec 40A(3) cash", () => {
  const out = recomputeClientTaxGraph({
    clientId: "c2",
    assessmentYear: "2027-28",
    revenueFromOperations: 5000000,
    bankCashOver10k40A3: 45000,
    aisRecords: [{ sourceType: "TDS_26AS", reportedAmount: 5500000 }],
  });
  assert.equal(out.aisVsBooksRevenueDelta, 500000);
  assert.ok(out.preAuditAlerts.some((a) => a.code === "AIS_BOOKS_DELTA"));
  assert.ok(out.preAuditAlerts.some((a) => a.code === "SEC_40A3_CASH"));
});

test("VDA 115BBH: 30% flat tax on gains, losses disallowed, 194S TDS credited", () => {
  const out = recomputeClientTaxGraph({
    clientId: "c3",
    assessmentYear: "2027-28",
    vdaTransactions: [
      { id: "v1", asset: "BTC", saleValue: 200000, costOfAcq: 100000, tds194S: 2000 },
      { id: "v2", asset: "ETH", saleValue: 50000, costOfAcq: 80000, tds194S: 500 },
    ],
  });
  // Gain = 100,000 -> 30% = 30,000; loss on ETH ignored; TDS = 2,500 -> Net = 27,500
  assert.equal(out.totalVdaTax, 27500);
});

test("Prior-Year JSON Importer extracts Opening WDV, B/F Losses, MAT Credit", () => {
  const sample = JSON.stringify({
    assessmentYear: "2026-27",
    depreciationBlocks: [{ assetClass: "Plant & Machinery", ratePercent: 15, closingWdv: 425000 }],
    broughtForwardLosses: [{ lossAy: "2025-26", head: "BUSINESS", amountInr: 150000 }],
    matAmtCreditAvailable: 42000,
    form10ieaRecord: { optOut: true },
  });
  const res = parsePriorYearTaxJson(sample, "2027-28");
  assert.equal(res.success, true);
  assert.equal(res.carryForward?.openingWdvBlocks[0].openingWdv, 425000);
  assert.equal(res.carryForward?.broughtForwardLosses[0].amountInr, 150000);
  assert.equal(res.carryForward?.matAmtCreditAvailable, 42000);
  assert.deepEqual(res.carryForward?.priorForm10ieaOptOuts, ["2026-27"]);
});

test("CBDT Schema Builder resolves ITR-6 for PVT_LTD & validates PAN", () => {
  const form = resolveCbdtItrForm("PVT_LTD", { clientId: "c4", assessmentYear: "2027-28" });
  assert.equal(form, "ITR-6");

  const invalid = buildCbdtItrJson({
    pan: "BADPAN",
    assesseeName: "Test Co",
    entityType: "PVT_LTD",
    assessmentYear: "2027-28",
    financialYear: "2026-27",
    bridge: { clientId: "c4", assessmentYear: "2027-28" },
  });
  assert.equal(invalid.isValid, false);
  assert.ok(invalid.issues.some((i) => i.code === "INVALID_PAN"));

  const valid = buildCbdtItrJson({
    pan: "AANCP9915B",
    assesseeName: "Test Co Pvt Ltd",
    entityType: "PVT_LTD",
    assessmentYear: "2027-28",
    financialYear: "2026-27",
    bridge: { clientId: "c4", assessmentYear: "2027-28", itrSyncedAt: "2026-11-28T00:00:00Z", itrTotalIncome: 1200000 },
  });
  assert.equal(valid.isValid, true);
  assert.equal(valid.form, "ITR-6");
});

test("Bulk Ingestion Router: matches multi-GSTIN client by GSTIN, PAN, and filename", () => {
  const clients: any[] = [
    {
      id: "cli-1",
      name: "Pratwi Solutions Private Limited",
      pan: "AANCP9915B",
      gstin: "09AANCP9915B1Z4",
      gstinRecords: [{ gstin: "07AANCP9915B1Z8" }, { gstin: "09AANCP9915B1Z4" }],
    },
  ];

  // Match by secondary state GSTIN
  const m1 = matchClientByIdentifiers(clients, "", "07AANCP9915B1Z8", "random.json");
  assert.equal(m1.client?.id, "cli-1");
  assert.equal(m1.method, "GSTIN");

  // Match by PAN in filename
  const m2 = matchClientByIdentifiers(clients, "", "", "AANCP9915B_TB.csv");
  assert.equal(m2.client?.id, "cli-1");
  assert.equal(m2.method, "PAN");

  // Parse GSTR-2B JSON and route accurately
  const gstr2b = JSON.stringify({
    data: {
      gstin: "07AANCP9915B1Z8",
      rtnprd: "102026",
      docdata: {
        b2b: [
          {
            ctin: "27AAACT2727Q1ZW",
            trdnm: "Vendor Ltd",
            inv: [{ inum: "INV-1", dt: "10-10-2026", val: 11800, txval: 10000, igst: 1800, cgst: 0, sgst: 0 }],
          },
        ],
      },
    },
  });
  const routed = detectAndParseBulkFile("gstr2b.json", gstr2b, clients, "2027-28");
  assert.equal(routed.kind, "GSTR2B_JSON");
  assert.equal(routed.matchedClientId, "cli-1");
  assert.equal(routed.recordsCount, 1);

  // Parse Prior-Year JSON and route by PAN
  const pyJson = JSON.stringify({
    pan: "AANCP9915B",
    assessmentYear: "2026-27",
    depreciationBlocks: [{ assetClass: "Computers", ratePercent: 40, closingWdv: 120000 }],
  });
  const pyRouted = detectAndParseBulkFile("py.json", pyJson, clients, "2027-28");
  assert.equal(pyRouted.kind, "PRIOR_YEAR_TAX_JSON");
  assert.equal(pyRouted.matchedClientId, "cli-1");
  assert.equal(pyRouted.recordsCount, 1);
});

test("Tally XML Parser: decodes XML entities and enforces Tally DR(-)/CR(+) sign convention", () => {
  const xml = `<ENVELOPE><BODY><DATA><COLLECTION>
    <LEDGER NAME="HDFC Bank &amp; OD"><PARENT>Bank Accounts</PARENT><OPENINGBALANCE>0</OPENINGBALANCE><CLOSINGBALANCE>-250000.00</CLOSINGBALANCE></LEDGER>
    <LEDGER NAME="Sales &amp; Consultancy"><PARENT>Sales Accounts</PARENT><OPENINGBALANCE>0</OPENINGBALANCE><CLOSINGBALANCE>250000.00</CLOSINGBALANCE></LEDGER>
  </COLLECTION></DATA></BODY></ENVELOPE>`;
  const tb = parseTallyXmlContent(xml);
  assert.equal(tb.success, true);
  assert.equal(tb.totalLedgers, 2);
  assert.equal(tb.isBalanced, true);
  assert.equal(tb.ledgers[0].ledgerName, "HDFC Bank & OD");
  assert.equal(tb.ledgers[0].balanceType, "DR");
  assert.equal(tb.ledgers[1].balanceType, "CR");
});
