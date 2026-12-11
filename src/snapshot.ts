/**
 * One Pulse snapshot cycle: fetch market-wide data, sample fresh-launch
 * diligence, compute the five analytics views, and persist.
 *
 * Demo mode anchors the clock to the fixture recording time so pool ages in
 * the recorded snapshot stay coherent; live mode uses wall-clock time.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fixturesDir } from "./paths.js";
import type { PulseConfig } from "./config.js";
import type { MarketDataProvider } from "./coingecko.js";
import type { SolanaProvider } from "./solana.js";
import {
  buildInsights,
  categoryRotation,
  cohortComparison,
  launchFlow,
  liquidityConcentration,
  momentumBoard,
  riskLandscape,
} from "./analytics.js";
import type {
  HeadlineMetrics,
  PoolSnapshot,
  PulseSnapshot,
  PulseState,
  RiskSampleEntry,
} from "./types.js";

function demoClock(): Date {
  try {
    const meta = JSON.parse(readFileSync(join(fixturesDir(), "meta.json"), "utf8"));
    if (typeof meta.recordedAt === "string") return new Date(meta.recordedAt);
  } catch {
    // fall through
  }
  return new Date();
}

async function mapBounded<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
}

async function sampleRisk(
  freshPools: PoolSnapshot[],
  survivorPools: PoolSnapshot[],
  market: MarketDataProvider,
  solana: SolanaProvider,
  sampleSize: number,
): Promise<RiskSampleEntry[]> {
  // Two strata: newest launches (mint/freeze ground truth; holder indexing
  // lags token age) and 24–72h survivors (holder concentration readable).
  const pick = (pools: PoolSnapshot[], n: number, seen: Set<string>) => {
    const out: PoolSnapshot[] = [];
    for (const p of pools) {
      if (seen.has(p.baseTokenAddress)) continue;
      seen.add(p.baseTokenAddress);
      out.push(p);
      if (out.length >= n) break;
    }
    return out;
  };
  const seen = new Set<string>();
  const half = Math.ceil(sampleSize / 2);
  const fresh = pick(freshPools, half, seen).map((pool) => ({ pool, stratum: "fresh" as const }));
  const seasoned = pick(survivorPools, sampleSize - fresh.length, seen).map((pool) => ({
    pool,
    stratum: "seasoned" as const,
  }));
  const candidates = [...fresh, ...seasoned];
  return mapBounded(candidates, 5, async ({ pool, stratum }) => {
    const [info, security] = await Promise.all([
      market.getTokenInfo(pool.baseTokenAddress),
      solana.getMintSecurity(pool.baseTokenAddress),
    ]);
    let holders = await market.getTopHolders(pool.baseTokenAddress);
    if (!holders && security?.supplyUi) {
      holders = await solana.getHolderConcentration(pool.baseTokenAddress, security.supplyUi);
    }
    return {
      tokenAddress: pool.baseTokenAddress,
      symbol: pool.baseTokenSymbol ?? info?.symbol ?? null,
      poolName: pool.poolName,
      poolCreatedAt: pool.poolCreatedAt,
      stratum,
      liquidityUsd: pool.liquidityUsd,
      fdvUsd: pool.fdvUsd,
      gtScore: info?.gtScore ?? null,
      mintAuthorityActive: security ? security.mintAuthority !== null : null,
      freezeAuthorityActive: security ? security.freezeAuthority !== null : null,
      top10Pct: holders?.top10Pct ?? null,
      holdersSource: holders?.source ?? null,
      securitySource: security?.source ?? null,
    } satisfies RiskSampleEntry;
  });
}

export async function runSnapshot(
  cfg: PulseConfig,
  market: MarketDataProvider,
  solana: SolanaProvider,
  state: PulseState,
): Promise<{ state: PulseState; summary: { at: string; durationMs: number; poolsTracked: number; riskSampled: number } }> {
  const started = Date.now();
  const now = cfg.demoMode ? demoClock() : new Date();

  const [categories, trending, freshPools, cohortFresh, cohortSurvivors, solPrice] =
    await Promise.all([
      market.getCategories(),
      market.getTrendingPools(),
      market.getNewPools(cfg.newPoolPages),
      market.getCohortPools(0, 1, 0, 2),
      market.getCohortPools(24, 72, 10_000, 3),
      market.getSolPriceUsd(),
    ]);

  const riskEntries = await sampleRisk(freshPools, cohortSurvivors, market, solana, cfg.riskSampleSize);

  // Tracked pool universe for concentration: trending + new, deepest pool per token.
  const byToken = new Map<string, PoolSnapshot>();
  for (const p of [...trending, ...freshPools]) {
    const prev = byToken.get(p.baseTokenAddress);
    if (!prev || (p.liquidityUsd ?? 0) > (prev.liquidityUsd ?? 0)) {
      byToken.set(p.baseTokenAddress, p);
    }
  }
  const tracked = [...byToken.values()];

  const rotation = categoryRotation(categories);
  const flow = launchFlow(freshPools, now);
  const cohorts = cohortComparison(cohortFresh, cohortSurvivors, 10_000);
  const momentum = momentumBoard(trending);
  const risk = riskLandscape(riskEntries);
  const concentration = liquidityConcentration(tracked);
  const insights = buildInsights({ rotation, launchFlow: flow, cohorts, momentum, risk, concentration });

  const snapshot: PulseSnapshot = {
    at: now.toISOString(),
    demoData: cfg.demoMode,
    durationMs: Date.now() - started,
    solPriceUsd: solPrice.priceUsd,
    solPriceSource: solPrice.source,
    rotation,
    launchFlow: flow,
    cohorts,
    momentum,
    risk,
    concentration,
    insights,
    sources: [
      rotation.source,
      flow.source,
      cohorts.source,
      risk.source,
      concentration.source,
      solPrice.source,
    ],
  };

  const headline: HeadlineMetrics = {
    at: snapshot.at,
    solPriceUsd: snapshot.solPriceUsd,
    launchesPerHour: flow.launchesPerHour,
    categoryBreadthUpPct: rotation.breadthUpPct,
    mintActivePct: risk.mintActivePct,
    trackedVolume24hUsd: concentration.totalVolume24hUsd,
    top10VolumeSharePct: concentration.top10VolumeSharePct,
  };

  state.snapshot = snapshot;
  state.lastSnapshotAt = snapshot.at;
  state.demoData = cfg.demoMode;
  state.snapshotCount += 1;
  state.history = [...state.history, headline].slice(-200);

  return {
    state,
    summary: {
      at: snapshot.at,
      durationMs: snapshot.durationMs,
      poolsTracked: tracked.length,
      riskSampled: riskEntries.length,
    },
  };
}
