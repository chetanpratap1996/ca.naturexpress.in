#!/usr/bin/env node
/**
 * NatureXpress Windows TallyPrime XML Relay Agent (Zero External Dependencies)
 * Connects to TallyPrime HTTP/XML Server (default http://127.0.0.1:9000),
 * discovers all loaded companies, exports Trial Balance ledgers with PAN/GSTIN,
 * deduplicates via SHA-256 hash, and syncs securely to NatureXpress Cloud.
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = path.join(__dirname, "config.json");
const CACHE_PATH = path.join(__dirname, ".tally-sync-cache.json");
const LOG_PATH = path.join(__dirname, "tally-connector.log");

function log(level, msg) {
  const line = `[${new Date().toISOString()}] [${level}] ${msg}`;
  console.log(line);
  try {
    fs.appendFileSync(LOG_PATH, line + "\n", "utf8");
  } catch {}
}

function loadConfig() {
  if (!fs.existsSync(CONFIG_PATH)) {
    throw new Error(`Missing config.json at ${CONFIG_PATH}. Copy config.example.json to config.json and set agentSecret.`);
  }
  return JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
}

function loadCache() {
  try {
    if (!fs.existsSync(CACHE_PATH)) return {};
    return JSON.parse(fs.readFileSync(CACHE_PATH, "utf8")) || {};
  } catch {
    return {};
  }
}

function saveCache(cache) {
  fs.writeFileSync(CACHE_PATH, JSON.stringify(cache, null, 2), "utf8");
}

function escapeXml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function decodeXmlEntities(str) {
  return String(str || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

async function postTallyXml(tallyHost, xmlBody) {
  const res = await fetch(tallyHost, {
    method: "POST",
    headers: { "Content-Type": "application/xml; charset=utf-8" },
    body: xmlBody,
  });
  if (!res.ok) {
    throw new Error(`Tally XML server returned HTTP ${res.status}`);
  }
  return await res.text();
}

async function getLoadedCompanies(tallyHost) {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>NX_CompanyList</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="NX_CompanyList" ISMODIFY="No">
            <TYPE>Company</TYPE>
            <NATIVEMETHOD>Name</NATIVEMETHOD>
            <NATIVEMETHOD>IncomeTaxNumber</NATIVEMETHOD>
            <NATIVEMETHOD>GSTRegNumber</NATIVEMETHOD>
            <NATIVEMETHOD>StartingFrom</NATIVEMETHOD>
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;

  const resp = await postTallyXml(tallyHost, xml);
  const companies = [];
  const blockRe = /<COMPANY\b[^>]*NAME=(["'])(.*?)\1[\s\S]*?<\/COMPANY>/gi;
  let m;
  while ((m = blockRe.exec(resp)) !== null) {
    const block = m[0];
    const name = decodeXmlEntities(m[2]).trim();
    const panMatch = /<INCOMETAXNUMBER>([\s\S]*?)<\/INCOMETAXNUMBER>/i.exec(block);
    const gstMatch = /<GSTREGNUMBER>([\s\S]*?)<\/GSTREGNUMBER>/i.exec(block);
    companies.push({
      name,
      pan: panMatch ? decodeXmlEntities(panMatch[1]).trim().toUpperCase() : "",
      gstin: gstMatch ? decodeXmlEntities(gstMatch[1]).trim().toUpperCase() : "",
    });
  }
  return companies;
}

async function exportCompanyLedgersXml(tallyHost, companyName, fyFromDate, fyToDate) {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>NX_LedgerExport</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
        <SVCURRENTCOMPANY>${escapeXml(companyName)}</SVCURRENTCOMPANY>
        <SVFROMDATE>${escapeXml(fyFromDate)}</SVFROMDATE>
        <SVTODATE>${escapeXml(fyToDate)}</SVTODATE>
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="NX_LedgerExport" ISMODIFY="No">
            <TYPE>Ledger</TYPE>
            <NATIVEMETHOD>Name</NATIVEMETHOD>
            <NATIVEMETHOD>Parent</NATIVEMETHOD>
            <NATIVEMETHOD>OpeningBalance</NATIVEMETHOD>
            <NATIVEMETHOD>ClosingBalance</NATIVEMETHOD>
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;

  return await postTallyXml(tallyHost, xml);
}

async function uploadWithRetry(url, agentSecret, payload, maxRetries = 3) {
  let lastErr;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-tally-agent-secret": agentSecret,
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error || `HTTP ${res.status}`);
      }
      return json;
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, attempt * 1500));
      }
    }
  }
  throw lastErr;
}

async function runSyncCycle(force = false) {
  const cfg = loadConfig();
  const cache = loadCache();
  const host = os.hostname();

  log("INFO", `Connecting to TallyPrime at ${cfg.tallyHost}...`);
  const companies = await getLoadedCompanies(cfg.tallyHost);
  if (companies.length === 0) {
    log("WARN", "No open companies found in TallyPrime. Open a company in Tally and retry.");
    return;
  }

  log("INFO", `Discovered ${companies.length} loaded company/companies in Tally.`);
  for (const co of companies) {
    try {
      const xmlContent = await exportCompanyLedgersXml(cfg.tallyHost, co.name, cfg.fyFromDate, cfg.fyToDate);
      const hash = crypto.createHash("sha256").update(xmlContent).digest("hex");
      const cacheKey = `${co.name}::${cfg.assessmentYear}`;

      if (!force && cache[cacheKey] === hash) {
        log("INFO", `[SKIP] ${co.name} — Trial Balance unchanged (SHA-256 match).`);
        continue;
      }

      const overrideClientId = cfg.companyOverrides?.[co.name] || "";
      const result = await uploadWithRetry(cfg.cloudApiUrl, cfg.agentSecret, {
        firmId: cfg.firmId || undefined,
        clientId: overrideClientId || undefined,
        companyName: co.name,
        pan: co.pan,
        gstin: co.gstin,
        assessmentYear: cfg.assessmentYear,
        financialYear: cfg.financialYear,
        xmlContent,
        sourceHost: host,
      });

      cache[cacheKey] = hash;
      saveCache(cache);
      log(
        "OK",
        `[SYNCED] ${co.name} -> ${result.clientName} | ${result.ledgersCount} ledgers | Balanced: ${result.isBalanced}`
      );
    } catch (err) {
      log("ERROR", `[FAIL] ${co.name}: ${err.message}`);
    }
  }
}

async function main() {
  const args = new Set(process.argv.slice(2));
  if (args.has("--test-tally")) {
    const cfg = loadConfig();
    const companies = await getLoadedCompanies(cfg.tallyHost);
    console.log("Loaded Tally Companies:", companies);
    return;
  }

  const force = args.has("--force");
  await runSyncCycle(force);

  if (args.has("--watch")) {
    const cfg = loadConfig();
    const mins = Math.max(5, Number(cfg.pollIntervalMinutes || 30));
    log("INFO", `Watch mode active. Polling every ${mins} minutes...`);
    setInterval(() => {
      runSyncCycle(false).catch((e) => log("ERROR", e.message));
    }, mins * 60 * 1000);
  }
}

main().catch((err) => {
  log("FATAL", err.message);
  process.exit(1);
});
