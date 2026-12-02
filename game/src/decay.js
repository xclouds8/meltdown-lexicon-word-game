// decay.js — stability (the reactor core's health, 0–100, starts at 100).
//
// Every submitted word BURNS 5 stability — the reactor consumes fuel per
// word. Words restore stability by length: 3 letters +10, 4 letters +18,
// 5+ letters +30. A stale word (a repeat, or an anagram of a word already
// played) restores HALF. An invalid word burns 5 and restores nothing.
// Each ROTTEN tile drains 3 stability per submitted word until you spend
// it. A NEW RACK costs 10 stability. Stability 0% = MELTDOWN.

export const START_STABILITY = 100;
export const BURN_PER_WORD = 5;
export const ROTTEN_DRAIN = 3;
export const NEW_RACK_COST = 10;
export const CRYO_CORE_BONUS = 15;

// Stability restored by a valid word of `len` letters (stale = half).
export function restoreFor(len, stale) {
  const base = len <= 3 ? 10 : len === 4 ? 18 : 30;
  return stale ? Math.floor(base / 2) : base;
}

export function clampStability(v) {
  return Math.max(0, Math.min(100, v));
}
