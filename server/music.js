// An original music bed for Kora's videos, composed in code (no samples, nothing licensed): a warm chord pad, a soft bass,
// a gentle kick and shaker. Four moods; the key and tempo come from a seed so videos do not all sound the same.
// writeBed(file, seconds, { mood, seed }) → writes a 44.1 kHz stereo 16-bit WAV.
const fs = require('fs');

const SR = 44100, TAU = Math.PI * 2;
const MOODS = {
  calm:    { bpm: 84,  prog: [[0, 4, 7, 11], [-3, 0, 4, 7], [5, 9, 12, 16], [7, 11, 14, 17]], kick: 0.35, shaker: 0.05, bass: 0.30 },
  upbeat:  { bpm: 104, prog: [[0, 4, 7, 12], [7, 11, 14, 19], [9, 12, 16, 21], [5, 9, 12, 17]], kick: 0.55, shaker: 0.08, bass: 0.40 },
  hopeful: { bpm: 92,  prog: [[0, 4, 7, 14], [5, 9, 12, 16], [9, 12, 16, 19], [7, 11, 14, 17]], kick: 0.45, shaker: 0.06, bass: 0.35 },
  focus:   { bpm: 96,  prog: [[0, 3, 7, 10], [-4, 0, 3, 7], [-2, 2, 5, 9], [-5, -1, 2, 7]], kick: 0.50, shaker: 0.07, bass: 0.38 },
};

function writeBed(file, seconds, { mood = 'hopeful', seed = 1 } = {}) {
  const M = MOODS[mood] || MOODS.hopeful;
  let r = (seed >>> 0) || 1; const rnd = () => ((r = (r * 1664525 + 1013904223) >>> 0) / 4294967296);
  const root = 57 + Math.floor(rnd() * 7) - 3;              // around A3
  const bpm = M.bpm + Math.floor(rnd() * 7) - 3, beat = 60 / bpm, bar = beat * 4;
  const N = Math.ceil(seconds * SR), L = new Float32Array(N), R = new Float32Array(N);
  const hz = (n) => 440 * Math.pow(2, (n - 69) / 12);
  const add = (t0, len, fn, gl, gr) => { const s0 = Math.round(t0 * SR), n = Math.round(len * SR); for (let i = 0; i < n; i++) { const k = s0 + i; if (k >= N) break; const x = fn(i / SR, len); L[k] += x * gl; R[k] += x * gr; } };

  for (let b = 0, t = 0; t < seconds; b++, t += bar) {
    const chord = M.prog[b % M.prog.length];
    // pad: each note a soft sine + a little triangle, slow attack and release, slightly spread left and right
    chord.forEach((iv, j) => {
      const f = hz(root + iv); const pan = (j - 1.5) * 0.25;
      add(t, bar + 0.6, (x, len) => {
        const env = Math.min(1, x / 0.8) * Math.min(1, (len - x) / 0.8);
        const tri = (2 / Math.PI) * Math.asin(Math.sin(TAU * f * x));
        return env * (0.6 * Math.sin(TAU * f * x) + 0.15 * tri + 0.08 * Math.sin(TAU * f * 2.003 * x)) * 0.09;
      }, 1 - pan, 1 + pan);
    });
    // bass on beats 1 and 3
    for (const k of [0, 2]) add(t + k * beat, beat * 1.6, (x) => Math.exp(-x * 2.2) * Math.sin(TAU * hz(root - 12 + chord[0]) * x) * M.bass * 0.5, 1, 1);
    // kick on every beat after the first bar, shaker on off-beats
    if (b > 0) for (let k = 0; k < 4; k++) {
      add(t + k * beat, 0.28, (x) => { const ph = TAU * (48 * x + (90 / 30) * (1 - Math.exp(-x * 30))); return Math.sin(ph) * Math.exp(-x * 9) * M.kick * 0.6; }, 1, 1);
      add(t + k * beat + beat / 2, 0.06, (x) => (rnd() * 2 - 1) * Math.exp(-x * 60) * M.shaker, 0.8, 1.2);
    }
  }
  // fade in and out, normalise to -3 dBFS, write
  let peak = 0.0001; for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const g = 0.7 / peak, fi = SR * 1.5, fo = SR * 2.5;
  const buf = Buffer.alloc(44 + N * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(N * 4, 40);
  for (let i = 0; i < N; i++) {
    const env = Math.min(1, i / fi, (N - i) / fo);
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(L[i] * g * env * 32767))), 44 + i * 4);
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(R[i] * g * env * 32767))), 46 + i * 4);
  }
  fs.writeFileSync(file, buf);
  return file;
}

module.exports = { writeBed, MOODS: Object.keys(MOODS) };
