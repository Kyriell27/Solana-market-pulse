import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/config.js";
import { createMarketDataProvider } from "../src/coingecko.js";
import { createSolanaProvider } from "../src/solana.js";
import { runSnapshot } from "../src/snapshot.js";
import { freshState } from "../src/state.js";

test("demo snapshot runs end-to-end on recorded fixtures", async () => {
  process.env.PULSE_DEMO = "1";
  const cfg = loadConfig();
  assert.equal(cfg.demoMode, true);
  const market = createMarketDataProvider(cfg);
  const solana = createSolanaProvider(cfg);
  const state = freshState(true);
  const { summary } = await runSnapshot(cfg, market, solana, state);
  const s = state.snapshot;
  assert.ok(s);
  assert.equal(s.demoData, true);
  assert.ok(summary.poolsTracked > 0, "tracked pools");
  assert.ok(s.rotation.trackedCategories > 100, "categories tracked");
  assert.ok(s.launchFlow.sampledPools > 0, "launch sample");
  assert.ok(s.risk.sampled > 0, "risk sample");
  assert.ok(s.momentum.length > 0, "momentum rows");
  assert.ok(s.insights.length >= 3, "insights generated");
  assert.equal(state.snapshotCount, 1);
  assert.equal(state.history.length, 1);
  // Every insight must cite a source.
  for (const i of s.insights) assert.ok(i.source.length > 0, i.title);
  // Demo figures must be labeled as demo in their sources.
  assert.ok(s.rotation.source.includes("DEMO"), s.rotation.source);
});
