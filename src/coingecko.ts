/**
 * CoinGecko market-data provider for Pulse.
 *
 * Live mode talks to the real CoinGecko API:
 *  - Analyst/pro keys: https://pro-api.coingecko.com/api/v3 (x-cg-pro-api-key)
 *  - Demo keys:        https://api.coingecko.com/api/v3     (x-cg-demo-api-key)
 *
 * Demo mode serves bundled recorded fixtures from /fixtures so the whole
 * product runs with zero setup. Fixture figures are labeled demo data.
 *
 * Endpoints used (network id "solana"):
 *  - GET /coins/categories                                    (rotation)
 *  - GET /onchain/networks/solana/trending_pools              (momentum, concentration)
 *  - GET /onchain/networks/solana/new_pools?page=N            (launch flow, risk sample)
 *  - GET /onchain/pools/megafilter?networks=solana...         (age cohorts; Analyst plan)
 *  - GET /onchain/networks/solana/tokens/{address}/info       (risk sample)
 *  - GET /onchain/networks/solana/tokens/{address}/top_holders (risk sample)
 *  - GET /simple/price?ids=solana                             (header context)
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fixturesDir } from "./paths.js";
import type { PulseConfig } from "./config.js";
import type {
  CategoryRow,
  HolderConcentration,
  PoolSnapshot,
  TokenInfo,
} from "./types.js";

const FIXTURES_DIR = fixturesDir();

export function num(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = typeof v === "number" ? v : Number.parseFloat(String(v));
  return Number.isFinite(n) ? n : null;
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

/** Parse a CoinGecko onchain pools response (trending/new/megafilter). */
export function parsePoolsResponse(
  json: any,
  via: PoolSnapshot["discoveredVia"],
  source: string,
): PoolSnapshot[] {
  const included = new Map<string, any>();
  for (const inc of json?.included ?? []) {
    if (inc?.id) included.set(inc.id, inc);
  }
  const pools: PoolSnapshot[] = [];
  for (const item of json?.data ?? []) {
    const a = item?.attributes ?? {};
    const baseRel = item?.relationships?.base_token?.data?.id as string | undefined;
    const baseToken = baseRel ? included.get(baseRel) : undefined;
    const baseAddr =
      str(baseToken?.attributes?.address) ??
      (baseRel ? baseRel.replace(/^solana_/, "") : null);
    if (!baseAddr) continue;
    const tx = a.transactions?.h24 ?? {};
    pools.push({
      poolAddress: str(a.address) ?? String(item.id ?? "").replace(/^solana_/, ""),
      poolName: str(a.name) ?? "Unknown pool",
      dexId: str(item?.relationships?.dex?.data?.id),
      baseTokenAddress: baseAddr,
      baseTokenSymbol: str(baseToken?.attributes?.symbol),
      baseTokenName: str(baseToken?.attributes?.name),
      priceUsd: num(a.base_token_price_usd),
      liquidityUsd: num(a.reserve_in_usd),
      fdvUsd: num(a.fdv_usd),
      marketCapUsd: num(a.market_cap_usd),
      volume24hUsd: num(a.volume_usd?.h24),
      volume1hUsd: num(a.volume_usd?.h1),
      priceChange1hPct: num(a.price_change_percentage?.h1),
      priceChange24hPct: num(a.price_change_percentage?.h24),
      buys24h: num(tx.buys),
      sells24h: num(tx.sells),
      poolCreatedAt: str(a.pool_created_at),
      discoveredVia: via,
      source,
    });
  }
  return pools;
}

/** Parse GET /coins/categories (full list, ~785 rows). */
export function parseCategories(json: any, source: string): CategoryRow[] {
  if (!Array.isArray(json)) return [];
  return json
    .filter((c: any) => typeof c?.id === "string")
    .map((c: any) => ({
      categoryId: String(c.id),
      categoryName: str(c.name) ?? String(c.id),
      marketCapUsd: num(c.market_cap),
      marketCapChange24hPct: num(c.market_cap_change_24h),
      volume24hUsd: num(c.volume_24h),
      topCoins: Array.isArray(c.top_3_coins_id)
        ? c.top_3_coins_id.slice(0, 3).filter((x: unknown) => typeof x === "string")
        : [],
      source,
    }));
}

/** Parse GET /onchain/networks/solana/tokens/{address}/info */
export function parseTokenInfo(json: any, source: string): TokenInfo | null {
  const a = json?.data?.attributes;
  if (!a) return null;
  const cats = Array.isArray(a.categories)
    ? a.categories.filter((c: unknown) => typeof c === "string")
    : [];
  return {
    address: str(a.address) ?? "",
    name: str(a.name),
    symbol: str(a.symbol),
    priceUsd: num(a.price_usd),
    fdvUsd: num(a.fdv_usd),
    marketCapUsd: num(a.market_cap_usd),
    totalReserveUsd: num(a.total_reserve_in_usd),
    volume24hUsd: num(a.volume_usd?.h24),
    gtScore: num(a.gt_score),
    categories: cats,
    source,
  };
}

/** Parse GET /onchain/networks/solana/tokens/{address}/top_holders */
export function parseTopHolders(json: any, source: string): HolderConcentration | null {
  // Live Analyst shape: data.attributes.holders[] {rank,address,label,amount,percentage}
  // Recorded-fixture shape: data[] rows with attributes{address,amount,percentage}
  const liveRows = json?.data?.attributes?.holders;
  const rows = Array.isArray(liveRows) ? liveRows : json?.data;
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const parsed = rows.map((r: any) => ({
    percentage: num(r?.percentage ?? r?.attributes?.percentage),
    label: typeof r?.label === "string" ? r.label : null,
  }));
  // LP pool positions are locked liquidity, not dump-risk wallets; the live
  // API labels them "LP". Exclude them from concentration figures.
  const pcts = parsed
    .filter((h) => h.label !== "LP")
    .map((h) => h.percentage)
    .filter((p): p is number => p !== null);
  if (pcts.length === 0) return null;
  return {
    top1Pct: Math.max(...pcts),
    top10Pct: pcts.slice(0, 10).reduce((s, p) => s + p, 0),
    holderRows: pcts.length,
    source,
  };
}

export interface MarketDataProvider {
  readonly demoData: boolean;
  getCategories(): Promise<CategoryRow[]>;
  getTrendingPools(): Promise<PoolSnapshot[]>;
  /** New pools across `pages` pages (20 pools/page), newest first. */
  getNewPools(pages: number): Promise<PoolSnapshot[]>;
  /** Age-cohort pools via megafilter; degrades to [] when unavailable. */
  getCohortPools(minHours: number, maxHours: number, minReserveUsd: number, pages: number): Promise<PoolSnapshot[]>;
  getTokenInfo(address: string): Promise<TokenInfo | null>;
  getTopHolders(address: string): Promise<HolderConcentration | null>;
  getSolPriceUsd(): Promise<{ priceUsd: number | null; source: string }>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class LiveCoinGeckoProvider implements MarketDataProvider {
  readonly demoData = false;
  constructor(private cfg: PulseConfig) {}

  private async get(path: string): Promise<any> {
    const url = `${this.cfg.coingeckoBaseUrl}${path}`;
    const headers: Record<string, string> = { accept: "application/json" };
    if (this.cfg.coingeckoApiKey) {
      headers[this.cfg.coingeckoPlan === "pro" ? "x-cg-pro-api-key" : "x-cg-demo-api-key"] =
        this.cfg.coingeckoApiKey;
    }
    let lastError: unknown = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) });
        if (res.status === 429 || res.status >= 500) {
          lastError = new Error(`CoinGecko HTTP ${res.status} for ${path}`);
          await sleep(800 * 2 ** attempt);
          continue;
        }
        if (!res.ok) throw new Error(`CoinGecko HTTP ${res.status} for ${path}`);
        return await res.json();
      } catch (err) {
        lastError = err;
        await sleep(500 * 2 ** attempt);
      }
    }
    throw lastError instanceof Error ? lastError : new Error(`CoinGecko request failed: ${path}`);
  }

  async getCategories(): Promise<CategoryRow[]> {
    const src = "CoinGecko GET /coins/categories";
    return parseCategories(await this.get("/coins/categories"), src);
  }

  async getTrendingPools(): Promise<PoolSnapshot[]> {
    const src = "CoinGecko GET /onchain/networks/solana/trending_pools";
    return parsePoolsResponse(await this.get("/onchain/networks/solana/trending_pools"), "trending_pools", src);
  }

  async getNewPools(pages: number): Promise<PoolSnapshot[]> {
    const src = "CoinGecko GET /onchain/networks/solana/new_pools (paginated)";
    const out: PoolSnapshot[] = [];
    const seen = new Set<string>();
    for (let page = 1; page <= pages; page++) {
      const pools = parsePoolsResponse(
        await this.get(`/onchain/networks/solana/new_pools?page=${page}`),
        "new_pools",
        src,
      );
      if (pools.length === 0) break;
      for (const p of pools) {
        if (!seen.has(p.poolAddress)) {
          seen.add(p.poolAddress);
          out.push(p);
        }
      }
    }
    return out;
  }

  async getCohortPools(minHours: number, maxHours: number, minReserveUsd: number, pages: number): Promise<PoolSnapshot[]> {
    // Megafilter is an Analyst-plan endpoint; degrade gracefully when unavailable.
    const src = `CoinGecko GET /onchain/pools/megafilter (networks=solana, age ${minHours}–${maxHours}h, reserve ≥ $${minReserveUsd})`;
    const out: PoolSnapshot[] = [];
    const seen = new Set<string>();
    try {
      for (let page = 1; page <= pages; page++) {
        const q = new URLSearchParams({
          networks: "solana",
          sort: "h24_volume_usd_desc",
          pool_created_hour_min: String(minHours),
          pool_created_hour_max: String(maxHours),
          reserve_in_usd_min: String(minReserveUsd),
          page: String(page),
        });
        const pools = parsePoolsResponse(await this.get(`/onchain/pools/megafilter?${q}`), "megafilter", src);
        if (pools.length === 0) break;
        for (const p of pools) {
          if (!seen.has(p.poolAddress)) {
            seen.add(p.poolAddress);
            out.push(p);
          }
        }
      }
    } catch {
      return out;
    }
    return out;
  }

  async getTokenInfo(address: string): Promise<TokenInfo | null> {
    const src = `CoinGecko GET /onchain/networks/solana/tokens/${address}/info`;
    try {
      return parseTokenInfo(await this.get(`/onchain/networks/solana/tokens/${address}/info`), src);
    } catch {
      return null;
    }
  }

  async getTopHolders(address: string): Promise<HolderConcentration | null> {
    const src = `CoinGecko GET /onchain/networks/solana/tokens/${address}/top_holders`;
    try {
      return parseTopHolders(await this.get(`/onchain/networks/solana/tokens/${address}/top_holders`), src);
    } catch {
      return null;
    }
  }

  async getSolPriceUsd(): Promise<{ priceUsd: number | null; source: string }> {
    const src = "CoinGecko GET /simple/price?ids=solana&vs_currencies=usd";
    try {
      const json = await this.get("/simple/price?ids=solana&vs_currencies=usd");
      return { priceUsd: num(json?.solana?.usd), source: src };
    } catch {
      return { priceUsd: null, source: src };
    }
  }
}

function loadFixture(name: string): any {
  return JSON.parse(readFileSync(join(FIXTURES_DIR, name), "utf8"));
}

export class FixtureCoinGeckoProvider implements MarketDataProvider {
  readonly demoData = true;
  private tokens = loadFixture("tokens.json");
  private topHolders = loadFixture("top_holders.json");
  private simplePrice = loadFixture("simple_price.json");

  async getCategories(): Promise<CategoryRow[]> {
    return parseCategories(loadFixture("categories.json"),
      "DEMO fixture: recorded CoinGecko GET /coins/categories");
  }

  async getTrendingPools(): Promise<PoolSnapshot[]> {
    return parsePoolsResponse(loadFixture("trending_pools.json"), "trending_pools",
      "DEMO fixture: recorded CoinGecko GET /onchain/networks/solana/trending_pools");
  }

  async getNewPools(_pages: number): Promise<PoolSnapshot[]> {
    return parsePoolsResponse(loadFixture("new_pools.json"), "new_pools",
      "DEMO fixture: recorded CoinGecko GET /onchain/networks/solana/new_pools (paginated)");
  }

  async getCohortPools(minHours: number, _maxHours: number, _minReserveUsd: number, _pages: number): Promise<PoolSnapshot[]> {
    const file = minHours >= 24 ? "cohort_survivors.json" : "cohort_fresh.json";
    return parsePoolsResponse(loadFixture(file), "megafilter",
      `DEMO fixture: recorded CoinGecko GET /onchain/pools/megafilter (age ${minHours}h+)`);
  }

  async getTokenInfo(address: string): Promise<TokenInfo | null> {
    const raw = this.tokens[address];
    if (!raw) return null;
    return parseTokenInfo(raw, `DEMO fixture: recorded CoinGecko GET /onchain/networks/solana/tokens/${address}/info`);
  }

  async getTopHolders(address: string): Promise<HolderConcentration | null> {
    const raw = this.topHolders[address];
    if (!raw) return null;
    return parseTopHolders(raw, `DEMO fixture: recorded CoinGecko GET /onchain/networks/solana/tokens/${address}/top_holders`);
  }

  async getSolPriceUsd(): Promise<{ priceUsd: number | null; source: string }> {
    return { priceUsd: num(this.simplePrice?.solana?.usd), source: "DEMO fixture: recorded CoinGecko GET /simple/price" };
  }
}

export function createMarketDataProvider(cfg: PulseConfig): MarketDataProvider {
  return cfg.demoMode ? new FixtureCoinGeckoProvider() : new LiveCoinGeckoProvider(cfg);
}
