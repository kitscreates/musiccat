// MusicCat piece recogniser: turns sound (or sheet music) into "chroma" (how much of each of the
// 12 notes C, C#, D ... B is sounding), smooths it, and finds which piece in the library a
// stretch of playing lines up with best, allowing for playing faster or slower than written.
"use strict";

const SID_SR = 16000, SID_FFT = 4096, SID_HOP = 512;
const SID_RAW_FPS = SID_SR / SID_HOP / 4;        // 7.8125 raw chroma frames a second
const SID_DOWN = 2;                               // features: every 2nd smoothed frame -> ~3.9 a second
const SID_SMOOTH = 9;                             // smoothing window, in raw frames (~1.15 s)

// ---- chroma from a magnitude spectrum (dB, bins 0..N/2) ----
let SID_MAP = null;
function sidMap() {
  if (SID_MAP) return SID_MAP;
  const bins = [];
  for (let k = 1; k <= SID_FFT / 2; k++) {
    const f = k * SID_SR / SID_FFT;
    if (f < 60 || f > 2100) continue;
    const p = 69 + 12 * Math.log2(f / 440), r = Math.round(p), d = Math.abs(p - r);
    const w = Math.max(0, 1 - 2 * d);                  // closer to an exact note counts more
    if (w > 0) bins.push([k, ((r % 12) + 12) % 12, w]);
  }
  return (SID_MAP = bins);
}
function chromaFromDb(db, out) {                        // adds this frame's energy per note name
  for (const [k, pc, w] of sidMap()) out[pc] += w * Math.pow(10, db[k] / 10);
}

// ---- chroma from notes (sheet music), shaped like a piano sound with overtones ----
const SID_HARM = [[0, 1], [0, 0.5], [7, 0.33], [0, 0.25], [4, 0.2], [7, 0.15]];
function chromaFromNotes(notes, fps = SID_RAW_FPS) {
  let end = 0; for (const n of notes) end = Math.max(end, n[2]);
  const nf = Math.ceil((end + 1) * fps), E = new Float32Array(nf * 12), dt = 1 / fps;
  for (const [p, on, off] of notes) {
    const tau = 1.6 * Math.pow(2, -(p - 60) / 24);      // high notes die away faster
    const f0 = Math.floor(on * fps), f1 = Math.min(nf - 1, Math.ceil((off + 0.3) * fps));
    for (let f = f0; f <= f1; f++) {
      const t = (f + 0.5) * dt;
      if (t < on) continue;
      let a = Math.exp(-(Math.min(t, off) - on) / tau);
      if (t > off) a *= Math.exp(-(t - off) / 0.08);
      const e = a * a;
      for (const [iv, w] of SID_HARM) E[f * 12 + (p + iv) % 12] += e * w * w;
    }
  }
  return E;
}

// ---- smoothing into features that ignore loudness and touch (like the "CENS" recipe) ----
function sidFeatures(raw) {                             // raw: Float32Array 12*n energies
  const n = raw.length / 12, q = new Float32Array(raw.length);
  for (let f = 0; f < n; f++) {
    let s = 0; for (let c = 0; c < 12; c++) s += raw[f * 12 + c];
    if (s <= 1e-12) continue;
    for (let c = 0; c < 12; c++) {
      const v = raw[f * 12 + c] / s;
      q[f * 12 + c] = v > 0.4 ? 4 : v > 0.2 ? 3 : v > 0.1 ? 2 : v > 0.05 ? 1 : 0;
    }
  }
  const W = SID_SMOOTH, win = []; for (let i = 0; i < W; i++) win.push(Math.sin(Math.PI * (i + 1) / (W + 1)) ** 2);
  const m = Math.floor(n / SID_DOWN), out = new Float32Array(m * 12);
  for (let o = 0; o < m; o++) {
    const c0 = o * SID_DOWN; let norm = 0;
    for (let c = 0; c < 12; c++) {
      let s = 0;
      for (let i = 0; i < W; i++) { const f = c0 + i - (W >> 1); if (f >= 0 && f < n) s += win[i] * q[f * 12 + c]; }
      out[o * 12 + c] = s; norm += s * s;
    }
    norm = Math.sqrt(norm);
    if (norm > 0) for (let c = 0; c < 12; c++) out[o * 12 + c] /= norm;
  }
  return out;
}

// ---- library packing: 4 bits per note name ----
function sidPack(feat) {
  const n = feat.length / 12, b = new Uint8Array(n * 6);
  for (let f = 0; f < n; f++) for (let c = 0; c < 12; c += 2) {
    const a = Math.min(15, Math.round(feat[f * 12 + c] * 15)), d = Math.min(15, Math.round(feat[f * 12 + c + 1] * 15));
    b[f * 6 + c / 2] = (a << 4) | d;
  }
  return b;
}
function sidUnpack(b) {
  const n = b.length / 6, out = new Float32Array(n * 12);
  for (let f = 0; f < n; f++) {
    let norm = 0;
    for (let c = 0; c < 12; c += 2) { const v = b[f * 6 + c / 2]; out[f * 12 + c] = v >> 4; out[f * 12 + c + 1] = v & 15; }
    for (let c = 0; c < 12; c++) norm += out[f * 12 + c] ** 2;
    norm = Math.sqrt(norm) || 1;
    for (let c = 0; c < 12; c++) out[f * 12 + c] /= norm;
  }
  return out;
}

// ---- matching: the best place in a piece for a stretch of playing, at 0.5x to 2x speed ----
// Every frame of the playing is used exactly once, so scores are comparable (lower = better).
function sidMatchOne(Q, R, D0, D1, D2, C0, C1) {
  const n = Q.length / 12, m = R.length / 12, INF = 1e9;
  if (m < 4) return { cost: 9, end: 0 };
  const row = (i, C) => {                               // cost of matching playing frame i with every frame of the piece
    const a = i * 12, q0 = Q[a], q1 = Q[a + 1], q2 = Q[a + 2], q3 = Q[a + 3], q4 = Q[a + 4], q5 = Q[a + 5],
          q6 = Q[a + 6], q7 = Q[a + 7], q8 = Q[a + 8], q9 = Q[a + 9], q10 = Q[a + 10], q11 = Q[a + 11];
    for (let j = 0, b = 0; j < m; j++, b += 12)
      C[j] = 1 - (q0 * R[b] + q1 * R[b + 1] + q2 * R[b + 2] + q3 * R[b + 3] + q4 * R[b + 4] + q5 * R[b + 5] +
                  q6 * R[b + 6] + q7 * R[b + 7] + q8 * R[b + 8] + q9 * R[b + 9] + q10 * R[b + 10] + q11 * R[b + 11]);
  };
  row(0, C1);
  for (let j = 0; j < m; j++) { D1[j] = C1[j]; D2[j] = INF; }   // can start anywhere in the piece
  for (let i = 1; i < n; i++) {
    row(i, C0);
    D0[0] = INF;
    for (let j = 1; j < m; j++) {
      let v = D1[j - 1];                                // both move on one step
      if (j >= 2 && D1[j - 2] < v) v = D1[j - 2];       // playing faster than written
      const w = D2[j - 1] + C1[j];                      // playing slower than written
      D0[j] = (w < v ? w : v) + C0[j];
    }
    let t = D2; D2 = D1; D1 = D0; D0 = t;
    t = C1; C1 = C0; C0 = t;
  }
  let best = Infinity, bestJ = 0;
  for (let j = 0; j < m; j++) if (D1[j] < best) { best = D1[j]; bestJ = j; }
  return { cost: best / n, end: bestJ };
}

// Like sidMatchOne, but gives up (returns Infinity) as soon as the cost can't end up below "limit".
function sidMatchBounded(Q, R, limit, D0, D1, D2, C0, C1) {
  const n = Q.length / 12, m = R.length / 12, INF = 1e9, stop = limit * n;
  if (m < 4) return Infinity;
  const row = (i, C) => {
    const a = i * 12, q0 = Q[a], q1 = Q[a + 1], q2 = Q[a + 2], q3 = Q[a + 3], q4 = Q[a + 4], q5 = Q[a + 5],
          q6 = Q[a + 6], q7 = Q[a + 7], q8 = Q[a + 8], q9 = Q[a + 9], q10 = Q[a + 10], q11 = Q[a + 11];
    for (let j = 0, b = 0; j < m; j++, b += 12)
      C[j] = 1 - (q0 * R[b] + q1 * R[b + 1] + q2 * R[b + 2] + q3 * R[b + 3] + q4 * R[b + 4] + q5 * R[b + 5] +
                  q6 * R[b + 6] + q7 * R[b + 7] + q8 * R[b + 8] + q9 * R[b + 9] + q10 * R[b + 10] + q11 * R[b + 11]);
  };
  row(0, C1);
  let lo = INF;
  for (let j = 0; j < m; j++) { D1[j] = C1[j]; D2[j] = INF; if (C1[j] < lo) lo = C1[j]; }
  if (lo > stop) return Infinity;
  for (let i = 1; i < n; i++) {
    row(i, C0);
    D0[0] = INF; lo = INF;
    for (let j = 1; j < m; j++) {
      let v = D1[j - 1];
      if (j >= 2 && D1[j - 2] < v) v = D1[j - 2];
      const w = D2[j - 1] + C1[j];
      const d = (w < v ? w : v) + C0[j];
      D0[j] = d; if (d < lo) lo = d;
    }
    if (lo > stop) return Infinity;                     // every path already costs too much
    let t = D2; D2 = D1; D1 = D0; D0 = t;
    t = C1; C1 = C0; C0 = t;
  }
  let best = Infinity;
  for (let j = 0; j < m; j++) if (D1[j] < best) best = D1[j];
  return best / n;
}

// "Chance": how well the same playing, moved into each of the 11 other keys, matches anything
// in the library (other than the piece itself). A real match fits its piece far better than
// chance; a simple tune that only resembles something fits "something" about as well in any key.
// Stops early once it finds a match better than "enough" (the answer is then just "too close").
function sidChance(Q, lib, skipName, enough, limit) {
  let mx = 0; for (const p of lib) mx = Math.max(mx, p.feat.length / 12);
  const A = () => new Float32Array(mx);
  const D0 = A(), D1 = A(), D2 = A(), C0 = A(), C1 = A();
  const R = new Float32Array(Q.length);
  let best = limit;
  for (let s = 1; s < 12; s++) {
    for (let f = 0; f < Q.length / 12; f++) for (let c = 0; c < 12; c++) R[f * 12 + (c + s) % 12] = Q[f * 12 + c];
    for (const p of lib) {
      if (p.name === skipName) continue;
      const c = sidMatchBounded(R, p.feat, best, D0, D1, D2, C0, C1);
      if (c < best) { best = c; if (best < enough) return best; }
    }
  }
  return best;
}

function sidRank(Q, lib) {                              // lib: [{name, feat}]
  let mx = 0; for (const p of lib) mx = Math.max(mx, p.feat.length / 12);
  const A = () => new Float32Array(mx);
  const D0 = A(), D1 = A(), D2 = A(), C0 = A(), C1 = A();
  const res = lib.map((p, k) => Object.assign({ k }, sidMatchOne(Q, p.feat, D0, D1, D2, C0, C1)));
  return res.sort((a, b) => a.cost - b.cost);
}

if (typeof module !== "undefined") module.exports = { chromaFromDb, chromaFromNotes, sidFeatures, sidPack, sidUnpack, sidRank, sidMatchOne, sidMatchBounded, sidChance, SID_RAW_FPS, SID_SR, SID_FFT, SID_HOP };
