/** Pulse state persistence (data/state.json). Demo and live state never mix. */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { dataDir } from "./paths.js";
import type { PulseState } from "./types.js";

const DATA_DIR = dataDir();
const STATE_PATH = join(DATA_DIR, "state.json");

export function freshState(demoData: boolean): PulseState {
  return {
    lastSnapshotAt: null,
    demoData,
    snapshot: null,
    history: [],
    snapshotCount: 0,
  };
}

export function loadState(demoData: boolean): PulseState {
  try {
    if (existsSync(STATE_PATH)) {
      const parsed = JSON.parse(readFileSync(STATE_PATH, "utf8")) as PulseState;
      if (parsed.demoData === demoData && Array.isArray(parsed.history)) return parsed;
    }
  } catch {
    // Corrupt state file: start fresh rather than crash.
  }
  return freshState(demoData);
}

export function saveState(state: PulseState): void {
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(STATE_PATH, JSON.stringify(state, null, 2));
}
