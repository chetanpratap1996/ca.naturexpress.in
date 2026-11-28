# NatureXpress Zero-Install Windows TallyPrime Sync Agent
# Runs natively on Windows 10/11 PowerShell (no Node.js or extra software required).

$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ConfigPath = Join-Path $ScriptDir "config.json"
$CachePath  = Join-Path $ScriptDir ".tally-sync-cache.json"
$LogPath    = Join-Path $ScriptDir "tally-connector.log"

function Write-Log {
    param([string]$Level, [string]$Message)
    $line = "[{0}] [{1}] {2}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $Level, $Message
    Write-Host $line
    try { Add-Content -Path $LogPath -Value $line -Encoding UTF8 } catch {}
}

function Decode-XmlText {
    param([string]$Text)
    if (-not $Text) { return "" }
    return $Text.Replace("&amp;", "&").Replace("&lt;", "<").Replace("&gt;", ">").Replace("&quot;", '"').Replace("&apos;", "'").Trim()
}

function Escape-XmlText {
    param([string]$Text)
    if (-not $Text) { return "" }
    return $Text.Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;").Replace('"', "&quot;").Replace("'", "&apos;")
}

function Invoke-TallyXml {
    param([string]$TallyHost, [string]$XmlBody)
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($XmlBody)
    $resp = Invoke-WebRequest -Uri $TallyHost -Method Post -Body $bytes -ContentType "application/xml; charset=utf-8" -UseBasicParsing -TimeoutSec 30
    return $resp.Content
}

if (-not (Test-Path $ConfigPath)) {
    Write-Log "FATAL" "Missing config.json in $ScriptDir"
    exit 1
}

$cfg = Get-Content $ConfigPath -Raw -Encoding UTF8 | ConvertFrom-Json
$cache = @{}
if (Test-Path $CachePath) {
    try {
        $rawCache = Get-Content $CachePath -Raw -Encoding UTF8 | ConvertFrom-Json
        foreach ($prop in $rawCache.PSObject.Properties) {
            $cache[$prop.Name] = $prop.Value
        }
    } catch {}
}

Write-Log "INFO" "Connecting to TallyPrime at $($cfg.tallyHost)..."

$companyListXml = @"
<?xml version="1.0" encoding="UTF-8"?>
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
        <SVEXPORTFORMAT>`$`$SysName:XML</SVEXPORTFORMAT>
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="NX_CompanyList" ISMODIFY="No">
            <TYPE>Company</TYPE>
            <NATIVEMETHOD>Name</NATIVEMETHOD>
            <NATIVEMETHOD>IncomeTaxNumber</NATIVEMETHOD>
            <NATIVEMETHOD>GSTRegNumber</NATIVEMETHOD>
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>
"@

try {
    $compResp = Invoke-TallyXml -TallyHost $cfg.tallyHost -XmlBody $companyListXml
} catch {
    Write-Log "ERROR" "Cannot reach TallyPrime at $($cfg.tallyHost). Ensure TallyPrime is open and Port 9000 is enabled (F1 -> Settings -> Connectivity)."
    exit 1
}

$companyMatches = [regex]::Matches($compResp, '<COMPANY\b[^>]*NAME=(["''])(.*?)\1[\s\S]*?</COMPANY>', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
if ($companyMatches.Count -eq 0) {
    Write-Log "WARN" "No loaded companies found in TallyPrime. Open a company in Tally and run again."
    exit 0
}

Write-Log "INFO" "Found $($companyMatches.Count) open company/companies in TallyPrime."
$hostName = $env:COMPUTERNAME
$sha256 = [System.Security.Cryptography.SHA256]::Create()

foreach ($m in $companyMatches) {
    $block = $m.Value
    $coName = Decode-XmlText $m.Groups[2].Value
    $panMatch = [regex]::Match($block, '<INCOMETAXNUMBER>([\s\S]*?)</INCOMETAXNUMBER>', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
    $gstMatch = [regex]::Match($block, '<GSTREGNUMBER>([\s\S]*?)</GSTREGNUMBER>', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
    $pan = if ($panMatch.Success) { (Decode-XmlText $panMatch.Groups[1].Value).ToUpper() } else { "" }
    $gstin = if ($gstMatch.Success) { (Decode-XmlText $gstMatch.Groups[1].Value).ToUpper() } else { "" }

    try {
        $escapedCo = Escape-XmlText $coName
        $ledgerXmlReq = @"
<?xml version="1.0" encoding="UTF-8"?>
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
        <SVEXPORTFORMAT>`$`$SysName:XML</SVEXPORTFORMAT>
        <SVCURRENTCOMPANY>$escapedCo</SVCURRENTCOMPANY>
        <SVFROMDATE>$($cfg.fyFromDate)</SVFROMDATE>
        <SVTODATE>$($cfg.fyToDate)</SVTODATE>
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
</ENVELOPE>
"@
        $tbXml = Invoke-TallyXml -TallyHost $cfg.tallyHost -XmlBody $ledgerXmlReq
        $hashBytes = $sha256.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($tbXml))
        $hash = ([System.BitConverter]::ToString($hashBytes)).Replace("-", "").ToLower()
        $cacheKey = "$coName::$($cfg.assessmentYear)"

        if ($cache.ContainsKey($cacheKey) -and $cache[$cacheKey] -eq $hash) {
            Write-Log "INFO" "[SKIP] $coName - Unchanged since last sync."
            continue
        }

        $payloadObj = @{
            firmId = $cfg.firmId
            companyName = $coName
            pan = $pan
            gstin = $gstin
            assessmentYear = $cfg.assessmentYear
            financialYear = $cfg.financialYear
            xmlContent = $tbXml
            sourceHost = $hostName
        }
        $jsonBody = $payloadObj | ConvertTo-Json -Depth 4 -Compress
        $jsonBytes = [System.Text.Encoding]::UTF8.GetBytes($jsonBody)

        $headers = @{ "x-tally-agent-secret" = $cfg.agentSecret }
        $uploaded = $false
        $lastErr = ""
        for ($attempt = 1; $attempt -le 3; $attempt++) {
            try {
                $apiResp = Invoke-RestMethod -Uri $cfg.cloudApiUrl -Method Post -Headers $headers -Body $jsonBytes -ContentType "application/json; charset=utf-8" -TimeoutSec 45
                if ($apiResp.success) {
                    $cache[$cacheKey] = $hash
                    $cache | ConvertTo-Json | Set-Content -Path $CachePath -Encoding UTF8
                    Write-Log "OK" "[SYNCED] $coName -> $($apiResp.clientName) ($($apiResp.ledgersCount) ledgers, Balanced: $($apiResp.isBalanced))"
                    $uploaded = $true
                    break
                } else {
                    $lastErr = $apiResp.error
                }
            } catch {
                $lastErr = $_.Exception.Message
                Start-Sleep -Seconds ($attempt * 2)
            }
        }
        if (-not $uploaded) {
            Write-Log "ERROR" "[FAIL] $coName : $lastErr"
        }
    } catch {
        Write-Log "ERROR" "[FAIL] $coName : $($_.Exception.Message)"
    }
}

Write-Log "INFO" "Sync run finished."
