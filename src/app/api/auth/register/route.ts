import { NextRequest, NextResponse } from "next/server";
import { getPostgresPool } from "@/lib/server/postgres";
import { hashSecret } from "@/lib/auth/enterpriseAuth";
import { signSessionTokenAsync } from "@/lib/auth/serverAuth";
import { AuthUser } from "@/lib/auth/session";

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export async function POST(req: NextRequest) {
  const pool = getPostgresPool();
  if (!pool) {
    return NextResponse.json(
      { success: false, error: "Database connection is not configured." },
      { status: 503 }
    );
  }

  try {
    const body = await req.json();
    const firmName = typeof body.firmName === "string" ? body.firmName.trim() : "";
    const frn = typeof body.frn === "string" ? body.frn.trim().toUpperCase() : "";
    const constitution =
      typeof body.constitution === "string" && body.constitution.trim()
        ? body.constitution.trim().toUpperCase()
        : "PARTNERSHIP";
    const pan = typeof body.pan === "string" ? body.pan.trim().toUpperCase() : "";
    const gstin = typeof body.gstin === "string" ? body.gstin.trim().toUpperCase() : "";
    const headOfficeAddress =
      typeof body.headOfficeAddress === "string" && body.headOfficeAddress.trim()
        ? body.headOfficeAddress.trim()
        : "Head Office";
    const partnerName = typeof body.partnerName === "string" ? body.partnerName.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const phoneDigits = typeof body.phone === "string" ? body.phone.replace(/\D/g, "").slice(-10) : "";
    const password = typeof body.password === "string" ? body.password.trim() : "";
    const membershipNo = typeof body.membershipNo === "string" ? body.membershipNo.trim().toUpperCase() : "";
    const bankName = typeof body.bankName === "string" && body.bankName.trim() ? body.bankName.trim() : "Pending Setup";
    const bankAccountNumber =
      typeof body.bankAccountNumber === "string" && body.bankAccountNumber.trim()
        ? body.bankAccountNumber.trim()
        : "PENDING";
    const bankIfsc = typeof body.bankIfsc === "string" && body.bankIfsc.trim() ? body.bankIfsc.trim().toUpperCase() : "PENDING";
    const firmUpiVpa =
      typeof body.firmUpiVpa === "string" && body.firmUpiVpa.trim()
        ? body.firmUpiVpa.trim()
        : "pending@upi";

    if (!firmName || !frn || !pan || !partnerName || !email || phoneDigits.length !== 10 || password.length < 8) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Please complete Firm Name, ICAI FRN, Firm PAN, Partner Name, Email, 10-digit Mobile, and Password (min 8 chars).",
        },
        { status: 400 }
      );
    }

    if (!PAN_REGEX.test(pan)) {
      return NextResponse.json(
        { success: false, error: "Invalid Firm PAN format (expected 10 characters, e.g. AABFP1234C)." },
        { status: 400 }
      );
    }

    if (gstin && !GSTIN_REGEX.test(gstin)) {
      return NextResponse.json(
        { success: false, error: "Invalid Firm GSTIN format (expected 15-character GSTIN)." },
        { status: 400 }
      );
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const existingFirm = await client.query(
        "SELECT id FROM public.firms WHERE UPPER(frn) = $1 LIMIT 1",
        [frn]
      );
      if (existingFirm.rows.length > 0) {
        await client.query("ROLLBACK");
        return NextResponse.json(
          { success: false, error: `A practice with ICAI FRN ${frn} is already registered. Please sign in instead.` },
          { status: 409 }
        );
      }

      const formattedPhone = `+91 ${phoneDigits}`;
      const existingUser = await client.query(
        "SELECT id FROM public.users WHERE LOWER(email) = $1 OR RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 10) = $2 LIMIT 1",
        [email, phoneDigits]
      );
      if (existingUser.rows.length > 0) {
        await client.query("ROLLBACK");
        return NextResponse.json(
          { success: false, error: "An account with this email or mobile number already exists." },
          { status: 409 }
        );
      }

      const firmInsert = await client.query(
        `INSERT INTO public.firms (
          firm_name, frn, constitution, pan, gstin, head_office_address,
          bank_name, bank_account_number, bank_ifsc, firm_upi_vpa
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        RETURNING id`,
        [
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
      const firmId: string = firmInsert.rows[0].id;

      const { hash, salt } = hashSecret(password);
      const userInsert = await client.query(
        `INSERT INTO public.users (
          firm_id, email, phone, full_name, role, membership_number, password_hash, password_salt, is_active
        ) VALUES ($1, $2, $3, $4, 'PARTNER'::user_role, $5, $6, $7, TRUE)
        RETURNING id`,
        [firmId, email, formattedPhone, partnerName, membershipNo || frn, hash, salt]
      );
      const userId: string = userInsert.rows[0].id;

      await client.query("COMMIT");

      const signedToken = await signSessionTokenAsync({
        id: userId,
        name: partnerName,
        email,
        phone: formattedPhone,
        role: "PARTNER",
        designation: "Managing Partner (FCA)",
        firmId,
        firmName,
        firmFrn: frn,
      });

      const safeUser: AuthUser = {
        id: userId,
        name: partnerName,
        email,
        phone: formattedPhone,
        role: "PARTNER",
        designation: "Managing Partner (FCA)",
        firmId,
        firmName,
        firmFrn: frn,
        token: "httpOnly-session",
        expiresAt: new Date(Date.now() + 86400 * 1000).toISOString(),
      };

      const response = NextResponse.json({ success: true, user: safeUser }, { status: 201 });
      response.cookies.set("bt_session_token", signedToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 86400,
      });
      return response;
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    console.error("[Register API] Error:", err);
    return NextResponse.json(
      { success: false, error: "Could not complete practice registration. Please verify your details and try again." },
      { status: 500 }
    );
  }
}
