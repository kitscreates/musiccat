// MusicCat "brain" (runs in a background worker of the page):
// takes the raw sound, turns it into 16 kHz, and
//  - every 0.48 s asks YAMNet what it hears (music? talking? which instruments and styles?)
//  - all the time, lets the music critic listen for wrong, sour and clashing notes and stumbles
"use strict";

const YAM_GROUPS = {
  music: [24, 25, 26, 27, 28, 29, 30, 31].concat(Array.from({ length: 145 }, (_, i) => 132 + i)),
  speech: [0, 1, 2, 3, 4, 5, 6, 65],
  singing: [24, 25, 29, 30, 31, 249],
  drums: [156, 157, 158, 159, 160, 161, 163],
  party: [211, 212, 214, 215, 216, 219, 227, 231, 234, 235, 236, 237, 238, 239, 240, 242, 244, 258, 269, 274],
  calm: [232, 233, 179, 185, 241, 248, 266, 273, 272],
  sad: [272, 273, 266],
  happy: [271, 274, 269],
};

function yamSummary(sc, labels) {
  const out = {};
  for (const [k, idx] of Object.entries(YAM_GROUPS)) {
    let mx = 0, sum = 0; for (const i of idx) { mx = Math.max(mx, sc[i]); sum += sc[i]; }
    out[k] = k === "music" || k === "speech" || k === "singing" ? mx : sum;
  }
  if (labels) {
    const order = Array.from(sc.keys()).sort((a, b) => sc[b] - sc[a]).slice(0, 4);
    out.top = order.filter(i => sc[i] > 0.08).map(i => [labels[i], +sc[i].toFixed(2)]);
  }
  return out;
}

// Chroma (how much of each of the 12 note names is sounding) for the piece recogniser,
// ~7.8 frames a second, from a 4096-point spectrum every 512 samples.
class ChromaMaker {
  constructor() {
    this.N = 4096; this.hop = 512; this.fft = makeFFTj(this.N);
    this.win = new Float32Array(this.N); for (let i = 0; i < this.N; i++) this.win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / this.N);
    this.ring = new Float32Array(this.N); this.rw = 0; this.count = 0; this.since = 0;
    this.re = new Float32Array(this.N); this.im = new Float32Array(this.N); this.db = new Float32Array(this.N / 2 + 1);
    this.acc = new Float32Array(12); this.k = 0; this.out = [];
  }
  push(x) {
    for (let i = 0; i < x.length; i++) {
      this.ring[this.rw] = x[i]; this.rw = (this.rw + 1) & (this.N - 1); this.count++;
      if (++this.since >= this.hop) { this.since = 0; if (this.count >= this.N) this.frame(); }
    }
  }
  frame() {
    const N = this.N, re = this.re, im = this.im, db = this.db;
    for (let i = 0; i < N; i++) { re[i] = this.ring[(this.rw + i) & (N - 1)] * this.win[i]; im[i] = 0; }
    this.fft(re, im);
    for (let k = 0; k <= N / 2; k++) db[k] = 10 * Math.log10(re[k] * re[k] + im[k] * im[k] + 1e-12);
    chromaFromDb(db, this.acc);
    if (++this.k === 4) { for (let c = 0; c < 12; c++) this.out.push(this.acc[c]); this.acc.fill(0); this.k = 0; }
  }
  take() { const o = Float32Array.from(this.out); this.out = []; return o; }
}

class Brain {
  constructor(sr, yam, labels) {
    this.rs = new Resampler16(sr);
    this.chroma = new ChromaMaker();
    this.yam = yam; this.labels = labels;
    this.ring = new Float32Array(15600 * 3); this.have = 0; this.since = 0;
    this.n16 = 0; this.t0 = null; this.nextStatus = 0.5;
  }
  // x: raw sound at the page's sample rate, t: when it started (audio clock). Calls out(msg) with results.
  push(x, t, out) {
    if (this.t0 === null) this.t0 = t;
    const y = this.rs.push(x);
    this.chroma.push(y);
    if (this.chroma.out.length >= 48) out({ chroma: this.chroma.take() });     // every ~0.5 s
    // keep the last ~2.9 s for the recogniser
    if (this.have + y.length > this.ring.length) { const keep = 15600; this.ring.copyWithin(0, this.have - keep, this.have); this.have = keep; }
    this.ring.set(y, this.have); this.have += y.length; this.n16 += y.length; this.since += y.length;
    if (this.yam && this.have >= 15600 && this.since >= 7680) {
      this.since = 0;
      const t1 = performance.now();
      const sc = this.yam.run(this.ring.slice(this.have - 15600, this.have));
      const sum = yamSummary(sc, this.labels);
      sum.t = this.t0 + this.n16 / 16000; sum.ms = Math.round(performance.now() - t1);
      out({ yam: sum });
    }
  }
}

if (typeof module !== "undefined") module.exports = { Brain, ChromaMaker, yamSummary, YAM_GROUPS };
