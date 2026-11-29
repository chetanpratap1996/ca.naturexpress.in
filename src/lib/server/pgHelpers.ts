import { getPostgresPool } from "./postgres";
import { ServerAuthContext } from "@/lib/auth/serverAuth";
import { DEFAULT_FIRM_BRANDING } from "@/lib/config/branding";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Resolves and verifies the authoritative UUID firm_id in PostgreSQL for the authenticated caller.
 * Fails closed if firmId is missing/invalid or if the user account has been deactivated.
 */
export async function resolveFirmUuid(auth: ServerAuthContext): Promise<string> {
  if (!auth.isAuthenticated || !auth.firmId || !UUID_REGEX.test(auth.firmId)) {
    throw new Error("UNAUTHORIZED_TENANT: Valid authenticated firm scope is required.");
  }

  const pool = getPostgresPool();
  const check = await pool.query("SELECT id FROM public.firms WHERE id = $1 LIMIT 1", [auth.firmId]);
  if (!check.rows[0]?.id) {
    throw new Error("UNAUTHORIZED_TENANT: Firm tenant not found.");
  }
  const firmId: string = check.rows[0].id;

  // Enforce live session revocation against PostgreSQL on every API call
  if (auth.role === "CLIENT") {
    if (auth.clientEntityId && UUID_REGEX.test(auth.clientEntityId)) {
      const entCheck = await pool.query(
        "SELECT 1 FROM public.client_entities WHERE id = $1 AND firm_id = $2 LIMIT 1",
        [auth.clientEntityId, firmId]
      );
      if (entCheck.rows.length === 0) {
        throw new Error("UNAUTHORIZED_TENANT: Client entity is no longer active in this firm.");
      }
    }
  } else if (auth.user?.id && UUID_REGEX.test(auth.user.id)) {
    const userCheck = await pool.query(
      "SELECT is_active FROM public.users WHERE id = $1 AND firm_id = $2 LIMIT 1",
      [auth.user.id, firmId]
    );
    if (!userCheck.rows[0] || userCheck.rows[0].is_active !== true) {
      throw new Error("ACCOUNT_INACTIVE: User account has been deactivated.");
    }
  }

  return firmId;
}

/**
 * Appends an immutable audit log entry directly to PostgreSQL public.audit_logs
 * using server-derived actor identity.
 */
export async function appendPgAuditLog(params: {
  firmId: string;
  actorId?: string;
  actorName: string;
  actorRole: string;
  entityId?: string | null;
  entityName: string;
  action: string;
  details: string;
  category: string;
  ipAddress?: string;
}): Promise<void> {
  try {
    const pool = getPostgresPool();
    const actorUuid = params.actorId && UUID_REGEX.test(params.actorId) ? params.actorId : null;
    const entityUuid = params.entityId && UUID_REGEX.test(params.entityId) ? params.entityId : null;
    await pool.query(
      `INSERT INTO public.audit_logs (
        firm_id, actor_id, actor_name, actor_role, entity_id, entity_name, action, details, category, ip_address
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        params.firmId,
        actorUuid,
        params.actorName.slice(0, 255),
        params.actorRole.slice(0, 50),
        entityUuid,
        params.entityName.slice(0, 255),
        params.action.slice(0, 100),
        params.details.slice(0, 4000),
        params.category.slice(0, 50),
        params.ipAddress || null,
      ]
    );
  } catch (err: any) {
    console.error("Failed to append Postgres audit log:", err?.message || err);
  }
}

export async function listWorkspaceRecords<T = any>(
  firmId: string,
  recordType: string,
  entityId?: string | null
): Promise<Array<{ id: string; entity_id: string | null; payload: T; created_at: string; updated_at: string }>> {
  const pool = getPostgresPool();
  if (entityId && UUID_REGEX.test(entityId)) {
    const { rows } = await pool.query(
      `SELECT id, entity_id, payload, created_at, updated_at
       FROM public.firm_workspace_records
       WHERE firm_id = $1 AND record_type = $2 AND entity_id = $3
       ORDER BY updated_at DESC`,
      [firmId, recordType, entityId]
    );
    return rows;
  }
  const { rows } = await pool.query(
    `SELECT id, entity_id, payload, created_at, updated_at
     FROM public.firm_workspace_records
     WHERE firm_id = $1 AND record_type = $2
     ORDER BY updated_at DESC`,
    [firmId, recordType]
  );
  return rows;
}

export async function upsertWorkspaceRecord<T = any>(params: {
  firmId: string;
  entityId?: string | null;
  recordType: string;
  matchKey?: string;
  matchValue?: string;
  payload: T;
}): Promise<string> {
  const pool = getPostgresPool();
  const entityUuid = params.entityId && UUID_REGEX.test(params.entityId) ? params.entityId : null;

  if (params.matchKey && params.matchValue) {
    const existing = entityUuid
      ? await pool.query(
          `SELECT id FROM public.firm_workspace_records
           WHERE firm_id = $1 AND record_type = $2 AND payload->>$3 = $4
             AND (entity_id = $5 OR entity_id IS NULL)
           LIMIT 1`,
          [params.firmId, params.recordType, params.matchKey, params.matchValue, entityUuid]
        )
      : await pool.query(
          `SELECT id FROM public.firm_workspace_records
           WHERE firm_id = $1 AND record_type = $2 AND payload->>$3 = $4
           LIMIT 1`,
          [params.firmId, params.recordType, params.matchKey, params.matchValue]
        );
    if (existing.rows[0]?.id) {
      await pool.query(
        `UPDATE public.firm_workspace_records
         SET payload = $1::jsonb, entity_id = COALESCE($2, entity_id), updated_at = now()
         WHERE id = $3`,
        [JSON.stringify(params.payload), entityUuid, existing.rows[0].id]
      );
      return existing.rows[0].id;
    }
  }

  const inserted = await pool.query(
    `INSERT INTO public.firm_workspace_records (firm_id, entity_id, record_type, payload)
     VALUES ($1, $2, $3, $4::jsonb)
     RETURNING id`,
    [params.firmId, entityUuid, params.recordType, JSON.stringify(params.payload)]
  );
  return inserted.rows[0].id;
}

/**
 * Resolves a client entity by primary GSTIN or secondary gstinRecords in GST_CLIENT_PROFILE.
 */
export async function resolveEntityByGstin(
  firmId: string,
  gstin: string
): Promise<{ id: string; entity_name: string } | null> {
  const cleanGstin = (gstin || "").trim().toUpperCase();
  if (!cleanGstin) return null;
  const pool = getPostgresPool();
  const direct = await pool.query(
    `SELECT id, entity_name FROM public.client_entities
     WHERE firm_id = $1 AND UPPER(COALESCE(gstin, '')) = $2
     LIMIT 1`,
    [firmId, cleanGstin]
  );
  if (direct.rows[0]) return direct.rows[0];

  const profRes = await pool.query(
    `SELECT wr.entity_id, wr.payload, ce.entity_name
     FROM public.firm_workspace_records wr
     JOIN public.client_entities ce ON ce.id = wr.entity_id AND ce.firm_id = $1
     WHERE wr.firm_id = $1 AND wr.record_type = 'GST_CLIENT_PROFILE'
       AND wr.payload::text ILIKE $2
     LIMIT 10`,
    [firmId, `%${cleanGstin}%`]
  );
  for (const row of profRes.rows) {
    const recs = Array.isArray(row.payload?.gstinRecords) ? row.payload.gstinRecords : [];
    if (recs.some((g: any) => String(g?.gstin || "").trim().toUpperCase() === cleanGstin)) {
      return { id: row.entity_id, entity_name: row.entity_name };
    }
  }
  return null;
}
