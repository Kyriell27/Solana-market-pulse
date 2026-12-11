/**
 * Pulse analytics: pure aggregation functions over CoinGecko + Solana RPC
 * snapshots. Every view answers a market-wide question and keeps the source
 * endpoint attached to its figures. No figure is invented: unknown inputs
 * stay null and are labeled as such in the UI.
 */

import type {
  CategoryRotation,
  CategoryRow,
  CohortComparison,
  LaunchFlow,
  LiquidityConcentration,
  MomentumRow,
  PoolSnapshot,
  RiskLandscape,
  RiskSampleEntry,
} from "./types.js";

export function median(values: (number | null)[]): number | null {
  const xs = values.filter((v): v is number => v !== null && Number.isFinite(v)).sort((a, b) => a - b);
  if (xs.length === 0) return null;
  const mid = Math.floor(xs.length / 2);
  return xs.length % 2 === 1 ? xs[mid] : (xs[mid - 1] + xs[mid]) / 2;
}

export function pct(part: number, whole: number): number | null {
  return whole > 0 ? (part / whole) * 100 : null;
}

/* ---------- Category rotation ---------- */

/** Minimum category market cap AND 24h volume for gainers/losers ranking
 * (avoids dust categories and thin-book artifacts where a constituent change
 * masquerades as a price move). */
export const CATEGORY_MCAP_FLOOR_USD = 10_000_000;
export const CATEGORY_VOLUME_FLOOR_USD = 1_000_000;

export function categoryRotation(rows: CategoryRow[]): CategoryRotation {
  const source = rows[0]?.source ?? "CoinGecko GET /coins/categories";
  const ranked = rows.filter((r) => r.marketCapChange24hPct !== null);
  const eligible = ranked.filter(
    (r) =>
      r.marketCapUsd !== null &&
      r.marketCapUsd >= CATEGORY_MCAP_FLOOR_USD &&
      r.volume24hUsd !== null &&
      r.volume24hUsd >= CATEGORY_VOLUME_FLOOR_USD,
  );
  const byChange = [...eligible].sort(
    (a, b) => (b.marketCapChange24hPct ?? 0) - (a.marketCapChange24hPct ?? 0),
  );
  const up = ranked.filter((r) => (r.marketCapChange24hPct ?? 0) > 0).length;
  const totalVolume = rows.reduce((s, r) => s + (r.volume24hUsd ?? 0), 0);
  return {
    trackedCategories: rows.length,
    rankedCategories: ranked.length,
    gainers: byChange.slice(0, 10),
    losers: byChange.slice(-10).reverse(),
    breadthUpPct: pct(up, ranked.length),
    medianChange24hPct: median(ranked.map((r) => r.marketCapChange24hPct)),
    totalVolume24hUsd: totalVolume > 0 ? totalVolume : null,
    solanaCategories: rows.filter((r) => r.categoryId.includes("solana")),
    marketCapFloorUsd: CATEGORY_MCAP_FLOOR_USD,
    source,
  };
}

/* ---------- Launch flow ---------- */

const FDV_BUCKETS: { label: string; max: number }[] = [
  { label: "<$10k", max: 10_000 },
  { label: "$10k–$100k", max: 100_000 },
  { label: "$100k–$1M", max: 1_000_000 },
  { label: "$1M–$10M", max: 10_000_000 },
  { label: ">$10M", max: Number.POSITIVE_INFINITY },
];

const LIQ_BUCKETS: { label: string; max: number }[] = [
  { label: "<$1k", max: 1_000 },
  { label: "$1k–$10k", max: 10_000 },
  { label: "$10k–$50k", max: 50_000 },
  { label: "$50k–$250k", max: 250_000 },
  { label: ">$250k", max: Number.POSITIVE_INFINITY },
];

export function bucketize(
  values: (number | null)[],
  buckets: { label: string; max: number }[],
): { label: string; count: number }[] {
  const out = buckets.map((b) => ({ label: b.label, count: 0 }));
  for (const v of values) {
    if (v === null) continue;
    const idx = buckets.findIndex((b) => v < b.max);
    out[idx === -1 ? buckets.length - 1 : idx].count++;
  }
  return out;
}

export function launchFlow(pools: PoolSnapshot[], now: Date): LaunchFlow {
  const source = pools[0]?.source ?? "CoinGecko GET /onchain/networks/solana/new_pools (paginated)";
  const times = pools
    .map((p) => (p.poolCreatedAt ? Date.parse(p.poolCreatedAt) : NaN))
    .filter((t) => Number.isFinite(t))
    .sort((a, b) => a - b);
  const windowStart = times.length ? new Date(times[0]).toISOString() : null;
  const windowEnd = times.length ? new Date(times[times.length - 1]).toISOString() : null;
  const windowMinutes =
    times.length >= 2 ? (times[times.length - 1] - times[0]) / 60_000 : null;
  const launchesPerHour =
    windowMinutes !== null && windowMinutes > 0
      ? (times.length / windowMinutes) * 60
      : null;

  // Time buckets ending at `now`, oldest first, covering the sampled window.
  // 1-minute buckets for short windows (the usual ~5-minute sample), else 5-minute.
  const bucketMinutes = windowMinutes !== null && windowMinutes <= 12 ? 1 : 5;
  const buckets5m: { bucketStart: string; count: number }[] = [];
  if (times.length) {
    const bucketMs = bucketMinutes * 60_000;
    const end = Math.ceil(now.getTime() / bucketMs) * bucketMs;
    const start = Math.floor(times[0] / bucketMs) * bucketMs;
    for (let t = start; t < end; t += bucketMs) {
      buckets5m.push({
        bucketStart: new Date(t).toISOString(),
        count: times.filter((x) => x >= t && x < t + bucketMs).length,
      });
    }
  }

  const liqs = pools.map((p) => p.liquidityUsd);
  const under1k = liqs.filter((v) => v !== null && v < 1_000).length;
  const liqKnown = liqs.filter((v) => v !== null).length;
  return {
    sampledPools: pools.length,
    windowStart,
    windowEnd,
    windowMinutes,
    launchesPerHour,
    buckets5m,
    bucketMinutes,
    medianLiquidityUsd: median(liqs),
    medianFdvUsd: median(pools.map((p) => p.fdvUsd)),
    fdvBuckets: bucketize(pools.map((p) => p.fdvUsd), FDV_BUCKETS),
    liquidityBuckets: bucketize(liqs, LIQ_BUCKETS),
    shareLiquidityUnder1kPct: pct(under1k, liqKnown),
    source,
  };
}

/* ---------- Cohort comparison (fresh vs 24–72h survivors) ---------- */

export function cohortComparison(
  fresh: PoolSnapshot[],
  survivors: PoolSnapshot[],
  minReserveUsd: number,
): CohortComparison {
  const source =
    survivors[0]?.source ??
    fresh[0]?.source ??
    "CoinGecko GET /onchain/pools/megafilter (networks=solana)";
  return {
    fresh: {
      label: "Launched <1h ago",
      sampled: fresh.length,
      medianLiquidityUsd: median(fresh.map((p) => p.liquidityUsd)),
      medianFdvUsd: median(fresh.map((p) => p.fdvUsd)),
    },
    survivors: {
      label: "Aged 24–72h, still liquid",
      sampled: survivors.length,
      medianLiquidityUsd: median(survivors.map((p) => p.liquidityUsd)),
      medianFdvUsd: median(survivors.map((p) => p.fdvUsd)),
      minReserveUsd,
    },
    note:
      "Megafilter returns pools ranked by 24h volume, so the survivor cohort is the most-traded slice of 24–72h pools holding at least the reserve floor — a liquidity-retention proxy, not a full census of every launch.",
    source,
  };
}

/* ---------- Momentum board ---------- */

export function momentumBoard(pools: PoolSnapshot[], limit = 15): MomentumRow[] {
  const rows: MomentumRow[] = pools.map((p) => {
    const pace =
      p.volume1hUsd !== null && p.volume24hUsd !== null && p.volume24hUsd > 0
        ? (p.volume1hUsd * 24) / p.volume24hUsd
        : null;
    const txns =
      p.buys24h !== null && p.sells24h !== null ? p.buys24h + p.sells24h : null;
    return {
      poolAddress: p.poolAddress,
      poolName: p.poolName,
      symbol: p.baseTokenSymbol,
      priceChange1hPct: p.priceChange1hPct,
      priceChange24hPct: p.priceChange24hPct,
      volume24hUsd: p.volume24hUsd,
      volume1hUsd: p.volume1hUsd,
      volumePace: pace,
      buyShare: txns !== null && txns > 0 ? (p.buys24h ?? 0) / txns : null,
      liquidityUsd: p.liquidityUsd,
      source: p.source,
    };
  });
  // Rank by excess hourly volume in dollars (1h volume minus the day's
  // average hour): a pool surging $50k above pace outranks a dust pool with
  // a freak 12x multiple on $50. Pace stays the displayed signal.
  const score = (r: MomentumRow) =>
    r.volume1hUsd !== null && r.volume24hUsd !== null
      ? r.volume1hUsd - r.volume24hUsd / 24
      : (r.volumePace ?? 0);
  return rows.sort((a, b) => score(b) - score(a)).slice(0, limit);
}

/* ---------- Risk landscape ---------- */

const TOP10_BUCKETS: { label: string; max: number }[] = [
  { label: "<10%", max: 10 },
  { label: "10–25%", max: 25 },
  { label: "25–50%", max: 50 },
  { label: ">50%", max: Number.POSITIVE_INFINITY },
];

export function riskLandscape(entries: RiskSampleEntry[]): RiskLandscape {
  const stratumStats = (xs: RiskSampleEntry[]) => {
    const readable = xs.filter((e) => e.mintAuthorityActive !== null);
    const freezeReadable = xs.filter((e) => e.freezeAuthorityActive !== null);
    return {
      sampled: xs.length,
      mintReadable: readable.length,
      mintActivePct: pct(readable.filter((e) => e.mintAuthorityActive).length, readable.length),
      freezeActivePct: pct(xs.filter((e) => e.freezeAuthorityActive).length, freezeReadable.length),
      top10Known: xs.filter((e) => e.top10Pct !== null).length,
      medianTop10Pct: median(xs.map((e) => e.top10Pct)),
      medianLiquidityUsd: median(xs.map((e) => e.liquidityUsd)),
    };
  };
  const readable = entries.filter((e) => e.mintAuthorityActive !== null);
  const mintActive = readable.filter((e) => e.mintAuthorityActive).length;
  const freezeActive = entries.filter((e) => e.freezeAuthorityActive).length;
  const freezeReadable = entries.filter((e) => e.freezeAuthorityActive !== null).length;
  const top10Known = entries.filter((e) => e.top10Pct !== null);
  return {
    sampled: entries.length,
    mintReadable: readable.length,
    mintActivePct: pct(mintActive, readable.length),
    freezeActivePct: pct(freezeActive, freezeReadable),
    top10Known: top10Known.length,
    top10Buckets: bucketize(entries.map((e) => e.top10Pct), TOP10_BUCKETS),
    medianTop10Pct: median(entries.map((e) => e.top10Pct)),
    medianLiquidityUsd: median(entries.map((e) => e.liquidityUsd)),
    medianGtScore: median(entries.map((e) => e.gtScore)),
    byStratum: {
      fresh: stratumStats(entries.filter((e) => e.stratum === "fresh")),
      seasoned: stratumStats(entries.filter((e) => e.stratum === "seasoned")),
    },
    entries,
    source:
      "Solana RPC getAccountInfo (mint/freeze authority) + CoinGecko top_holders; sample = newest launches + 24–72h survivors (holder data indexes with token age, so concentration is measured where it exists and reported unknown where it does not)",
  };
}

/* ---------- Liquidity concentration ---------- */

export function liquidityConcentration(pools: PoolSnapshot[]): LiquidityConcentration {
  const source = pools[0]?.source ?? "CoinGecko onchain pools (trending + new)";
  const totalVolume = pools.reduce((s, p) => s + (p.volume24hUsd ?? 0), 0);
  const totalLiquidity = pools.reduce((s, p) => s + (p.liquidityUsd ?? 0), 0);
  const byVolume = [...pools].sort((a, b) => (b.volume24hUsd ?? 0) - (a.volume24hUsd ?? 0));
  const byLiquidity = [...pools].sort((a, b) => (b.liquidityUsd ?? 0) - (a.liquidityUsd ?? 0));
  const share = (xs: PoolSnapshot[], total: number, pick: (p: PoolSnapshot) => number | null) =>
    total > 0 ? pct(xs.reduce((s, p) => s + (pick(p) ?? 0), 0), total) : null;

  const dexMap = new Map<string, { pools: number; volume: number; liquidity: number }>();
  for (const p of pools) {
    const key = p.dexId ?? "unknown";
    const d = dexMap.get(key) ?? { pools: 0, volume: 0, liquidity: 0 };
    d.pools++;
    d.volume += p.volume24hUsd ?? 0;
    d.liquidity += p.liquidityUsd ?? 0;
    dexMap.set(key, d);
  }
  const dexShare = [...dexMap.entries()]
    .map(([dexId, d]) => ({
      dexId,
      pools: d.pools,
      volumeSharePct: totalVolume > 0 ? pct(d.volume, totalVolume) : null,
      liquiditySharePct: totalLiquidity > 0 ? pct(d.liquidity, totalLiquidity) : null,
    }))
    .sort((a, b) => (b.volumeSharePct ?? 0) - (a.volumeSharePct ?? 0));

  return {
    trackedPools: pools.length,
    totalVolume24hUsd: totalVolume > 0 ? totalVolume : null,
    totalLiquidityUsd: totalLiquidity > 0 ? totalLiquidity : null,
    top5VolumeSharePct: share(byVolume.slice(0, 5), totalVolume, (p) => p.volume24hUsd),
    top10VolumeSharePct: share(byVolume.slice(0, 10), totalVolume, (p) => p.volume24hUsd),
    top10LiquiditySharePct: share(byLiquidity.slice(0, 10), totalLiquidity, (p) => p.liquidityUsd),
    dexShare,
    topPools: byVolume.slice(0, 10).map((p) => ({
      poolName: p.poolName,
      symbol: p.baseTokenSymbol,
      volume24hUsd: p.volume24hUsd,
      volumeSharePct:
        totalVolume > 0 && p.volume24hUsd !== null ? pct(p.volume24hUsd, totalVolume) : null,
      liquidityUsd: p.liquidityUsd,
    })),
    source,
  };
}

/* ---------- Insights (data-grounded, figures cited) ---------- */

function fmtUsd(v: number | null): string {
  if (v === null) return "unknown";
  if (Math.abs(v) >= 1_000_000) return `$${(v / 1_000_000).toFixed(2)}M`;
  if (Math.abs(v) >= 1_000) return `$${(v / 1_000).toFixed(1)}k`;
  return `$${v.toFixed(0)}`;
}

function fmtPct(v: number | null, digits = 1): string {
  return v === null ? "unknown" : `${v.toFixed(digits)}%`;
}

export function buildInsights(input: {
  rotation: CategoryRotation;
  launchFlow: LaunchFlow;
  cohorts: CohortComparison;
  momentum: MomentumRow[];
  risk: RiskLandscape;
  concentration: LiquidityConcentration;
}): { title: string; body: string; source: string }[] {
  const out: { title: string; body: string; source: string }[] = [];
  const { rotation, launchFlow: flow, cohorts, momentum, risk, concentration } = input;

  if (rotation.gainers.length && rotation.losers.length) {
    const g = rotation.gainers[0];
    const l = rotation.losers[0];
    out.push({
      title: "Rotation: where the money moved in 24h",
      body: `${g.categoryName} led ${rotation.rankedCategories} ranked categories at ${fmtPct(g.marketCapChange24hPct)} market-cap change on ${fmtUsd(g.volume24hUsd)} of 24h volume, while ${l.categoryName} fell ${fmtPct(l.marketCapChange24hPct)}. Breadth: ${fmtPct(rotation.breadthUpPct, 0)} of categories rose; the median category moved ${fmtPct(rotation.medianChange24hPct)}.`,
      source: rotation.source,
    });
  }

  if (flow.launchesPerHour !== null) {
    out.push({
      title: "Launch pace",
      body: `Solana is launching ≈${Math.round(flow.launchesPerHour).toLocaleString("en-US")} pools/hour at the measured pace (${flow.sampledPools} pools sampled over ${flow.windowMinutes?.toFixed(0)} minutes). Median new-pool liquidity is ${fmtUsd(flow.medianLiquidityUsd)} and ${fmtPct(flow.shareLiquidityUnder1kPct, 0)} of sampled pools hold under $1k — most launches start as dust.`,
      source: flow.source,
    });
  }

  if (cohorts.survivors.sampled > 0 && cohorts.fresh.sampled > 0) {
    out.push({
      title: "What survives the first day",
      body: `Pools aged 24–72h that still hold ≥${fmtUsd(cohorts.survivors.minReserveUsd)} liquidity show a median of ${fmtUsd(cohorts.survivors.medianLiquidityUsd)} across ${cohorts.survivors.sampled} sampled pools, versus ${fmtUsd(cohorts.fresh.medianLiquidityUsd)} median for pools under an hour old. The gap is the selection effect: liquidity concentrates in the few launches that keep trading.`,
      source: cohorts.source,
    });
  }

  if (risk.mintActivePct !== null) {
    const f = risk.byStratum.fresh;
    const s = risk.byStratum.seasoned;
    const holderClause =
      s.top10Known > 0
        ? s.medianTop10Pct !== null && s.medianTop10Pct < 10
          ? `Among 24–72h survivors, holders are widely dispersed: median top-10 concentration is just ${fmtPct(s.medianTop10Pct)} (${s.top10Known}/${s.sampled} readable). The launches that keep liquidity past day one tend to be the ones whose supply is not cornered by a few wallets. Fresh launches (${f.sampled} sampled) have no holder indexing yet, so Pulse reports their concentration as unknown rather than estimating.`
          : `Among 24–72h survivors, median top-10 holder concentration is ${fmtPct(s.medianTop10Pct)} (${s.top10Known}/${s.sampled} readable) — concentration risk persists after the launch day, it does not wash out. Fresh launches (${f.sampled} sampled) have no holder indexing yet, so Pulse reports their concentration as unknown rather than estimating.`
        : `Holder concentration could not be read for this sample — Pulse reports it as unknown rather than estimating.`;
    out.push({
      title: "Risk landscape: fresh launches vs survivors",
      body: `Across ${risk.sampled} sampled tokens (${f.sampled} fresh, ${s.sampled} seasoned), ${fmtPct(risk.mintActivePct, 0)} still have an active mint authority (supply can be inflated) and ${fmtPct(risk.freezeActivePct, 0)} an active freeze authority, read directly from Solana RPC. ${holderClause}`,
      source: risk.source,
    });
  }

  if (concentration.top10VolumeSharePct !== null) {
    out.push({
      title: "Volume is concentrated",
      body: `The top 10 of ${concentration.trackedPools} tracked pools account for ${fmtPct(concentration.top10VolumeSharePct, 0)} of tracked 24h volume (${fmtUsd(concentration.totalVolume24hUsd)} total). The single largest, ${concentration.topPools[0]?.poolName ?? "unknown"}, carries ${fmtPct(concentration.topPools[0]?.volumeSharePct ?? null)} alone.`,
      source: concentration.source,
    });
  }

  const hot = momentum.find((m) => (m.volumePace ?? 0) > 1.5 && (m.buyShare ?? 0) >= 0.55);
  if (hot) {
    const demandClause =
      (hot.priceChange1hPct ?? 0) >= 0
        ? "Pace above 1× with buy share above 50% and price holding up is the signature of fresh demand, not churn."
        : "Pace is elevated and 24h flow still leans buy-side, but price fell in the last hour — heavy two-way flow (absorption or distribution); the next hours decide which.";
    out.push({
      title: "Momentum outlier",
      body: `${hot.poolName} is trading at ${hot.volumePace?.toFixed(1)}× its 24h hourly pace in the last hour, with a buy share of ${fmtPct(hot.buyShare !== null ? hot.buyShare * 100 : null, 0)} over 24h and a 1h price change of ${fmtPct(hot.priceChange1hPct)}. ${demandClause}`,
      source: hot.source,
    });
  }

  return out;
}
