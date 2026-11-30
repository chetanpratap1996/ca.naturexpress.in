import { getPostgresPool } from "@/lib/server/postgres";
import { listWorkspaceRecords, upsertWorkspaceRecord } from "@/lib/server/pgHelpers";
import {
  lookupFilingPreference,
  lookupGstReturns,
  normalizeGstPeriod,
  normalizeGstReturnRecords,
} from "@/lib/gst/gstinApiClient";
import {
  getGstApiCache,
  GST_CACHE_TTL,
  recordGstApiCredits,
  setGstApiCache,
} from "@/lib/gst/gstApiCache";
import { getPeriodsForFy } from "@/lib/gst/gstClientFetch";
import {
  buildGstTaskTitle,
  canonicalizeReturnKind,
  computeGstTaskPriority,
  computeSec47LateFee,
  getCurrentIndianFy,
  getExpectedReturnKindsForPeriod,
  getExpectedReturnPeriodsForFy,
  getStatutoryGstDueDate,
  isQuarterEndMonth,
  parsePeriodLabel,
  resolveActiveGstCycle,
  taskMatchesGstin,
} from "@/lib/gst/gstComplianceEngine";
import { GstinRecordItem } from "@/lib/types";

export function normalizeGstnPeriodToLabel(rawPeriod: string): string {
  return normalizeGstPeriod(rawPeriod).periodLabel;
}

function resolvePeriodFilingFrequency(
  periodLabel: string,
  fallback: "MONTHLY" | "QRMP",
  quarters?: Array<{ quarter: string; preference: string }>
): "MONTHLY" | "QRMP" {
  if (!Array.isArray(quarters) || quarters.length === 0) return fallback;
  const parsed = parsePeriodLabel(periodLabel);
  if (!parsed) return fallback;
  const m = parsed.monthIndex0; // 0=Jan..11=Dec
  const qNum = m >= 3 && m <= 5 ? "1" : m >= 6 && m <= 8 ? "2" : m >= 9 && m <= 11 ? "3" : "4";
  const qNameHints =
    qNum === "1" ? ["q1", "apr-jun", "apr - jun"] :
    qNum === "2" ? ["q2", "jul-sep", "jul - sep"] :
    qNum === "3" ? ["q3", "oct-dec", "oct - dec"] :
    ["q4", "jan-mar", "jan - mar"];

  const match = quarters.find((q) => {
    const label = String(q.quarter || "").toLowerCase();
    return qNameHints.some((hint) => label.includes(hint)) || label.trim() === qNum;
  });
  if (!match) return fallback;
  const pref = String(match.preference || "").toUpperCase();
  if (pref.includes("QUARTER") || pref.includes("QRMP")) return "QRMP";
  if (pref.includes("MONTH")) return "MONTHLY";
  return fallback;
}

export interface ReconcileGstinsResult {
  syncedGstins: number;
  updatedTasks: number;
  createdBacklogTasks: number;
  cleanedTasks: number;
  filedInHistory: number;
  creditsRemaining?: number | null;
  cacheHits?: number;
  errors: string[];
}

export async function reconcileGstinsWithPortal(params: {
  firmId: string;
  fy?: string;
  entityId?: string;
  targetGstin?: string;
  maxGstins?: number;
  forceRefresh?: boolean;
}): Promise<ReconcileGstinsResult> {
  const { firmId, entityId, targetGstin, maxGstins = 250, forceRefresh = false } = params;
  const now = new Date();
  const currentFy = getCurrentIndianFy(now);
  const fy = params.fy || currentFy;
  const isCurrentFy = fy === currentFy;
  const activeCycle = resolveActiveGstCycle(now);
  const cleanTargetGstin = targetGstin ? targetGstin.trim().toUpperCase() : "";
  const pool = getPostgresPool();

  const [{ rows: entRows }, { rows: taskRows }, gstProfileRecs, gstMetaRecs] = await Promise.all([
    entityId
      ? pool.query(
          "SELECT id, entity_name, gstin FROM public.client_entities WHERE firm_id = $1 AND id = $2",
          [firmId, entityId]
        )
      : pool.query("SELECT id, entity_name, gstin FROM public.client_entities WHERE firm_id = $1", [firmId]),
    entityId
      ? pool.query(
          "SELECT * FROM public.compliance_tasks WHERE firm_id = $1 AND entity_id = $2 AND category = 'GST'",
          [firmId, entityId]
        )
      : pool.query("SELECT * FROM public.compliance_tasks WHERE firm_id = $1 AND category = 'GST'", [firmId]),
    listWorkspaceRecords<any>(firmId, "GST_CLIENT_PROFILE"),
    listWorkspaceRecords<any>(firmId, "GST_FILING_METADATA"),
  ]);

  const profileMap = new Map<string, any>();
  for (const r of gstProfileRecs) {
    const eid = r.entity_id || r.payload?.entityId;
    if (eid) profileMap.set(eid, r.payload);
  }

  const metaGstinByTask = new Map<string, string>();
  for (const r of gstMetaRecs) {
    if (r.payload?.taskId && r.payload?.gstin) {
      metaGstinByTask.set(r.payload.taskId, String(r.payload.gstin).trim().toUpperCase());
    }
  }

  interface TargetGstinItem {
    entityId: string;
    entityName: string;
    primaryGstin: string | null;
    record: GstinRecordItem;
  }

  const targets: TargetGstinItem[] = [];
  for (const ent of entRows) {
    const prof = profileMap.get(ent.id);
    const recs: GstinRecordItem[] =
      Array.isArray(prof?.gstinRecords) && prof.gstinRecords.length > 0
        ? prof.gstinRecords
        : ent.gstin
        ? [
            {
              gstin: ent.gstin,
              stateCode: String(ent.gstin).substring(0, 2),
              stateName: "",
              tradeName: ent.entity_name,
              registrationType: prof?.gstFilingFrequency === "COMPOSITION" ? "COMPOSITION" : "REGULAR",
              filingFrequency: prof?.gstFilingFrequency === "QRMP" ? "QRMP" : "MONTHLY",
              qrmpStateGroup: "22ND",
              status: "ACTIVE",
              registrationDate: prof?.gstRegistrationDate,
            },
          ]
        : [];

    for (const r of recs) {
      if (r.status && r.status !== "ACTIVE") continue;
      const g = String(r.gstin || "").trim().toUpperCase();
      if (g.length !== 15) continue;
      if (cleanTargetGstin && g !== cleanTargetGstin) continue;
      targets.push({
        entityId: ent.id,
        entityName: ent.entity_name,
        primaryGstin: ent.gstin ? String(ent.gstin).trim().toUpperCase() : null,
        record: { ...r, gstin: g },
      });
    }
  }

  let syncedGstins = 0;
  let updatedTasks = 0;
  let createdBacklogTasks = 0;
  let cleanedTasks = 0;
  let filedInHistory = 0;
  let cacheHits = 0;
  let latestCreditsRemaining: number | null = null;
  const errors: string[] = [];

  const cappedTargets = targets.slice(0, maxGstins);
  const BATCH_SIZE = 5;

  for (let b = 0; b < cappedTargets.length; b += BATCH_SIZE) {
    const batch = cappedTargets.slice(b, b + BATCH_SIZE);
    const batchResults = await Promise.all(
      batch.map(async (tgt) => {
        const cacheKey = `RETURNS:${tgt.record.gstin}:${fy}`;
        if (!forceRefresh) {
          const cached = await getGstApiCache<any>(firmId, cacheKey);
          if (cached?.data) {
            cacheHits++;
            return { tgt, retRes: cached.data };
          }
        }
        const liveRes = await lookupGstReturns(tgt.record.gstin, fy).catch((e: any) => ({
          success: false,
          error: e?.message || "Lookup failed",
        }));
        if (liveRes?.success) {
          await setGstApiCache(
            firmId,
            cacheKey,
            liveRes,
            isCurrentFy ? GST_CACHE_TTL.CURRENT_FY_MS : GST_CACHE_TTL.PAST_FY_MS,
            tgt.entityId
          );
          if (typeof liveRes.creditsRemaining === "number") {
            latestCreditsRemaining = liveRes.creditsRemaining;
            await recordGstApiCredits(firmId, liveRes.creditsRemaining);
          }
        }
        return { tgt, retRes: liveRes };
      })
    );

    for (const { tgt, retRes } of batchResults) {
      if (!retRes?.success) {
        errors.push(`${tgt.record.gstin}: ${retRes?.error || "Lookup failed"}`);
        continue;
      }
      syncedGstins++;

      // Auto-sync QRMP vs Monthly filing preference for Regular taxpayers (cached 24h)
      let prefQuarters: Array<{ quarter: string; preference: string }> | undefined;
      if (tgt.record.registrationType !== "COMPOSITION") {
        const prefKey = `PREF:${tgt.record.gstin}:${fy}`;
        const cachedPref = forceRefresh ? null : (await getGstApiCache<any>(firmId, prefKey))?.data;
        // Ignore stale cache entries from before filing_preference was parsed (quarters: [])
        let prefRes = cachedPref && Array.isArray(cachedPref.quarters) && cachedPref.quarters.length > 0 ? cachedPref : null;
        if (!prefRes) {
          prefRes = await lookupFilingPreference(tgt.record.gstin, fy).catch(() => null);
          if (prefRes?.success && Array.isArray(prefRes.quarters) && prefRes.quarters.length > 0) {
            await setGstApiCache(firmId, prefKey, prefRes, GST_CACHE_TTL.PREFERENCE_MS, tgt.entityId);
          }
          if (typeof prefRes?.creditsRemaining === "number") {
            latestCreditsRemaining = prefRes.creditsRemaining;
            await recordGstApiCredits(firmId, prefRes.creditsRemaining);
          }
        }
        if (prefRes?.success && prefRes.filingFrequency) {
          tgt.record.filingFrequency = prefRes.filingFrequency;
        }
        if (Array.isArray(prefRes?.quarters)) {
          prefQuarters = prefRes.quarters;
        }
      }

      const normalizedList = Array.isArray(retRes.normalizedReturns)
        ? retRes.normalizedReturns
        : normalizeGstReturnRecords(retRes);

      const filedMap = new Map<string, { arn: string; dof: string; periodLabel: string; kind: string }>();
      for (const r of normalizedList) {
        if (!r.isFiled || r.canonicalKind === "OTHER") continue;

        const rKind = r.canonicalKind;
        const periodRaw = r.returnPeriod;
        const periodLabel = r.periodLabel;
        const arn = r.arn;
        const dof = r.filingDate;

        filedMap.set(`${rKind}::${periodLabel.toLowerCase()}`, { arn, dof, periodLabel, kind: rKind });

        // Direction A: Mark matching existing pending task as FILED_AND_COMPLETED
        const matchedTask = taskRows.find((t: any) => {
          if (t.entity_id !== tgt.entityId) return false;
          if (t.status === "FILED_AND_COMPLETED") return false;
          if (!taskMatchesGstin({ gstin: metaGstinByTask.get(t.id), title: t.title }, tgt.record.gstin, tgt.primaryGstin)) {
            return false;
          }
          if (canonicalizeReturnKind(t.title) !== rKind) return false;
          return (
            String(t.period || "").toLowerCase() === periodLabel.toLowerCase() ||
            String(t.period || "").includes(periodRaw)
          );
        });

        if (matchedTask) {
          await pool.query(
            `UPDATE public.compliance_tasks
             SET status = 'FILED_AND_COMPLETED',
                 arn_number = COALESCE(NULLIF($1, ''), arn_number),
                 filing_date = COALESCE(NULLIF($2, '')::date, filing_date, CURRENT_DATE),
                 penalty_risk = 0,
                 accruing_daily_penalty = 0,
                 updated_at = now()
             WHERE id = $3 AND firm_id = $4`,
            [arn, dof, matchedTask.id, firmId]
          );
          matchedTask.status = "FILED_AND_COMPLETED";
          updatedTasks++;
        }
      }

      // Direction B: Backfill missing unfiled periods from max(FY start, regDate) up to activeCycle
      const isComposition = tgt.record.registrationType === "COMPOSITION";
      const expectedPeriods = getExpectedReturnPeriodsForFy(fy, now, tgt.record.registrationDate, isComposition);
      const newHistoryItems: any[] = [];
      const recordedHistKeys = new Set<string>();

      for (const periodLabel of expectedPeriods) {
        const isPastPeriod = periodLabel.toLowerCase() !== activeCycle.periodLabel.toLowerCase();
        const periodFreq =
          tgt.record.registrationType === "COMPOSITION"
            ? tgt.record.filingFrequency
            : resolvePeriodFilingFrequency(periodLabel, tgt.record.filingFrequency === "QRMP" ? "QRMP" : "MONTHLY", prefQuarters);
        const periodRecord = { ...tgt.record, filingFrequency: periodFreq };

        // Self-heal: if this period is QRMP (non-quarter-end) or COMPOSITION (non-quarter-end),
        // clean up any unfiled monthly GSTR-1 / GSTR-3B tasks that were erroneously generated earlier.
        if ((periodFreq === "QRMP" || isComposition) && !isQuarterEndMonth(periodLabel)) {
          const staleTasks = taskRows.filter((t: any) => {
            if (t.entity_id !== tgt.entityId) return false;
            if (t.status === "FILED_AND_COMPLETED") return false;
            if (!taskMatchesGstin({ gstin: metaGstinByTask.get(t.id), title: t.title }, tgt.record.gstin, tgt.primaryGstin)) {
              return false;
            }
            const k = canonicalizeReturnKind(t.title);
            if (k !== "GSTR1" && k !== "GSTR3B") return false;
            return String(t.period || "").toLowerCase() === periodLabel.toLowerCase();
          });
          for (const st of staleTasks) {
            await pool.query("DELETE FROM public.compliance_tasks WHERE id = $1 AND firm_id = $2", [st.id, firmId]);
            await pool.query(
              "DELETE FROM public.firm_workspace_records WHERE firm_id = $1 AND record_type = 'GST_FILING_METADATA' AND payload->>'taskId' = $2",
              [firmId, st.id]
            );
            const idx = taskRows.indexOf(st);
            if (idx >= 0) taskRows.splice(idx, 1);
            cleanedTasks++;
          }
        }

        const expectedKinds = getExpectedReturnKindsForPeriod(periodRecord, periodLabel);
        for (const kind of expectedKinds) {
          // PMT-06 is a monthly payment challan (not a GSTN /returns filing and carries no Sec 47 late fee);
          // do not auto-backfill un-reconcilable overdue PMT-06 tasks.
          if (kind === "PMT06") continue;

          const filedInfo = filedMap.get(`${kind}::${periodLabel.toLowerCase()}`);
          if (filedInfo) {
            const returnType = kind === "GSTR1" ? "GSTR_1" : kind === "GSTR3B" ? "GSTR_3B" : "CMP_08";
            recordedHistKeys.add(`${returnType}::${periodLabel.toLowerCase()}`);
            filedInHistory++;
            newHistoryItems.push({
              gstin: tgt.record.gstin,
              period: periodLabel,
              returnType,
              arn: filedInfo.arn || "FILED",
              filingDate: filedInfo.dof || "",
              taxLiabilityCash: 0,
              itcClaimed: 0,
              delayDays: 0,
              lateFeePaid: 0,
            });
            continue;
          }

          // Not filed on GSTN -> check if task already exists for this (entityId, gstin, kind, period)
          const exists = taskRows.some((t: any) => {
            if (t.entity_id !== tgt.entityId) return false;
            if (!taskMatchesGstin({ gstin: metaGstinByTask.get(t.id), title: t.title }, tgt.record.gstin, tgt.primaryGstin)) {
              return false;
            }
            if (canonicalizeReturnKind(t.title) !== kind) return false;
            return String(t.period || "").toLowerCase() === periodLabel.toLowerCase();
          });

          const dueDate = getStatutoryGstDueDate(periodLabel, kind, periodRecord);
          const fee = computeSec47LateFee(dueDate, now);

          const returnType = kind === "GSTR1" ? "GSTR_1" : kind === "GSTR3B" ? "GSTR_3B" : "CMP_08";
          recordedHistKeys.add(`${returnType}::${periodLabel.toLowerCase()}`);
          newHistoryItems.push({
            gstin: tgt.record.gstin,
            period: periodLabel,
            returnType,
            arn: "",
            filingDate: "",
            taxLiabilityCash: 0,
            itcClaimed: 0,
            delayDays: fee.daysLate,
            lateFeePaid: 0,
          });

          if (!exists) {
            const title = buildGstTaskTitle(kind, periodRecord, isPastPeriod && fee.daysLate > 0);
            const priority = computeGstTaskPriority(dueDate, now);
            const missingDocs =
              kind === "GSTR1"
                ? ["B2B Sales Invoices & E-way Bill Summary"]
                : kind === "CMP08"
                ? ["Quarterly Turnover Summary & Exempt Sales Split"]
                : [`Bank Statement (${periodLabel})`, "Purchase Register & GSTR-2B ITC Match"];

            const ins = await pool.query(
              `INSERT INTO public.compliance_tasks (
                firm_id, entity_id, category, title, period, due_date, status, priority, penalty_risk, accruing_daily_penalty, missing_docs_list, chase_count
              ) VALUES ($1, $2, 'GST'::compliance_category, $3, $4, $5, 'DOCUMENTS_AWAITED'::workflow_status, $6::task_priority, $7, $8, $9::jsonb, 0)
              RETURNING *`,
              [firmId, tgt.entityId, title, periodLabel, dueDate, priority, fee.lateFee, fee.dailyRate, JSON.stringify(missingDocs)]
            );
            const insertedRow = ins.rows[0];
            if (insertedRow) {
              await upsertWorkspaceRecord({
                firmId,
                entityId: tgt.entityId,
                recordType: "GST_FILING_METADATA",
                matchKey: "taskId",
                matchValue: insertedRow.id,
                payload: {
                  taskId: insertedRow.id,
                  gstin: tgt.record.gstin,
                },
              });
              taskRows.push(insertedRow);
              metaGstinByTask.set(insertedRow.id, tgt.record.gstin);
              createdBacklogTasks++;
            }
          }
        }
      }

      // Include any filed returns from GSTN that weren't in expectedKinds (e.g. QRMP IFF or mid-year switch)
      for (const filedInfo of filedMap.values()) {
        const returnType =
          filedInfo.kind === "GSTR1" ? "GSTR_1" :
          filedInfo.kind === "GSTR3B" ? "GSTR_3B" :
          filedInfo.kind === "CMP08" ? "CMP_08" : "GSTR_9";
        const key = `${returnType}::${filedInfo.periodLabel.toLowerCase()}`;
        if (!recordedHistKeys.has(key)) {
          recordedHistKeys.add(key);
          newHistoryItems.push({
            gstin: tgt.record.gstin,
            period: filedInfo.periodLabel,
            returnType,
            arn: filedInfo.arn || "FILED",
            filingDate: filedInfo.dof || "",
            taxLiabilityCash: 0,
            itcClaimed: 0,
            delayDays: 0,
            lateFeePaid: 0,
          });
        }
      }

      // Merge per-GSTIN history into GST_CLIENT_PROFILE while preserving other FYs for the same GSTIN
      const fyPeriodSet = new Set(getPeriodsForFy(fy).map((p) => p.toLowerCase()));
      const existingProf = profileMap.get(tgt.entityId) || {};
      const prevHist: any[] = Array.isArray(existingProf.gstHistory) ? existingProf.gstHistory : [];
      const preservedHist = prevHist.filter((h) => {
        const hg = (h.gstin || "").trim().toUpperCase();
        if (hg && hg !== tgt.record.gstin) return true;
        // Same GSTIN (or legacy untagged record): keep only periods outside the synced FY
        const hp = String(h.period || "").trim().toLowerCase();
        return hp && !fyPeriodSet.has(hp);
      });
      const mergedHist = [...preservedHist, ...newHistoryItems];
      const updatedRecs = Array.isArray(existingProf.gstinRecords)
        ? existingProf.gstinRecords.map((r: any) =>
            String(r.gstin || "").trim().toUpperCase() === tgt.record.gstin
              ? { ...r, filingFrequency: tgt.record.filingFrequency }
              : r
          )
        : existingProf.gstinRecords;
      const syncedEntityFreq =
        tgt.record.registrationType === "COMPOSITION"
          ? "COMPOSITION"
          : tgt.record.gstin === tgt.primaryGstin || !tgt.primaryGstin
          ? tgt.record.filingFrequency
          : existingProf.gstFilingFrequency;
      await upsertWorkspaceRecord({
        firmId,
        entityId: tgt.entityId,
        recordType: "GST_CLIENT_PROFILE",
        matchKey: "entityId",
        matchValue: tgt.entityId,
        payload: {
          ...existingProf,
          entityId: tgt.entityId,
          ...(syncedEntityFreq ? { gstFilingFrequency: syncedEntityFreq } : {}),
          ...(updatedRecs ? { gstinRecords: updatedRecs } : {}),
          gstHistory: mergedHist,
        },
      });
      profileMap.set(tgt.entityId, {
        ...existingProf,
        entityId: tgt.entityId,
        ...(syncedEntityFreq ? { gstFilingFrequency: syncedEntityFreq } : {}),
        ...(updatedRecs ? { gstinRecords: updatedRecs } : {}),
        gstHistory: mergedHist,
      });
    }
  }

  return {
    syncedGstins,
    updatedTasks,
    createdBacklogTasks,
    cleanedTasks,
    filedInHistory,
    creditsRemaining: latestCreditsRemaining,
    cacheHits,
    errors,
  };
}
