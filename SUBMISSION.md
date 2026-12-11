# Pulse — Solana Market Analytics — Superteam submission package

Prepared 2026-12-11. Track: **Long Tail: Analytics, Data & Media with Coingecko Data**
Listing: https://superteam.fun/earn/listing/long-tail-analytics-data-and-media-with-coingecko-data/
Deadline: **15 Dec 2026, 23:59 UTC (16 Dec 06:59 WIB)**. Results 22 Dec 2026.

## Fields to paste on Superteam Earn

**Project title**
```
Pulse — Solana Market Analytics
```

**Pitch (2–3 sentences)**
```
Solana launches roughly 2,300 new pools an hour and almost all of them are dust within a day, yet the market-wide questions — where is money rotating, how fast are launches coming, how dangerous is the fresh cohort, where is liquidity concentrated — still take five tabs to answer by hand. Pulse computes those answers from live CoinGecko data plus Solana RPC ground truth, refreshes them autonomously every 15 minutes, and writes plain-language insights where every figure is traceable to its endpoint. Unreadable inputs stay labeled unknown — no invented numbers.
```

**What it does**
```
- Category rotation: 24h market-cap moves across all ~785 CoinGecko categories, ranked with market-cap/volume floors, with market breadth and median move.
- Launch flow: measured launch pace from paginated new_pools, FDV/liquidity distributions, and a fresh-vs-survivor cohort comparison via megafilter age bands.
- Momentum board: trending pools ranked by excess hourly volume, with volume pace and buy share per pool.
- Risk landscape: a two-stratum sample (newest launches + 24–72h survivors) — mint/freeze authority read directly from Solana RPC, top-10 holder concentration from CoinGecko top_holders (LP excluded). Fresh-launch concentration is reported as unknown because holder indexing lags token age.
- Liquidity concentration: top-pool share of tracked volume/liquidity and DEX split.
- Insights: auto-written takeaways citing the exact figures and endpoint behind each claim.
```

**How CoinGecko API is used**
```
CoinGecko data is the core of every view: /coins/categories for rotation; /onchain/networks/solana/new_pools for launch pace and distributions; /onchain/pools/megafilter for the survivor cohort; /onchain/networks/solana/trending_pools for momentum; /onchain/networks/solana/tokens/{addr}/top_holders for holder concentration; /simple/price for SOL price context. Auth uses the Analyst/pro base (pro-api.coingecko.com, x-cg-pro-api-key) with a demo-key mode (api.coingecko.com, x-cg-demo-api-key). "Data by CoinGecko" is attributed wherever data is shown. With no key configured, Pulse runs in demo mode on bundled recorded fixtures, clearly labeled as demo data.
```

**How Solana is used**
```
Pulse reads Solana mainnet directly via JSON-RPC: getAccountInfo parses mint/freeze authority ground truth for every risk-sample token, and getTokenLargestAccounts is the rate-limit-aware fallback for holder concentration. All market views are Solana-scoped (network id "solana"): pools, launches, cohorts, and concentration are computed over Solana DEX activity. The agent is research-only — it never signs transactions or moves funds.
```

**Live verification (11 Dec 2026, Analyst key)**
```
Three live snapshots ran end-to-end. Final snapshot (2026-12-11T01:08:41Z): 785 categories tracked (370 ranked, breadth 25.7%, top gainer Robinhood Chain Meme +197.7%); launch pace ≈2,338 pools/hour, median new-pool liquidity $1,327, 86% of sampled pools under $10k FDV; risk sample of 30 tokens with mint/freeze authority active for 0%; top-10 pools carry 84.4% of $32.03M tracked volume. 19/19 tests pass; screenshots in docs/screenshots/ were captured from a live run (LIVE badge).
```

**Links**
```
- GitHub repo: https://github.com/Kyriell27/Solana-market-pulse  (public — created by the user; Pulse is pushed automatically once the repo exists and the token scope covers it)
- Demo video (≤3 min): <paste YouTube/Loom/X link after uploading docs/demo-video.mp4>
- Run it: npm install && npm run dev  → http://localhost:4174  (demo mode works with zero setup; live mode via .env, see README)
```

## Submit steps (user, from his Superteam account)

1. Open the listing above → Submit.
2. Paste title, pitch, what-it-does, CoinGecko usage, Solana usage.
3. Paste the GitHub repo link and the demo-video link.
4. Attach/link the screenshots from `docs/screenshots/` if the form asks for images.
5. Submit before **16 Dec 06:59 WIB**. Submit Radar separately on the AI Agents listing.

## Status checklist

- [x] Built during the hackathon (11 Dec 2026), live-verified, 19/19 tests
- [x] README: setup, `.env.example`, How CoinGecko API is used, How Solana is used, screenshots, attribution
- [ ] Public GitHub repo pushed (waiting on repo creation + PAT scope — auto-push check installed)
- [ ] Demo video produced (Mon 14 Dec job) and hosted by user
- [ ] Submitted on Superteam Earn
