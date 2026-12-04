// ui_hud.js — the HUD: score, stability bar, combo, shift + quota.
//
// Big readable numbers everywhere: score in 6 digits, stability % at 40px,
// combo xN at 48px, quota as a labelled bar. Palette: hot red, cool cyan,
// dark neutral only. The quota bar is labelled in POINTS ("QUOTA n/m PTS")
// because the quota is a per-shift points target, not the total score —
// an unlabeled n/m next to the score reads as a contradiction.

import { COLORS } from './ui_rack.js';

export function pad6(n) {
  return String(Math.max(0, Math.floor(n))).padStart(6, '0');
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = COLORS.panel;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#26333f';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
}

// Top bar: title left, shift + quota center, best right. y is the bar top.
export function drawTopBar(ctx, state, y) {
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = COLORS.text;
  ctx.font = '900 28px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('MELTDOWN LEXICON', 24, y + 36);

  // Shift + quota, centered.
  const qx = 470;
  const qw = 340;
  ctx.fillStyle = COLORS.muted;
  ctx.font = '700 18px Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`SHIFT ${state.shift}/10`, qx - 12, y + 36);
  ctx.fillStyle = '#0b0e12';
  ctx.fillRect(qx, y + 14, qw, 24);
  ctx.fillStyle = state.quotaProgress >= state.quota ? COLORS.cyan : '#0e7490';
  ctx.fillRect(qx, y + 14, qw * Math.min(1, state.quotaProgress / state.quota), 24);
  ctx.strokeStyle = COLORS.cyan;
  ctx.lineWidth = 2;
  ctx.strokeRect(qx, y + 14, qw, 24);
  ctx.fillStyle = COLORS.text;
  ctx.font = '900 18px Arial, sans-serif';
  ctx.textAlign = 'center';
  // Quota is points (quotaProgress += word points): label the units so
  // the bar cannot be read against the total score.
  ctx.fillText(`QUOTA ${state.quotaProgress}/${state.quota} PTS`, qx + qw / 2, y + 32);

  ctx.fillStyle = COLORS.muted;
  ctx.font = '700 18px Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`BEST ${pad6(state.best)}`, 1256, y + 36);
}

// Row 2: SCORE | STABILITY | COMBO. y is the row top, h the row height.
export function drawHudRow(ctx, state, y, h) {
  // Score.
  panel(ctx, 24, y, 330, h);
  ctx.fillStyle = COLORS.muted;
  ctx.font = '700 16px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('SCORE', 44, y + 26);
  ctx.fillStyle = COLORS.text;
  ctx.font = '900 44px Arial, sans-serif';
  ctx.fillText(pad6(state.score), 44, y + 68);

  // Stability.
  panel(ctx, 374, y, 532, h);
  ctx.fillStyle = COLORS.muted;
  ctx.font = '700 16px Arial, sans-serif';
  ctx.fillText('STABILITY', 394, y + 26);
  const barX = 394;
  const barY = y + 38;
  const barW = 380;
  const barH = 30;
  ctx.fillStyle = '#0b0e12';
  ctx.fillRect(barX, barY, barW, barH);
  const frac = Math.max(0, state.stability / 100);
  const low = state.stability <= 25;
  ctx.fillStyle = low ? COLORS.red : COLORS.cyan;
  ctx.fillRect(barX, barY, barW * frac, barH);
  ctx.strokeStyle = low ? COLORS.red : COLORS.cyan;
  ctx.lineWidth = 2;
  ctx.strokeRect(barX, barY, barW, barH);
  ctx.fillStyle = low ? COLORS.redSoft : COLORS.text;
  ctx.font = '900 40px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`${Math.round(state.stability)}%`, barX + barW + 16, barY + 32);
  if (low && h >= 80) {
    ctx.fillStyle = COLORS.red;
    ctx.font = '900 16px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('CORE CRITICAL', barX, y + h - 6);
  }

  // Combo: big xN + an 8-pip meter (the cap of 8 lives in the meter, never
  // in text). Lit pips = current combo.
  panel(ctx, 926, y, 330, h);
  ctx.fillStyle = COLORS.muted;
  ctx.font = '700 16px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('COMBO', 946, y + 26);
  const lit = state.streak > 0;
  ctx.fillStyle = lit ? COLORS.cyan : COLORS.muted;
  ctx.font = '900 48px Arial, sans-serif';
  ctx.fillText(`x${state.combo}`, 946, y + 70);
  ctx.fillStyle = COLORS.muted;
  ctx.font = '700 16px Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(lit ? `${state.streak} IN A ROW` : 'BUILD A STREAK', 1236, y + 26);
  const pipY = y + h - 18;
  for (let p = 0; p < 8; p++) {
    const px = 1060 + p * 16;
    ctx.fillStyle = p < state.combo ? COLORS.cyan : '#1a222b';
    ctx.fillRect(px, pipY, 12, 12);
    ctx.strokeStyle = p < state.combo ? COLORS.cyan : '#2a3947';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(px + 0.75, pipY + 0.75, 10.5, 10.5);
  }
  ctx.textAlign = 'left';
}

// The cover banner: title + spec numbers + twist in huge text.
export function drawCoverBanner(ctx) {
  ctx.fillStyle = '#0d1216';
  ctx.fillRect(0, 0, 1280, 118);
  ctx.fillStyle = COLORS.cyan;
  ctx.fillRect(0, 118, 1280, 3);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.text;
  ctx.font = '900 54px Arial, sans-serif';
  ctx.fillText('MELTDOWN LEXICON', 640, 56);
  ctx.fillStyle = COLORS.cyan;
  ctx.font = '900 24px Arial, sans-serif';
  ctx.fillText('5 TILE TYPES · 6 COOLANTS · LETTER ROT · 10 SHIFTS', 640, 88);
  ctx.fillStyle = COLORS.redSoft;
  ctx.font = '700 20px Arial, sans-serif';
  ctx.fillText('Tiles rot with every word — spend a rotting tile before it turns red and drains your core.', 640, 112);
}
