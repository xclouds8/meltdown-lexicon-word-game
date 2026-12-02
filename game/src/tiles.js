// tiles.js — the 5 tile types, rot counters, and rack dealing.
//
// LETTER ROT: every tile carries a rot counter. Each submitted word ticks
// down every tile you did NOT use. A tile at 0 turns ROTTEN (red): it
// drains 3 stability per submitted word until you spend it in a word.
// Spending a rotten tile cools it and pays a +10 bonus.

import { drawLetter, findFormableWord, hasVowel } from './words.js';

export const TILE_TYPES = {
  standard: { name: 'STANDARD', desc: 'Rot 4 · normal points' },
  cryo: { name: 'CRYO', desc: 'Rot FROZEN · never ticks' },
  volatile: { name: 'VOLATILE', desc: 'Double points · rots 2x fast' },
  wild: { name: 'WILD', desc: '"?" · type any letter A–Z' },
  lead: { name: 'LEAD', desc: '+15 pts in a 5+ letter word' },
};

export const TILE_TYPE_IDS = ['standard', 'cryo', 'volatile', 'wild', 'lead'];

let nextId = 1;

export function makeTile(letter, type, rotStart) {
  const maxRot = type === 'cryo' ? Infinity : type === 'volatile' ? 2 : rotStart;
  return {
    id: nextId++,
    letter: type === 'wild' ? '?' : letter,
    type,
    rot: maxRot,
    maxRot,
    rotten: false,
    shielded: false,
    assigned: null, // wild tile: letter assigned for the current word
  };
}

// Weighted type roll: mostly standard, specials sprinkled in.
function rollType(rng) {
  const r = rng();
  if (r < 0.60) return 'standard';
  if (r < 0.72) return 'cryo';
  if (r < 0.82) return 'volatile';
  if (r < 0.91) return 'lead';
  return 'wild';
}

// Deal a fresh rack of `n` tiles. Guarantees: at least one vowel, at most
// one Wild, and at least one dictionary word formable from the rack
// (a rack with no legal word is a dead end — redraw instead).
export function dealRack(n, rng, rotStart) {
  let tiles = [];
  for (let attempt = 0; attempt < 40; attempt++) {
    tiles = [];
    let wilds = 0;
    for (let i = 0; i < n; i++) {
      let type = rollType(rng);
      if (type === 'wild') {
        wilds++;
        if (wilds > 1) type = 'standard';
      }
      tiles.push(makeTile(drawLetter(rng), type, rotStart));
    }
    if (!hasVowel(tiles)) {
      tiles[Math.floor(rng() * tiles.length)].letter = 'AEIOU'[Math.floor(rng() * 5)];
    }
    if (findFormableWord(tiles)) return tiles;
    // No legal word: swap one tile's letter toward a random dictionary word.
    const w = 'CAT DOG SUN RUN TOP MAP BED RED HOT BIG FUN GAME WORD PLAY CORE MELT'.split(' ')[Math.floor(rng() * 17)];
    tiles[Math.floor(rng() * tiles.length)].letter = w[Math.floor(rng() * w.length)];
  }
  return tiles;
}

// One fresh tile (letter + type roll), for replacing spent tiles.
export function drawFreshTile(rng, rotStart) {
  return makeTile(drawLetter(rng), rollType(rng), rotStart);
}

// Replace every used tile in the rack with a fresh one, in place.
// Keeps the rack playable: if the fresh tiles leave no legal word, swap
// one tile's letter toward a random short word until one is formable.
export function replaceTiles(rack, usedIds, rng, rotStart) {
  for (let i = 0; i < rack.length; i++) {
    if (usedIds.has(rack[i].id)) rack[i] = drawFreshTile(rng, rotStart);
  }
  const SHORT = 'CAT DOG SUN RUN TOP MAP BED RED HOT BIG FUN GAME WORD PLAY CORE MELT'.split(' ');
  for (let attempt = 0; attempt < 20 && !findFormableWord(rack); attempt++) {
    const w = SHORT[Math.floor(rng() * SHORT.length)];
    rack[Math.floor(rng() * rack.length)].letter = w[Math.floor(rng() * w.length)];
  }
  return rack;
}

// Tick rot on every tile NOT used in the submitted word.
// Returns the tiles that turned rotten on this tick.
// opts: { slowBurn, tickEveryOther, shieldedIds:Set, volatileTick }
export function tickRot(tiles, usedIds, opts = {}) {
  const newlyRotten = [];
  const skipThisWord = opts.slowBurn && opts.tickEveryOther;
  for (const t of tiles) {
    if (usedIds.has(t.id)) continue; // spent tiles are replaced, not ticked
    if (t.rotten || t.type === 'cryo') continue;
    if (opts.shieldedIds && opts.shieldedIds.has(t.id)) continue;
    if (skipThisWord) continue;
    const step = t.type === 'volatile' ? 2 : 1;
    t.rot -= step;
    if (t.rot <= 0) {
      t.rot = 0;
      t.rotten = true;
      newlyRotten.push(t);
    }
  }
  return newlyRotten;
}

export function rottenTiles(tiles) {
  return tiles.filter((t) => t.rotten);
}

// Rot shown on the tile: number, ∞-style for frozen, ROTTEN at 0.
export function rotLabel(t) {
  if (t.rotten) return '0';
  if (t.type === 'cryo') return 'FROZEN';
  return String(t.rot);
}
