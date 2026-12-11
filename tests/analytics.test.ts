import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bucketize,
  buildInsights,
  categoryRotation,
  cohortComparison,
  launchFlow,
  liquidityConcentration,
  median,
  momentumBoard,
  riskLandscape,
} from "../src/analytics.js";
import type { CategoryRow, PoolSnapshot, RiskSampleEntry } from "../src/types.js";

function pool(over: Partial<PoolSnapshot>): PoolSnapshot {
  return {
    poolAddress: "P",
    poolName: "AAA / SOL",
    dexId: "raydium",
    baseTokenAddress: "T",
    baseTokenSymbol: "AAA",
    baseTokenName: "Alpha",
    priceUsd: 1,
    liquidityUsd: 50_000,
    fdvUsd: 500_000,
    marketCapUsd: 400_000,
    volume24hUsd: 100_000,
    volume1hUsd: 5_000,
    priceChange1hPct: 1,
    priceChange24hPct: 2,
    buys24h: 60,
    sells24h: 40,
    poolCreatedAt: "2026-12-11T00:00:00Z",
    discoveredVia: "new_pools",
    source: "test-src",
    ...over,
  };
}

function cat(id: string, change: number | null, mcap: number): CategoryRow {
  return {
    categoryId: id,
    categoryName: id,
    marketCapUsd: mcap,
    marketCapChange24hPct: change,
    volume24hUsd: 5_000_000,
    topCoins: [],
    source: "test-src",
  };
}

test("median handles odd/even/null", () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(median([null, null]), null);
  assert.equal(median([null, 5]), 5);
});

test("categoryRotation ranks with mcap floor and computes breadth", () => {
  const rows = [
    cat("big-up", 10, 50_000_000),
    cat("big-down", -8, 60_000_000),
    cat("dust-up", 90, 100_000), // below floor: excluded from ranking, counted in breadth
    cat("solana-meme-coins", 3, 20_000_000),
    cat("no-change", null, 30_000_000),
  ];
  const r = categoryRotation(rows);
  assert.equal(r.trackedCategories, 5);
  assert.equal(r.rankedCategories, 4);
  assert.equal(r.gainers[0].categoryId, "big-up");
  assert.equal(r.losers[0].categoryId, "big-down");
  assert.equal(r.breadthUpPct, 75); // 3 of 4 ranked are positive
  assert.equal(r.solanaCategories.length, 1);
});

test("launchFlow measures pace and buckets", () => {
  const now = new Date("2026-12-11T01:00:00Z");
  const pools = [
    pool({ poolAddress: "1", poolCreatedAt: "2026-12-11T00:10:00Z", liquidityUsd: 500, fdvUsd: 5_000 }),
    pool({ poolAddress: "2", poolCreatedAt: "2026-12-11T00:20:00Z", liquidityUsd: 20_000, fdvUsd: 50_000 }),
    pool({ poolAddress: "3", poolCreatedAt: "2026-12-11T00:40:00Z", liquidityUsd: 80_000, fdvUsd: 2_000_000 }),
  ];
  const f = launchFlow(pools, now);
  assert.equal(f.sampledPools, 3);
  assert.equal(f.windowMinutes, 30);
  assert.equal(f.launchesPerHour, 6); // 3 pools / 30 min
  assert.equal(f.medianLiquidityUsd, 20_000);
  assert.ok(Math.abs((f.shareLiquidityUnder1kPct ?? 0) - 100 / 3) < 1e-9);
  assert.equal(f.fdvBuckets[0].count, 1); // <$10k
  assert.equal(f.fdvBuckets[3].count, 1); // $1M–$10M
  const totalBucketed = f.buckets5m.reduce((s, b) => s + b.count, 0);
  assert.equal(totalBucketed, 3);
});

test("bucketize assigns boundary values to the next bucket", () => {
  const out = bucketize([10, 25, 50, 51, null], [
    { label: "<10", max: 10 },
    { label: "10-25", max: 25 },
    { label: "25-50", max: 50 },
    { label: ">50", max: Number.POSITIVE_INFINITY },
  ]);
  assert.deepEqual(out.map((b) => b.count), [0, 1, 1, 2]);
});

test("cohortComparison computes medians per cohort", () => {
  const fresh = [pool({ liquidityUsd: 1000 }), pool({ liquidityUsd: 3000 })];
  const survivors = [pool({ liquidityUsd: 100_000 }), pool({ liquidityUsd: 300_000 })];
  const c = cohortComparison(fresh, survivors, 10_000);
  assert.equal(c.fresh.medianLiquidityUsd, 2000);
  assert.equal(c.survivors.medianLiquidityUsd, 200_000);
  assert.equal(c.survivors.minReserveUsd, 10_000);
});

test("momentumBoard computes pace and buy share, ranks by weighted pace", () => {
  const hot = pool({ poolAddress: "hot", volume24hUsd: 1_000_000, volume1hUsd: 100_000, buys24h: 80, sells24h: 20 });
  const cold = pool({ poolAddress: "cold", volume24hUsd: 1_000_000, volume1hUsd: 10_000, buys24h: 40, sells24h: 60 });
  const dust = pool({ poolAddress: "dust", volume24hUsd: 100, volume1hUsd: 50, buys24h: 2, sells24h: 1 });
  const board = momentumBoard([cold, dust, hot]);
  assert.equal(board[0].poolAddress, "hot");
  assert.ok(Math.abs((board[0].volumePace ?? 0) - 2.4) < 1e-9);
  assert.equal(board[0].buyShare, 0.8);
  // dust has pace 12x but only ~$46 of excess hourly volume: dollar ranking
  // keeps it below hot's ~$58k excess, above cold's negative excess
  assert.equal(board[1].poolAddress, "dust");
  assert.equal(board[2].poolAddress, "cold");
});

test("riskLandscape aggregates authority shares and top-10 buckets", () => {
  const entry = (over: Partial<RiskSampleEntry>): RiskSampleEntry => ({
    tokenAddress: "T",
    symbol: "AAA",
    poolName: "AAA / SOL",
    poolCreatedAt: null,
    stratum: "fresh",
    liquidityUsd: 10_000,
    fdvUsd: 100_000,
    gtScore: 50,
    mintAuthorityActive: true,
    freezeAuthorityActive: false,
    top10Pct: 20,
    holdersSource: "s",
    securitySource: "s",
    ...over,
  });
  const r = riskLandscape([
    entry({ mintAuthorityActive: true, top10Pct: 60 }),
    entry({ mintAuthorityActive: false, top10Pct: 30 }),
    entry({ mintAuthorityActive: null, top10Pct: null }),
    entry({ mintAuthorityActive: true, freezeAuthorityActive: true, top10Pct: 5, stratum: "seasoned" }),
  ]);
  assert.equal(r.sampled, 4);
  assert.equal(r.mintReadable, 3);
  assert.ok(Math.abs((r.mintActivePct ?? 0) - 200 / 3) < 1e-9);
  assert.equal(r.freezeActivePct, 25);
  assert.equal(r.top10Known, 3);
  assert.equal(r.medianTop10Pct, 30);
  assert.deepEqual(r.top10Buckets.map((b) => b.count), [1, 0, 1, 1]);
  assert.equal(r.byStratum.fresh.sampled, 3);
  assert.equal(r.byStratum.seasoned.sampled, 1);
  assert.equal(r.byStratum.seasoned.medianTop10Pct, 5);
});

test("liquidityConcentration computes shares and DEX split", () => {
  const pools = [
    pool({ poolAddress: "a", volume24hUsd: 600, liquidityUsd: 300, dexId: "raydium" }),
    pool({ poolAddress: "b", volume24hUsd: 300, liquidityUsd: 100, dexId: "orca" }),
    pool({ poolAddress: "c", volume24hUsd: 100, liquidityUsd: 600, dexId: "raydium" }),
  ];
  const c = liquidityConcentration(pools);
  assert.equal(c.totalVolume24hUsd, 1000);
  assert.equal(c.top5VolumeSharePct, 100);
  assert.equal(c.topPools[0].volume24hUsd, 600);
  assert.equal(c.topPools[0].volumeSharePct, 60);
  const ray = c.dexShare.find((d) => d.dexId === "raydium");
  assert.equal(ray?.volumeSharePct, 70);
  assert.equal(ray?.liquiditySharePct, 90);
});

test("buildInsights cites figures and skips empty views", () => {
  const rotation = categoryRotation([cat("ai", 5, 50_000_000), cat("meme", -3, 40_000_000)]);
  const flow = launchFlow([pool({})], new Date("2026-12-11T01:00:00Z"));
  const cohorts = cohortComparison([], [], 10_000);
  const momentum = momentumBoard([pool({ volume1hUsd: 100_000, volume24hUsd: 1_000_000 })]);
  const risk = riskLandscape([]);
  const concentration = liquidityConcentration([pool({})]);
  const insights = buildInsights({ rotation, launchFlow: flow, cohorts, momentum, risk, concentration });
  const titles = insights.map((i) => i.title);
  assert.ok(titles.some((t) => t.includes("Rotation")));
  assert.ok(titles.some((t) => t.includes("Momentum")));
  assert.ok(!titles.some((t) => t.includes("Risk landscape"))); // no sample -> no claim
  for (const i of insights) assert.ok(i.source.length > 0);
});
