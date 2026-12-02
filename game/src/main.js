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

let state = newRun(shot ? seed : (Date.now() % 2147483647));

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
// in this word (empty on an invalid word). Returns newly rotten tiles.
function postSubmitRot(usedIds) {
  const shieldedIds = new Set(state.rack.filter((t) => t.shielded).map((t) => t.id));
  state.submitCount++;
  const skipTick = state.hasSlowBurn && state.submitCount % 2 === 1;
  const newly = tickRot(state.rack, usedIds, { slowBurn: state.hasSlowBurn, tickEveryOther: skipTick, shieldedIds });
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

function clearSelection() {
  for (const t of state.rack) {
    if (t.type === 'wild') t.assigned = null;
  }
  state.selected = [];
  state.wildPending = null;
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
  state.score += res.points;
  state.quotaProgress += res.points;
  state.stability = clampStability(state.stability - BURN_PER_WORD + restore - drain);
  state.playedWords.push(word);
  state.wordsPlayed++;
  if (!state.bestWord || res.points > state.bestWord.points) state.bestWord = { word, points: res.points };

  const rottenCleared = used.filter((t) => t.rotten).length;
  const parts = [`${word} +${restore} STAB`];
  if (rottenCleared > 0) parts.push(`${rottenCleared} ROT CLEARED`);
  if (stale) parts.push('STALE — HALF RESTORE');
  parts.push(`x${state.combo}`);
  state.receipt = parts.join(' · ');
  state.feedback = { text: `+${res.points} POINTS`, kind: 'good' };

  // Replace spent tiles, then tick the rest.
  replaceTiles(state.rack, usedIds, state.rng, rotStartFor(state.shift));
  const newly = postSubmitRot(usedIds);
  if (newly.length > 0) {
    state.streak = 0;
    state.combo = 1;
    state.feedback = { text: `+${res.points} POINTS · A TILE ROTTED — COMBO LOST`, kind: 'good' };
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
    sfxClick();
    return;
  }
  // No matching tile: an unselected Wild takes the letter.
  const wild = state.rack.find((t) => !state.selected.includes(t.id) && t.type === 'wild');
  if (wild) {
    wild.assigned = ch;
    state.selected.push(wild.id);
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
      state.receipt = line;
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

function stageShot(name) {
  if (name === 'howto') {
    state.screen = 'howto';
    state.returnTo = 'title';
    return;
  }
  if (name === 'coolant') {
    state.screen = 'coolant';
    state.shift = 3;
    state.quota = shiftDef(3).quota;
    state.quotaProgress = 100;
    state.score = 340;
    state.stability = 71;
    state.combo = 4;
    state.streak = 4;
    state.coolantsOwned = ['rot-shield'];
    state.coolantChoices = [COOLANTS[0], COOLANTS[1], COOLANTS[3]];
    return;
  }
  if (name === 'end') {
    state.screen = 'end';
    state.endKind = 'cleared';
    state.score = 2840;
    state.bestWord = { word: 'BRIDGE', points: 196 };
    state.wordsPlayed = 34;
    state.maxCombo = 8;
    state.shiftsCleared = 10;
    state.shift = 10;
    return;
  }
  if (name === 'cover') {
    // The decision frame: shift 8, quota 120/200, stability 38%, combo x3,
    // one ROTTEN tile draining, one tile at 1 tick from rotting, receipt
    // frozen from the last word ROTE.
    state.screen = 'play';
    state.shift = 8;
    state.quota = shiftDef(8).quota;
    state.quotaProgress = 120;
    state.score = 1240;
    state.stability = 38;
    state.combo = 3;
    state.streak = 3;
    state.maxCombo = 5;
    state.wordsPlayed = 12;
    state.bestWord = { word: 'ROTE', points: 72 };
    state.playedWords = ['ROTE', 'GAME', 'WORD', 'CORE', 'PLAY'];
    const mk = (letter, type, rot, maxRot, rotten = false, id) => ({
      id, letter, type, rot, maxRot,
      rotten, shielded: false, assigned: null,
    });
    state.rack = [
      mk('R', 'standard', 4, 4, false, 5001),
      mk('O', 'standard', 3, 4, false, 5002),
      mk('T', 'standard', 2, 4, false, 5003),
      mk('E', 'standard', 0, 4, true, 5004),
      mk('A', 'standard', 1, 4, false, 5005),
      mk('L', 'cryo', Infinity, Infinity, false, 5006),
      mk('M', 'volatile', 2, 2, false, 5007),
      mk('P', 'lead', 4, 4, false, 5008),
    ];
    state.selected = [];
    state.receipt = 'ROTE +18 STAB · 2 ROT CLEARED · x4';
    state.feedback = null;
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
    wordsPlayed: state.wordsPlayed,
    playedWords: [...state.playedWords],
    bestWord: state.bestWord,
    receipt: state.receipt,
    feedback: state.feedback,
    rack: state.rack.map((t) => ({ letter: t.letter, type: t.type, rot: t.rot, rotten: t.rotten, assigned: t.assigned })),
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
  state.uiTime += dt;

  if (state.screen === 'title') drawTitle(ctx, state, state.uiTime);
  else if (state.screen === 'howto') drawHowto(ctx, state);
  else if (state.screen === 'play') drawPlay(ctx, state, state.uiTime, shot === 'cover');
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
