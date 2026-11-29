// Sons générés avec la Web Audio API : aucun fichier audio.

const STORAGE_KEY = 'menagerie-muted';

let ctx = null;
let master = null;
let muted = readMuted();

function readMuted() {
  try { return localStorage.getItem(STORAGE_KEY) === '1'; } catch { return false; }
}

function ensure() {
  if (!ctx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    ctx = new AudioCtx();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.6;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

// À appeler lors d'un geste de l'utilisateur pour débloquer l'audio du navigateur.
export function unlock() { ensure(); }

export function isMuted() { return muted; }

export function setMuted(value) {
  muted = value;
  try { localStorage.setItem(STORAGE_KEY, value ? '1' : '0'); } catch { /* stockage indisponible */ }
  if (master) master.gain.setTargetAtTime(value ? 0 : 0.6, ctx.currentTime, 0.02);
}

function tone({ freq, type = 'sine', start = 0, duration = 0.3, gain = 0.3, attack = 0.005, glide = null, filter = null }) {
  const t0 = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (glide) osc.frequency.exponentialRampToValueAtTime(glide, t0 + duration);
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.exponentialRampToValueAtTime(gain, t0 + attack);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  let node = osc;
  if (filter) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = filter;
    osc.connect(f);
    node = f;
  }
  node.connect(env);
  env.connect(master);
  osc.start(t0);
  osc.stop(t0 + duration + 0.05);
}

function noise({ start = 0, duration = 0.12, gain = 0.4, freq = 1800, q = 0.8 }) {
  const t0 = ctx.currentTime + start;
  const length = Math.ceil(ctx.sampleRate * duration);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  const env = ctx.createGain();
  env.gain.value = gain;
  src.connect(f); f.connect(env); env.connect(master);
  src.start(t0);
}

// Carte piochée : glissement léger, plus aigu et plus bref que la carte posée.
export function cardDrawn() {
  if (!ensure() || muted) return;
  noise({ duration: 0.16, gain: 0.22, freq: 3200, q: 0.6 });
  tone({ freq: 520, glide: 780, type: 'triangle', duration: 0.12, gain: 0.05, start: 0.03 });
}

// Carte posée : froissement de parchemin et petit choc sourd.
export function cardPlaced() {
  if (!ensure() || muted) return;
  noise({ duration: 0.14, gain: 0.55, freq: 2400, q: 0.6 });
  tone({ freq: 140, glide: 70, type: 'sine', duration: 0.12, gain: 0.35 });
}

// Tintement de pièce : deux partiels aigus légèrement décalés.
export function coin() {
  if (!ensure() || muted) return;
  tone({ freq: 1975, type: 'triangle', duration: 0.35, gain: 0.18 });
  tone({ freq: 2637, type: 'sine', duration: 0.5, gain: 0.12, start: 0.06 });
  tone({ freq: 3951, type: 'sine', duration: 0.25, gain: 0.05, start: 0.06 });
}

export function select() {
  if (!ensure() || muted) return;
  tone({ freq: 880, type: 'sine', duration: 0.08, gain: 0.08 });
}

// Fin de manche : petit carillon.
export function chime() {
  if (!ensure() || muted) return;
  [784, 988, 1175, 1568].forEach((f, i) => tone({ freq: f, type: 'triangle', start: i * 0.09, duration: 0.6, gain: 0.12 }));
}

// Fanfare finale : cuivres stylisés puis accord tenu.
export function fanfare() {
  if (!ensure() || muted) return;
  const notes = [[523, 0, 0.18], [523, 0.2, 0.12], [523, 0.34, 0.12], [659, 0.48, 0.3], [784, 0.82, 0.22], [659, 1.06, 0.14], [784, 1.22, 0.8]];
  for (const [f, start, d] of notes) {
    tone({ freq: f, type: 'sawtooth', start, duration: d + 0.1, gain: 0.12, attack: 0.03, filter: 2200 });
    tone({ freq: f / 2, type: 'square', start, duration: d + 0.1, gain: 0.04, attack: 0.03, filter: 900 });
  }
  for (const f of [523, 659, 784, 1047]) {
    tone({ freq: f, type: 'sawtooth', start: 2.05, duration: 1.6, gain: 0.08, attack: 0.05, filter: 1800 });
  }
  [2093, 2637, 3136].forEach((f, i) => tone({ freq: f, type: 'sine', start: 2.05 + i * 0.12, duration: 1.2, gain: 0.05 }));
}
