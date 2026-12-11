/** Pulse CLI. Usage: npm run scan (one market-wide snapshot) */

import { loadConfig } from "./config.js";
import { createMarketDataProvider } from "./coingecko.js";
import { createSolanaProvider } from "./solana.js";
import { runSnapshot } from "./snapshot.js";
import { loadState, saveState } from "./state.js";

function fmtUsd(v: number | null): string {
  if (v === null) return "?";
  if (Math.abs(v) >= 1_000_000) return `$${(v / 1_000_000).toFixed(2)}M`;
  if (Math.abs(v) >= 1_000) return `$${(v / 1_000).toFixed(1)}k`;
  return `$${v.toFixed(0)}`;
}

async function main(): Promise<void> {
  const cmd = process.argv[2] ?? "scan";
  if (cmd !== "scan") {
    console.error(`Unknown command "${cmd}". Usage: npm run scan`);
    process.exit(1);
  }

  const cfg = loadConfig();
  const market = createMarketDataProvider(cfg);
  const solana = createSolanaProvider(cfg);
  const state = loadState(cfg.demoMode);

  console.log(`Pulse snapshot — mode: ${cfg.demoMode ? "DEMO (recorded fixture data, labeled as such)" : "LIVE"}`);
  const { summary } = await runSnapshot(cfg, market, solana, state);
  saveState(state);
  const s = state.snapshot!;

  console.log(`\nSnapshot at ${summary.at} (${summary.durationMs}ms)${s.demoData ? " [demo data]" : ""}`);
  console.log(`SOL ${fmtUsd(s.solPriceUsd)} · pools tracked ${summary.poolsTracked} · risk sample ${summary.riskSampled}`);
  console.log(`\nCategory rotation (${s.rotation.rankedCategories} ranked of ${s.rotation.trackedCategories}):`);
  for (const g of s.rotation.gainers.slice(0, 3)) {
    console.log(`  ▲ ${g.categoryName}: ${g.marketCapChange24hPct?.toFixed(2)}% (vol ${fmtUsd(g.volume24hUsd)})`);
  }
  for (const l of s.rotation.losers.slice(0, 3)) {
    console.log(`  ▼ ${l.categoryName}: ${l.marketCapChange24hPct?.toFixed(2)}% (vol ${fmtUsd(l.volume24hUsd)})`);
  }
  console.log(
    `\nLaunch flow: ≈${s.launchFlow.launchesPerHour !== null ? Math.round(s.launchFlow.launchesPerHour).toLocaleString("en-US") : "?"} launches/hour (${s.launchFlow.sampledPools} pools over ${s.launchFlow.windowMinutes?.toFixed(0)} min), median liquidity ${fmtUsd(s.launchFlow.medianLiquidityUsd)}`,
  );
  console.log(
    `Risk landscape: mint authority active ${s.risk.mintActivePct !== null ? s.risk.mintActivePct.toFixed(0) + "%" : "?"} of ${s.risk.mintReadable} readable, median top-10 ${s.risk.medianTop10Pct !== null ? s.risk.medianTop10Pct.toFixed(1) + "%" : "unknown"} (${s.risk.top10Known}/${s.risk.sampled} known)`,
  );
  console.log(
    `Concentration: top-10 pools = ${s.concentration.top10VolumeSharePct?.toFixed(0)}% of tracked 24h volume (${fmtUsd(s.concentration.totalVolume24hUsd)})`,
  );
  console.log("\nInsights:");
  for (const i of s.insights) console.log(`  • ${i.title}: ${i.body}`);
  console.log("\nData by CoinGecko. State saved to data/state.json — run `npm run dev` for the dashboard.");
}

main().catch((err) => {
  console.error("Pulse snapshot failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
