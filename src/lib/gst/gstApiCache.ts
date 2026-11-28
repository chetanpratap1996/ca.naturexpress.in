import { getPostgresPool } from "@/lib/server/postgres";
import { upsertWorkspaceRecord } from "@/lib/server/pgHelpers";

export const GST_CACHE_TTL = {
  PROFILE_MS: 24 * 60 * 60 * 1000,      // 24 hours
  CURRENT_FY_MS: 6 * 60 * 60 * 1000,    // 6 hours
  PAST_FY_MS: 7 * 24 * 60 * 60 * 1000,  // 7 days (closed FYs rarely change)
  PREFERENCE_MS: 24 * 60 * 60 * 1000,   // 24 hours
  PAN_MS: 24 * 60 * 60 * 1000,          // 24 hours
};

export async function getGstApiCache<T = any>(
  firmId: string,
  cacheKey: string
): Promise<{ data: T; cachedAt: string } | null> {
  try {
    const pool = getPostgresPool();
    const { rows } = await pool.query(
      `SELECT payload
       FROM public.firm_workspace_records
       WHERE firm_id = $1
         AND record_type = 'GSTIN_API_CACHE'
         AND payload->>'cacheKey' = $2
       ORDER BY updated_at DESC
       LIMIT 1`,
      [firmId, cacheKey]
    );
    const payload = rows[0]?.payload;
    if (!payload || !payload.expiresAt) return null;
    if (Date.now() > Number(payload.expiresAt)) return null;
    return {
      data: payload.data as T,
      cachedAt: String(payload.cachedAt || ""),
    };
  } catch {
    return null;
  }
}

export async function setGstApiCache(
  firmId: string,
  cacheKey: string,
  data: any,
  ttlMs: number,
  entityId?: string | null
): Promise<void> {
  try {
    const now = Date.now();
    await upsertWorkspaceRecord({
      firmId,
      entityId: entityId || null,
      recordType: "GSTIN_API_CACHE",
      matchKey: "cacheKey",
      matchValue: cacheKey,
      payload: {
        cacheKey,
        data,
        cachedAt: new Date(now).toISOString(),
        expiresAt: now + ttlMs,
      },
    });
  } catch {
    // Non-fatal cache write failure
  }
}

export async function recordGstApiCredits(
  firmId: string,
  creditsRemaining?: number | null
): Promise<void> {
  if (typeof creditsRemaining !== "number" || Number.isNaN(creditsRemaining)) return;
  try {
    await upsertWorkspaceRecord({
      firmId,
      entityId: null,
      recordType: "GSTIN_API_META",
      matchKey: "metaKey",
      matchValue: "CREDITS",
      payload: {
        metaKey: "CREDITS",
        creditsRemaining,
        updatedAt: new Date().toISOString(),
      },
    });
  } catch {
    // Non-fatal
  }
}

export async function getRecordedGstApiCredits(firmId: string): Promise<{
  creditsRemaining: number | null;
  updatedAt: string | null;
}> {
  try {
    const pool = getPostgresPool();
    const { rows } = await pool.query(
      `SELECT payload
       FROM public.firm_workspace_records
       WHERE firm_id = $1
         AND record_type = 'GSTIN_API_META'
         AND payload->>'metaKey' = 'CREDITS'
       ORDER BY updated_at DESC
       LIMIT 1`,
      [firmId]
    );
    const p = rows[0]?.payload;
    return {
      creditsRemaining: typeof p?.creditsRemaining === "number" ? p.creditsRemaining : null,
      updatedAt: p?.updatedAt || null,
    };
  } catch {
    return { creditsRemaining: null, updatedAt: null };
  }
}
