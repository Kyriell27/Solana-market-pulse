/**
 * Pulse configuration.
 *
 * Mode selection:
 *  - If COINGECKO_API_KEY is set, Pulse runs in LIVE mode against the real
 *    CoinGecko API and a real Solana RPC endpoint.
 *  - If COINGECKO_API_KEY is unset (or PULSE_DEMO=1), Pulse runs in DEMO mode
 *    using bundled recorded fixture responses. Every figure in demo mode is
 *    labeled "demo data" in the UI and CLI output. Demo data is never
 *    presented as live market data.
 */

export type CoinGeckoPlan = "pro" | "demo";

export interface PulseConfig {
  demoMode: boolean;
  coingeckoApiKey: string | null;
  coingeckoPlan: CoinGeckoPlan;
  coingeckoBaseUrl: string;
  solanaRpcUrl: string;
  port: number;
  snapshotIntervalMinutes: number;
  riskSampleSize: number;
  /** Pages of new_pools to sample for launch flow (20 pools per page). */
  newPoolPages: number;
}

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function loadConfig(): PulseConfig {
  const apiKey = (process.env.COINGECKO_API_KEY ?? "").trim() || null;
  const forceDemo = process.env.PULSE_DEMO === "1";
  const demoMode = forceDemo || apiKey === null;

  const planRaw = (process.env.COINGECKO_PLAN ?? "pro").toLowerCase();
  const coingeckoPlan: CoinGeckoPlan = planRaw === "demo" ? "demo" : "pro";

  const coingeckoBaseUrl =
    process.env.COINGECKO_BASE_URL ??
    (coingeckoPlan === "pro"
      ? "https://pro-api.coingecko.com/api/v3"
      : "https://api.coingecko.com/api/v3");

  return {
    demoMode,
    coingeckoApiKey: apiKey,
    coingeckoPlan,
    coingeckoBaseUrl,
    solanaRpcUrl:
      process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com",
    port: envInt("PORT", 4174),
    snapshotIntervalMinutes: envInt("SNAPSHOT_INTERVAL_MINUTES", 15),
    riskSampleSize: envInt("RISK_SAMPLE_SIZE", 30),
    newPoolPages: envInt("NEW_POOL_PAGES", 10),
  };
}
