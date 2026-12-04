// MusicCat "ear": runs on the browser's audio thread.
//  - every ~11 ms: a small spectrum (FFT), how much each pitch band jumped (onsets),
//    how loud it is, and how "tonal" vs "hissy" it sounds
//  - every 0.25 s: the tempo, where the beats fall, and whether this sounds like
//    music (steady, rhythmic, tonal) rather than talking or random noise
// It posts a short report to the page about 47 times a second.

const FFT_N = 1024, N_MELS = 40;

function makeFFT(n) {
  const rev = new Uint16Array(n), bits = Math.log2(n);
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

function melBank(sr) {
  const hz2mel = f => 2595 * Math.log10(1 + f / 700), mel2hz = m => 700 * (Math.pow(10, m / 2595) - 1);
  const lo = hz2mel(30), hi = hz2mel(8000), pts = [];
  for (let i = 0; i < N_MELS + 2; i++) pts.push(mel2hz(lo + (hi - lo) * i / (N_MELS + 1)));
  const binHz = sr / FFT_N, bank = [];
  for (let m = 0; m < N_MELS; m++) {
    const f0 = pts[m], f1 = pts[m + 1], f2 = pts[m + 2], ws = [];
    for (let k = 1; k < FFT_N / 2; k++) {
      const f = k * binHz;
      let w = 0;
      if (f > f0 && f < f1) w = (f - f0) / (f1 - f0); else if (f >= f1 && f < f2) w = (f2 - f) / (f2 - f1);
      if (w > 0) ws.push([k, w]);
    }
    if (ws.length === 0) ws.push([Math.max(1, Math.round(f1 / binHz)), 1]);
    bank.push(ws);
  }
  return bank;
}

class MusicCatEar extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const o = (options && options.processorOptions) || {};
    this.opt = { harm: o.harm ?? 0, lockHits: o.lockHits ?? 8, earlyHits: o.earlyHits ?? 3, lerWin: o.lerWin ?? 1.5, pulseWin: o.pulseWin ?? 3.0, flatMax: o.flatMax ?? 0.22, onHold: o.onHold ?? 1.5, offHold: o.offHold ?? 0.75 };
    this.musicFor = 0;
    const sr = sampleRate;
    this.hop = Math.round(sr / 93.75);
    this.hs = this.hop / sr;
    this.fft = makeFFT(FFT_N);
    this.win = new Float32Array(FFT_N);
    for (let i = 0; i < FFT_N; i++) this.win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / FFT_N);
    this.ring = new Float32Array(FFT_N); this.rw = 0; this.sinceHop = 0;
    this.re = new Float32Array(FFT_N); this.im = new Float32Array(FFT_N);
    this.bank = melBank(sr);
    this.prevMel = new Float32Array(N_MELS); this.havePrev = false;
    this.flatLo = Math.ceil(150 / (sr / FFT_N)); this.flatHi = Math.floor(5000 / (sr / FFT_N));

    this.N = Math.round(6 / this.hs);                // 6 s of history
    this.odf = new Float32Array(this.N); this.lev = new Float32Array(this.N); this.flat = new Float32Array(this.N);
    this.w = 0; this.filled = 0; this.hopCount = 0;
    this.ma = 0; this.meanSq = 0; this.wavePeak = 0;
    this.lagMin = Math.floor(60 / 200 / this.hs); this.lagMax = Math.ceil(60 / 60 / this.hs);
    this.acAvg = null;
    this.period = 0; this.cand = 0; this.candHits = 0;
    this.phase = 0; this.beatNo = 0;
    this.pulse = 0; this.ler = 1; this.medFlat = 1; this.combConf = 0;
    this.musicScore = 0; this.music = false; this.onFor = 0; this.offFor = 0;
    this.quietHops = 0; this.silentHops = 0;
    this.floor = 1; this.musicLevel = 0; this.peak = 0.01;
    this.gain = 1;
    this.extMode = false; this.ext = false; this.own = false;     // the page's sound recogniser can make the music call
    this.chunk = new Float32Array(2048); this.chunkN = 0; this.chunkT = 0;
    this.port.onmessage = e => {
      const d = e.data || {};
      if (d.gain) this.gain = d.gain;
      if (d.extMode !== undefined) this.extMode = !!d.extMode;
      if (d.ext !== undefined) this.ext = !!d.ext;
    };
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const chs = input.length, len = input[0].length, g = this.gain;
    for (let i = 0; i < len; i++) {
      let x = 0;
      for (let c = 0; c < chs; c++) x += input[c][i];
      const v = x / chs * g;
      this.ring[this.rw] = v;
      const av = v < 0 ? -v : v;
      if (av > this.wavePeak) this.wavePeak = av;      // the loudest moment since the last report (for the wave)
      if (this.chunkN === 0) this.chunkT = currentTime + i / sampleRate;
      this.chunk[this.chunkN++] = v;
      if (this.chunkN === this.chunk.length) {          // pass the raw sound on, for the recogniser and the critic
        this.port.postMessage({ audio: this.chunk, t: this.chunkT }, [this.chunk.buffer]);
        this.chunk = new Float32Array(2048); this.chunkN = 0;
      }
      this.rw = (this.rw + 1) % FFT_N;
      if (++this.sinceHop >= this.hop) { this.sinceHop = 0; this.endHop(); }
    }
    return true;
  }

  endHop() {
    // --- spectrum of the last 1024 samples ---
    const re = this.re, im = this.im;
    let sq = 0;
    for (let i = 0; i < FFT_N; i++) {
      const v = this.ring[(this.rw + i) % FFT_N];
      sq += v * v; re[i] = v * this.win[i]; im[i] = 0;
    }
    const rms = Math.sqrt(sq / FFT_N);
    this.fft(re, im);
    for (let k = 0; k < FFT_N / 2; k++) re[k] = re[k] * re[k] + im[k] * im[k];   // power
    // tonal or hissy? (spectral flatness, 150 Hz - 5 kHz)
    let lg = 0, ar = 0;
    for (let k = this.flatLo; k <= this.flatHi; k++) { const p = re[k] + 1e-12; lg += Math.log(p); ar += p; }
    const nb = this.flatHi - this.flatLo + 1, flat = Math.exp(lg / nb) / (ar / nb);
    // onset strength: how much each mel band got louder since last time
    let flux = 0;
    for (let m = 0; m < N_MELS; m++) {
      let e = 0; for (const [k, w] of this.bank[m]) e += re[k] * w;
      const db = 10 * Math.log10(e + 1e-10);
      if (this.havePrev) flux += Math.max(0, db - this.prevMel[m]);
      this.prevMel[m] = db;
    }
    this.havePrev = true;
    flux /= N_MELS;
    if (rms < 0.0008) flux = 0;                      // ignore the "onsets" of near-silence

    this.ma += (flux - this.ma) * 0.03;
    this.odf[this.w] = Math.max(0, flux - this.ma);
    this.lev[this.w] = rms; this.flat[this.w] = flat;
    this.w = (this.w + 1) % this.N;
    if (this.filled < this.N) this.filled++;
    this.meanSq += (rms * rms - this.meanSq) * 0.08;
    this.hopCount++;

    // keep the beat clock running between measurements
    if (this.period > 0) {
      this.phase += 1 / this.period;
      if (this.phase >= 1) { this.phase -= 1; this.beatNo = (this.beatNo + 1) & 255; }
    }

    // loudness, background noise, and "has the sound stopped?"
    const loud = Math.sqrt(this.meanSq);
    if (!this.music) {
      if (loud < this.floor) this.floor = loud; else this.floor = Math.min(this.floor * 1.0006 + 1e-7, 0.05);
    }
    const gate = Math.max(0.003, this.floor * 2.0);
    const quiet = loud < gate || (this.musicLevel > 0 && loud < this.musicLevel * (this.extMode ? 0.08 : 0.15));
    this.quietHops = quiet ? this.quietHops + 1 : 0;
    this.silentHops = quiet ? this.silentHops + 1 : 0;
    if (this.silentHops > 100) this.resetTempo();   // ~1 s of quiet: the next song starts fresh

    if (this.hopCount % 24 === 0 && this.filled > 220) this.analyse();
    this.decideMusic(loud, gate);

    this.peak = Math.max(loud, this.peak * 0.9993, 0.004);
    const energy = this.music ? Math.max(0, Math.min(1, (loud - gate) / Math.max(1e-6, this.peak - gate))) : 0;

    if (this.hopCount % 2 === 0) {
      this.port.postMessage({
        t: currentTime, loud, peak: this.wavePeak, floor: this.floor, energy, music: this.music, own: this.own, quiet: this.quietHops > 28, quietFor: this.quietHops * this.hs, score: this.musicScore,
        pulse: this.pulse, bpm: this.period ? 60 / (this.period * this.hs) : 0,
        phase: this.phase, beatNo: this.beatNo, ler: this.ler, flat: this.medFlat, comb: this.combConf,
      });
      this.wavePeak = 0;
    }
  }

  resetTempo() { this.acAvg = null; this.period = 0; this.cand = 0; this.candHits = 0; this.musicScore = 0; this.odf.fill(0); this.filled = 0; }

  linear(buf, count) {               // the newest `count` values, oldest first
    const out = new Float32Array(count), start = (this.w - count + this.N) % this.N;
    for (let i = 0; i < count; i++) out[i] = buf[(start + i) % this.N];
    return out;
  }

  analyse() {
    const N = this.filled, a = this.linear(this.odf, N), hs = this.hs;
    const lagMin = this.lagMin, lagMax = this.lagMax;

    // --- tempo: at which beat length do the onsets repeat best? ---
    const z = new Float32Array(N); let mean = 0;
    for (let i = 0; i < N; i++) mean += a[i];
    mean /= N;
    let e0 = 0;
    for (let i = 0; i < N; i++) { const h = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1)); z[i] = (a[i] - mean) * h; e0 += z[i] * z[i]; }
    const ac = new Float32Array(lagMax + 2);
    for (let L = 1; L <= lagMax + 1; L++) { let s = 0; for (let i = L; i < N; i++) s += z[i] * z[i - L]; ac[L] = e0 > 0 ? s / e0 : 0; }
    let pulse = 0;
    for (let L = lagMin; L <= lagMax; L++) if (ac[L] > pulse) pulse = ac[L];
    this.pulse = Math.max(0, Math.min(1, pulse));

    const rate = 1 - Math.exp(-0.25 / 6);          // tempo memory of ~6 s
    if (this.quietHops > 0 && !this.music) { this.analyseMusic(a, N); return; }   // nothing to learn from silence
    if (!this.acAvg) this.acAvg = Float32Array.from(ac);
    else for (let L = 0; L < ac.length; L++) this.acAvg[L] += (ac[L] - this.acAvg[L]) * rate;
    const A = this.acAvg;
    let best = lagMin, bestScore = -1e9;
    for (let L = lagMin; L <= lagMax; L++) {
      const bpm = 60 / (L * hs), prior = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 120), 2));
      const half = L / 2, hi = Math.floor(half), hf = half - hi;
      const support = hi >= 1 ? A[hi] * (1 - hf) + A[hi + 1] * hf : 0;
      const sc = (A[L] + this.opt.harm * Math.max(0, support)) * prior;
      if (sc > bestScore) { bestScore = sc; best = L; }
    }
    let P = best;
    if (best > lagMin && best < lagMax) {
      const y0 = A[best - 1], y1 = A[best], y2 = A[best + 1], d = y0 - 2 * y1 + y2;
      if (d < 0) P = best + 0.5 * (y0 - y2) / d;
    }
    if (!this.period) this.period = P;
    else if (Math.abs(P / this.period - 1) < 0.06) { this.period += (P - this.period) * 0.2; this.candHits = 0; }
    else {
      if (this.cand && Math.abs(P / this.cand - 1) < 0.06) this.candHits++; else { this.cand = P; this.candHits = 1; }
      const needed = this.musicFor < 8 / 0.25 ? this.opt.earlyHits : this.opt.lockHits;   // relock quickly while a song is new
      if (this.candHits >= needed) { this.period = P; this.candHits = 0; }
    }
    this.musicFor = this.music ? this.musicFor + 1 : 0;

    // --- where do the beats fall? slide a comb with the beat spacing over the recent onsets ---
    const Pp = this.period, K = Math.max(3, Math.min(10, Math.floor(6 / (Pp * hs))));
    const sm = i => 0.25 * a[i - 1] + 0.5 * a[i] + 0.25 * a[Math.min(i + 1, N - 1)];
    let bestPhi = 0, bestS = -1, sum = 0, cnt = 0;
    for (let phi = 0; phi < Math.floor(Pp); phi++) {
      let s = 0;
      for (let k = 0; k < K; k++) {
        const idx = Math.round(N - 1 - phi - k * Pp);
        if (idx < 1) break;
        s += Math.pow(0.85, k) * sm(idx);
      }
      sum += s; cnt++;
      if (s > bestS) { bestS = s; bestPhi = phi; }
    }
    const conf = cnt && sum > 0 ? bestS / (sum / cnt) : 0;
    this.combConf = conf;
    const measured = bestPhi / Pp;                // how far past the last beat we are now
    let err = measured - this.phase;
    if (err > 0.5) err -= 1; else if (err < -0.5) err += 1;
    if (conf > 1.3) {
      if (Math.abs(err) > 0.3 && conf > 1.6) this.phase += err;      // clearly off: jump
      else this.phase += err * 0.35;                                // close: glide
      if (this.phase < 0) { this.phase += 1; this.beatNo = (this.beatNo + 255) & 255; }
      if (this.phase >= 1) { this.phase -= 1; this.beatNo = (this.beatNo + 1) & 255; }
    }

    this.analyseMusic(a, N);
  }

  analyseMusic(a, N) {
    const hs = this.hs, lagMin = this.lagMin, lagMax = this.lagMax;
    // --- does this sound like music? (shorter windows, so it notices changes quickly) ---
    const S = Math.min(N, Math.round(this.opt.pulseWin / hs));
    if (S < N) {
      const b = a.subarray(N - S); let m2 = 0; for (let i = 0; i < S; i++) m2 += b[i]; m2 /= S;
      const y = new Float32Array(S); let e2 = 0;
      for (let i = 0; i < S; i++) { const h = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (S - 1)); y[i] = (b[i] - m2) * h; e2 += y[i] * y[i]; }
      let ps = 0;
      for (let L = lagMin; L <= lagMax && L < S - 20; L++) { let s2 = 0; for (let i = L; i < S; i++) s2 += y[i] * y[i - L]; if (e2 > 0 && s2 / e2 > ps) ps = s2 / e2; }
      this.pulse = Math.max(0, Math.min(1, ps));
    }
    const W = Math.min(N, Math.round(this.opt.lerWin / hs)), lev = this.linear(this.lev, W);
    let lm = 0; for (let i = 0; i < W; i++) lm += lev[i]; lm /= W;
    let low = 0; for (let i = 0; i < W; i++) if (lev[i] < 0.5 * lm) low++;
    this.ler = low / W;                            // share of quiet moments: talking has lots
    const F = Math.min(N, Math.round(2 / hs)), fl = this.linear(this.flat, F).sort();
    this.medFlat = fl[Math.floor(F / 2)];          // music and voices are tonal; fans, hiss, claps are not
    const p = this.pulse, ler = this.ler;
    const flatness = this.medFlat;
    const looksLikeMusic = (flatness < this.opt.flatMax && (p >= 0.30 || (p >= 0.22 && ler <= 0.24)))
                        || (flatness < 0.08 && p >= 0.17 && ler <= 0.12)
                        || (p >= 0.33 && ler <= 0.45);                    // a strong steady groove, even if it's just drums
    this.musicScore += ((looksLikeMusic ? 1 : 0) - this.musicScore) * 0.35;
  }

  decideMusic(loud, gate) {
    // this ear's own guess (rhythm, tone, steadiness)...
    if (this.quietHops > 28) {                     // ~0.3 s of quiet: the music stopped
      this.own = false; this.onFor = 0;
      this.musicScore = Math.min(this.musicScore, 0.3);
    } else {
      const loudEnough = loud > gate;
      if (!this.own) {
        this.onFor = (this.musicScore > 0.6 && loudEnough) ? this.onFor + 1 : 0;
        if (this.onFor > this.opt.onHold / this.hs) { this.own = true; this.offFor = 0; }          // ~1 s of convincing music
      } else {
        this.offFor = this.musicScore < 0.3 ? this.offFor + 1 : 0;
        if (this.offFor > this.opt.offHold / this.hs) { this.own = false; this.onFor = 0; }          // ~0.5 s of not-music
      }
    }
    // ...unless the page's sound recogniser is running, which knows music far better
    this.music = this.extMode ? this.ext : this.own;
    if (this.music) this.musicLevel = this.musicLevel ? this.musicLevel + (loud - this.musicLevel) * 0.005 : loud;
    else this.musicLevel *= 0.9995;
  }
}
registerProcessor("musiccat-ear", MusicCatEar);
