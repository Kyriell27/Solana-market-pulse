import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCategories, parsePoolsResponse, parseTokenInfo, parseTopHolders } from "../src/coingecko.js";
import { parseLargestAccounts, parseMintInfo } from "../src/solana.js";

const POOLS_JSON = {
  data: [
    {
      id: "solana_PoolAddr111",
      attributes: {
        address: "PoolAddr111",
        name: "AAA / SOL",
        base_token_price_usd: "0.0012",
        reserve_in_usd: "54321.5",
        fdv_usd: "1200000",
        market_cap_usd: "900000",
        volume_usd: { h24: "250000", h1: "20000" },
        price_change_percentage: { h1: "4.5", h24: "-12.3" },
        transactions: { h24: { buys: 300, sells: 200 } },
        pool_created_at: "2026-12-11T00:30:00Z",
      },
      relationships: {
        base_token: { data: { id: "solana_TokenAddr222" } },
        dex: { data: { id: "raydium" } },
      },
    },
  ],
  included: [
    { id: "solana_TokenAddr222", attributes: { address: "TokenAddr222", symbol: "AAA", name: "Alpha" } },
  ],
};

test("parsePoolsResponse maps live onchain shape", () => {
  const pools = parsePoolsResponse(POOLS_JSON, "trending_pools", "src");
  assert.equal(pools.length, 1);
  const p = pools[0];
  assert.equal(p.baseTokenAddress, "TokenAddr222");
  assert.equal(p.baseTokenSymbol, "AAA");
  assert.equal(p.liquidityUsd, 54321.5);
  assert.equal(p.volume1hUsd, 20000);
  assert.equal(p.buys24h, 300);
  assert.equal(p.dexId, "raydium");
  assert.equal(p.source, "src");
});

test("parsePoolsResponse skips rows without a base token", () => {
  const pools = parsePoolsResponse({ data: [{ id: "x", attributes: {} }] }, "new_pools", "src");
  assert.equal(pools.length, 0);
});

test("parseCategories maps rows and keeps nulls", () => {
  const rows = parseCategories(
    [
      { id: "meme-token", name: "Meme", market_cap: 100, market_cap_change_24h: 2.5, volume_24h: 50, top_3_coins_id: ["a", "b"] },
      { id: "solana-ecosystem", name: "Solana Ecosystem", market_cap: 200, market_cap_change_24h: null, volume_24h: 10 },
      { name: "no id" },
    ],
    "src",
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0].marketCapChange24hPct, 2.5);
  assert.deepEqual(rows[0].topCoins, ["a", "b"]);
  assert.equal(rows[1].marketCapChange24hPct, null);
});

test("parseTopHolders handles live shape and excludes LP rows", () => {
  const json = {
    data: {
      attributes: {
        holders: [
          { rank: 1, address: "LPpool", label: "LP", amount: "500", percentage: 40 },
          { rank: 2, address: "Whale1", label: null, amount: "300", percentage: 30 },
          { rank: 3, address: "Whale2", label: null, amount: "100", percentage: 10 },
        ],
      },
    },
  };
  const h = parseTopHolders(json, "src");
  assert.ok(h);
  assert.equal(h.top1Pct, 30); // LP 40% excluded
  assert.equal(h.top10Pct, 40);
  assert.equal(h.holderRows, 2);
});

test("parseTopHolders returns null on empty payload", () => {
  assert.equal(parseTopHolders({ data: { attributes: { holders: [] } } }, "src"), null);
  assert.equal(parseTopHolders({}, "src"), null);
});

test("parseTokenInfo maps gt_score and categories", () => {
  const info = parseTokenInfo(
    { data: { attributes: { address: "X", symbol: "AAA", gt_score: 72.5, categories: ["meme-token"], total_reserve_in_usd: "1000" } } },
    "src",
  );
  assert.ok(info);
  assert.equal(info.gtScore, 72.5);
  assert.deepEqual(info.categories, ["meme-token"]);
  assert.equal(info.totalReserveUsd, 1000);
});

test("parseMintInfo reads authorities and supply", () => {
  const json = {
    result: {
      value: {
        data: {
          parsed: {
            info: { mintAuthority: "Auth111", freezeAuthority: null, supply: "1000000000", decimals: 6 },
          },
        },
      },
    },
  };
  const m = parseMintInfo(json, "MintAddr", "src");
  assert.ok(m);
  assert.equal(m.mintAuthority, "Auth111");
  assert.equal(m.freezeAuthority, null);
  assert.equal(m.supplyUi, 1000);
});

test("parseMintInfo returns null for non-mint accounts", () => {
  assert.equal(parseMintInfo({ result: { value: null } }, "X", "src"), null);
});

test("parseLargestAccounts computes percentages from supply", () => {
  const json = {
    result: {
      value: [
        { address: "A", uiAmount: 250 },
        { address: "B", uiAmount: 100 },
      ],
    },
  };
  const h = parseLargestAccounts(json, 1000, "src");
  assert.ok(h);
  assert.equal(h.top1Pct, 25);
  assert.equal(h.top10Pct, 35);
});
