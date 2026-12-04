// Google's YAMNet sound recogniser (Apache-2.0, from tensorflow/tflite-support), in plain JavaScript.
// Give it 0.975 s of 16 kHz audio and it scores 521 kinds of sound.
"use strict";
// --- the front end: 96 frames of 25 ms every 10 ms -> 64 log-mel bands ---
const yN = 512, yrev = new Uint16Array(yN), ycos = new Float32Array(yN / 2), ysin = new Float32Array(yN / 2);
for (let i = 0; i < yN; i++) { let r = 0; for (let b = 0; b < 9; b++) r |= ((i >> b) & 1) << (8 - b); yrev[i] = r; }
for (let i = 0; i < yN / 2; i++) { ycos[i] = Math.cos(2 * Math.PI * i / yN); ysin[i] = -Math.sin(2 * Math.PI * i / yN); }
const yre = new Float32Array(yN), yim = new Float32Array(yN), mag = new Float32Array(257);
function yfft() {
  for (let i = 0; i < yN; i++) { const j = yrev[i]; if (j > i) { let t = yre[i]; yre[i] = yre[j]; yre[j] = t; t = yim[i]; yim[i] = yim[j]; yim[j] = t; } }
  for (let size = 2; size <= yN; size <<= 1) {
    const half = size >> 1, step = yN / size;
    for (let s = 0; s < yN; s += size) for (let k = 0; k < half; k++) {
      const c = ycos[k * step], sn = ysin[k * step], a = s + k, b = a + half;
      const tr = yre[b] * c - yim[b] * sn, ti = yre[b] * sn + yim[b] * c;
      yre[b] = yre[a] - tr; yim[b] = yim[a] - ti; yre[a] += tr; yim[a] += ti;
    }
  }
}
function yamFeatures(x, WIN, MEL, MELB) {
  const out = new Float32Array(96 * 64);
  for (let f = 0; f < 96; f++) {
    for (let i = 0; i < yN; i++) { yre[i] = i < 400 ? x[f * 160 + i] * WIN[i] : 0; yim[i] = 0; }
    yfft();
    for (let k = 0; k < 257; k++) mag[k] = Math.sqrt(yre[k] * yre[k] + yim[k] * yim[k]);
    for (let m = 0; m < 64; m++) {
      let s = MELB[m]; const row = m * 257;
      for (let k = 0; k < 257; k++) s += MEL[row + k] * mag[k];
      out[f * 64 + m] = Math.log(s);
    }
  }
  return out;
}

// --- the network ---
function same(n, k, s) { const o = Math.ceil(n / s); return [o, Math.floor(Math.max((o - 1) * s + k - n, 0) / 2)]; }
function relu6(a) { for (let i = 0; i < a.length; i++) { const v = a[i]; a[i] = v < 0 ? 0 : (v > 6 ? 6 : v); } }

function conv(x, H, Wd, C, L) {
  const [O, kh, kw] = L.shape, [sh, sw] = L.stride, w = L.w, b = L.b;
  const [oh, pt] = same(H, kh, sh), [ow, pl] = same(Wd, kw, sw);
  const out = new Float32Array(oh * ow * O);
  if (kh === 1 && kw === 1 && sh === 1) {          // pointwise: a small matrix multiply per pixel
    for (let p = 0; p < oh * ow; p++) {
      const xi = p * C, oi = p * O;
      for (let o = 0; o < O; o++) {
        const wi = o * C;
        let s0 = 0, s1 = 0, s2 = 0, s3 = 0, c = 0;
        for (; c + 3 < C; c += 4) {
          s0 += x[xi + c] * w[wi + c]; s1 += x[xi + c + 1] * w[wi + c + 1];
          s2 += x[xi + c + 2] * w[wi + c + 2]; s3 += x[xi + c + 3] * w[wi + c + 3];
        }
        for (; c < C; c++) s0 += x[xi + c] * w[wi + c];
        out[oi + o] = s0 + s1 + s2 + s3 + b[o];
      }
    }
  } else {                                          // general (the first layer)
    for (let y = 0; y < oh; y++) for (let xx = 0; xx < ow; xx++) for (let o = 0; o < O; o++) {
      let s = b[o];
      for (let i = 0; i < kh; i++) {
        const iy = y * sh + i - pt; if (iy < 0 || iy >= H) continue;
        for (let j = 0; j < kw; j++) {
          const ix = xx * sw + j - pl; if (ix < 0 || ix >= Wd) continue;
          for (let c = 0; c < C; c++) s += x[(iy * Wd + ix) * C + c] * w[((o * kh + i) * kw + j) * C + c];
        }
      }
      out[(y * ow + xx) * O + o] = s;
    }
  }
  return [out, oh, ow, O];
}

function dwconv(x, H, Wd, C, L) {
  const kh = L.shape[1], kw = L.shape[2], [sh, sw] = L.stride, w = L.w, b = L.b;
  const [oh, pt] = same(H, kh, sh), [ow, pl] = same(Wd, kw, sw);
  const out = new Float32Array(oh * ow * C);
  for (let y = 0; y < oh; y++) for (let xx = 0; xx < ow; xx++) {
    const oi = (y * ow + xx) * C;
    for (let c = 0; c < C; c++) out[oi + c] = b[c];
    for (let i = 0; i < kh; i++) {
      const iy = y * sh + i - pt; if (iy < 0 || iy >= H) continue;
      for (let j = 0; j < kw; j++) {
        const ix = xx * sw + j - pl; if (ix < 0 || ix >= Wd) continue;
        const xi = (iy * Wd + ix) * C, wi = (i * kw + j) * C;
        for (let c = 0; c < C; c++) out[oi + c] += x[xi + c] * w[wi + c];
      }
    }
  }
  return [out, oh, ow, C];
}

function yamRun(x, layers, WIN, MEL, MELB) {
  let a = yamFeatures(x, WIN, MEL, MELB), H = 96, Wd = 64, C = 1;
  for (const L of layers) {
    if (L.type === "CONV_2D") [a, H, Wd, C] = conv(a, H, Wd, C, L);
    else if (L.type === "DEPTHWISE_CONV_2D") [a, H, Wd, C] = dwconv(a, H, Wd, C, L);
    else {                                          // average, then the classifier
      const m = new Float32Array(C);
      for (let p = 0; p < H * Wd; p++) for (let c = 0; c < C; c++) m[c] += a[p * C + c];
      for (let c = 0; c < C; c++) m[c] /= H * Wd;
      const O = L.shape[0], out = new Float32Array(O);
      for (let o = 0; o < O; o++) { let s = L.b[o]; for (let c = 0; c < C; c++) s += L.w[o * C + c] * m[c]; out[o] = 1 / (1 + Math.exp(-s)); }
      return out;
    }
    if (L.act === 3) relu6(a);
    else if (L.act === 1) for (let i = 0; i < a.length; i++) if (a[i] < 0) a[i] = 0;
  }
}


// Turns YAMNet's packed weights into ready-to-use layers.
function yamLayers(w8, meta) {
  return meta.map(l => {
    const [off, n] = l.woff, q = w8.subarray(off, off + n), w = new Float32Array(n);
    const sc = l.wscale;
    if (l.type === "DEPTHWISE_CONV_2D") {           // 1 x kh x kw x C, a scale per channel (last axis)
      const C = l.wshape[3];
      for (let i = 0; i < n; i++) w[i] = q[i] * (sc.length > 1 ? sc[i % C] : sc[0]);
    } else {                                        // O x ... , a scale per output (first axis)
      const per = n / l.wshape[0];
      for (let i = 0; i < n; i++) w[i] = q[i] * (sc.length > 1 ? sc[(i / per) | 0] : sc[0]);
    }
    return { type: l.type, shape: l.wshape, stride: l.stride, act: l.act, w, b: Float32Array.from(l.bias) };
  });
}

class YamNet {
  constructor(w8, meta, win, mel, melb) { this.layers = yamLayers(w8, meta); this.win = win; this.mel = mel; this.melb = melb; }
  run(x) { return yamRun(x, this.layers, this.win, this.mel, this.melb); }   // 15600 samples at 16 kHz -> 521 scores
}

if (typeof module !== "undefined") module.exports = { YamNet };
