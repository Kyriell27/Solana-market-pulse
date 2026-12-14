# Pulse — Solana Market Analytics

> **Built during the Long Tail hackathon (from 11 Dec 2026)** for the
> "Long Tail: Analytics, Data & Media with Coingecko Data" track on
> Superteam Earn. Market data by CoinGecko. Mint/freeze ground truth via
> Solana JSON-RPC.

![Pulse overview](docs/screenshots/overview.png)

## The question Pulse answers

Solana launches roughly **2,300 new pools an hour**. Almost all of them are
dust within a day. Traders, researchers, and newsletter writers keep asking
the same market-wide questions — *Where is money rotating? How fast are
launches coming, and what do they look like? Which pools have real momentum
right now? How dangerous is the fresh-launch cohort, really? Where is
liquidity concentrated?* — and answering any one of them by hand means
stitching together category tables, pool lists, holder data, and RPC checks
across five tabs.

Pulse computes those answers from live CoinGecko data plus Solana RPC
ground truth, refreshes them on a schedule, and writes the takeaways in
plain language with every figure traceable to its endpoint:

- **Category rotation** — 24h market-cap moves across all ~785 CoinGecko
  categories, ranked with market-cap and volume floors so dust artifacts
  don't masquerade as rotation; breadth and median move included.
- **Launch flow** — measured launch pace from paginated `new_pools`
  (pools/minute over the sampled window), FDV and liquidity distributions,
  and a fresh-vs-survivor cohort comparison via megafilter age bands.
- **Momentum board** — trending pools ranked by excess hourly volume
  (1h volume minus the day's average hour), with volume pace
  ((1h × 24) ÷ 24h) and buy share per pool.
- **Risk landscape** — a two-stratum diligence sample (newest launches +
  24–72h survivors): mint/freeze authority read directly from Solana RPC,
  top-10 holder concentration from CoinGecko `top_holders` (LP positions
  excluded). Holder indexing lags token age, so fresh-launch concentration
  is reported as **unknown**, never estimated.
- **Liquidity concentration** — top-pool share of tracked volume/liquidity
  and DEX split across the tracked universe.
- **Insights** — auto-written, data-grounded takeaways; each cites the exact
  figures and endpoint behind it. No invented numbers: unreadable inputs
  stay labeled unknown.

## Screenshots

Captured from a live snapshot on 14 Dec 2026 against the real CoinGecko
Analyst API and Solana mainnet RPC (LIVE badge in the UI). The demo video
(`docs/demo-video.mp4`, under 3 minutes) walks through that same snapshot.

| Overview & insights | Category rotation |
| --- | --- |
| ![Overview](docs/screenshots/overview.png) | ![Rotation](docs/screenshots/rotation.png) |

| Launch flow | Risk landscape |
| --- | --- |
| ![Launch flow](docs/screenshots/launches.png) | ![Risk landscape](docs/screenshots/risk.png) |

| Momentum board |
| --- |
| ![Momentum](docs/screenshots/momentum.png) |

## Quick start

Requirements: Node.js ≥ 20.

```bash
npm install
npm run dev        # dashboard at http://localhost:4174
```

With **no API key configured**, Pulse runs in **demo mode**: it serves
bundled recorded fixture responses (see `fixtures/`) so the full product —
rotation, launch flow, momentum, risk landscape, concentration, insights —
works with zero setup. Every figure is labeled **demo data** in the UI and
CLI; demo figures are never presented as live market data.

Run one snapshot from the CLI:

```bash
npm run scan
```

### Live mode

Copy `.env.example` to `.env` and set your CoinGecko API key:

```bash
COINGECKO_API_KEY=your_key_here
COINGECKO_PLAN=pro            # pro = Analyst/pro keys, demo = free demo keys
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
```

Then `npm run dev` (dashboard + autonomous snapshots every
`SNAPSHOT_INTERVAL_MINUTES`, default 15) or `npm run scan` (single snapshot).

### Live verification (11 Dec 2026, Analyst key)

Three live snapshots were run end-to-end. The final one
(2026-12-11T01:08:41Z, ~51 s) measured:

- **785 categories tracked, 370 with 24h change data**; breadth 25.7% up,
  median category −1.59%; top gainer Robinhood Chain Meme +197.7% on
  $212M volume.
- **Launch pace ≈2,338 pools/hour** (200 pools sampled over 5.1 minutes);
  median new-pool liquidity $1,327, median FDV $1,817; 86% of sampled
  pools launched under $10k FDV and 29.5% hold under $1k liquidity.
- **Cohorts**: 40 pools launched <1h ago (median liquidity $18,994) vs 60
  sampled 24–72h pools still holding ≥$10k (median $11.89M — megafilter
  returns volume-ranked pools, so this is the most-traded survivor slice,
  labeled as such in the UI).
- **Risk sample: 30 tokens** (15 fresh + 15 seasoned). Mint and freeze
  authority were readable for all 30 via RPC and active for **0%** —
  launchpad-era launches overwhelmingly ship with authorities revoked.
  Holder concentration was readable for 13/15 seasoned tokens (median
  top-10 share 0.39% — survivors' supply is widely dispersed) and 0/15
  fresh tokens, because CoinGecko holder indexing lags token age; Pulse
  reports fresh concentration as unknown.
- **Concentration**: 205 tracked pools, $32.03M tracked 24h volume; the
  top 10 pools carry 84.4% of it (WETH/SOL alone 19.7%).

A fresh live snapshot on 14 Dec 2026 (the one in the demo video and
screenshots) measured: 785 categories tracked, 369 ranked, breadth 64% up,
Quest-to-Earn leading at +56.89%; launch pace ≈1,916 pools/hour (199 pools
over ~6 minutes), median new-pool liquidity $1.3k, 87% of sampled pools
under $10k FDV; risk sample of 30 tokens with mint/freeze authority active
for 0% and median seasoned top-10 share 18.4%; top-10 pools carrying 75%
of $26.71M tracked 24h volume across 211 tracked pools.

Live-shape details the parsers handle: `top_holders` nests rows at
`data.attributes.holders[]` with LP-labeled pool positions (excluded from
concentration math) and returns an empty list for minutes-old tokens;
megafilter responses carry no `included` block, so base-token addresses
come from the relationship id; the public Solana RPC rate-limits
`getTokenLargestAccounts` per method with a JSON-RPC 429, which the client
retries with backoff.

### Tests

```bash
npm test    # 19 tests: API/RPC parsers (incl. live top_holders shape), rotation/launch/momentum/risk/concentration aggregations, insight generation, full demo snapshot
```

## How Coingecko API is used

CoinGecko data is the core of the product — every view is computed from it:

| Endpoint | Role in Pulse |
| --- | --- |
| `GET /coins/categories` | Category rotation: 24h market-cap change, volume, breadth across ~785 categories |
| `GET /onchain/networks/solana/trending_pools` | Momentum board (volume pace, buy share) + tracked-universe concentration |
| `GET /onchain/networks/solana/new_pools?page=N` | Launch flow: measured launch pace, FDV/liquidity distributions; fresh risk stratum |
| `GET /onchain/pools/megafilter?networks=solana…` | Age cohorts (<1h vs 24–72h ≥$10k reserve) for the survival comparison and seasoned risk stratum; degrades gracefully when unavailable |
| `GET /onchain/networks/solana/tokens/{address}/info` | Risk sample: GT score, FDV, reserves per sampled token |
| `GET /onchain/networks/solana/tokens/{address}/top_holders` | Risk sample: top-10 holder concentration (LP-labeled rows excluded) |
| `GET /simple/price?ids=solana` | Header context: SOL price per snapshot |

Auth: Analyst/pro keys use `https://pro-api.coingecko.com/api/v3` with the
`x-cg-pro-api-key` header; demo keys use `https://api.coingecko.com/api/v3`
with `x-cg-demo-api-key` (select via `COINGECKO_PLAN`). Requests retry with
backoff on 429/5xx. Every figure in the UI names the endpoint it came from,
and CoinGecko data is attributed ("Data by CoinGecko") wherever it is shown.

## How Solana is used

Solana JSON-RPC is Pulse's onchain ground truth for the risk landscape —
the checks that decide whether a token *can* be inflated or frozen,
independent of any aggregator:

| RPC method | Role in Pulse |
| --- | --- |
| `getAccountInfo` (jsonParsed) on the mint | Mint authority & freeze authority status (revoked = null), supply, decimals — sampled across fresh and seasoned strata |
| `getTokenLargestAccounts` | Holder-concentration fallback when CoinGecko top-holders has no rows yet (rate-limit-aware retries) |

Default RPC is the public `https://api.mainnet-beta.solana.com`; override
with `SOLANA_RPC_URL`. Pulse only ever **reads** Solana — it never signs or
sends transactions.

## Architecture

```
src/
  config.ts     env config; demo vs live mode selection
  coingecko.ts  CoinGecko provider (live HTTP + recorded-fixture) and parsers
  solana.ts     Solana JSON-RPC provider (live + fixture) and parsers
  analytics.ts  pure aggregations: rotation, launch flow, cohorts, momentum,
                risk landscape, concentration, insight generation
  snapshot.ts   one snapshot cycle: fetch → sample → aggregate → persist
  state.ts      state persistence (data/state.json, headline history)
  server.ts     dashboard server + snapshot scheduler (Express)
  cli.ts        `npm run scan` one-shot snapshot
public/index.html   dashboard SPA (overview, rotation, launches, momentum,
                    risk, liquidity) with inline SVG charts
fixtures/       recorded demo responses (CoinGecko + Solana RPC shapes)
tests/          node:test suites for parsers, aggregations, snapshot
scripts/record-fixtures.mjs   re-record demo fixtures from live APIs
```

One snapshot cycle:

1. **Fetch** — categories, trending pools, 10 pages of new pools, two
   megafilter age cohorts, SOL price (all in parallel).
2. **Sample** — diligence over 30 tokens (15 newest launches + 15 seasoned
   survivors) with bounded concurrency: token info, top holders, RPC mint
   security (largest-accounts fallback).
3. **Aggregate** — compute the five views and the insight lines; every
   figure keeps its source endpoint.
4. **Persist** — write `data/state.json` plus a headline-metrics history
   (launch pace, breadth, mint-active %, concentration) for trend sparklines.

In demo mode the snapshot clock anchors to the fixture recording time so
pool ages in the recorded snapshot stay coherent. In live mode it uses
wall-clock time.

## Methodology notes (what the numbers do and don't claim)

- **Launch pace** is measured, not extrapolated from a daily total: pools
  sampled ÷ minutes spanned by their `pool_created_at` timestamps. The
  window is short (~5 minutes for 200 pools) because Solana launches
  ~35–40 pools a minute; the UI always shows the window next to the pace.
- **Rotation ranking** applies a $10M market-cap floor and a $1M 24h-volume
  floor. Without them, a category whose constituents changed overnight can
  print a fake +90% "move" on $30k of volume.
- **Survivor cohort** is megafilter's volume-ranked slice of 24–72h pools
  holding ≥$10k — a liquidity-retention proxy, not a census of every
  launch. The UI says so wherever the figure appears.
- **Momentum ranking** uses excess hourly volume in dollars (1h volume −
  24h volume ÷ 24). Ranking by pace multiple alone lets a $50 dust pool
  with a 12× freak hour top the board.
- **Risk strata**: holder indexing lags token age (verified live:
  minutes-old tokens return zero holder rows; 24–72h tokens return 10).
  Pulse measures concentration where it exists and reports it unknown
  where it does not.
- **Concentration** covers Pulse's tracked universe (trending + newest
  pools, deepest pool per token), not every Solana pool.

## Demo data honesty

`fixtures/` contains real CoinGecko Analyst API and Solana mainnet RPC
responses recorded on 11 Dec 2026 (`fixtures/meta.json` carries the
recording time; `new_pools` merges pages 1–10, cohorts merge megafilter
pages). Demo mode labels every derived figure as demo data in the UI, CLI,
and source lines, and never mixes demo state with live state. Re-record
fixtures any time with:

```bash
COINGECKO_API_KEY=<key> COINGECKO_PLAN=pro node scripts/record-fixtures.mjs
```

## Configuration

See `.env.example`. Highlights: `COINGECKO_API_KEY`, `COINGECKO_PLAN`
(`pro`|`demo`), `SOLANA_RPC_URL`, `PORT` (default 4174),
`SNAPSHOT_INTERVAL_MINUTES`, `RISK_SAMPLE_SIZE` (default 30),
`NEW_POOL_PAGES` (default 10), `PULSE_DEMO=1` forces demo mode even with a
key set.

## Disclaimer

Pulse is a research analytics tool built for a hackathon. Its aggregates
describe sampled market data at snapshot time; they are heuristics over
public data, not financial advice. Always verify onchain before trading.
