// shifts.js — the 10-shift run structure.
//
// Each shift has a points quota. Reaching it clears the shift and opens a
// COOLANT PICK, then the next shift begins. Clearing SHIFT 10's quota wins
// the run ("SHIFT 10 CLEARED"). The rack grows from 7 tiles (shifts 1–3)
// to 8 tiles (shifts 4–10), and rot starts lower from shift 6, so later
// shifts rot faster.

export const SHIFT_COUNT = 10;

export const SHIFTS = [
  { shift: 1, quota: 60, note: 'Warm-up shift' },
  { shift: 2, quota: 80, note: 'Rot settles in' },
  { shift: 3, quota: 100, note: 'First real test' },
  { shift: 4, quota: 120, note: 'Rack grows to 8 tiles' },
  { shift: 5, quota: 140, note: 'Volatiles multiply' },
  { shift: 6, quota: 160, note: 'Rot starts lower now' },
  { shift: 7, quota: 180, note: 'The core runs hot' },
  { shift: 8, quota: 200, note: 'Two hundred to clear' },
  { shift: 9, quota: 220, note: 'Almost there' },
  { shift: 10, quota: 240, note: 'Final shift — clear it to win' },
];

export function shiftDef(shift) {
  return SHIFTS[Math.min(Math.max(shift, 1), SHIFT_COUNT) - 1];
}

export function rackSizeFor(shift) {
  return shift >= 4 ? 8 : 7;
}

// Fresh tiles start at rot 4 in shifts 1–5, rot 3 from shift 6 (faster rot).
export function rotStartFor(shift) {
  return shift >= 6 ? 3 : 4;
}
