// coolants.js — the 6 coolants, picked between shifts.
//
// After clearing a shift, the player picks 1 of 3 coolants drawn at random
// from the 6. A coolant applies for the rest of the run; picking the same
// one again later stacks where that makes sense (REROLL re-arms, CRYO CORE
// pays again, the rest are already on). The pick screen always shows the
// running total: 6 COOLANTS in the vault.

export const COOLANTS = [
  {
    id: 'slow-burn',
    name: 'SLOW BURN',
    desc: 'Unused tiles tick rot every OTHER word.',
    tag: 'ROT ×½',
  },
  {
    id: 'reroll',
    name: 'REROLL',
    desc: 'Replace the whole rack once per shift. Free.',
    tag: '1 / SHIFT',
  },
  {
    id: 'rot-shield',
    name: 'ROT SHIELD',
    desc: 'The lowest-rot tile is immune to rot each shift.',
    tag: 'SHIELD',
  },
  {
    id: 'cryo-core',
    name: 'CRYO CORE',
    desc: '+15 stability immediately.',
    tag: '+15 STAB',
  },
  {
    id: 'hot-streak',
    name: 'HOT STREAK',
    desc: 'Combo survives one invalid word per shift.',
    tag: '1 SAVE',
  },
  {
    id: 'lead-lining',
    name: 'LEAD LINING',
    desc: 'Lead tiles worth DOUBLE points.',
    tag: 'LEAD ×2',
  },
];

export function coolantById(id) {
  return COOLANTS.find((c) => c.id === id);
}

// Draw 3 distinct coolants at random (seeded rng in shots, Math.random live).
export function drawCoolantChoices(rng) {
  const pool = [...COOLANTS];
  const out = [];
  while (out.length < 3 && pool.length > 0) {
    out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  }
  return out;
}

// Apply a picked coolant to the run state. Returns a short line for the receipt.
export function applyCoolant(state, id) {
  if (!state.coolantsOwned.includes(id)) state.coolantsOwned.push(id);
  switch (id) {
    case 'slow-burn':
      state.hasSlowBurn = true;
      return 'SLOW BURN ON — rot ticks every other word';
    case 'reroll':
      state.rerollLeft = (state.rerollLeft ?? 0) + 1;
      return 'REROLL ARMED — replace the rack once this shift';
    case 'rot-shield':
      state.hasRotShield = true;
      return 'ROT SHIELD ON — lowest-rot tile is safe';
    case 'cryo-core':
      state.stability = Math.min(100, state.stability + 15);
      return 'CRYO CORE — +15 STABILITY';
    case 'hot-streak':
      state.hasHotStreak = true;
      return 'HOT STREAK ON — combo survives one bad word per shift';
    case 'lead-lining':
      state.hasLeadLining = true;
      return 'LEAD LINING ON — Lead tiles pay double';
    default:
      return '';
  }
}
