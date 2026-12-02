// audio.js — WebAudio synthesis SFX (oscillators only, no audio files).
// M toggles mute. Audio starts on the first user gesture.

let ac = null;
let muted = false;

export function setMuted(m) {
  muted = m;
}

export function isMuted() {
  return muted;
}

export function ensureAudio() {
  if (!ac) {
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      ac = null;
    }
  }
  if (ac && ac.state === 'suspended') ac.resume();
  return ac;
}

function tone(freq, dur, type = 'sine', vol = 0.12, when = 0) {
  if (muted) return;
  const ctx = ensureAudio();
  if (!ctx) return;
  const t0 = ctx.currentTime + when;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

export function sfxClick() {
  tone(660, 0.06, 'triangle', 0.08);
}

export function sfxGood() {
  tone(523, 0.09, 'sine', 0.12);
  tone(784, 0.12, 'sine', 0.12, 0.07);
}

export function sfxBad() {
  tone(160, 0.18, 'sawtooth', 0.09);
  tone(110, 0.22, 'sawtooth', 0.09, 0.08);
}

export function sfxRotten() {
  tone(220, 0.1, 'square', 0.08);
  tone(180, 0.14, 'square', 0.08, 0.09);
}

export function sfxClear() {
  [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.14, 'sine', 0.11, i * 0.08));
}

export function sfxMeltdown() {
  [400, 300, 200, 120].forEach((f, i) => tone(f, 0.3, 'sawtooth', 0.1, i * 0.14));
}
