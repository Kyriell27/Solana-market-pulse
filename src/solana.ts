/**
 * Solana JSON-RPC provider — Pulse's onchain ground truth for the risk
 * landscape: whether a sampled token's mint/freeze authority is still live
 * is read directly from the mint account, independent of any aggregator.
 *
 * Methods used:
 *  - getAccountInfo (jsonParsed) on the mint: mint/freeze authority, supply
 *  - getTokenLargestAccounts: holder-concentration fallback
 *
 * Default RPC: https://api.mainnet-beta.solana.com (override SOLANA_RPC_URL).
 * Demo mode serves recorded RPC responses from fixtures/solana_rpc.json.
 * Pulse only ever reads Solana — it never signs or sends transactions.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fixturesDir } from "./paths.js";
import type { PulseConfig } from "./config.js";
import type { HolderConcentration, MintSecurity } from "./types.js";
import { num } from "./coingecko.js";

const FIXTURES_DIR = fixturesDir();

/** Parse a jsonParsed getAccountInfo response for a mint account. */
export function parseMintInfo(json: any, mintAddress: string, source: string): MintSecurity | null {
  const info = json?.result?.value?.data?.parsed?.info;
  if (!info) return null;
  const decimals = num(info.decimals);
  const supplyRaw = num(info.supply);
  return {
    mintAddress,
    mintAuthority: typeof info.mintAuthority === "string" ? info.mintAuthority : null,
    freezeAuthority: typeof info.freezeAuthority === "string" ? info.freezeAuthority : null,
    supplyUi: supplyRaw !== null && decimals !== null ? supplyRaw / 10 ** decimals : null,
    decimals,
    source,
  };
}

/** Parse getTokenLargestAccounts into a concentration summary (needs supply for %). */
export function parseLargestAccounts(
  json: any,
  supplyUi: number | null,
  source: string,
): HolderConcentration | null {
  const rows = json?.result?.value;
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const pcts = rows
    .map((r: any) => {
      const ui = num(r?.uiAmount) ?? num(r?.uiAmountString);
      return ui !== null && supplyUi !== null && supplyUi > 0 ? (ui / supplyUi) * 100 : null;
    })
    .filter((p): p is number => p !== null);
  if (pcts.length === 0) return null;
  return {
    top1Pct: Math.max(...pcts),
    top10Pct: pcts.slice(0, 10).reduce((s, p) => s + p, 0),
    holderRows: pcts.length,
    source,
  };
}

export interface SolanaProvider {
  readonly demoData: boolean;
  getMintSecurity(mintAddress: string): Promise<MintSecurity | null>;
  getHolderConcentration(mintAddress: string, supplyUi: number | null): Promise<HolderConcentration | null>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class LiveSolanaProvider implements SolanaProvider {
  readonly demoData = false;
  constructor(private cfg: PulseConfig) {}

  private async rpc(method: string, params: unknown[]): Promise<any> {
    let lastError: unknown = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(this.cfg.solanaRpcUrl, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
          signal: AbortSignal.timeout(20_000),
        });
        if (res.status === 429 || res.status >= 500) {
          lastError = new Error(`Solana RPC HTTP ${res.status} (${method})`);
          await sleep(800 * 2 ** attempt);
          continue;
        }
        if (!res.ok) throw new Error(`Solana RPC HTTP ${res.status} (${method})`);
        const json = await res.json();
        // The public RPC rate-limits per method with a JSON-RPC 429 error
        // (getTokenLargestAccounts especially); treat it as retryable.
        if (json?.error?.code === 429) {
          lastError = new Error(`Solana RPC 429 (${method})`);
          await sleep(1500 * 2 ** attempt);
          continue;
        }
        if (json?.error) throw new Error(`Solana RPC error ${json.error.code}: ${json.error.message}`);
        return json;
      } catch (err) {
        lastError = err;
        await sleep(500 * 2 ** attempt);
      }
    }
    throw lastError instanceof Error ? lastError : new Error(`Solana RPC failed: ${method}`);
  }

  async getMintSecurity(mintAddress: string): Promise<MintSecurity | null> {
    const src = `Solana RPC getAccountInfo(${mintAddress}) via ${this.cfg.solanaRpcUrl}`;
    try {
      const json = await this.rpc("getAccountInfo", [mintAddress, { encoding: "jsonParsed" }]);
      return parseMintInfo(json, mintAddress, src);
    } catch {
      return null;
    }
  }

  async getHolderConcentration(mintAddress: string, supplyUi: number | null): Promise<HolderConcentration | null> {
    const src = `Solana RPC getTokenLargestAccounts(${mintAddress}) via ${this.cfg.solanaRpcUrl}`;
    try {
      const json = await this.rpc("getTokenLargestAccounts", [mintAddress]);
      return parseLargestAccounts(json, supplyUi, src);
    } catch {
      return null;
    }
  }
}

export class FixtureSolanaProvider implements SolanaProvider {
  readonly demoData = true;
  private rpc = JSON.parse(readFileSync(join(FIXTURES_DIR, "solana_rpc.json"), "utf8"));

  async getMintSecurity(mintAddress: string): Promise<MintSecurity | null> {
    const raw = this.rpc?.mintInfo?.[mintAddress];
    if (!raw) return null;
    return parseMintInfo(raw, mintAddress, `DEMO fixture: recorded Solana RPC getAccountInfo(${mintAddress})`);
  }

  async getHolderConcentration(mintAddress: string, supplyUi: number | null): Promise<HolderConcentration | null> {
    const raw = this.rpc?.largestAccounts?.[mintAddress];
    if (!raw) return null;
    return parseLargestAccounts(raw, supplyUi, `DEMO fixture: recorded Solana RPC getTokenLargestAccounts(${mintAddress})`);
  }
}

export function createSolanaProvider(cfg: PulseConfig): SolanaProvider {
  return cfg.demoMode ? new FixtureSolanaProvider() : new LiveSolanaProvider(cfg);
}
