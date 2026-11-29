import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { getPostgresPool } from "@/lib/server/postgres";

/**
 * Receives real-time vendor compliance & status change webhooks from gstinapi.in
 * (e.g. supplier GSTIN suspended/cancelled under Rule 21 or filing default)
 */
export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const webhookSecret = process.env.GSTIN_WEBHOOK_SECRET;

    if (!webhookSecret) {
      return NextResponse.json(
        { success: false, error: "GSTIN_WEBHOOK_SECRET is not configured." },
        { status: 503 }
      );
    }
    const signature =
      req.headers.get("x-gstinapi-signature") ||
      req.headers.get("x-webhook-signature") ||
      "";
    const expected = crypto.createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
    const sigClean = signature.replace(/^sha256=/i, "").trim();
    if (!sigClean || sigClean !== expected) {
      return NextResponse.json({ success: false, error: "Invalid webhook signature." }, { status: 401 });
    }

    const payload = JSON.parse(rawBody || "{}");
    const gstin = String(payload.gstin || payload.data?.gstin || "").trim().toUpperCase();
    const eventType = String(payload.event || payload.type || "VENDOR_STATUS_CHANGE");

    // Resolve matching firms by client GSTIN (direct or secondary gstinRecords)
    if (gstin) {
      const pool = getPostgresPool();
      const { rows: matchedFirms } = await pool.query(
        `SELECT DISTINCT firm_id FROM public.client_entities WHERE UPPER(COALESCE(gstin, '')) = $1
         UNION
         SELECT DISTINCT firm_id FROM public.firm_workspace_records
         WHERE record_type = 'GST_CLIENT_PROFILE' AND payload::text ILIKE $2`,
        [gstin, `%${gstin}%`]
      );
      for (const row of matchedFirms) {
        const firmId = row.firm_id;
        if (!firmId) continue;
        await pool.query(
          `INSERT INTO public.firm_workspace_records (firm_id, record_type, payload)
           VALUES ($1, 'GST_VENDOR_ALERT', $2::jsonb)`,
          [
            firmId,
            JSON.stringify({
              gstin,
              eventType,
              payload,
              receivedAt: new Date().toISOString(),
            }),
          ]
        );
      }
    }

    return NextResponse.json({ success: true, received: true });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Webhook error" }, { status: 400 });
  }
}
