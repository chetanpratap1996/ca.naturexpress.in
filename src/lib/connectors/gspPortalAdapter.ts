// ============================================================================
// LICENSED GSP / ITD ERI / TRACES / TALLY LIVE CONNECTOR ADAPTER
// Provides a uniform, credential-gated interface for bulk 1,000-client
// night syncs without fabricating mock portal data.
// ============================================================================

export type PortalChannel = "GSTN_GSP" | "ITD_ERI" | "TRACES" | "TALLY_AGENT";

export interface ConnectorStatus {
  channel: PortalChannel;
  configured: boolean;
  missingEnvVars: string[];
}

export interface PortalSyncResponse<T = any> {
  success: boolean;
  channel: PortalChannel;
  configured: boolean;
  data?: T;
  error?: string;
}

export function getPortalConnectorStatuses(): ConnectorStatus[] {
  const checks: Array<{ channel: PortalChannel; vars: string[] }> = [
    { channel: "GSTN_GSP", vars: ["GSP_CLIENT_ID", "GSP_CLIENT_SECRET", "GSP_BASE_URL"] },
    { channel: "ITD_ERI", vars: ["ITD_ERI_USER_ID", "ITD_ERI_CERT_PATH"] },
    { channel: "TRACES", vars: ["TRACES_USER_ID", "TRACES_TAN_PASS"] },
    { channel: "TALLY_AGENT", vars: ["TALLY_BRIDGE_WEBHOOK_SECRET"] },
  ];

  return checks.map((c) => {
    const missing = c.vars.filter((v) => !process.env[v]);
    return {
      channel: c.channel,
      configured: missing.length === 0,
      missingEnvVars: missing,
    };
  });
}

export async function fetchFromGspPortal<T = any>(
  channel: PortalChannel,
  endpointPath: string,
  payload: Record<string, any>
): Promise<PortalSyncResponse<T>> {
  const status = getPortalConnectorStatuses().find((s) => s.channel === channel);
  if (!status || !status.configured) {
    return {
      success: false,
      channel,
      configured: false,
      error: `Missing credentials for ${channel}: ${status?.missingEnvVars.join(", ")}`,
    };
  }

  const baseUrl =
    channel === "GSTN_GSP"
      ? process.env.GSP_BASE_URL
      : channel === "ITD_ERI"
      ? process.env.ITD_ERI_BASE_URL || "https://eportal.incometax.gov.in/iec/eri"
      : process.env.TRACES_BASE_URL || "https://contents.tdscpc.gov.in";

  const res = await fetch(`${baseUrl}${endpointPath}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(process.env.GSP_CLIENT_ID ? { "x-client-id": process.env.GSP_CLIENT_ID } : {}),
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    return {
      success: false,
      channel,
      configured: true,
      error: `${channel} returned HTTP ${res.status}`,
    };
  }

  const data = (await res.json()) as T;
  return { success: true, channel, configured: true, data };
}
