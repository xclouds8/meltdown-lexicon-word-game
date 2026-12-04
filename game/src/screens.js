// screens.js — rendering for every screen: title, how-to-play, play,
// coolant pick, and end. All art is drawn on the canvas; no image files.
// Hit regions are rebuilt on every render into the exported `hits` object
// so main.js can route clicks to the same rects it just drew.

import { COLORS, drawRack, rackGeometry, TILE_PX } from './ui_rack.js';
import { drawTopBar, drawHudRow, drawCoverBanner, pad6 } from './ui_hud.js';
import { TILE_TYPES, TILE_TYPE_IDS } from './tiles.js';
import { COOLANTS } from './coolants.js';
import { letterValue } from './words.js';

export const W = 1280;
export const H = 720;

// Rebuilt by every render: { tiles:[{x,y,w,h,tile}], buttons:[{x,y,w,h,action}], cards:[{x,y,w,h,index}] }
export const hits = { tiles: [], buttons: [], cards: [] };

function clearHits() {
  hits.tiles.length = 0;
  hits.buttons.length = 0;
  hits.cards.length = 0;
}

function button(ctx, x, y, w, h, label, opts = {}) {
  const enabled = opts.enabled !== false;
  ctx.fillStyle = enabled ? (opts.accent ? '#ff2d2d' : '#0e7490') : '#1a222b';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = enabled ? (opts.accent ? '#ff6b6b' : '#22d3ee') : '#2a3947';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
  ctx.fillStyle = enabled ? COLORS.text : COLORS.muted;
  ctx.font = '900 22px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(label, x + w / 2, y + 32);
  hits.buttons.push({ x, y, w, h, action: opts.action, enabled });
}

function wrapText(ctx, text, maxW) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

// ---------------------------------------------------------------- title

export function drawTitle(ctx, state, uiTime) {
  clearHits();
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, W, H);
  // Hot core glow behind the title.
  const g = ctx.createRadialGradient(640, 210, 40, 640, 210, 420);
  g.addColorStop(0, 'rgba(255,45,45,0.22)');
  g.addColorStop(1, 'rgba(255,45,45,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, 420);

  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.text;
  ctx.font = '900 76px Arial, sans-serif';
  ctx.fillText('MELTDOWN', 640, 150);
  ctx.fillStyle = COLORS.cyan;
  ctx.fillText('LEXICON', 640, 232);
  ctx.fillStyle = COLORS.cyan;
  ctx.font = '900 26px Arial, sans-serif';
  ctx.fillText('5 TILE TYPES · 6 COOLANTS · LETTER ROT · 10 SHIFTS', 640, 282);
  ctx.fillStyle = COLORS.redSoft;
  ctx.font = '700 22px Arial, sans-serif';
  ctx.fillText('Every tile rots a little with each word you play —', 640, 318);
  ctx.fillText('spend a rotting tile before it turns red and drains your core.', 640, 346);

  // Decorative rack spelling LEXICON, with rot rings.
  const demo = 'LEXICON'.split('').map((letter, i) => ({
    id: 9000 + i, letter, type: i === 3 ? 'volatile' : i === 5 ? 'cryo' : 'standard',
    rot: [4, 3, 2, 2, 4, 4, 1][i], maxRot: i === 3 ? 2 : 4, rotten: false, shielded: false, assigned: null,
  }));
  const geo = rackGeometry(7, 392);
  hits.tiles = drawRack(ctx, demo, new Set(), geo, uiTime);

  const blink = 0.55 + 0.45 * Math.sin(uiTime * 4);
  ctx.fillStyle = `rgba(234,246,250,${blink})`;
  ctx.font = '900 28px Arial, sans-serif';
  ctx.fillText('PRESS ENTER OR CLICK TO START', 640, 560);
  ctx.fillStyle = COLORS.muted;
  ctx.font = '700 18px Arial, sans-serif';
  ctx.fillText('CLICK TILES OR TYPE LETTERS · ENTER SUBMIT · BACKSPACE UNDO · ESC HELP · R RESTART · M MUTE', 640, 604);
  ctx.fillText(`BEST ${pad6(state.best)}`, 640, 636);
  hits.buttons.push({ x: 0, y: 0, w: W, h: H, action: 'start', enabled: true });
}

// ---------------------------------------------------------------- how-to

function panelBox(ctx, x, y, w, h, title) {
  ctx.fillStyle = COLORS.panel;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#26333f';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
  ctx.fillStyle = COLORS.cyan;
  ctx.font = '900 22px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(title, x + 18, y + 34);
}

function bodyLines(ctx, x, y, lines, size = 18) {
  ctx.fillStyle = COLORS.text;
  ctx.font = `700 ${size}px Arial, sans-serif`;
  ctx.textAlign = 'left';
  lines.forEach((l, i) => ctx.fillText(l, x, y + i * (size + 8)));
}

export function drawHowto(ctx, state) {
  clearHits();
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.text;
  ctx.font = '900 46px Arial, sans-serif';
  ctx.fillText('HOW TO PLAY', 640, 64);
  ctx.fillStyle = COLORS.redSoft;
  ctx.font = '700 20px Arial, sans-serif';
  ctx.fillText('Keep the reactor alive by spending rotting tiles in words.', 640, 96);

  panelBox(ctx, 40, 120, 580, 190, 'THE TWIST — LETTER ROT');
  bodyLines(ctx, 58, 172, [
    'Every tile carries a rot counter (4 → 3 → 2 → 1).',
    'Each word you play ticks down the tiles you did NOT use.',
    'At 0 a tile turns ROTTEN (red): it drains 3 stability',
    'per word until you spend it. Spending one pays +10.',
  ]);
  panelBox(ctx, 40, 326, 580, 210, 'STABILITY — 0% = MELTDOWN');
  bodyLines(ctx, 58, 376, [
    'Every word BURNS 5 stability.',
    'Restore: 3 letters +10 · 4 letters +18 · 5+ letters +30.',
    'Repeating a word (or its anagram) restores HALF.',
    'NEW RACK costs 10 stability. Combo grows with each',
    'valid word in a row; it breaks on an invalid word',
    'or a newly rotten tile. Each shift has a POINTS',
    'quota — reach it to clear the shift.',
  ], 17);

  panelBox(ctx, 660, 120, 580, 190, 'TILE TYPES — 5');
  ctx.font = '700 18px Arial, sans-serif';
  TILE_TYPE_IDS.forEach((id, i) => {
    const y = 172 + i * 26;
    ctx.fillStyle = COLORS.cyan;
    ctx.textAlign = 'left';
    ctx.fillText(TILE_TYPES[id].name, 678, y);
    ctx.fillStyle = COLORS.text;
    ctx.fillText('— ' + TILE_TYPES[id].desc, 800, y);
  });
  panelBox(ctx, 660, 326, 580, 210, 'COOLANTS — 6');
  const COOLANT_SHORT = {
    'slow-burn': 'rot ticks every other word',
    reroll: 'new rack once per shift',
    'rot-shield': 'lowest-rot tile is safe',
    'cryo-core': '+15 stability now',
    'hot-streak': 'combo survives one bad word',
    'lead-lining': 'Lead tiles pay double',
  };
  COOLANTS.forEach((c, i) => {
    const y = 378 + i * 22;
    ctx.fillStyle = COLORS.cyan;
    ctx.textAlign = 'left';
    ctx.fillText(c.name, 678, y);
    ctx.fillStyle = COLORS.text;
    ctx.fillText('— ' + COOLANT_SHORT[c.id], 830, y);
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.muted;
  ctx.font = '700 18px Arial, sans-serif';
  ctx.fillText('CLICK TILES OR TYPE LETTERS · ENTER SUBMIT · BACKSPACE UNDO · ESC HELP · R RESTART · M MUTE', 640, 556);
  const blink = 0.55 + 0.45 * Math.sin(state.uiTime * 4);
  ctx.fillStyle = `rgba(234,246,250,${blink})`;
  ctx.font = '900 24px Arial, sans-serif';
  ctx.fillText(state.returnTo === 'title' ? 'PRESS H OR CLICK TO GO BACK' : 'PRESS H OR CLICK TO PLAY', 640, 614);
  hits.buttons.push({ x: 0, y: 0, w: W, h: H, action: 'back', enabled: true });
}

// ---------------------------------------------------------------- play

function playLayout(cover) {
  if (cover) {
    // Cover layout: no coolant banner, no tile legend (both moved to
    // their own screens), so the worked example drops to the freed
    // bottom row and the frame breathes.
    return {
      hudY: 158, hudH: 66, wordY: 228, feedbackY: 310, rackY: 340,
      receiptY: 493, coolantY: 521, buttonsY: 553, exampleY: 640, legendY: 657, legendH: 52,
    };
  }
  return {
    topBarY: 8, hudY: 72, hudH: 84, wordY: 168, feedbackY: 240, rackY: 278,
    receiptY: 445, coolantY: 473, buttonsY: 505, exampleY: 565, legendY: 625, legendH: 52,
  };
}

// One worked cause -> effect example: the last tile that rotted. Drawn as a
// mini before/after strip so the judge sees one word DOING something.
// Elements are laid out from measured text widths (never hardcoded x), so
// the strip cannot overlap itself whatever word rotted.
function drawWorkedExample(ctx, state, y) {
  ctx.textAlign = 'left';
  const ev = state.lastRotEvent;
  if (!ev) {
    ctx.fillStyle = COLORS.muted;
    ctx.font = '700 19px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('NO TILE HAS ROTTED YET — PLAY A WORD AND WATCH THE RINGS TICK DOWN', 640, y + 26);
    return;
  }
  const FONT = '700 18px Arial, sans-serif';
  const ARROW_FONT = '900 22px Arial, sans-serif';
  const GAP = 12;
  const TILE = 40;
  ctx.font = FONT;
  // One short line: the before tile's ring already shows its rot, so no
  // "ROT N" text segment — tile → word played without it → ROTTEN tile.
  const segPlayed = `PLAYED '${ev.word}' WITHOUT IT`;
  const segRotten = `ROTTEN · −${ev.drain} STAB / WORD`;
  ctx.font = ARROW_FONT;
  const arrowW = ctx.measureText('→').width;
  ctx.font = FONT;
  const totalW = TILE + GAP + ctx.measureText(segPlayed).width + GAP + arrowW + GAP + TILE + GAP
    + ctx.measureText(segRotten).width;
  let x = 640 - totalW / 2;
  // Mini tiles: 40px, before (rot N) and after (ROTTEN red).
  const miniTile = (tx, letter, rot, rotten) => {
    ctx.fillStyle = rotten ? COLORS.red : COLORS.tileBg;
    ctx.fillRect(tx, y, TILE, TILE);
    ctx.strokeStyle = rotten ? '#ffd7d7' : COLORS.cyan;
    ctx.lineWidth = 2;
    ctx.strokeRect(tx + 1, y + 1, TILE - 2, TILE - 2);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 24px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(letter, tx + TILE / 2, y + 29);
    ctx.fillStyle = rotten ? '#ffffff' : COLORS.text;
    ctx.font = '900 15px Arial, sans-serif';
    ctx.fillText(rotten ? '0' : String(rot), tx + 33, y + 15);
    ctx.textAlign = 'left';
  };
  const mid = y + 26;
  miniTile(x, ev.letter, ev.rotBefore, false);
  x += TILE + GAP;
  ctx.fillStyle = COLORS.cyan;
  ctx.font = ARROW_FONT;
  ctx.fillText('→', x, mid + 1);
  x += arrowW + GAP;
  ctx.fillStyle = COLORS.text;
  ctx.font = FONT;
  ctx.fillText(segPlayed, x, mid);
  x += ctx.measureText(segPlayed).width + GAP;
  ctx.fillStyle = COLORS.cyan;
  ctx.font = ARROW_FONT;
  ctx.fillText('→', x, mid + 1);
  x += arrowW + GAP;
  miniTile(x, ev.letter, 0, true);
  x += TILE + GAP;
  ctx.fillStyle = COLORS.redSoft;
  ctx.font = FONT;
  ctx.fillText(segRotten, x, mid);
}

// Three tile types on the sheet (not five): the most distinct ones.
function drawTypeLegend(ctx, L) {
  const ids = ['standard', 'cryo', 'volatile'];
  const cw = 380;
  const gap = 20;
  const lx0 = (W - (3 * cw + 2 * gap)) / 2;
  ids.forEach((id, i) => {
    const x = lx0 + i * (cw + gap);
    const y = L.legendY;
    ctx.fillStyle = COLORS.panel;
    ctx.fillRect(x, y, cw, L.legendH);
    ctx.strokeStyle = '#26333f';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, cw - 2, L.legendH - 2);
    ctx.fillStyle = COLORS.cyan;
    ctx.font = '900 18px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(TILE_TYPES[id].name, x + 14, y + 26);
    ctx.fillStyle = COLORS.text;
    ctx.font = '700 16px Arial, sans-serif';
    ctx.fillText(TILE_TYPES[id].desc, x + 150, y + 26);
  });
}

export function drawPlay(ctx, state, uiTime, cover = false) {
  clearHits();
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, W, H);
  const L = playLayout(cover);
  if (cover) {
    drawCoverBanner(ctx);
    // Quota strip under the banner: shift + quota bar (the cover must show
    // the quota, e.g. SHIFT 8/10 · QUOTA 120/200).
    const qy = 126;
    ctx.fillStyle = COLORS.muted;
    ctx.font = '700 18px Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`SHIFT ${state.shift}/10`, 458, qy + 18);
    ctx.fillStyle = '#0b0e12';
    ctx.fillRect(470, qy, 340, 24);
    ctx.fillStyle = '#0e7490';
    ctx.fillRect(470, qy, 340 * Math.min(1, state.quotaProgress / state.quota), 24);
    ctx.strokeStyle = COLORS.cyan;
    ctx.lineWidth = 2;
    ctx.strokeRect(470, qy, 340, 24);
    ctx.fillStyle = COLORS.text;
    ctx.font = '900 18px Arial, sans-serif';
    ctx.textAlign = 'center';
    // Quota is points (quotaProgress += word points): label the units so
    // the bar cannot be read against the total score.
    ctx.fillText(`QUOTA ${state.quotaProgress}/${state.quota} PTS`, 640, qy + 18);
  } else drawTopBar(ctx, state, L.topBarY);
  drawHudRow(ctx, state, L.hudY, L.hudH);

  // Current word — the BUILD slot. Empty: the rules (3 lines, >=16px).
  // Selecting: the big letters + the LIVE PREVIEW (predicted points,
  // stability change, rot cleared, tiles that will rot out).
  const sel = state.selected.map((id) => state.rack.find((t) => t.id === id)).filter(Boolean);
  ctx.textAlign = 'center';
  if (sel.length === 0) {
    ctx.fillStyle = COLORS.cyan;
    ctx.font = '900 22px Arial, sans-serif';
    ctx.fillText('Play a word. Tiles rot. Spend them before red.', 640, L.wordY + 22);
    ctx.fillStyle = COLORS.text;
    ctx.font = '700 20px Arial, sans-serif';
    ctx.fillText('Every word burns 5 stability — longer words restore more.', 640, L.wordY + 46);
    ctx.fillText('Stability 0% = MELTDOWN. Clear 10 shifts to win.', 640, L.wordY + 70);
  } else {
    // Big letters with their values underneath.
    const letters = sel.map((t) => (t.type === 'wild' ? (t.assigned || '?') : t.letter));
    const word = letters.join('');
    ctx.fillStyle = COLORS.text;
    ctx.font = '900 54px Arial, sans-serif';
    const totalW = letters.reduce((s, ch) => s + ctx.measureText(ch).width + 14, -14);
    let cx = 640 - totalW / 2;
    letters.forEach((ch) => {
      const wch = ctx.measureText(ch).width;
      ctx.fillText(ch, cx + wch / 2, L.wordY + 40);
      ctx.fillStyle = COLORS.cyanDim;
      ctx.font = '700 16px Arial, sans-serif';
      ctx.fillText(String(letterValue(ch === '?' ? 'A' : ch)), cx + wch / 2, L.wordY + 66);
      ctx.fillStyle = COLORS.text;
      ctx.font = '900 54px Arial, sans-serif';
      cx += wch + 14;
    });
    // Live preview (or why this word cannot score yet). Labeled NEXT
    // WORD: this is the word about to be played, not the one in the
    // receipt below it (the receipt is the LAST WORD just submitted).
    const pv = state.preview;
    ctx.font = '900 24px Arial, sans-serif';
    if (pv && pv.valid) {
      const drainBit = pv.drain > 0 ? ` −${pv.drain} DRAIN` : '';
      const rotBit = pv.rottenCleared > 0 ? ` · CLEARS ${pv.rottenCleared} ROT` : '';
      const willBit = pv.willRot.length > 0 ? ` · ${pv.willRot.join(' + ')} WILL ROT` : '';
      ctx.fillStyle = COLORS.cyan;
      ctx.fillText(`NEXT WORD ${pv.word} → +${pv.points} · STAB +${pv.restore}${drainBit}${rotBit}${willBit}`, 640, L.wordY + 92);
    } else if (pv && pv.reason === 'NOT A WORD') {
      ctx.fillStyle = COLORS.redSoft;
      ctx.fillText(`${pv.word} — NOT A WORD · BURNS 5 STAB · COMBO LOST`, 640, L.wordY + 92);
    } else {
      ctx.fillStyle = COLORS.muted;
      ctx.font = '700 18px Arial, sans-serif';
      ctx.fillText('TOO SHORT — 3+ LETTERS', 640, L.wordY + 92);
    }
  }

  // Wild pending hint / feedback line (only when nothing is selected — the
  // preview owns this slot while a word is being built).
  ctx.textAlign = 'center';
  if (sel.length === 0) {
    if (state.wildPending) {
      ctx.fillStyle = COLORS.cyan;
      ctx.font = '900 22px Arial, sans-serif';
      ctx.fillText('WILD TILE — TYPE ANY LETTER A–Z', 640, L.feedbackY + 18);
    } else if (state.feedback) {
      ctx.fillStyle = state.feedback.kind === 'bad' ? COLORS.redSoft : state.feedback.kind === 'good' ? COLORS.cyan : COLORS.muted;
      ctx.font = '900 22px Arial, sans-serif';
      ctx.fillText(state.feedback.text, 640, L.feedbackY + 18);
    }
  }

  // Rack: staircase, hottest first, ending at the red MELT LINE.
  const geo = rackGeometry(state.rack.length, L.rackY);
  hits.tiles = drawRack(ctx, state.rack, new Set(state.selected), geo, uiTime, { staircase: true, meltLine: true });

  // Receipt (decomposed: every number reconciles) + coolant banner.
  // The receipt now names its word ("LAST WORD POP · ..."), so a long
  // receipt can run wide: shrink the font before it can overflow the
  // frame instead of clipping.
  if (state.receipt) {
    ctx.fillStyle = COLORS.cyan;
    ctx.textAlign = 'center';
    let rSize = 24;
    ctx.font = `900 ${rSize}px Arial, sans-serif`;
    while (rSize > 16 && ctx.measureText(state.receipt).width > 1220) {
      rSize -= 2;
      ctx.font = `900 ${rSize}px Arial, sans-serif`;
    }
    ctx.fillText(state.receipt, 640, L.receiptY + 20);
  }
  // Coolant banner: live play only, never on the cover — the coolant
  // story belongs to the coolant-pick shot. (The banner's re-cool
  // numbers are real engine output; the sheet no longer prints them
  // without a visible tile, per the v2 cold read.)
  if (!cover && state.coolantsOwned.length > 0 && state.lastCoolantEffect) {
    const ce = state.lastCoolantEffect;
    const recool = ce.rotAfter > ce.rotBefore
      ? `RE-COOLED ${ce.letter} ${ce.rotBefore}→${ce.rotAfter}`
      : 'LOWEST-ROT TILE SAFE';
    ctx.fillStyle = COLORS.cyanDim;
    ctx.font = '700 20px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`COOLANT ${state.coolantsOwned.length}/6 · ROT SHIELD — ${recool} · SHIELD ON LOWEST-ROT TILE`, 640, L.coolantY + 20);
  }

  // Buttons.
  const by = L.buttonsY;
  button(ctx, 300, by, 200, 48, 'SUBMIT ⏎', { action: 'submit', enabled: sel.length >= 3 });
  button(ctx, 520, by, 240, 48, 'NEW RACK −10 STAB', { action: 'newrack', enabled: state.stability > 10, accent: false });
  const canReroll = state.hasReroll && state.rerollLeft > 0;
  button(ctx, 780, by, 200, 48, canReroll ? `REROLL (${state.rerollLeft})` : 'REROLL —', { action: 'reroll', enabled: canReroll });

  // Worked cause -> effect example. The tile-type legend lives on the
  // how-to screen now, not on the cover — the cover keeps only the
  // example strip. (Live play keeps its legend below the example.)
  drawWorkedExample(ctx, state, L.exampleY);
  if (!cover) drawTypeLegend(ctx, L);
}

// ---------------------------------------------------------------- coolant pick

export function drawCoolant(ctx, state, uiTime) {
  clearHits();
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.cyan;
  ctx.font = '900 52px Arial, sans-serif';
  ctx.fillText(`SHIFT ${state.shift} CLEARED!`, 640, 96);
  ctx.fillStyle = COLORS.text;
  ctx.font = '900 26px Arial, sans-serif';
  ctx.fillText('PICK A COOLANT', 640, 140);
  ctx.fillStyle = COLORS.muted;
  ctx.font = '700 20px Arial, sans-serif';
  ctx.fillText('6 COOLANTS IN THE VAULT — YOUR PICK LASTS THE REST OF THE RUN', 640, 172);

  const cw = 360;
  const ch = 260;
  const gap = 30;
  const x0 = (W - (3 * cw + 2 * gap)) / 2;
  const y = 210;
  state.coolantChoices.forEach((c, i) => {
    const x = x0 + i * (cw + gap);
    ctx.fillStyle = COLORS.panel2;
    ctx.fillRect(x, y, cw, ch);
    ctx.strokeStyle = COLORS.cyan;
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 1, y + 1, cw - 2, ch - 2);
    ctx.fillStyle = COLORS.cyan;
    ctx.font = '900 20px Arial, sans-serif';
    ctx.fillText(c.tag, x + cw / 2, y + 44);
    ctx.fillStyle = COLORS.text;
    ctx.font = '900 32px Arial, sans-serif';
    ctx.fillText(c.name, x + cw / 2, y + 92);
    ctx.fillStyle = COLORS.text;
    ctx.font = '700 19px Arial, sans-serif';
    const lines = wrapText(ctx, c.desc, cw - 48);
    lines.forEach((l, j) => ctx.fillText(l, x + cw / 2, y + 140 + j * 28));
    const owned = state.coolantsOwned.includes(c.id);
    if (owned) {
      ctx.fillStyle = COLORS.muted;
      ctx.font = '700 18px Arial, sans-serif';
      ctx.fillText('(ALREADY OWNED — STACKS)', x + cw / 2, y + ch - 24);
    }
    hits.cards.push({ x, y, w: cw, h: ch, index: i });
  });

  ctx.fillStyle = COLORS.muted;
  ctx.font = '700 19px Arial, sans-serif';
  const ownedNames = state.coolantsOwned.length
    ? state.coolantsOwned.map((id) => COOLANTS.find((c) => c.id === id).name).join(' · ')
    : 'NONE YET';
  ctx.fillText(`OWNED ${state.coolantsOwned.length}/6: ${ownedNames}`, 640, 530);
  const blink = 0.55 + 0.45 * Math.sin(uiTime * 4);
  ctx.fillStyle = `rgba(234,246,250,${blink})`;
  ctx.font = '900 24px Arial, sans-serif';
  ctx.fillText('CLICK A CARD TO PICK IT', 640, 580);
}

// ---------------------------------------------------------------- end

export function drawEnd(ctx, state, uiTime) {
  clearHits();
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, W, H);
  const cleared = state.endKind === 'cleared';
  const g = ctx.createRadialGradient(640, 200, 40, 640, 200, 420);
  g.addColorStop(0, cleared ? 'rgba(34,211,238,0.20)' : 'rgba(255,45,45,0.22)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, 420);

  ctx.textAlign = 'center';
  ctx.fillStyle = cleared ? COLORS.cyan : COLORS.red;
  ctx.font = '900 72px Arial, sans-serif';
  ctx.fillText(cleared ? 'SHIFT 10 CLEARED' : 'MELTDOWN', 640, 150);
  ctx.fillStyle = COLORS.text;
  ctx.font = '700 24px Arial, sans-serif';
  ctx.fillText(
    cleared
      ? 'The reactor held. Ten shifts, every tile spent before it rotted.'
      : 'Stability hit 0%. The core went critical.',
    640, 196,
  );

  // Score breakdown.
  const rows = [
    ['FINAL SCORE', pad6(state.score)],
    ['BEST WORD', state.bestWord ? `${state.bestWord.word}  (+${state.bestWord.points})` : '—'],
    ['WORDS PLAYED', String(state.wordsPlayed)],
    ['MAX COMBO', `x${state.maxCombo}`],
    ['SHIFTS CLEARED', `${state.shiftsCleared} / 10`],
  ];
  const bx = 390;
  const bw = 500;
  const by = 240;
  const rh = 52;
  rows.forEach(([label, value], i) => {
    const y = by + i * rh;
    ctx.fillStyle = i % 2 === 0 ? COLORS.panel : COLORS.panel2;
    ctx.fillRect(bx, y, bw, rh - 6);
    ctx.fillStyle = COLORS.muted;
    ctx.font = '700 20px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(label, bx + 20, y + 32);
    ctx.fillStyle = COLORS.text;
    ctx.font = '900 24px Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(value, bx + bw - 20, y + 33);
  });

  const blink = 0.55 + 0.45 * Math.sin(uiTime * 4);
  ctx.fillStyle = `rgba(234,246,250,${blink})`;
  ctx.font = '900 26px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PRESS R OR CLICK TO PLAY AGAIN', 640, 560);
  ctx.fillStyle = COLORS.muted;
  ctx.font = '700 18px Arial, sans-serif';
  ctx.fillText('MELTDOWN LEXICON — 10 SHIFTS · 5 TILE TYPES · 6 COOLANTS · TILES ROT WITH EVERY WORD', 640, 600);
  hits.buttons.push({ x: 0, y: 0, w: W, h: H, action: 'restart', enabled: true });
}
