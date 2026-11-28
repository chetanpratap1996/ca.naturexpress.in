import { NextRequest, NextResponse } from "next/server";
import { authenticateServerRequest } from "@/lib/auth/serverAuth";
import { getPostgresPool } from "@/lib/server/postgres";
import { resolveFirmUuid } from "@/lib/server/pgHelpers";

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export async function GET(request: NextRequest) {
  try {
    const auth = await authenticateServerRequest(request);
    if (!auth.isAuthenticated || !auth.role || auth.role === "CLIENT") {
      return NextResponse.json({ success: false, error: "Staff authentication required." }, { status: 401 });
    }

    const firmId = await resolveFirmUuid(auth);
    const pool = getPostgresPool();
    if (!pool || !firmId) {
      return NextResponse.json({ success: false, error: "Firm record unavailable." }, { status: 404 });
    }

    const { rows } = await pool.query(
      `SELECT id, firm_name, frn, constitution, pan, gstin, peer_review_status,
              head_office_address, bank_name, bank_account_number, bank_ifsc, firm_upi_vpa
       FROM public.firms WHERE id = $1 LIMIT 1`,
      [firmId]
    );

    if (rows.length === 0) {
      return NextResponse.json({ success: false, error: "Firm not found." }, { status: 404 });
    }

    const r = rows[0];
    return NextResponse.json({
      success: true,
      firm: {
        id: r.id,
        firmName: r.firm_name,
        frn: r.frn,
        constitution: r.constitution,
        pan: r.pan,
        gstin: r.gstin || "",
        peerReviewStatus: r.peer_review_status || "",
        headOfficeAddress: r.head_office_address || "",
        bankName: r.bank_name || "",
        bankAccountNumber: r.bank_account_number || "",
        bankIfsc: r.bank_ifsc || "",
        firmUpiVpa: r.firm_upi_vpa || "",
      },
    });
  } catch (err) {
    console.error("[Practice Settings GET] Error:", err);
    return NextResponse.json({ success: false, error: "Failed to load firm settings." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await authenticateServerRequest(request);
    if (!auth.isAuthenticated || auth.role !== "PARTNER") {
      return NextResponse.json(
        { success: false, error: "Only Managing Partners can update firm settings." },
        { status: 403 }
      );
    }

    const firmId = await resolveFirmUuid(auth);
    const pool = getPostgresPool();
    if (!pool || !firmId) {
      return NextResponse.json({ success: false, error: "Firm record unavailable." }, { status: 404 });
    }

    const body = await request.json();
    const firmName = typeof body.firmName === "string" ? body.firmName.trim() : "";
    const frn = typeof body.frn === "string" ? body.frn.trim().toUpperCase() : "";
    const constitution =
      typeof body.constitution === "string" && body.constitution.trim()
        ? body.constitution.trim().toUpperCase()
        : "PARTNERSHIP";
    const pan = typeof body.pan === "string" ? body.pan.trim().toUpperCase() : "";
    const gstin = typeof body.gstin === "string" ? body.gstin.trim().toUpperCase() : "";
    const headOfficeAddress =
      typeof body.headOfficeAddress === "string" ? body.headOfficeAddress.trim() : "";
    const bankName = typeof body.bankName === "string" ? body.bankName.trim() : "";
    const bankAccountNumber =
      typeof body.bankAccountNumber === "string" ? body.bankAccountNumber.trim() : "";
    const bankIfsc = typeof body.bankIfsc === "string" ? body.bankIfsc.trim().toUpperCase() : "";
    const firmUpiVpa = typeof body.firmUpiVpa === "string" ? body.firmUpiVpa.trim() : "";

    if (!firmName || !frn || !pan || !headOfficeAddress || !bankName || !bankAccountNumber || !bankIfsc || !firmUpiVpa) {
      return NextResponse.json(
        { success: false, error: "All firm profile, bank, and UPI VPA fields are required." },
        { status: 400 }
      );
    }

    if (!PAN_REGEX.test(pan)) {
      return NextResponse.json({ success: false, error: "Invalid Firm PAN format." }, { status: 400 });
    }

    if (gstin && !GSTIN_REGEX.test(gstin)) {
      return NextResponse.json({ success: false, error: "Invalid Firm GSTIN format." }, { status: 400 });
    }

    const { rows } = await pool.query(
      `UPDATE public.firms
       SET firm_name = $2,
           frn = $3,
           constitution = $4,
           pan = $5,
           gstin = $6,
           head_office_address = $7,
           bank_name = $8,
           bank_account_number = $9,
           bank_ifsc = $10,
           firm_upi_vpa = $11,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING id, firm_name, frn, constitution, pan, gstin, head_office_address,
                 bank_name, bank_account_number, bank_ifsc, firm_upi_vpa`,
      [
        firmId,
        firmName,
        frn,
        constitution,
        pan,
        gstin || null,
        headOfficeAddress,
        bankName,
        bankAccountNumber,
        bankIfsc,
        firmUpiVpa,
      ]
    );

    if (rows.length === 0) {
      return NextResponse.json({ success: false, error: "Firm not found." }, { status: 404 });
    }

    const r = rows[0];
    return NextResponse.json({
      success: true,
      firm: {
        id: r.id,
        firmName: r.firm_name,
        frn: r.frn,
        constitution: r.constitution,
        pan: r.pan,
        gstin: r.gstin || "",
        headOfficeAddress: r.head_office_address,
        bankName: r.bank_name,
        bankAccountNumber: r.bank_account_number,
        bankIfsc: r.bank_ifsc,
        firmUpiVpa: r.firm_upi_vpa,
      },
    });
  } catch (err) {
    console.error("[Practice Settings PATCH] Error:", err);
    return NextResponse.json({ success: false, error: "Failed to save firm settings." }, { status: 500 });
  }
}
