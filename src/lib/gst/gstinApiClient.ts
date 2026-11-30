import { validateGstinDetailed, GstinValidationResult } from "./gstinChecksum";

export interface NormalizedGstProfile {
  gstin: string;
  legalName: string;
  tradeName: string;
  pan: string;
  status: "Active" | "Cancelled" | "Suspended" | string;
  taxpayerType: "Regular" | "Composition" | string;
  businessConstitution?: string | null;
  registrationDate: string;
  cancellationDate?: string | null;
  stateCode: string;
  stateName: string;
  address: string;
  city: string;
  pincode: string;
  addressDetails: {
    buildingNumber?: string | null;
    buildingName?: string | null;
    street?: string | null;
    locality?: string | null;
    district?: string | null;
    city?: string | null;
    state?: string | null;
    pincode?: string | null;
  };
  blockStatus: string;
  einvoiceStatus?: string | null;
  stateJurisdiction?: string | null;
  natureOfBusiness?: string[] | string | null;
  additionalAddresses?: any[] | null;
  profileComplete?: boolean;
  creditsRemaining?: number;
  source: "LIVE_API" | "LOCAL_CACHE";
  cachedAt?: string;
}

export interface GstLookupResponse {
  success: boolean;
  validation: GstinValidationResult;
  data?: NormalizedGstProfile;
  returns?: Array<{
    returnType: string;
    returnPeriod: string;
    filingStatus: string;
    filingDate: string;
    arn: string;
  }>;
  creditsRemaining?: number;
  error?: string;
  offlineOnly?: boolean;
}

// In-memory cache to save API credits on repeated queries in the same process
const gstinMemoryCache = new Map<string, { data: NormalizedGstProfile; expiresAt: number }>();
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

/**
 * High-performance GSTIN Lookup Engine
 * 1. Executes 0ms offline Mod-36 validation (protects API credits from typos)
 * 2. Checks local cache (0 API cost for repeated lookups)
 * 3. Calls gstinapi.in live API using secure server-side credentials
 */
export async function lookupGstin(rawGstin: string): Promise<GstLookupResponse> {
  // Step 1: 0ms Mathematical validation
  const validation = validateGstinDetailed(rawGstin);
  if (!validation.isValid) {
    return {
      success: false,
      validation,
      error: validation.error || "Invalid GSTIN format or checksum.",
      offlineOnly: true
    };
  }

  const cleanGstin = validation.cleanGstin;

  // Step 2: Check in-memory cache
  const cached = gstinMemoryCache.get(cleanGstin);
  if (cached && Date.now() < cached.expiresAt) {
    return {
      success: true,
      validation,
      data: { ...cached.data, source: "LOCAL_CACHE" },
      creditsRemaining: cached.data.creditsRemaining
    };
  }

  // Step 3: Call Live API via hardened transport (safe JSON + transient retry)
  if (!process.env.GSTIN_API_KEY) {
    return {
      success: false,
      validation,
      error: "GSTIN_API_KEY is not configured on the server. Offline Mod-36 checksum validation passed.",
      offlineOnly: true,
    };
  }

  const resJson = await gstinApiGet(`/gstin/${cleanGstin}?include=profile`, 8000);
  if (!resJson.success) {
    return {
      success: false,
      validation,
      error: resJson.error || `GSTIN Lookup failed with status ${resJson.httpStatus || "unknown"}`,
      creditsRemaining: resJson.creditsRemaining,
    };
  }

    const d = resJson.data || {};
    const normalized: NormalizedGstProfile = {
      gstin: cleanGstin,
      legalName: d.legal_name || "N/A",
      tradeName: d.trade_name || d.legal_name || "N/A",
      pan: validation.pan || cleanGstin.substring(2, 12),
      status: d.status || "Active",
      taxpayerType: d.taxpayer_type || "Regular",
      businessConstitution: d.business_constitution || null,
      registrationDate: d.registration_date || "2017-07-01",
      cancellationDate: d.cancellation_date || null,
      stateCode: d.state_code || validation.stateCode || cleanGstin.substring(0, 2),
      stateName: validation.stateName || d.address_details?.state || "India",
      address: d.address || "",
      city: d.city || d.address_details?.city || d.address_details?.locality || "",
      pincode: d.pincode || d.address_details?.pincode || "",
      addressDetails: {
        buildingNumber: d.address_details?.building_number || null,
        buildingName: d.address_details?.building_name || null,
        street: d.address_details?.street || null,
        locality: d.address_details?.locality || null,
        district: d.address_details?.district || null,
        city: d.address_details?.city || null,
        state: d.address_details?.state || validation.stateName || null,
        pincode: d.address_details?.pincode || null,
      },
      blockStatus: d.block_status || "Unblocked",
      einvoiceStatus: d.einvoice_status || null,
      stateJurisdiction: d.state_jurisdiction || null,
      natureOfBusiness: d.nature_of_business || null,
      additionalAddresses: d.additional_addresses || null,
      profileComplete: Boolean(resJson.profile_complete),
      creditsRemaining: resJson.creditsRemaining,
      source: "LIVE_API",
      cachedAt: new Date().toISOString()
    };

    // Cache the result for 24h
    gstinMemoryCache.set(cleanGstin, {
      data: normalized,
      expiresAt: Date.now() + CACHE_TTL_MS
    });

    return {
      success: true,
      validation,
      data: normalized,
      creditsRemaining: resJson.creditsRemaining
    };
}

export interface NormalizedGstReturnItem {
  returnType: string;
  canonicalKind: "GSTR1" | "GSTR3B" | "CMP08" | "GSTR9" | "OTHER";
  returnPeriod: string;
  periodKey: string;   // "MMYYYY" e.g. "042025"
  periodLabel: string; // "Month YYYY" e.g. "April 2025"
  filingStatus: string;
  isFiled: boolean;
  filingDate: string;
  arn: string;
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/**
 * Normalizes GST return period strings from any GSP/API format:
 * "2025-04" (YYYY-MM), "042025" (MMYYYY), "202504" (YYYYMM), "04-2025" (MM-YYYY), or "April 2025"
 */
export function normalizeGstPeriod(rawPeriod: string): { periodKey: string; periodLabel: string } {
  const s = String(rawPeriod || "").trim();
  if (!s) return { periodKey: "", periodLabel: "" };

  // 1. YYYY-MM or YYYY/MM (gstinapi.in standard: "2025-04")
  const ymd = s.match(/^(\d{4})[-/](\d{1,2})$/);
  if (ymd) {
    const year = parseInt(ymd[1], 10);
    const month = parseInt(ymd[2], 10);
    if (month >= 1 && month <= 12) {
      return {
        periodKey: `${String(month).padStart(2, "0")}${year}`,
        periodLabel: `${MONTH_NAMES[month - 1]} ${year}`,
      };
    }
  }

  // 2. MM-YYYY or MM/YYYY
  const mdy = s.match(/^(\d{1,2})[-/](\d{4})$/);
  if (mdy) {
    const month = parseInt(mdy[1], 10);
    const year = parseInt(mdy[2], 10);
    if (month >= 1 && month <= 12) {
      return {
        periodKey: `${String(month).padStart(2, "0")}${year}`,
        periodLabel: `${MONTH_NAMES[month - 1]} ${year}`,
      };
    }
  }

  // 3. Compact 6-digit MMYYYY or YYYYMM
  const six = s.match(/^(\d{6})$/);
  if (six) {
    const first4 = parseInt(s.substring(0, 4), 10);
    const last2 = parseInt(s.substring(4, 6), 10);
    if (first4 >= 2000 && first4 <= 2099 && last2 >= 1 && last2 <= 12) {
      return {
        periodKey: `${String(last2).padStart(2, "0")}${first4}`,
        periodLabel: `${MONTH_NAMES[last2 - 1]} ${first4}`,
      };
    }
    const mm = parseInt(s.substring(0, 2), 10);
    const yyyy = parseInt(s.substring(2, 6), 10);
    if (mm >= 1 && mm <= 12 && yyyy >= 2000 && yyyy <= 2099) {
      return {
        periodKey: `${String(mm).padStart(2, "0")}${yyyy}`,
        periodLabel: `${MONTH_NAMES[mm - 1]} ${yyyy}`,
      };
    }
  }

  // 4. "April 2025" or "Apr 2025"
  const textMatch = s.match(/^([A-Za-z]+)\s+(\d{4})$/);
  if (textMatch) {
    const idx = MONTH_NAMES.findIndex(
      (m) => m.toLowerCase() === textMatch[1].toLowerCase() || m.slice(0, 3).toLowerCase() === textMatch[1].toLowerCase()
    );
    if (idx >= 0) {
      const year = parseInt(textMatch[2], 10);
      return {
        periodKey: `${String(idx + 1).padStart(2, "0")}${year}`,
        periodLabel: `${MONTH_NAMES[idx]} ${year}`,
      };
    }
  }

  return { periodKey: s, periodLabel: s };
}

export function canonicalizeGstReturnType(rawType: string): "GSTR1" | "GSTR3B" | "CMP08" | "GSTR9" | "OTHER" {
  const u = String(rawType || "").toUpperCase();
  if (u.includes("CMP") || u.includes("08")) return "CMP08";
  if (u.includes("9")) return "GSTR9";
  if (u.includes("3B")) return "GSTR3B";
  if (u.includes("1") || u.includes("IFF")) return "GSTR1";
  return "OTHER";
}

/**
 * Normalizes gstinapi.in (snake_case) and GSTN portal (camelCase/short) return arrays
 */
export function normalizeGstReturnRecords(resJson: any): NormalizedGstReturnItem[] {
  const rawList: any[] = resJson?.returns || resJson?.data?.returns || resJson?.EFiledlist || [];
  if (!Array.isArray(rawList)) return [];

  return rawList.map((r) => {
    const returnType = String(r.return_type ?? r.returnType ?? r.rtntype ?? "").trim();
    const returnPeriod = String(r.return_period ?? r.returnPeriod ?? r.ret_prd ?? "").trim();
    const filingStatus = String(r.filing_status ?? r.filingStatus ?? r.status ?? "").trim();
    const filingDate = String(r.filing_date ?? r.filingDate ?? r.dof ?? "").trim();
    const arn = String(r.arn ?? "").trim();
    const { periodKey, periodLabel } = normalizeGstPeriod(returnPeriod);

    return {
      returnType,
      canonicalKind: canonicalizeGstReturnType(returnType),
      returnPeriod,
      periodKey,
      periodLabel,
      filingStatus,
      isFiled: filingStatus.toUpperCase().includes("FILED"),
      filingDate,
      arn,
    };
  });
}

/**
 * Fetch return filing history for a GSTIN
 */
export async function lookupGstReturns(rawGstin: string, fy?: string) {
  const validation = validateGstinDetailed(rawGstin);
  if (!validation.isValid) {
    return { success: false, error: validation.error, normalizedReturns: [] as NormalizedGstReturnItem[] };
  }

  const targetFy = fy || "2025-26";
  const resJson = await gstinApiGet(`/gstin/${validation.cleanGstin}/returns?fy=${encodeURIComponent(targetFy)}`, 12000);
  if (!resJson.success) {
    return {
      ...resJson,
      normalizedReturns: [] as NormalizedGstReturnItem[],
    };
  }
  return {
    ...resJson,
    normalizedReturns: normalizeGstReturnRecords(resJson),
  };
}

const TRANSIENT_HTTP_STATUSES = new Set([429, 502]);

function mapGstinApiStatusError(status: number, fallback?: string): string {
  switch (status) {
    case 400:
      return fallback || "Invalid GSTIN format (0 credits charged).";
    case 401:
      return "GSTIN API key is missing or invalid (401).";
    case 402:
      return "GSTIN API account is out of credits (402). Please top up credits.";
    case 403:
      return "GSTIN API account is deactivated (403).";
    case 404:
      return fallback || "GSTIN is not registered in the GST database (404).";
    case 429:
      return "GSTIN API rate limit exceeded (60 req/min). Please retry shortly.";
    case 502:
      return "GST provider temporarily unavailable (502 — 0 credits charged). Safe to retry.";
    default:
      return fallback || `GSTN request failed with HTTP ${status}.`;
  }
}

/**
 * Unified, resilient HTTP transport for gstinapi.in:
 * - Reads text first so HTML 502/503 pages never throw SyntaxError("Unexpected token '<'")
 * - Retries transient upstream/gateway errors (0 credits charged on failed calls)
 */
async function safeFetchGstinApi(
  method: "GET" | "POST",
  path: string,
  body?: Record<string, any>,
  timeoutMs = 12000
): Promise<any> {
  const apiKey = process.env.GSTIN_API_KEY;
  if (!apiKey) {
    return { success: false, error: "GSTIN_API_KEY is not configured on the server." };
  }
  const baseUrl = process.env.GSTIN_API_BASE_URL || "https://www.gstinapi.in/v1";
  const retryDelays = [500, 1200];

  for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
    try {
      const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
          "x-api-key": apiKey,
          "Accept": "application/json",
          ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
        },
        ...(method === "POST" && body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(timeoutMs),
      });

      const rawText = await res.text();
      let parsed: any = null;
      try {
        parsed = rawText ? JSON.parse(rawText) : null;
      } catch {
        parsed = null;
      }

      if (parsed && typeof parsed === "object") {
        if (!res.ok && TRANSIENT_HTTP_STATUSES.has(res.status) && attempt < retryDelays.length) {
          await new Promise((r) => setTimeout(r, retryDelays[attempt]));
          continue;
        }
        const creditsRemaining = parsed.credits_remaining ?? parsed.creditsRemaining;
        if (typeof creditsRemaining === "number") {
          console.info(`[gstinapi.in] ${method} ${path} -> status=${res.status}, credits_remaining=${creditsRemaining}`);
        }
        const normalizedError =
          !res.ok || parsed.success === false
            ? mapGstinApiStatusError(res.status, parsed.error || parsed.message || parsed.detail)
            : undefined;
        return {
          ...parsed,
          success: typeof parsed.success === "boolean" ? parsed.success : res.ok,
          ...(normalizedError ? { error: String(normalizedError) } : {}),
          httpStatus: res.status,
          creditsRemaining,
        };
      }

      // Non-JSON response (e.g. Cloudflare / GSTN 502 HTML or plain text)
      if (TRANSIENT_HTTP_STATUSES.has(res.status) && attempt < retryDelays.length) {
        await new Promise((r) => setTimeout(r, retryDelays[attempt]));
        continue;
      }

      return {
        success: false,
        httpStatus: res.status,
        upstreamUnavailable: res.status === 502 || res.status === 429,
        error: mapGstinApiStatusError(res.status),
      };
    } catch (err: any) {
      if (attempt < retryDelays.length) {
        await new Promise((r) => setTimeout(r, retryDelays[attempt]));
        continue;
      }
      return {
        success: false,
        upstreamUnavailable: true,
        error: `GSTN network timeout/error: ${err?.message || String(err)}`,
      };
    }
  }

  return {
    success: false,
    upstreamUnavailable: true,
    error: "GSTN upstream gateway is temporarily unavailable (0 credits charged).",
  };
}

async function gstinApiGet(path: string, timeoutMs = 12000): Promise<any> {
  return safeFetchGstinApi("GET", path, undefined, timeoutMs);
}

async function gstinApiPost(path: string, body: Record<string, any>, timeoutMs = 15000): Promise<any> {
  return safeFetchGstinApi("POST", path, body, timeoutMs);
}

/**
 * Fetch QRMP vs Monthly filing preference for a GSTIN in a given FY
 */
export async function lookupFilingPreference(rawGstin: string, fy?: string): Promise<{
  success: boolean;
  filingFrequency?: "MONTHLY" | "QRMP";
  quarters?: Array<{ quarter: string; preference: string }>;
  creditsRemaining?: number;
  error?: string;
}> {
  const validation = validateGstinDetailed(rawGstin);
  if (!validation.isValid) {
    return { success: false, error: validation.error };
  }
  const targetFy = fy || "2025-26";
  const resJson = await gstinApiGet(`/gstin/${validation.cleanGstin}/filing-preference?fy=${encodeURIComponent(targetFy)}`);
  if (!resJson?.success) {
    return { success: false, error: resJson?.error || "Filing preference lookup failed.", creditsRemaining: resJson?.creditsRemaining };
  }

  const rawQuarters: any[] =
    resJson.filing_preference ||
    resJson.data?.filing_preference ||
    resJson.preferences ||
    resJson.data?.preferences ||
    resJson.quarters ||
    [];
  const quarters = Array.isArray(rawQuarters)
    ? rawQuarters.map((q) => ({
        quarter: String(q.quarter || q.period || ""),
        preference: String(q.preference || q.filing_frequency || q.frequency || "").toUpperCase(),
      }))
    : [];

  const latestPref = quarters.length > 0
    ? quarters[quarters.length - 1].preference
    : String(resJson.preference || resJson.data?.preference || "").toUpperCase();

  let filingFrequency: "MONTHLY" | "QRMP" | undefined;
  if (latestPref.includes("QUARTER") || latestPref.includes("QRMP")) {
    filingFrequency = "QRMP";
  } else if (latestPref.includes("MONTH")) {
    filingFrequency = "MONTHLY";
  }

  return {
    success: true,
    filingFrequency,
    quarters,
    creditsRemaining: resJson.creditsRemaining,
  };
}

/**
 * Fetch GST return compliance summary (average delay, last filed period, filed counts)
 */
export async function lookupGstCompliance(rawGstin: string, fy?: string) {
  const validation = validateGstinDetailed(rawGstin);
  if (!validation.isValid) {
    return { success: false, error: validation.error };
  }
  const targetFy = fy || "2025-26";
  return gstinApiGet(`/gstin/${validation.cleanGstin}/compliance?fy=${encodeURIComponent(targetFy)}`);
}

/**
 * Discover all GSTINs across India registered under a single 10-character PAN
 */
export async function lookupPanGstins(rawPan: string): Promise<{
  success: boolean;
  pan: string;
  gstins: Array<{
    gstin: string;
    stateCode: string;
    stateName: string;
    status: string;
    legalName?: string;
    tradeName?: string;
    registrationDate?: string;
  }>;
  creditsRemaining?: number;
  error?: string;
}> {
  const cleanPan = String(rawPan || "").trim().toUpperCase();
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(cleanPan)) {
    return { success: false, pan: cleanPan, gstins: [], error: "Invalid 10-character PAN format." };
  }

  const resJson = await gstinApiGet(`/pan/${cleanPan}/gstins`, 15000);
  if (!resJson?.success) {
    return {
      success: false,
      pan: cleanPan,
      gstins: [],
      error: resJson?.error || "PAN-to-GSTIN lookup failed.",
      creditsRemaining: resJson?.creditsRemaining,
    };
  }

  const rawList: any[] = resJson.gstins || resJson.data?.gstins || resJson.data || [];
  const gstins = Array.isArray(rawList)
    ? rawList
        .map((item) => {
          const g = typeof item === "string" ? item : String(item.gstin || "");
          return {
            gstin: g.trim().toUpperCase(),
            stateCode: String(item.state_code || item.stateCode || g.substring(0, 2)),
            stateName: String(item.state_name || item.stateName || ""),
            status: String(item.status || "Active"),
            legalName: item.legal_name || item.legalName,
            tradeName: item.trade_name || item.tradeName,
            registrationDate: item.registration_date || item.registrationDate,
          };
        })
        .filter((x) => x.gstin.length === 15)
    : [];

  return {
    success: true,
    pan: cleanPan,
    gstins,
    creditsRemaining: resJson.creditsRemaining,
  };
}

/**
 * Create or list vendor compliance watchlists on gstinapi.in
 */
export async function createVendorWatchlist(params: {
  name: string;
  gstins: string[];
  frequency?: "daily" | "weekly" | "monthly";
}) {
  return gstinApiPost("/watchlists", {
    name: params.name,
    gstins: params.gstins.map((g) => g.trim().toUpperCase()).filter((g) => g.length === 15),
    frequency: params.frequency || "weekly",
  });
}

export async function listVendorWatchlists() {
  return gstinApiGet("/watchlists");
}

/**
 * Step 1 of GST Portal OTP Connect (free — 0 credits):
 * Triggers an OTP to the taxpayer's GST-registered mobile & email.
 */
export async function requestGstPortalOtp(params: { gstin: string; gstUsername: string }) {
  const validation = validateGstinDetailed(params.gstin);
  if (!validation.isValid) {
    return { success: false, error: validation.error };
  }
  const gstUsername = String(params.gstUsername || "").trim();
  if (!gstUsername) {
    return { success: false, error: "GST Portal username is required." };
  }
  return gstinApiPost("/gst/filing/connections", {
    gstin: validation.cleanGstin,
    gst_username: gstUsername,
  });
}

/**
 * Step 2 of GST Portal OTP Connect (free — 0 credits):
 * Verifies the 6-digit OTP to activate the GSTR-2A/2B session.
 */
export async function verifyGstPortalOtp(params: { gstin: string; otp: string }) {
  const validation = validateGstinDetailed(params.gstin);
  if (!validation.isValid) {
    return { success: false, error: validation.error };
  }
  const otp = String(params.otp || "").trim();
  if (!/^\d{4,8}$/.test(otp)) {
    return { success: false, error: "Enter a valid numeric OTP from GST Portal." };
  }
  return gstinApiPost(`/gst/filing/connections/${validation.cleanGstin}/verify`, { otp });
}

/**
 * Trigger on-demand GSTR-2B generation/refresh on GST Portal
 */
export async function generateGstr2bFromApi(params: {
  gstin: string;
  returnPeriod: string;
  testMode?: boolean;
}) {
  const validation = validateGstinDetailed(params.gstin);
  if (!validation.isValid) {
    return { success: false, error: validation.error };
  }
  return gstinApiPost("/gstr2b/generate", {
    gstin: validation.cleanGstin,
    return_period: params.returnPeriod,
    ...(params.testMode ? { test_mode: true } : {}),
  });
}

/**
 * Fetch GSTR-2A Statement for connected GSTIN via gstinapi.in
 */
export async function fetchGstr2aFromApi(params: {
  gstin: string;
  returnPeriod: string;
  testMode?: boolean;
}) {
  const validation = validateGstinDetailed(params.gstin);
  if (!validation.isValid) {
    return { success: false, error: validation.error };
  }
  return gstinApiPost("/gstr2a/fetch", {
    gstin: validation.cleanGstin,
    return_period: params.returnPeriod,
    ...(params.testMode ? { test_mode: true } : {}),
  });
}

/**
 * Fetch GSTR-2B Statement for connected GSTIN via gstinapi.in GSP Integration
 * Requires 1-time taxpayer authorization via GST Portal OTP
 */
export async function fetchGstr2bFromApi(params: {
  gstin: string;
  returnPeriod: string; // MMYYYY format e.g. "102026"
  testMode?: boolean;
}) {
  const { gstin, returnPeriod, testMode } = params;
  const validation = validateGstinDetailed(gstin);
  if (!validation.isValid) {
    return { success: false, error: validation.error };
  }
  return gstinApiPost("/gstr2b/fetch", {
    gstin: validation.cleanGstin,
    return_period: returnPeriod,
    ...(testMode ? { test_mode: true } : {}),
  });
}
