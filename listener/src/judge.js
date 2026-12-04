// MusicCat "music critic": listens to 16 kHz audio and works out which notes are playing,
// how in tune they are, what key the music is in, and when something sounds wrong:
//  - a sour note (clearly sharper or flatter than everything else)
//  - a wrong note (a note from outside the key the music has been in)
//  - a clash (two neighbouring keys hit together)
//  - a stumble (stopping and going back to replay a bit)
// It also keeps a running "does this whole thing sound bad?" measure.

class Resampler16 {
  constructor(srIn) {
    this.r = srIn / 16000;
    this.W = Math.ceil(10 * Math.max(1, this.r));          // half-width of the filter, in input samples
    const fc = 0.46 / Math.max(1, this.r);                  // cutoff, in cycles per input sample
    this.res = 64; const n = this.W * this.res;
    this.tab = new Float32Array(n + 2);
    for (let i = 0; i <= n + 1; i++) {
      const d = i / this.res, x = 2 * fc * d;
      const sinc = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
      const u = Math.min(1, d / this.W), win = 0.42 + 0.5 * Math.cos(Math.PI * u) + 0.08 * Math.cos(2 * Math.PI * u);
      this.tab[i] = 2 * fc * sinc * win;
    }
    this.buf = new Float32Array(16384); this.n = 0; this.t = this.W;
  }
  push(x) {
    if (this.n + x.length > this.buf.length) { const b = new Float32Array((this.n + x.length) * 2); b.set(this.buf.subarray(0, this.n)); this.buf = b; }
    this.buf.set(x, this.n); this.n += x.length;
    const out = [], W = this.W, buf = this.buf, tab = this.tab, res = this.res;
    while (this.t + W + 1 < this.n) {
      const c = Math.floor(this.t); let s = 0;
      for (let k = c - W + 1; k <= c + W; k++) {
        const p = Math.abs(this.t - k) * res, i = p | 0, f = p - i;
        s += buf[k] * (tab[i] + (tab[i + 1] - tab[i]) * f);
      }
      out.push(s); this.t += this.r;
    }
    const drop = Math.floor(this.t) - W;
    if (drop > 0) { buf.copyWithin(0, drop, this.n); this.n -= drop; this.t -= drop; }
    return Float32Array.from(out);
  }
}

function makeFFTj(n) {
  const rev = new Uint32Array(n), bits = Math.log2(n);
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
  const cos = new Float32Array(n / 2), sin = new Float32Array(n / 2);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = -Math.sin(2 * Math.PI * i / n); }
  return (re, im) => {
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1, step = n / size;
      for (let s = 0; s < n; s += size) for (let k = 0; k < half; k++) {
        const c = cos[k * step], sn = sin[k * step], a = s + k, b = a + half;
        const tr = re[b] * c - im[b] * sn, ti = re[b] * sn + im[b] * c;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  };
}

const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const DIATONIC = [0, 2, 4, 5, 7, 9, 11];

class PitchJudge {
  constructor(opt = {}) {
    this.o = Object.assign({
      sourCents: 38,       // how far off (in cents) a held note must be to count as sour
      wrongShare: 0.015,   // a note this rare in the recent music counts as out of key
      diatonicMin: 0.88,   // ...but only if the music has been clearly in one key
      clashWindow: 0.10,   // two neighbouring notes that start this close together = hit together
      warmup: 6,           // seconds of tonal music to hear before judging wrong notes
      badHold: 3.0,        // seconds of bad sound before the cat starts judging
      holdCheck: 0.30,     // a note must be held this long before it can count as wrong or clashing
      minSourNote: 55,     // below G3 the pitch can't be measured finely enough to call a note sour
      loudest: 0.7,        // a wrong note must be (nearly) the loudest thing playing
    }, opt);
    this.setLevel(opt.level || 2, opt);
    this.sr = 16000; this.N = 4096; this.hop = 512; this.dt = this.hop / this.sr;
    this.fft = makeFFTj(this.N);
    this.win = new Float32Array(this.N);
    for (let i = 0; i < this.N; i++) this.win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / this.N);
    this.ring = new Float32Array(this.N); this.rw = 0; this.since = 0; this.count = 0;
    this.re = new Float32Array(this.N); this.im = new Float32Array(this.N);
    this.db = new Float32Array(this.N / 2 + 1); this.cum = new Float64Array(this.N / 2 + 2);
    this.t = 0; this.frames = 0;
    this.floor = 1e-3;
    this.tracks = []; this.done = []; this.nextId = 1;
    this.tc = 0; this.ts = 0; this.tw = 0;                   // tuning: circular sums
    this.H = new Float32Array(12); this.Hs = new Float32Array(12);   // pitch-class history (long, short)
    this.onsets = [];                                        // {t, pcs:[...], sal}
    this.pendingStumble = null;
    this.events = [];
    this.bad = 0; this.badFor = 0; this.judging = false;
    this.clashT = []; this.sourT = []; this.wrongT = [];
    this.recentDev = [];                                     // {t, dev, w}
    this.lastEvent = -10;
  }

  // how picky the critic is: 0 off, 1 gentle, 2 normal, 3 picky
  setLevel(level, extra = {}) {
    this.level = level;
    const base = { sourCents: 38, wrongShare: 0.015, diatonicMin: 0.88, loudest: 0.7, wrongOn: true, minor9: true };
    const presets = {
      1: { sourCents: 42, wrongOn: false, minor9: false },
      2: {},
      3: { sourCents: 30, wrongShare: 0.03, diatonicMin: 0.85, loudest: 0.5 },
    };
    Object.assign(this.o, base, presets[level] || {}, extra);
  }

  forget() {
    this.H.fill(0); this.Hs.fill(0); this.tonalTime = 0; this.onsets = []; this.recentDev = [];
    this.clashT = []; this.sourT = []; this.wrongT = []; this.pendingStumble = null; this.badFor = 0; this.bad = 0;
    if (this.seenPairs) this.seenPairs.clear();
    if (this.judging) { this.judging = false; this.emit("judge-off", this.t, {}); }
  }

  get ref() { return this.tw > 0 ? Math.atan2(this.ts, this.tc) / (2 * Math.PI) * 100 : 0; }
  get refStrength() { return this.tw > 0 ? Math.hypot(this.tc, this.ts) / this.tw : 0; }

  push(x) {
    for (let i = 0; i < x.length; i++) {
      this.ring[this.rw] = x[i]; this.rw = (this.rw + 1) & (this.N - 1); this.count++;
      if (++this.since >= this.hop) { this.since = 0; if (this.count >= this.N) this.frame(); this.t += this.dt; }
    }
  }

  frame() {
    this.frames++;
    const N = this.N, re = this.re, im = this.im, db = this.db;
    let sq = 0;
    for (let i = 0; i < N; i++) { const v = this.ring[(this.rw + i) & (N - 1)]; sq += v * v; re[i] = v * this.win[i]; im[i] = 0; }
    const rms = Math.sqrt(sq / N);
    this.floor = rms < this.floor ? rms : Math.min(this.floor * 1.002 + 1e-8, 0.05);
    const t = this.t;
    let notes = [], flux = 0;
    const sounding = rms > Math.max(4e-4, this.floor * 2.5);
    // after 1.5 s of silence, the next thing played is a new piece: forget the key, notes and badness
    this.silentFrames = sounding ? 0 : (this.silentFrames || 0) + 1;
    if (this.silentFrames === Math.round(1.5 / this.dt)) this.forget();
    if (sounding) {
      this.fft(re, im);
      const half = N / 2;
      for (let k = 0; k <= half; k++) db[k] = 10 * Math.log10(re[k] * re[k] + im[k] * im[k] + 1e-12);
      // how much new sound arrived since the last frame (for telling a real pause from a held note)
      if (!this.prevDb) this.prevDb = new Float32Array(half + 1);
      for (let k = 13; k <= 512; k++) { const d = db[k] - this.prevDb[k]; if (d > 0) flux += d; }
      flux /= 500;
      notes = this.findNotes(db);
      this.prevDb.set(db);
    } else if (this.prevDb) this.prevDb.fill(-120);
    this.hist = this.hist || [];
    this.hist.push({ t, rms, flux, beat: notes.length ? (this.beatNow || 0) : 0 });
    if (this.hist.length > 300) this.hist.shift();
    this.updateTracks(notes, t);
    this.updateState(t);
  }

  findNotes(db) {
    const N = this.N, sr = this.sr, binHz = sr / N, cum = this.cum;
    const kLo = Math.floor(55 / binHz), kHi = Math.ceil(4300 / binHz);
    cum[0] = 0; for (let k = 0; k <= N / 2; k++) cum[k + 1] = cum[k] + db[k];
    let mx = -1e9; for (let k = kLo; k <= kHi; k++) if (db[k] > mx) mx = db[k];
    const peaks = [];
    for (let k = kLo; k <= kHi; k++) {
      const v = db[k];
      if (v < mx - 50 || v <= db[k - 1] || v < db[k + 1] || v < db[k - 2] || v < db[k + 2]) continue;
      const a = Math.max(0, k - 20), b = Math.min(N / 2, k + 20), env = (cum[b + 1] - cum[a]) / (b - a + 1);
      if (v < env + 9) continue;
      const y0 = db[k - 1], y2 = db[k + 1], d = y0 - 2 * v + y2;
      const dl = d < 0 ? 0.5 * (y0 - y2) / d : 0;
      const pdb = v - 0.25 * (y0 - y2) * dl;
      peaks.push({ f: (k + dl) * binHz, a: Math.pow(10, (pdb - mx) / 20), used: false });
    }
    // out-of-tune unisons: two strong partials 25-80 cents apart (they beat against each other)
    let pairA = 0, totA = 0;
    for (let i = 0; i < peaks.length; i++) {
      const p = peaks[i]; if (p.f < 150 || p.f > 2000) continue;
      totA += p.a;
      for (let j = i + 1; j < peaks.length; j++) {
        const q = peaks[j]; if (q.f > p.f * 1.05) break;
        const c = 1200 * Math.log2(q.f / p.f);
        if (c < 25 || c > 80) continue;
        const lo = Math.min(p.a, q.a), hi = Math.max(p.a, q.a);
        if (lo >= 0.4 * hi && lo >= 0.1) pairA += lo;
      }
    }
    this.beatNow = totA > 0 ? pairA / totA : 0;
    if (!peaks.length) return [];
    // candidate fundamentals: every peak, and half of the lower ones (in case the lowest partial is missing)
    const cands = [];
    for (const p of peaks) {
      if (p.f >= 45 && p.f <= 2100) cands.push(p.f);
      if (p.f >= 110 && p.f <= 900) cands.push(p.f / 2);
      if (p.f >= 140 && p.f <= 700) cands.push(p.f / 3);
    }
    const find = (f, tolC) => {          // the strongest unused peak within tolC cents of f
      let best = null;
      for (const p of peaks) {
        if (p.used) continue;
        const c = Math.abs(1200 * Math.log2(p.f / f));
        if (c <= tolC && (!best || p.a > best.a)) best = p;
      }
      return best;
    };
    const notes = [];
    let first = 0;
    for (let iter = 0; iter < 6; iter++) {
      let best = null;
      for (const f0 of cands) {
        let s = 0, low = 0, hits = [];
        for (let h = 1; h <= 16; h++) {
          const f = f0 * h; if (f > 4300) break;
          const p = find(f, Math.min(60, 22 + 4 * h));
          if (p) { s += p.a * Math.pow(0.84, h - 1); if (h <= 4) low++; hits.push([h, p]); }
        }
        if (low < 2 && !(low === 1 && hits.length && hits[0][0] === 1 && hits[0][1].a > 0.3)) continue;
        if (!best || s > best.s) best = { f0, s, hits };
      }
      if (!best || best.s < 0.06 || (first && best.s < 0.18 * first)) break;
      if (!first) first = best.s;
      // a careful pitch estimate from the lowest partials
      let fw = 0, ww = 0;
      for (const [h, p] of best.hits) if (h <= 3) { fw += (p.f / h) * p.a; ww += p.a; }
      const f0 = ww > 0 ? fw / ww : best.f0;
      for (const [, p] of best.hits) p.used = true;
      let amax = 0, a1 = 0; for (const [h, p] of best.hits) { if (p.a > amax) amax = p.a; if (h === 1) a1 = p.a; }
      notes.push({ m: 69 + 12 * Math.log2(f0 / 440), s: best.s, h1: a1 >= 0.25 * amax });
    }
    return notes;
  }

  updateTracks(notes, t) {
    for (const tr of this.tracks) tr.matched = false;
    // match notes to the closest open track
    notes.sort((a, b) => b.s - a.s);
    for (const n of notes) {
      let best = null, bd = 0.6;
      for (const tr of this.tracks) {
        if (tr.matched) continue;
        const d = Math.abs(n.m - tr.lastM);
        if (d < bd) { bd = d; best = tr; }
      }
      if (best) {
        best.matched = true; best.lastM = n.m; best.ms.push(n.m); best.ss.push(n.s); best.end = t; best.miss = 0; if (n.h1) best.h1++;
        if (n.s > best.peak) best.peak = n.s;
      } else {
        const tr = { id: this.nextId++, start: t, end: t, lastM: n.m, ms: [n.m], ss: [n.s], peak: n.s, miss: 0, matched: true, checked: false, onsetDone: false, h1: n.h1 ? 1 : 0, reg: false };
        this.tracks.push(tr);
      }
    }
    const still = [];
    for (const tr of this.tracks) {
      if (!tr.matched) tr.miss++;
      if (tr.miss > 2) this.finish(tr); else still.push(tr);
    }
    this.tracks = still;
    let maxS = 0; for (const n of notes) maxS = Math.max(maxS, n.s);
    this.frameMax = maxS;
    // onsets: a note counts once it has lasted 0.1 s (its loudness is known by then)
    if (notes.length) this.tonalTime = (this.tonalTime || 0) + this.dt;
    for (const tr of this.tracks) {
      if (tr.reg || t - tr.start < 0.1) continue;
      tr.reg = true;
      if (tr.peak < 0.3 * Math.max(maxS, 1e-6)) continue;
      const last = this.onsets[this.onsets.length - 1];
      if (last && Math.abs(tr.start - last.t) < 0.06) last.trs.push(tr);
      else { this.onsets.push({ t: tr.start, trs: [tr] }); if (this.onsets.length > 64) this.onsets.shift(); }
    }
    // pitch-class history (weighted by loudness)
    const dl = Math.exp(-this.dt / 12), ds = Math.exp(-this.dt / 4);
    for (let i = 0; i < 12; i++) { this.H[i] *= dl; this.Hs[i] *= ds; }
    const ref = this.ref / 100;
    for (const n of notes) {
      const pc = ((Math.round(n.m - ref) % 12) + 12) % 12;
      this.H[pc] += n.s * this.dt; this.Hs[pc] += n.s * this.dt;
    }
    // check notes that have been held for a moment
    for (const tr of this.tracks) {
      const age = t - tr.start;
      if (!tr.onsetDone && age >= this.o.holdCheck) { tr.onsetDone = true; this.checkWrongNote(tr, t); this.checkClash(tr, t); }
      if (!tr.checked && age >= 0.40) { tr.checked = true; this.checkSour(tr, t, false); }
    }
  }

  median(a) { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; }

  trackPitch(tr) {                           // ignore the first 60 ms (attack) and use the middle value
    const skip = Math.min(2, tr.ms.length - 1);
    return this.median(tr.ms.slice(skip));
  }

  devOf(m) {                                 // cents away from the nearest in-tune note
    const c = m * 100 - this.ref;
    return c - 100 * Math.round(c / 100);
  }

  finish(tr) {
    const dur = tr.end - tr.start;
    if (dur >= 0.15 && tr.ms.length >= 4) {
      const m = this.trackPitch(tr), w = dur * tr.peak;
      // learn the tuning from long, steady notes
      const c = m * 100, th = 2 * Math.PI * c / 100;
      const decay = Math.exp(-Math.max(0, tr.end - (this.lastTuneT || tr.end)) / 25);
      this.tc = this.tc * decay + w * Math.cos(th); this.ts = this.ts * decay + w * Math.sin(th); this.tw = this.tw * decay + w;
      this.lastTuneT = tr.end;
      this.recentDev.push({ t: tr.end, dev: Math.abs(this.devOf(m)), w });
      if (!tr.checked) this.checkSour(tr, tr.end, true);
    }
  }

  emit(kind, t, info) {
    const judge = kind.startsWith("judge");
    if (this.level === 0 && !judge) return false;
    // one event per moment: a mistake usually shows up in more than one way at once
    if (!judge) { if (t - this.lastEvent < 1.0) return false; this.lastEvent = t; }
    this.events.push(Object.assign({ kind, t }, info));
    return true;
  }

  pcOf(m) { return ((Math.round(m - this.ref / 100) % 12) + 12) % 12; }
  semis(m) { return Math.round(m - this.ref / 100); }

  // is this "note" really just an overtone of a lower note that's playing?
  isOvertone(tr) {
    const m = this.trackPitch(tr);
    for (const o of this.tracks) {
      if (o === tr || o.lastM >= m - 11) continue;
      const r = Math.pow(2, (m - o.lastM) / 12), h = Math.round(r);
      if (h >= 2 && h <= 16 && Math.abs(1200 * Math.log2(r / h)) < (h === 2 || h === 4 || h === 8 ? 30 : 10)) return true;
    }
    return false;
  }

  checkSour(tr, t, ended) {
    if (tr.ms.length < 8 || this.tw < 2 || this.refStrength < 0.6) return;
    const m = this.trackPitch(tr), dev = this.devOf(m);
    if (m < this.o.minSourNote || tr.h1 < 0.6 * tr.ms.length) return;
    // a steady note: not sliding around
    const skip = Math.min(2, tr.ms.length - 1), vals = tr.ms.slice(skip).map(v => v * 100);
    const lo = vals.slice().sort((a, b) => a - b), spread = lo[Math.floor(lo.length * 0.85)] - lo[Math.floor(lo.length * 0.15)];
    if (spread > 45) return;
    if (tr.peak < 0.35 * Math.max(this.frameMax || 0, tr.peak)) return;
    if (Math.abs(dev) < this.o.sourCents || this.isOvertone(tr)) return;
    this.sourT.push(t);
    this.emit("sour", t, { cents: Math.round(dev), note: Math.round(m) });
  }

  diatonicFit(H) {
    let tot = 0; for (let i = 0; i < 12; i++) tot += H[i];
    if (tot <= 0) return { fit: 0, root: 0, tot };
    let best = 0, root = 0;
    for (let r = 0; r < 12; r++) { let s = 0; for (const d of DIATONIC) s += H[(r + d) % 12]; if (s > best) { best = s; root = r; } }
    return { fit: best / tot, root, tot };
  }

  // the other notes sounding now that sit a semitone from this one (in any octave)
  rubs(tr) {
    const pc = this.pcOf(this.trackPitch(tr)), out = [];
    for (const o of this.tracks) {
      if (o === tr || o.ms.length < 3) continue;
      const d = (this.pcOf(this.trackPitch(o)) - pc + 12) % 12;
      if (d === 1 || d === 11) out.push(o);
    }
    return out;
  }

  checkWrongNote(tr, t) {
    if (!this.o.wrongOn || (this.tonalTime || 0) < this.o.warmup) return;
    const m = this.trackPitch(tr), pc = this.pcOf(m);
    // the history without this note's own contribution
    const H = Float32Array.from(this.H);
    let own = 0; for (let i = 0; i < tr.ss.length; i++) own += tr.ss[i] * this.dt;
    H[pc] = Math.max(0, H[pc] - own);
    const df = this.diatonicFit(H);
    if (df.fit < this.o.diatonicMin) return;
    if (DIATONIC.some(d => (df.root + d) % 12 === pc)) return;
    if (H[pc] / df.tot > this.o.wrongShare) return;
    if (tr.peak < this.o.loudest * Math.max(this.frameMax || 0, tr.peak)) return;
    if (this.isOvertone(tr)) return;
    // ...and it grinds against the notes around it
    const r = this.rubs(tr).filter(o => o.peak >= 0.25 * tr.peak);
    // with nothing to grind against, only call it wrong if it's not one of the usual borrowed notes
    // (the raised 6th/7th of the minor key, which also lead into the 5th and 6th chords)
    const rel = (pc - df.root + 12) % 12;
    if (!r.length && !(H[pc] / df.tot < 0.005 && df.fit >= 0.95 && rel !== 6 && rel !== 8)) return;
    this.wrongT.push(t);
    this.emit("wrong", t, { note: Math.round(m), pc, share: +(H[pc] / df.tot).toFixed(3) });
  }

  checkClash(tr, t) {
    if ((this.tonalTime || 0) < this.o.warmup) return;
    const m = this.trackPitch(tr);
    this.seenPairs = this.seenPairs || new Map();
    for (const o of this.rubs(tr)) {
      if (Math.abs(o.start - tr.start) > this.o.clashWindow || t - o.start < this.o.holdCheck - 0.1) continue;
      const mo = this.trackPitch(o), gap = Math.abs(this.semis(mo) - this.semis(m));
      if (gap !== 1 && !(gap === 13 && this.o.minor9)) continue;
      const a = Math.min(o.peak, tr.peak), b = Math.max(o.peak, tr.peak);
      if (a < 0.45 * b || b < 0.3 * Math.max(this.frameMax || 0, b)) continue;
      if (o.clashed || tr.clashed || this.isOvertone(tr) || this.isOvertone(o)) continue;
      o.clashed = tr.clashed = true;
      // the same pair again soon after is probably on purpose (part of the song)
      const key = Math.min(this.pcOf(m), this.pcOf(mo)) * 12 + Math.max(this.pcOf(m), this.pcOf(mo));
      const before = this.seenPairs.get(key); this.seenPairs.set(key, t);
      if (before !== undefined && t - before < 60) continue;
      this.clashT.push(t);
      this.emit("clash", t, { notes: [Math.round(m), Math.round(mo)] });
    }
  }

  // stumbles: a run of notes, a sudden halt, then going back over notes just played
  checkStumble(t) {
    const on = this.onsets;
    const top = o => { let b = null; for (const tr of o.trs) if (!b || tr.peak > b.peak) b = tr; return this.pcOf(this.trackPitch(b)); };
    const ps = this.pendingStumble;
    if (ps) {
      const after = on.filter(o => o.t >= ps.gapEnd - 1e-6);
      if (after.length >= 3 || t - ps.gapEnd > 2.0) {
        this.pendingStumble = null;
        if (after.length >= 3) {
          // pitch classes of every note in each onset group
          const pcs = o => new Set(o.trs.map(tr => this.pcOf(this.trackPitch(tr))));
          const seq = after.slice(0, 3).map(pcs), prev = ps.before.map(pcs);
          const meets = (a, b) => { for (const v of a) if (b.has(v)) return true; return false; };
          // the restart repeats 3 note-groups from just before the stop
          for (let i = 0; i + 3 <= prev.length; i++) {
            if (meets(prev[i], seq[0]) && meets(prev[i + 1], seq[1]) && meets(prev[i + 2], seq[2])) {
              this.emit("stumble", ps.gapEnd, { gap: +(ps.gap).toFixed(2) });
              break;
            }
          }
        }
      }
      return;
    }
    if (on.length < 10) return;
    const last = on[on.length - 1];
    if (last.seen) return;
    last.seen = true;
    const prevOn = on[on.length - 2], gap = last.t - prevOn.t;
    const run = on.slice(-13, -1).filter(o => prevOn.t - o.t < 5);
    if (run.length < 8) return;
    const iois = []; for (let i = 1; i < run.length; i++) iois.push(run[i].t - run[i - 1].t);
    const med = this.median(iois);
    if (med > 0.45 || gap < Math.max(0.5, 2.8 * med) || gap > 4) return;
    // during the pause nothing new was played and it got quieter (a real halt, not a missed note)
    const H = this.hist, inGap = H.filter(h => h.t > prevOn.t + 0.15 && h.t < last.t - 0.05), pre = H.filter(h => h.t > prevOn.t - 2 && h.t <= prevOn.t + 0.1);
    if (inGap.length < 4 || pre.length < 10) return;
    const preFlux = pre.map(h => h.flux).sort((a, b) => b - a)[Math.floor(pre.length * 0.1)];
    let gapFlux = 0, gapRms = 0, preRms = 0;
    for (const h of inGap) { gapFlux = Math.max(gapFlux, h.flux); gapRms += h.rms; }
    for (const h of pre) preRms += h.rms;
    gapRms /= inGap.length; preRms /= pre.length;
    if (gapFlux > 0.5 * preFlux || gapRms > 0.7 * preRms) return;
    this.pendingStumble = { gapEnd: last.t, gap, before: run.slice(-8) };
  }

  updateState(t) {
    this.checkStumble(t);
    // how bad does the music sound overall, over the last 6 seconds?
    const keep = t - 6;
    while (this.recentDev.length && this.recentDev[0].t < keep) this.recentDev.shift();
    for (const L of [this.clashT, this.sourT, this.wrongT]) while (L.length && L[0] < t - 10) L.shift();
    if (this.frames % 8 === 0) {
      let sw = 0, sd = 0; for (const r of this.recentDev) { sw += r.w; sd += r.w * r.dev; }
      const spread = sw > 0.3 ? sd / sw : 0;
      const df = this.diatonicFit(this.Hs);
      const messy = df.tot > 0.8 ? 1 - df.fit : 0;
      this.spread = spread; this.messy = messy;
      let bs = 0, bn = 0; for (let i = this.hist.length - 1; i >= 0 && this.hist[i].t > t - 3; i--) { bs += this.hist[i].beat; bn++; }
      this.beat3 = bn ? bs / bn : 0;
      // 0..1 scores for each kind of badness, then the worst of them
      const s1 = Math.max(0, (spread - 14) / 10);                       // notes all over the place pitch-wise
      const s2 = Math.max(0, (this.clashT.length - 2) / 3);              // lots of clashing in 10 s
      const s3 = Math.max(0, (this.sourT.length - 2) / 3);
      const s4 = Math.max(0, (messy - 0.30) / 0.15);                      // no key at all
      this.bad = Math.min(1, Math.max(s1, s2, s3, s4));
      this.badFor = this.bad >= 1 ? this.badFor + 8 * this.dt : Math.max(0, this.badFor - 8 * this.dt * 2);
      const was = this.judging;
      if (!this.judging && this.badFor >= this.o.badHold) this.judging = true;
      else if (this.judging && this.badFor <= 0) this.judging = false;
      if (was !== this.judging) this.emit(this.judging ? "judge-on" : "judge-off", t, {});
    }
  }

  // a summary the page can show and use for the mood
  status() {
    const H = this.H; let tot = 0; for (let i = 0; i < 12; i++) tot += H[i];
    let bestK = null, bestR = -2;
    if (tot > 0.5) {
      for (let r = 0; r < 12; r++) for (const [prof, mode] of [[MAJOR_PROFILE, "major"], [MINOR_PROFILE, "minor"]]) {
        let mx = 0, my = 0; for (let i = 0; i < 12; i++) { mx += prof[i]; my += H[(r + i) % 12]; }
        mx /= 12; my /= 12;
        let sxy = 0, sxx = 0, syy = 0;
        for (let i = 0; i < 12; i++) { const a = prof[i] - mx, b = H[(r + i) % 12] - my; sxy += a * b; sxx += a * a; syy += b * b; }
        const rr = sxy / Math.sqrt(sxx * syy + 1e-12);
        if (rr > bestR) { bestR = rr; bestK = { root: r, mode }; }
      }
    }
    const recent = this.onsets.filter(o => this.t - o.t < 4).length / 4;
    return {
      t: this.t, ref: +this.ref.toFixed(1), refStrength: +this.refStrength.toFixed(2),
      key: bestK ? ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"][bestK.root] + " " + bestK.mode : "?",
      minor: bestK ? bestK.mode === "minor" : false, keyR: +bestR.toFixed(2),
      noteRate: +recent.toFixed(2), beat: +(this.beat3 || 0).toFixed(3), spread: +(this.spread || 0).toFixed(1), messy: +(this.messy || 0).toFixed(2),
      bad: +this.bad.toFixed(2), judging: this.judging,
    };
  }

  take() { const e = this.events; this.events = []; return e; }
}

if (typeof module !== "undefined") module.exports = { Resampler16, PitchJudge, makeFFTj };
