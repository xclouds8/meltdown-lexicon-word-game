// scoring.js — points, combo, and the stale-word rule.
//
// points = (sum of letter values + length bonus + tile bonuses) x combo.
// Letter values are Scrabble-like (see words.js). Length bonus is
// (len - 2) x 5. Volatile tiles pay double their letter value. A Lead tile
// in a 5+ letter word adds +15. Spending a rotten tile adds +10 per tile.
// Combo x1–x8: +1 per consecutive valid word, capped at x8; it breaks on
// an invalid word or a newly rotten tile. Stale rule: repeating a word, or
// playing an anagram of one already played, restores HALF stability.

import { letterValue } from './words.js';

export const MAX_COMBO = 8;
export const ROTTEN_SPEND_BONUS = 10;
export const LEAD_BONUS = 15;

export function sortedLetters(word) {
  return [...word].sort().join('');
}

// True when `word` was already played, or is an anagram of a played word.
export function isStale(word, playedWords) {
  const key = sortedLetters(word);
  return playedWords.some((w) => w === word || sortedLetters(w) === key);
}

// Score one valid word. `used` is the list of tiles spent, in word order,
// each with { letter, type, rotten, assigned }.
// opts: { leadLining } — Lead tiles worth double points.
export function scoreWord(word, used, combo, opts = {}) {
  let letterSum = 0;
  let leadBonus = 0;
  let rottenBonus = 0;
  let volatileCount = 0;
  for (const t of used) {
    const ch = t.type === 'wild' ? (t.assigned || 'A') : t.letter;
    let v = letterValue(ch);
    if (t.type === 'volatile') {
      v *= 2;
      volatileCount++;
    }
    if (t.type === 'lead') {
      if (opts.leadLining) v *= 2;
      if (word.length >= 5) leadBonus += 15;
    }
    if (t.rotten) rottenBonus += ROTTEN_SPEND_BONUS;
    letterSum += v;
  }
  const lengthBonus = (word.length - 2) * 5;
  const base = letterSum + lengthBonus + leadBonus + rottenBonus;
  const points = base * combo;
  return { points, base, letterSum, lengthBonus, leadBonus, rottenBonus, volatileCount };
}
