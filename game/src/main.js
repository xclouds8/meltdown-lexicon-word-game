// main.js — boot, game loop, input, run state, staged screenshots.
//
// MELTDOWN LEXICON: an anagram rack where every tile rots. Click tiles (or
// type letters) to build a word, ENTER to submit. Each submitted word burns
// 5 stability and ticks down the tiles you did not use; a tile at 0 turns
// ROTTEN and drains 3 stability per word until you spend it. Longer words
// restore more stability. Reach each shift's quota to clear it, pick a
// coolant, and keep going — clear SHIFT 10 to win. Stability 0% = MELTDOWN.
//
// Screens: title -> how-to-play -> play -> coolant pick -> end.
// Staged screenshots: ?shot=cover|howto|coolant|end&seed=1 renders a
// deterministic state from the game's own code — no compositing.

import { WORDS, isWord, canForm, findFormableWord, wordCount } from './words.js';
import { makeTile, dealRack, replaceTiles, tickRot, rottenTiles } from './tiles.js';
import { START_STABILITY, BURN_PER_WORD, ROTTEN_DRAIN, NEW_RACK_COST, restoreFor, clampStability } from './decay.js';
import { scoreWord, isStale, MAX_COMBO } from './scoring.js';
import { SHIFT_COUNT, shiftDef, rackSizeFor, rotStartFor } from './shifts.js';
import { COOLANTS, drawCoolantChoices, applyCoolant } from './coolants.js';
import { drawTitle, drawHowto, drawPlay, drawCoolant, drawEnd, hits, W, H } from './screens.js';
import { pad6 } from './ui_hud.js';
import { ensureAudio, setMuted, sfxClick, sfxGood, sfxBad, sfxRotten, sfxClear, sfxMeltdown } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

function fitCanvas() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  canvas.style.width = '100vw';
  canvas.style.height = '100vh';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
fitCanvas();
window.addEventListener('resize', fitCanvas);

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot'); // cover | howto | coolant | end | null
const seed = Number(params.get('seed') || 1);

// Deterministic rng for shots; Math.random-based runs use a time seed.
function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- state

function newRun(seedNum) {
  const rng = mulberry32(seedNum);
  const state = {
    screen: 'title',
    returnTo: 'title',
    shift: 1,
    quota: shiftDef(1).quota,
    quotaProgress: 0,
    score: 0,
    best: 0,
    stability: START_STABILITY,
    combo: 1,
    streak: 0,
    maxCombo: 1,
    rack: [],
    selected: [],
    wildPending: null,
    playedWords: [],
    wordsPlayed: 0,
    bestWord: null,
    shiftsCleared: 0,
    receipt: '',
    feedback: null,
    preview: null,
    // Last tile that rotted (for the worked cause -> effect example):
    // { letter, rotBefore, word, drain }.
    lastRotEvent: null,
    // Last coolant effect (for the coolant banner): { id, letter, rotBefore, rotAfter }.
    lastCoolantEffect: null,
    coolantsOwned: [],
    coolantChoices: [],
    hasSlowBurn: false,
    hasRotShield: false,
    hasHotStreak: false,
    hasLeadLining: false,
    hasReroll: false,
    rerollLeft: 0,
    hotStreakUsed: false,
    submitCount: 0,
    muted: false,
    endKind: null,
    uiTime: 0,
    rng,
    seed: seedNum,
  };
  state.rack = dealRack(rackSizeFor(1), rng, rotStartFor(1));
  return state;
}

let state = newRun(params.get('seed') ? seed : (Date.now() % 2147483647));

// The ROT SHIELD coolant protects the lowest-rot tile of the shift.
function applyShield() {
  for (const t of state.rack) t.shielded = false;
  if (!state.hasRotShield) return;
  let lowest = null;
  for (const t of state.rack) {
    if (t.rotten || t.type === 'cryo') continue;
    if (!lowest || t.rot < lowest.rot) lowest = t;
  }
  if (lowest) lowest.shielded = true;
}

function startShift(n) {
  state.shift = n;
  state.quota = shiftDef(n).quota;
  state.quotaProgress = 0;
  state.hotStreakUsed = false;
  state.rack = dealRack(rackSizeFor(n), state.rng, rotStartFor(n));
  state.selected = [];
  state.wildPending = null;
  if (state.hasReroll) state.rerollLeft = 1;
  applyShield();
  state.screen = 'play';
}

function endRun(kind) {
  state.endKind = kind;
  state.screen = 'end';
  if (state.score > state.best) state.best = state.score;
  if (kind === 'cleared') sfxClear();
  else sfxMeltdown();
}

function restartRun() {
  const keepBest = state.best;
  const keepMuted = state.muted;
  state = newRun((Date.now() % 2147483647) || 1);
  state.best = keepBest;
  state.muted = keepMuted;
  setMuted(keepMuted);
  state.screen = 'play';
}

// ---------------------------------------------------------------- submit

function currentWord() {
  return state.selected
    .map((id) => {
      const t = state.rack.find((x) => x.id === id);
      if (!t) return '';
      return t.type === 'wild' ? (t.assigned || '?') : t.letter;
    })
    .join('');
}

function checkMeltdown() {
  if (state.stability <= 0) {
    state.stability = 0;
    endRun('meltdown');
    return true;
  }
  return false;
}

// Shared post-submit rot tick + rotten drain. `usedIds` are the tiles spent
// in this word (empty on an invalid word). Returns newly rotten tiles, each
// with its rot BEFORE the tick (rotBefore) so the worked example can show
// the real cause -> effect.
function postSubmitRot(usedIds) {
  const shieldedIds = new Set(state.rack.filter((t) => t.shielded).map((t) => t.id));
  const beforeRot = new Map(state.rack.map((t) => [t.id, t.rot]));
  state.submitCount++;
  const skipTick = state.hasSlowBurn && state.submitCount % 2 === 1;
  const newly = tickRot(state.rack, usedIds, { slowBurn: state.hasSlowBurn, tickEveryOther: skipTick, shieldedIds });
  for (const t of newly) t.rotBefore = beforeRot.get(t.id) ?? 1;
  applyShield();
  return newly;
}

function rottenDrain(usedIds) {
  let n = 0;
  for (const t of state.rack) {
    if (t.rotten && !usedIds.has(t.id)) n++;
  }
  return n * ROTTEN_DRAIN;
}

// Which tiles would a word string spend? First unused tile carrying each
// letter (a Wild stands for any unmatched letter) — the same rule as typing.
function tilesForWord(word) {
  const usedIds = [];
  const taken = new Set();
  for (const ch of word) {
    const tile = state.rack.find((t) => !taken.has(t.id) && t.type !== 'wild' && t.letter === ch)
      || state.rack.find((t) => !taken.has(t.id) && t.type === 'wild');
    if (!tile) return null;
    taken.add(tile.id);
    usedIds.push(tile.id);
  }
  return usedIds;
}

// Predict a submit WITHOUT mutating anything — the same math submitWord
// uses (points at the next combo, restore, rotten drain, tiles that would
// rot out). Returns null when the word cannot be built from the rack.
function computePreview(word, usedIds) {
  if (!usedIds) return null;
  if (word.length < 3) return { word, valid: false, reason: 'TOO SHORT' };
  if (word.includes('?')) return { word, valid: false, reason: 'WILD NEEDS A LETTER' };
  const usedSet = new Set(usedIds);
  if (!isWord(word) || !canForm(word, state.rack)) return { word, valid: false, reason: 'NOT A WORD' };
  const used = usedIds.map((id) => state.rack.find((t) => t.id === id)).filter(Boolean);
  const stale = isStale(word, state.playedWords);
  const restore = restoreFor(word.length, stale);
  const drain = rottenDrain(usedSet);
  const comboNext = Math.min(MAX_COMBO, Math.max(1, state.streak + 1));
  const res = scoreWord(word, used, comboNext, { leadLining: state.hasLeadLining });
  const rottenCleared = used.filter((t) => t.rotten).length;
  // Tiles that would rot out on this submit: unused, not cryo/shielded/
  // rotten, ticking to 0 (volatile ticks 2). Slow Burn skips every other word.
  const nextCount = state.submitCount + 1;
  const skipTick = state.hasSlowBurn && nextCount % 2 === 1;
  const willRot = [];
  if (!skipTick) {
    for (const t of state.rack) {
      if (usedSet.has(t.id) || t.rotten || t.type === 'cryo' || t.shielded) continue;
      const step = t.type === 'volatile' ? 2 : 1;
      if (t.rot - step <= 0) willRot.push(t.type === 'wild' ? (t.assigned || '?') : t.letter);
    }
  }
  const stabAfter = clampStability(state.stability - BURN_PER_WORD + restore - drain);
  return {
    word, valid: true, base: res.base, combo: comboNext, points: res.points,
    restore, drain, stabAfter, stabDelta: stabAfter - state.stability,
    rottenCleared, willRot, stale,
  };
}

// Preview for the tiles currently selected (the BUILD slot).
function previewForSelection() {
  if (state.selected.length === 0) return null;
  return computePreview(currentWord(), [...state.selected]);
}

function clearSelection() {
  for (const t of state.rack) {
    if (t.type === 'wild') t.assigned = null;
  }
  state.selected = [];
  state.wildPending = null;
}

// Record the first newly rotten tile (prefer a real letter over a Wild)
// as the worked cause -> effect example.
function recordRotEvent(newly, word) {
  if (newly.length === 0) return;
  const t = newly.find((x) => x.type !== 'wild') || newly[0];
  state.lastRotEvent = {
    letter: t.type === 'wild' ? '?' : t.letter,
    rotBefore: t.rotBefore ?? 1,
    word,
    drain: ROTTEN_DRAIN,
  };
}

function submitWord() {
  const word = currentWord();
  if (word.length < 3) {
    state.feedback = { text: word.length === 0 ? 'BUILD A WORD FIRST' : 'TOO SHORT — 3+ LETTERS', kind: 'bad' };
    clearSelection();
    return;
  }
  if (word.includes('?')) {
    state.feedback = { text: 'WILD TILE NEEDS A LETTER — TYPE A–Z', kind: 'bad' };
    clearSelection();
    return;
  }
  const usedIds = new Set(state.selected);
  const used = state.selected.map((id) => state.rack.find((t) => t.id === id)).filter(Boolean);

  // ---- invalid word: burn 5, no restore, combo breaks (or HOT STREAK saves it).
  if (!isWord(word) || !canForm(word, state.rack)) {
    const drain = rottenDrain(usedIds);
    state.stability = clampStability(state.stability - BURN_PER_WORD - drain);
    let saved = false;
    if (state.hasHotStreak && !state.hotStreakUsed) {
      state.hotStreakUsed = true;
      saved = true;
    } else {
      state.streak = 0;
      state.combo = 1;
    }
    const newly = postSubmitRot(usedIds);
    if (newly.length > 0 && !saved) {
      state.streak = 0;
      state.combo = 1;
    }
    recordRotEvent(newly, word);
    clearSelection();
    state.feedback = {
      text: `${word} — ${isWord(word) ? 'NOT IN RACK' : 'NOT A WORD'}${saved ? ' · HOT STREAK SAVED COMBO' : ' · COMBO LOST'}`,
      kind: 'bad',
    };
    state.receipt = '';
    sfxBad();
    if (newly.length > 0) sfxRotten();
    if (checkMeltdown()) return;
    return;
  }

  // ---- valid word.
  const stale = isStale(word, state.playedWords);
  const restore = restoreFor(word.length, stale);
  const drain = rottenDrain(usedIds);
  state.streak += 1;
  state.combo = Math.min(MAX_COMBO, Math.max(1, state.streak));
  state.maxCombo = Math.max(state.maxCombo, state.combo);
  const res = scoreWord(word, used, state.combo, { leadLining: state.hasLeadLining });
  const scoreBefore = state.score;
  state.score += res.points;
  state.quotaProgress += res.points;
  state.stability = clampStability(state.stability - BURN_PER_WORD + restore - drain);
  state.playedWords.push(word);
  state.wordsPlayed++;
  if (!state.bestWord || res.points > state.bestWord.points) state.bestWord = { word, points: res.points };

  const rottenCleared = used.filter((t) => t.rotten).length;
  // Decomposed receipt: every number reconciles — base x combo = points,
  // stability restore, rot cleared, score before -> after. The receipt
  // names its word and its temporal role (LAST WORD): the cover frame
  // shows this receipt next to the NEXT WORD preview, so the two numbers
  // (+48 for POP, +105 previewed for BIN) can never read as a conflict.
  const parts = [`LAST WORD ${word} · ${res.base} pts × COMBO x${state.combo} = +${res.points}`, `+${restore} STAB`];
  if (rottenCleared > 0) parts.push(`${rottenCleared} ROT CLEARED`);
  if (stale) parts.push('STALE — HALF RESTORE');
  parts.push(`SCORE ${pad6(scoreBefore)} → ${pad6(state.score)}`);
  state.receipt = parts.join(' · ');
  state.feedback = { text: `${word} +${res.points} POINTS`, kind: 'good' };

  // Replace spent tiles, then tick the rest.
  replaceTiles(state.rack, usedIds, state.rng, rotStartFor(state.shift));
  const newly = postSubmitRot(usedIds);
  recordRotEvent(newly, word);
  if (newly.length > 0) {
    state.streak = 0;
    state.combo = 1;
    state.feedback = { text: `${word} +${res.points} POINTS · A TILE ROTTED — COMBO LOST`, kind: 'good' };
    sfxRotten();
  }
  state.selected = [];
  state.wildPending = null;
  sfxGood();
  if (checkMeltdown()) return;

  // Shift cleared?
  if (state.quotaProgress >= state.quota) {
    state.shiftsCleared++;
    if (state.shift >= SHIFT_COUNT) {
      endRun('cleared');
      return;
    }
    state.coolantChoices = drawCoolantChoices(state.rng);
    state.screen = 'coolant';
    sfxClear();
  }
}

function newRack() {
  if (state.stability <= NEW_RACK_COST) {
    state.feedback = { text: 'NEED MORE THAN 10 STABILITY FOR A NEW RACK', kind: 'bad' };
    return;
  }
  state.stability = clampStability(state.stability - NEW_RACK_COST);
  state.rack = dealRack(state.rack.length, state.rng, rotStartFor(state.shift));
  state.selected = [];
  state.wildPending = null;
  applyShield();
  state.feedback = { text: 'NEW RACK — 10 STAB', kind: 'info' };
  sfxClick();
}

function rerollRack() {
  if (!state.hasReroll || state.rerollLeft <= 0) return;
  state.rerollLeft--;
  state.rack = dealRack(state.rack.length, state.rng, rotStartFor(state.shift));
  state.selected = [];
  state.wildPending = null;
  applyShield();
  state.feedback = { text: 'RACK REROLLED', kind: 'info' };
  sfxClick();
}

// ---------------------------------------------------------------- input

function selectLetter(ch) {
  if (state.screen !== 'play') return;
  // A pending Wild takes the letter.
  if (state.wildPending) {
    const t = state.rack.find((x) => x.id === state.wildPending);
    if (t) {
      t.assigned = ch;
      state.wildPending = null;
      sfxClick();
    }
    return;
  }
  // First unselected tile carrying the letter.
  const tile = state.rack.find((t) => !state.selected.includes(t.id) && t.type !== 'wild' && t.letter === ch);
  if (tile) {
    state.selected.push(tile.id);
    state.feedback = null;
    sfxClick();
    return;
  }
  // No matching tile: an unselected Wild takes the letter.
  const wild = state.rack.find((t) => !state.selected.includes(t.id) && t.type === 'wild');
  if (wild) {
    wild.assigned = ch;
    state.selected.push(wild.id);
    state.feedback = null;
    sfxClick();
  }
}

function clickTile(tile) {
  if (state.screen !== 'play') return;
  const i = state.selected.indexOf(tile.id);
  if (i >= 0) {
    state.selected.splice(i, 1);
    if (tile.type === 'wild') {
      tile.assigned = null;
      if (state.wildPending === tile.id) state.wildPending = null;
    }
    sfxClick();
    return;
  }
  state.selected.push(tile.id);
  if (tile.type === 'wild') state.wildPending = tile.id;
  state.feedback = null;
  sfxClick();
}

function advanceFromTitle() {
  state.returnTo = 'title';
  state.screen = 'howto';
}

function advanceFromHowto() {
  if (state.returnTo === 'play') state.screen = 'play';
  else startShift(1);
}

// Can the letter `ch` be selected right now — a free tile carrying it,
// or a free Wild (which can stand for any letter)? Hotkeys R/H/M only
// fire when the letter CANNOT be selected: typing always wins over the
// hotkey, so words with H, R or M in them type normally.
function canSelectLetter(ch) {
  if (state.screen !== 'play') return false;
  return state.rack.some((t) => !state.selected.includes(t.id) && (t.type === 'wild' || t.letter === ch));
}

function toggleMute() {
  state.muted = !state.muted;
  setMuted(state.muted);
}

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  ensureAudio();
  const code = e.code;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) e.preventDefault();
  if (state.screen === 'title') {
    if (code === 'KeyM') { toggleMute(); return; }
    if (code === 'Enter' || code === 'Space') advanceFromTitle();
    if (code === 'KeyH') advanceFromTitle();
    return;
  }
  if (state.screen === 'howto') {
    if (code === 'KeyM') { toggleMute(); return; }
    if (code === 'Enter' || code === 'Space' || code === 'KeyH' || code === 'Escape') advanceFromHowto();
    return;
  }
  if (state.screen === 'coolant') {
    if (code === 'KeyM') toggleMute();
    return; // pick with the mouse
  }
  if (state.screen === 'end') {
    if (code === 'KeyM') { toggleMute(); return; }
    if (code === 'KeyR' || code === 'Enter' || code === 'Space') restartRun();
    return;
  }
  // play screen
  if (code === 'Enter') submitWord();
  else if (code === 'Backspace') {
    const last = state.selected.pop();
    if (last) {
      const t = state.rack.find((x) => x.id === last);
      if (t && t.type === 'wild') {
        t.assigned = null;
        if (state.wildPending === t.id) state.wildPending = null;
      }
    }
  } else if (code === 'Escape') {
    state.returnTo = 'play';
    state.screen = 'howto';
  } else if (code === 'KeyR') {
    if (!canSelectLetter('R')) restartRun();
    else selectLetter('R');
  } else if (code === 'KeyH') {
    if (!canSelectLetter('H')) {
      state.returnTo = 'play';
      state.screen = 'howto';
    } else selectLetter('H');
  } else if (code === 'KeyM') {
    if (!canSelectLetter('M')) toggleMute();
    else selectLetter('M');
  } else if (code.startsWith('Key') && code.length === 4) {
    selectLetter(code.slice(3));
  }
});

canvas.addEventListener('pointerdown', (e) => {
  ensureAudio();
  const rect = canvas.getBoundingClientRect();
  const x = ((e.clientX - rect.left) / rect.width) * W;
  const y = ((e.clientY - rect.top) / rect.height) * H;
  const inRect = (r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

  if (state.screen === 'title') { advanceFromTitle(); return; }
  if (state.screen === 'howto') { advanceFromHowto(); return; }
  if (state.screen === 'end') { restartRun(); return; }
  if (state.screen === 'coolant') {
    const card = hits.cards.find(inRect);
    if (card) {
      const picked = state.coolantChoices[card.index];
      const line = applyCoolant(state, picked.id);
      // The receipt keeps the clearing word's decomposed math; the coolant
      // pick is announced in the feedback line and the coolant banner.
      state.feedback = { text: `${picked.name} PICKED`, kind: 'good' };
      if (picked.id === 'reroll') state.hasReroll = true;
      sfxClear();
      startShift(state.shift + 1);
    }
    return;
  }
  // play screen: buttons first, then tiles.
  const btn = hits.buttons.find((b) => b.enabled && inRect(b));
  if (btn) {
    if (btn.action === 'submit') submitWord();
    else if (btn.action === 'newrack') newRack();
    else if (btn.action === 'reroll') rerollRack();
    return;
  }
  const tileHit = hits.tiles.find(inRect);
  if (tileHit) clickTile(tileHit.tile);
});

// ---------------------------------------------------------------- staged screenshots
//
// ONE deterministic recorded playthrough (seed 5, 82 actions, win 1680):
// a list of real actions recorded by driving the game itself. Every ?shot=
// replays the same sequence and stops at its snapshot point, so score /
// stability / shift / quota / coolant counts cannot diverge between shots.
// Cover at action 44 WITH BIN selected (last word POP's receipt + the
// NEXT WORD preview for BIN on one frame), coolant-pick at action 71
// (the SHIFT 9 CLEARED pick screen, before the pick), end at 81
// (SHIFT 10 CLEARED, score 1680). Actions:
// {t:'w', w:'WORD'} type + submit · {t:'c', i:0} pick coolant choice i ·
// {t:'n'} new rack. Snapshots: `after` = index of the last action played;
// `select` = a word to select (not submit) for the cover shot.
const SCRIPTED = {
  seed: 5,
  actions: [
    { t: 'w', w: 'ARE' },
    { t: 'w', w: 'FAT' },
    { t: 'w', w: 'ROE' },
    { t: 'w', w: 'SEE' },
    { t: 'c', i: 2 },
    { t: 'w', w: 'ARMY' },
    { t: 'w', w: 'ROW' },
    { t: 'w', w: 'MET' },
    { t: 'w', w: 'SAD' },
    { t: 'c', i: 1 },
    { t: 'w', w: 'AHA' },
    { t: 'w', w: 'ALERT' },
    { t: 'w', w: 'NET' },
    { t: 'w', w: 'HUE' },
    { t: 'w', w: 'AGO' },
    { t: 'c', i: 2 },
    { t: 'w', w: 'ISE' },
    { t: 'w', w: 'AREA' },
    { t: 'w', w: 'ION' },
    { t: 'w', w: 'ONE' },
    { t: 'w', w: 'SOB' },
    { t: 'w', w: 'LLE' },
    { t: 'w', w: 'SEE' },
    { t: 'w', w: 'LNH' },
    { t: 'w', w: 'LNH' },
    { t: 'w', w: 'LNH' },
    { t: 'w', w: 'LNH' },
    { t: 'w', w: 'LNH' },
    { t: 'w', w: 'LNH' },
    { t: 'w', w: 'LNH' },
    { t: 'w', w: 'SON' },
    { t: 'c', i: 0 },
    { t: 'w', w: 'ALE' },
    { t: 'w', w: 'SEW' },
    { t: 'w', w: 'BORN' },
    { t: 'w', w: 'LET' },
    { t: 'w', w: 'FAN' },
    { t: 'w', w: 'ALL' },
    { t: 'c', i: 0 },
    { t: 'w', w: 'VJR' },
    { t: 'w', w: 'VAN' },
    { t: 'w', w: 'JET' },
    { t: 'w', w: 'RID' },
    { t: 'w', w: 'TIE' },
    { t: 'w', w: 'POP' },
    { t: 'w', w: 'BIN' },
    { t: 'c', i: 0 },
    { t: 'w', w: 'EQO' },
    { t: 'w', w: 'EGO' },
    { t: 'w', w: 'AIR' },
    { t: 'w', w: 'ATOM' },
    { t: 'w', w: 'HERE' },
    { t: 'w', w: 'AGE' },
    { t: 'w', w: 'AGO' },
    { t: 'c', i: 2 },
    { t: 'w', w: 'LET' },
    { t: 'w', w: 'SEE' },
    { t: 'w', w: 'HATE' },
    { t: 'w', w: 'HATE' },
    { t: 'w', w: 'UEA' },
    { t: 'w', w: 'INK' },
    { t: 'w', w: 'AGE' },
    { t: 'w', w: 'LIE' },
    { t: 'c', i: 0 },
    { t: 'w', w: 'ARISE' },
    { t: 'w', w: 'HIM' },
    { t: 'w', w: 'NUT' },
    { t: 'w', w: 'AIR' },
    { t: 'w', w: 'SLY' },
    { t: 'w', w: 'ARISE' },
    { t: 'w', w: 'BIN' },
    { t: 'w', w: 'WAX' },
    { t: 'c', i: 0 },
    { t: 'w', w: 'OIH' },
    { t: 'w', w: 'OIL' },
    { t: 'w', w: 'HIGH' },
    { t: 'w', w: 'DARK' },
    { t: 'w', w: 'ARISE' },
    { t: 'w', w: 'LIP' },
    { t: 'w', w: 'ASW' },
    { t: 'w', w: 'ASH' },
    { t: 'w', w: 'WIN' },
  ],
  snapshots: {
    cover: { after: 44, select: 'BIN' },
    coolant: { after: 71 },
    end: { after: 81 },
  },
};

function replayScripted(name) {
  const snap = SCRIPTED.snapshots[name];
  if (!snap || snap.after < 0 || SCRIPTED.actions.length === 0) return false;
  state = newRun(SCRIPTED.seed);
  // Mirror the recorder's start(): advanceFromHowto() calls startShift(1),
  // which re-deals the rack — the recorded words were played on that
  // second rack, not the one newRun dealt. Without this the replay
  // diverges at the first replacement.
  startShift(1);
  for (let i = 0; i <= snap.after && i < SCRIPTED.actions.length; i++) {
    const a = SCRIPTED.actions[i];
    if (a.t === 'w') {
      for (const ch of a.w) selectLetter(ch);
      submitWord();
    } else if (a.t === 'c') {
      const picked = state.coolantChoices[a.i];
      if (!picked) return false;
      applyCoolant(state, picked.id);
      state.feedback = { text: `${picked.name} PICKED`, kind: 'good' };
      if (picked.id === 'reroll') state.hasReroll = true;
      startShift(state.shift + 1);
    } else if (a.t === 'n') {
      newRack();
    }
    if (state.screen === 'end') break;
  }
  if (snap.select) {
    for (const ch of snap.select) selectLetter(ch);
  }
  return true;
}

function stageShot(name) {
  if (name === 'howto') {
    state.screen = 'howto';
    state.returnTo = 'title';
    return;
  }
  // The coolant shot stops BEFORE the pick (action 71): replayScripted
  // plays actions 0..71 and the screen is the SHIFT 9 CLEARED pick screen.
  if (name === 'cover' || name === 'coolant' || name === 'end') {
    if (!replayScripted(name)) state.screen = 'title';
    return;
  }
}

if (shot) stageShot(shot);

// ---------------------------------------------------------------- debug hook (playtest driver)

window.LEXICON = {
  state: () => ({
    screen: state.screen,
    shift: state.shift,
    quota: state.quota,
    quotaProgress: state.quotaProgress,
    score: state.score,
    stability: state.stability,
    combo: state.combo,
    streak: state.streak,
    maxCombo: state.maxCombo,
    submitCount: state.submitCount,
    shiftsCleared: state.shiftsCleared,
    wordsPlayed: state.wordsPlayed,
    playedWords: [...state.playedWords],
    bestWord: state.bestWord,
    receipt: state.receipt,
    feedback: state.feedback,
    preview: state.preview,
    lastRotEvent: state.lastRotEvent,
    lastCoolantEffect: state.lastCoolantEffect,
    rack: state.rack.map((t) => ({ id: t.id, letter: t.letter, type: t.type, rot: t.rot, maxRot: t.maxRot, rotten: t.rotten, shielded: t.shielded, assigned: t.assigned })),
    selected: [...state.selected],
    word: currentWord(),
    coolantsOwned: [...state.coolantsOwned],
    coolantChoices: state.coolantChoices.map((c) => c.id),
    endKind: state.endKind,
    wordCount: wordCount(),
  }),
  start: () => { advanceFromTitle(); advanceFromHowto(); },
  typeWord: (w) => { for (const ch of w) selectLetter(ch); },
  submit: () => submitWord(),
  newRack: () => newRack(),
  reroll: () => rerollRack(),
  pickCoolant: (i) => {
    const picked = state.coolantChoices[i];
    if (!picked) return false;
    applyCoolant(state, picked.id);
    state.feedback = { text: `${picked.name} PICKED`, kind: 'good' };
    if (picked.id === 'reroll') state.hasReroll = true;
    startShift(state.shift + 1);
    return true;
  },
  forceRotten: () => {
    const t = state.rack.find((x) => !x.rotten && x.type !== 'cryo' && x.type !== 'wild');
    if (!t) return false;
    t.rot = 0;
    t.rotten = true;
    return true;
  },
  setStability: (v) => { state.stability = v; },
  setShift: (n, progress = 0) => { state.shift = n; state.quota = shiftDef(n).quota; state.quotaProgress = progress; },
  findWord: () => findFormableWord(state.rack),
  findAllWords: () => WORDS.filter((w) => w.length <= state.rack.length && canForm(w, state.rack)),
  findNonWord: () => {
    const letters = state.rack.map((t) => (t.type === 'wild' ? 'A' : t.letter));
    for (let i = 0; i < letters.length; i++) {
      for (let j = 0; j < letters.length; j++) {
        for (let k = 0; k < letters.length; k++) {
          if (i === j || j === k || i === k) continue;
          const cand = letters[i] + letters[j] + letters[k];
          if (!isWord(cand)) return cand;
        }
      }
    }
    return null;
  },
  previewFor: (w) => computePreview(w, tilesForWord(w)),
  previewAll: () => WORDS.filter((w) => w.length <= state.rack.length && canForm(w, state.rack))
    .map((w) => computePreview(w, tilesForWord(w))).filter(Boolean),
  findWordWith: (ch) => WORDS.find((w) => w.includes(ch) && canForm(w, state.rack)) || null,
  findFreshWordWithout: (ch) => WORDS.find((w) => !w.includes(ch) && canForm(w, state.rack) && !isStale(w, state.playedWords)) || null,
  checkWord: (w) => isWord(w),
};

// ---------------------------------------------------------------- loop

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  // Staged shots freeze the UI clock (blink + rot-1 pulse sit at fixed
  // bright values) so re-captures of the same ?shot= are byte-stable.
  if (shot) state.uiTime = Math.PI / 8;
  else state.uiTime += dt;

  // Live preview for the BUILD slot, recomputed every frame from the
  // current selection (cheap: only when tiles are selected).
  state.preview = state.screen === 'play' ? previewForSelection() : null;

  // Only the cover uses the cover layout (no tile legend, no coolant
  // banner, worked example moved down): the how-to screen carries the
  // legend and the coolant-pick screen carries the coolant story.
  const coverShot = shot === 'cover';
  if (state.screen === 'title') drawTitle(ctx, state, state.uiTime);
  else if (state.screen === 'howto') drawHowto(ctx, state);
  else if (state.screen === 'play') drawPlay(ctx, state, state.uiTime, coverShot);
  else if (state.screen === 'coolant') drawCoolant(ctx, state, state.uiTime);
  else if (state.screen === 'end') drawEnd(ctx, state, state.uiTime);

  const status = document.getElementById('status');
  if (status) {
    status.textContent = state.screen === 'play'
      ? `Shift ${state.shift} of 10, stability ${Math.round(state.stability)} percent, score ${state.score}, combo times ${state.combo}, quota ${state.quotaProgress} of ${state.quota}.`
      : state.screen === 'title' ? 'Meltdown Lexicon title screen. Press Enter to start.'
        : state.screen === 'end' ? (state.endKind === 'cleared' ? 'Shift 10 cleared. You win.' : 'Meltdown. Game over.')
          : `${state.screen} screen.`;
  }
}
requestAnimationFrame(frame);
