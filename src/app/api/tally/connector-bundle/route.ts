import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import zlib from "zlib";
import crypto from "crypto";
import { authenticateServerRequest } from "@/lib/auth/serverAuth";
import { resolveFirmUuid } from "@/lib/server/pgHelpers";

function deriveFirmTallyToken(firmId: string, masterSecret: string): string {
  return `nxt_${crypto.createHmac("sha256", masterSecret).update(firmId).digest("hex")}`;
}

function crc32(buf: Buffer): number {
  return zlib.crc32(buf) >>> 0;
}

/**
 * Minimal zero-dependency standard PKZIP builder (Store/Deflate compatible with Windows Explorer).
 */
function buildZipBuffer(files: Array<{ name: string; content: Buffer }>): Buffer {
  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, "utf8");
    const crc = crc32(file.content);
    const compressed = zlib.deflateRawSync(file.content);

    // Local file header (30 bytes + name)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0, 6); // flags
    localHeader.writeUInt16LE(8, 8); // compression: deflate
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0x5421, 12); // mod date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(file.content.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    localChunks.push(localHeader, nameBuf, compressed);

    // Central directory header (46 bytes + name)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0, 8); // flags
    centralHeader.writeUInt16LE(8, 10); // deflate
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0x5421, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(file.content.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralChunks.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localChunks, centralDir, eocd]);
}

function getCurrentIndianFyRange(refDate = new Date()) {
  const m = refDate.getMonth();
  const y = refDate.getFullYear();
  const startYear = m >= 3 ? y : y - 1;
  return {
    financialYear: `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`,
    assessmentYear: `${startYear + 1}-${String((startYear + 2) % 100).padStart(2, "0")}`,
    fyFromDate: `${startYear}0401`,
    fyToDate: `${startYear + 1}0331`,
  };
}

export async function GET(request: NextRequest) {
  const auth = await authenticateServerRequest(request);
  if (!auth.isAuthenticated || auth.role === "CLIENT") {
    return NextResponse.json({ success: false, error: "Firm authorization required" }, { status: 401 });
  }

  const firmId = await resolveFirmUuid(auth);
  const origin = request.nextUrl.origin;
  const fy = getCurrentIndianFyRange();
  const ps1Path = path.join(process.cwd(), "windows-tally-connector", "tally-sync.ps1");
  const ps1Content = fs.existsSync(ps1Path)
    ? fs.readFileSync(ps1Path, "utf8")
    : 'Write-Host "Missing tally-sync.ps1"';

  const masterSecret = process.env.TALLY_BRIDGE_WEBHOOK_SECRET || "";
  const firmScopedSecret = masterSecret
    ? deriveFirmTallyToken(firmId, masterSecret)
    : "SET_TALLY_BRIDGE_WEBHOOK_SECRET";

  const configJson = JSON.stringify(
    {
      tallyHost: "http://127.0.0.1:9000",
      cloudApiUrl: `${origin}/api/tally/ingest`,
      agentSecret: firmScopedSecret,
      firmId,
      assessmentYear: fy.assessmentYear,
      financialYear: fy.financialYear,
      fyFromDate: fy.fyFromDate,
      fyToDate: fy.fyToDate,
    },
    null,
    2
  );

  const runBat = `@echo off\r\ncd /d "%~dp0"\r\necho [NatureXpress] Syncing TallyPrime Trial Balances to ${origin}...\r\npowershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tally-sync.ps1"\r\npause\r\n`;
  const scheduleBat = `@echo off\r\ncd /d "%~dp0"\r\nschtasks /Create /TN "NatureXpressTallySync" /TR "powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \\"%~dp0tally-sync.ps1\\"" /SC DAILY /ST 22:00 /F\r\nif %ERRORLEVEL% EQU 0 (\r\n  echo [OK] Nightly 10:00 PM Tally sync scheduled.\r\n) else (\r\n  echo [TIP] Right-click and Run as Administrator to schedule.\r\n)\r\npause\r\n`;
  const readmeTxt = `NatureXpress Tally Connector (Zero-Install Windows Edition)\r\n\r\n1. Open TallyPrime -> F1 (Help) -> Settings -> Connectivity -> Client/Server Configuration -> Set Port = 9000.\r\n2. Double-click NatureXpress-Tally-Sync.bat to sync all open Tally companies.\r\n3. Optional: Right-click Schedule-Nightly-10PM.bat -> Run as administrator for automatic nightly sync.\r\n`;

  const zipBuf = buildZipBuffer([
    { name: "NatureXpress-Tally-Sync.bat", content: Buffer.from(runBat, "utf8") },
    { name: "Schedule-Nightly-10PM.bat", content: Buffer.from(scheduleBat, "utf8") },
    { name: "tally-sync.ps1", content: Buffer.from(ps1Content, "utf8") },
    { name: "config.json", content: Buffer.from(configJson, "utf8") },
    { name: "README.txt", content: Buffer.from(readmeTxt, "utf8") },
  ]);

  return new NextResponse(new Uint8Array(zipBuf), {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": 'attachment; filename="NatureXpress-Tally-Connector.zip"',
      "Cache-Control": "no-store",
    },
  });
}
