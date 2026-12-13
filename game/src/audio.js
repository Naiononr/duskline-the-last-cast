// Synthesised sound effects only — no audio files, no music. Everything is a short
// oscillator or filtered-noise gesture, created lazily on the first user gesture so
// browsers never block it. `muted` silences the whole bus.
let ctx = null;
let master = null;
export let muted = false;

function ensure() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
  return true;
}

export function unlockAudio() { ensure(); }
export function toggleMute() { muted = !muted; return muted; }

function tone(freq, dur, { type = 'sine', vol = 0.2, slide = 0, delay = 0 } = {}) {
  if (muted || !ensure()) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noise(dur, { vol = 0.2, freq = 1200, q = 0.8, slide = 0, delay = 0 } = {}) {
  if (muted || !ensure()) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(freq, t0);
  if (slide) filter.frequency.exponentialRampToValueAtTime(Math.max(60, freq + slide), t0 + dur);
  filter.Q.value = q;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(vol, t0 + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(gain).connect(master);
  src.start(t0);
}

export const sfx = {
  cast()   { noise(0.35, { vol: 0.16, freq: 900, slide: 1400, q: 1.4 }); },
  splash(big = false) {
    noise(big ? 0.5 : 0.28, { vol: big ? 0.3 : 0.18, freq: 700, slide: -450, q: 0.7 });
    tone(320, 0.18, { type: 'sine', vol: 0.08, slide: -180 });
  },
  nibble() { tone(660, 0.09, { type: 'triangle', vol: 0.1, slide: -160 }); },
  bite()   { tone(1180, 0.16, { type: 'square', vol: 0.07 }); tone(1180, 0.16, { type: 'square', vol: 0.07, delay: 0.14 }); noise(0.3, { vol: 0.22, freq: 800, slide: -400 }); },
  hook(perfect) {
    tone(perfect ? 990 : 740, 0.14, { type: 'triangle', vol: 0.16, slide: 320 });
    if (perfect) tone(1480, 0.2, { type: 'triangle', vol: 0.14, delay: 0.08 });
  },
  reel()   { noise(0.05, { vol: 0.05, freq: 2600, q: 3 }); },
  creak()  { tone(140 + Math.random() * 60, 0.16, { type: 'sawtooth', vol: 0.035, slide: 70 }); },
  surge()  { noise(0.45, { vol: 0.2, freq: 500, slide: 500, q: 0.8 }); },
  snap()   { noise(0.12, { vol: 0.3, freq: 3200, q: 2 }); tone(220, 0.4, { type: 'triangle', vol: 0.14, slide: -140, delay: 0.05 }); },
  escape() { tone(520, 0.35, { type: 'triangle', vol: 0.12, slide: -260 }); },
  ui()     { tone(880, 0.07, { type: 'triangle', vol: 0.08 }); },
  buy()    { tone(1320, 0.1, { type: 'triangle', vol: 0.12 }); tone(1760, 0.16, { type: 'triangle', vol: 0.12, delay: 0.07 }); },
  bird()   { const f = 2200 + Math.random() * 900; tone(f, 0.12, { type: 'sine', vol: 0.03, slide: 500 }); tone(f * 1.12, 0.1, { type: 'sine', vol: 0.025, slide: -350, delay: 0.16 }); },
  caught(rarity) {
    const base = { junk: 330, common: 523, uncommon: 587, rare: 659, epic: 784, legendary: 880 }[rarity] || 523;
    [0, 4, 7, 12].forEach((semi, i) =>
      tone(base * Math.pow(2, semi / 12), 0.34, { type: 'triangle', vol: 0.15, delay: i * 0.09 }));
    if (rarity === 'legendary' || rarity === 'epic')
      [16, 19, 24].forEach((semi, i) =>
        tone(base * Math.pow(2, semi / 12), 0.5, { type: 'sine', vol: 0.12, delay: 0.36 + i * 0.11 }));
  },
};
