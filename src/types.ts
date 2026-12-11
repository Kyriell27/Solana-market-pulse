/** Shared domain types for Pulse. Every numeric figure carries its source. */

export interface PoolSnapshot {
  poolAddress: string;
  poolName: string;
  dexId: string | null;
  baseTokenAddress: string;
  baseTokenSymbol: string | null;
  baseTokenName: string | null;
  priceUsd: number | null;
  liquidityUsd: number | null; // reserve_in_usd
  fdvUsd: number | null;
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  volume1hUsd: number | null;
  priceChange1hPct: number | null;
  priceChange24hPct: number | null;
  buys24h: number | null;
  sells24h: number | null;
  poolCreatedAt: string | null;
  discoveredVia: "trending_pools" | "new_pools" | "megafilter";
  source: string;
}

export interface CategoryRow {
  categoryId: string;
  categoryName: string;
  marketCapUsd: number | null;
  marketCapChange24hPct: number | null;
  volume24hUsd: number | null;
  topCoins: string[];
  source: string;
}

export interface TokenInfo {
  address: string;
  name: string | null;
  symbol: string | null;
  priceUsd: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  totalReserveUsd: number | null;
  volume24hUsd: number | null;
  gtScore: number | null;
  categories: string[];
  source: string;
}

export interface HolderConcentration {
  top1Pct: number | null;
  top10Pct: number | null;
  holderRows: number;
  source: string;
}

export interface MintSecurity {
  mintAddress: string;
  mintAuthority: string | null; // null = revoked
  freezeAuthority: string | null; // null = revoked
  supplyUi: number | null;
  decimals: number | null;
  source: string;
}

/** One sampled token in the risk-landscape diligence sample. */
export interface RiskSampleEntry {
  tokenAddress: string;
  symbol: string | null;
  poolName: string;
  poolCreatedAt: string | null;
  /** fresh = newest launches; seasoned = 24–72h pools still holding ≥$10k. */
  stratum: "fresh" | "seasoned";
  liquidityUsd: number | null;
  fdvUsd: number | null;
  gtScore: number | null;
  mintAuthorityActive: boolean | null; // null = unreadable
  freezeAuthorityActive: boolean | null;
  top10Pct: number | null;
  holdersSource: string | null;
  securitySource: string | null;
}

/* ---------- Aggregated analytics views ---------- */

export interface CategoryRotation {
  trackedCategories: number;
  /** Categories with a non-null 24h market-cap change. */
  rankedCategories: number;
  gainers: CategoryRow[]; // top 10 by 24h change (market cap >= floor)
  losers: CategoryRow[]; // bottom 10
  breadthUpPct: number | null; // % of ranked categories with change > 0
  medianChange24hPct: number | null;
  totalVolume24hUsd: number | null;
  solanaCategories: CategoryRow[];
  marketCapFloorUsd: number;
  source: string;
}

export interface LaunchFlow {
  sampledPools: number;
  windowStart: string | null; // oldest pool_created_at in sample
  windowEnd: string | null; // newest
  windowMinutes: number | null;
  launchesPerHour: number | null; // measured pace over the sampled window
  buckets5m: { bucketStart: string; count: number }[];
  bucketMinutes: number;
  medianLiquidityUsd: number | null;
  medianFdvUsd: number | null;
  fdvBuckets: { label: string; count: number }[];
  liquidityBuckets: { label: string; count: number }[];
  shareLiquidityUnder1kPct: number | null;
  source: string;
}

export interface CohortComparison {
  fresh: { label: string; sampled: number; medianLiquidityUsd: number | null; medianFdvUsd: number | null };
  survivors: { label: string; sampled: number; medianLiquidityUsd: number | null; medianFdvUsd: number | null; minReserveUsd: number };
  note: string;
  source: string;
}

export interface MomentumRow {
  poolAddress: string;
  poolName: string;
  symbol: string | null;
  priceChange1hPct: number | null;
  priceChange24hPct: number | null;
  volume24hUsd: number | null;
  volume1hUsd: number | null;
  /** (vol1h * 24) / vol24h — >1 means the last hour runs hot vs the day's pace. */
  volumePace: number | null;
  /** buys / (buys + sells) over 24h, 0..1. */
  buyShare: number | null;
  liquidityUsd: number | null;
  source: string;
}

export interface StratumStats {
  sampled: number;
  mintReadable: number;
  mintActivePct: number | null;
  freezeActivePct: number | null;
  top10Known: number;
  medianTop10Pct: number | null;
  medianLiquidityUsd: number | null;
}

export interface RiskLandscape {
  sampled: number;
  mintReadable: number;
  mintActivePct: number | null;
  freezeActivePct: number | null;
  top10Known: number;
  top10Buckets: { label: string; count: number }[];
  medianTop10Pct: number | null;
  medianLiquidityUsd: number | null;
  medianGtScore: number | null;
  byStratum: { fresh: StratumStats; seasoned: StratumStats };
  entries: RiskSampleEntry[];
  source: string;
}

export interface LiquidityConcentration {
  trackedPools: number;
  totalVolume24hUsd: number | null;
  totalLiquidityUsd: number | null;
  top5VolumeSharePct: number | null;
  top10VolumeSharePct: number | null;
  top10LiquiditySharePct: number | null;
  dexShare: { dexId: string; pools: number; volumeSharePct: number | null; liquiditySharePct: number | null }[];
  topPools: { poolName: string; symbol: string | null; volume24hUsd: number | null; volumeSharePct: number | null; liquidityUsd: number | null }[];
  source: string;
}

export interface HeadlineMetrics {
  at: string;
  solPriceUsd: number | null;
  launchesPerHour: number | null;
  categoryBreadthUpPct: number | null;
  mintActivePct: number | null;
  trackedVolume24hUsd: number | null;
  top10VolumeSharePct: number | null;
}

export interface PulseSnapshot {
  at: string;
  demoData: boolean;
  durationMs: number;
  solPriceUsd: number | null;
  solPriceSource: string;
  rotation: CategoryRotation;
  launchFlow: LaunchFlow;
  cohorts: CohortComparison;
  momentum: MomentumRow[];
  risk: RiskLandscape;
  concentration: LiquidityConcentration;
  /** Plain-language, data-grounded takeaways; each cites its figures. */
  insights: { title: string; body: string; source: string }[];
  sources: string[];
}

export interface PulseState {
  lastSnapshotAt: string | null;
  demoData: boolean;
  snapshot: PulseSnapshot | null;
  history: HeadlineMetrics[];
  snapshotCount: number;
}
