# NatureXpress Windows Tally Connector

Zero-dependency Windows relay agent that connects to **TallyPrime** (`http://127.0.0.1:9000`), exports Trial Balance ledgers with PAN/GSTIN, deduplicates unchanged books via SHA-256, and syncs directly into NatureXpress Cloud.

## 1. Enable Tally XML Server (One-Time in TallyPrime)
1. Open **TallyPrime** → Press **F1 (Help)** → **Settings** → **Connectivity** → **Client/Server Configuration**.
2. Set **TallyPrime acts as**: `Both` (or `Server`), **Port**: `9000`.
3. Restart TallyPrime if prompted.

## 2. Configure the Connector
1. Copy `config.example.json` to `config.json`.
2. Set `cloudApiUrl` (e.g. `https://ca.naturexpress.in/api/tally/ingest` or `http://localhost:3000/api/tally/ingest` for local testing).
3. Set `agentSecret` to match `TALLY_BRIDGE_WEBHOOK_SECRET` in your `.env.local` / Vercel environment variables.

## 3. Run
- **Test Tally connection:** `node tally-connector.mjs --test-tally`
- **One-time sync:** Double-click `run-once.bat` (or `node tally-connector.mjs --once`)
- **Continuous watch (every 30 mins):** `node tally-connector.mjs --watch`
- **Nightly 10:00 PM Windows Task:** Right-click `install-nightly-task.bat` → **Run as administrator**
