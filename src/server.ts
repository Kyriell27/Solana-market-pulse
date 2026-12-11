/** Pulse dashboard server. Usage: npm run dev (http://localhost:4174) */

import express from "express";
import { publicDir } from "./paths.js";
import { loadConfig } from "./config.js";
import { createMarketDataProvider } from "./coingecko.js";
import { createSolanaProvider } from "./solana.js";
import { runSnapshot } from "./snapshot.js";
import { loadState, saveState } from "./state.js";

const cfg = loadConfig();
const market = createMarketDataProvider(cfg);
const solana = createSolanaProvider(cfg);
let state = loadState(cfg.demoMode);
let running = false;

async function snapshotOnce(): Promise<void> {
  if (running) return;
  running = true;
  try {
    const result = await runSnapshot(cfg, market, solana, state);
    state = result.state;
    saveState(state);
    console.log(
      `[pulse] snapshot #${state.snapshotCount} at ${result.summary.at}: ${result.summary.poolsTracked} pools tracked, risk sample ${result.summary.riskSampled}, ${result.summary.durationMs}ms (${cfg.demoMode ? "demo" : "live"} mode)`,
    );
  } catch (err) {
    console.error("[pulse] snapshot failed:", err instanceof Error ? err.message : err);
  } finally {
    running = false;
  }
}

const app = express();
app.use(express.json());
app.use(express.static(publicDir()));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, demoData: cfg.demoMode, lastSnapshotAt: state.lastSnapshotAt, snapshotCount: state.snapshotCount });
});

app.get("/api/state", (_req, res) => {
  res.json({
    ...state,
    mode: cfg.demoMode ? "demo" : "live",
    attribution: "Data by CoinGecko",
  });
});

app.post("/api/snapshot", async (_req, res) => {
  await snapshotOnce();
  res.json({ ok: true, lastSnapshotAt: state.lastSnapshotAt, snapshotCount: state.snapshotCount });
});

app.listen(cfg.port, async () => {
  console.log(`[pulse] dashboard on http://localhost:${cfg.port} (${cfg.demoMode ? "DEMO mode — recorded fixture data" : "LIVE mode"})`);
  if (!state.lastSnapshotAt) await snapshotOnce();
  const intervalMs = cfg.snapshotIntervalMinutes * 60_000;
  setInterval(() => void snapshotOnce(), intervalMs);
  console.log(`[pulse] autonomous snapshots every ${cfg.snapshotIntervalMinutes} minutes`);
});
