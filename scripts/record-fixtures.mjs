// Record real CoinGecko + Solana RPC responses as demo fixtures.
// Usage: COINGECKO_API_KEY=<key> COINGECKO_PLAN=pro node scripts/record-fixtures.mjs
// The recorded responses are real API output captured at meta.recordedAt;
// demo mode labels every figure derived from them as demo data.

import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const FIX = join(ROOT, "fixtures");
mkdirSync(FIX, { recursive: true });

const KEY = process.env.COINGECKO_API_KEY;
if (!KEY) { console.error("COINGECKO_API_KEY required"); process.exit(1); }
const PLAN = (process.env.COINGECKO_PLAN ?? "pro").toLowerCase();
const BASE = PLAN === "pro" ? "https://pro-api.coingecko.com/api/v3" : "https://api.coingecko.com/api/v3";
const HEADER = PLAN === "pro" ? "x-cg-pro-api-key" : "x-cg-demo-api-key";
const RPC = process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function cg(path) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(`${BASE}${path}`, { headers: { [HEADER]: KEY, accept: "application/json" } });
    if (res.status === 429 || res.status >= 500) { await sleep(1000 * 2 ** attempt); continue; }
    if (!res.ok) throw new Error(`CoinGecko HTTP ${res.status} ${path}`);
    return res.json();
  }
  throw new Error(`CoinGecko failed: ${path}`);
}

async function rpc(method, params) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(RPC, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    if (res.status === 429 || res.status >= 500) { await sleep(1000 * 2 ** attempt); continue; }
    if (!res.ok) throw new Error(`RPC HTTP ${res.status} ${method}`);
    return res.json();
  }
  throw new Error(`RPC failed: ${method}`);
}

function mergePages(pages) {
  const data = [];
  const included = new Map();
  const seen = new Set();
  for (const page of pages) {
    for (const item of page.data ?? []) {
      if (!seen.has(item.id)) { seen.add(item.id); data.push(item); }
    }
    for (const inc of page.included ?? []) if (inc?.id) included.set(inc.id, inc);
  }
  return { data, included: [...included.values()] };
}

function save(name, obj) {
  writeFileSync(join(FIX, name), JSON.stringify(obj));
  console.log(`saved fixtures/${name}`);
}

const recordedAt = new Date().toISOString();
console.log(`Recording fixtures at ${recordedAt}`);

save("categories.json", await cg("/coins/categories"));
save("trending_pools.json", await cg("/onchain/networks/solana/trending_pools"));
save("simple_price.json", await cg("/simple/price?ids=solana&vs_currencies=usd"));

const newPages = [];
for (let p = 1; p <= 10; p++) newPages.push(await cg(`/onchain/networks/solana/new_pools?page=${p}`));
const newPools = mergePages(newPages);
save("new_pools.json", newPools);

const freshPages = [];
for (let p = 1; p <= 2; p++) {
  freshPages.push(await cg(`/onchain/pools/megafilter?networks=solana&sort=h24_volume_usd_desc&pool_created_hour_min=0&pool_created_hour_max=1&page=${p}`));
}
save("cohort_fresh.json", mergePages(freshPages));

const survivorPages = [];
for (let p = 1; p <= 3; p++) {
  survivorPages.push(await cg(`/onchain/pools/megafilter?networks=solana&sort=h24_volume_usd_desc&pool_created_hour_min=24&pool_created_hour_max=72&reserve_in_usd_min=10000&page=${p}`));
}
save("cohort_survivors.json", mergePages(survivorPages));

// Risk sample: 15 newest unique base tokens (fresh stratum) + 15 unique
// survivor-cohort tokens (seasoned stratum; holder indexing lags token age,
// so concentration data exists for the seasoned stratum).
const included = new Map((newPools.included ?? []).map((i) => [i.id, i]));
const sampleTokens = [];
const seenTok = new Set();
for (const item of newPools.data) {
  const rel = item?.relationships?.base_token?.data?.id;
  const addr = included.get(rel)?.attributes?.address ?? (rel ? rel.replace(/^solana_/, "") : null);
  if (addr && !seenTok.has(addr)) { seenTok.add(addr); sampleTokens.push(addr); }
  if (sampleTokens.length >= 15) break;
}
const survivorMerged = mergePages(survivorPages);
for (const item of survivorMerged.data) {
  const rel = item?.relationships?.base_token?.data?.id;
  const addr = rel ? rel.replace(/^solana_/, "") : null;
  if (addr && !seenTok.has(addr)) { seenTok.add(addr); sampleTokens.push(addr); }
  if (sampleTokens.length >= 30) break;
}
console.log(`risk sample tokens: ${sampleTokens.length}`);

const tokens = {};
const topHolders = {};
const mintInfo = {};
const largestAccounts = {};
for (const addr of sampleTokens) {
  try { tokens[addr] = await cg(`/onchain/networks/solana/tokens/${addr}/info`); } catch { /* keep absent */ }
  try { topHolders[addr] = await cg(`/onchain/networks/solana/tokens/${addr}/top_holders`); } catch { /* keep absent */ }
  try { mintInfo[addr] = await rpc("getAccountInfo", [addr, { encoding: "jsonParsed" }]); } catch { /* keep absent */ }
  try { largestAccounts[addr] = await rpc("getTokenLargestAccounts", [addr]); } catch { /* keep absent */ }
  await sleep(120);
}
save("tokens.json", tokens);
save("top_holders.json", topHolders);
save("solana_rpc.json", { mintInfo, largestAccounts });

save("meta.json", {
  recordedAt,
  note: "Real CoinGecko Analyst API + Solana mainnet RPC responses recorded for Pulse demo mode. new_pools merges pages 1-10; cohorts merge megafilter pages. Demo mode labels all derived figures as demo data.",
  riskSampleTokens: sampleTokens.length,
});
console.log("done");
