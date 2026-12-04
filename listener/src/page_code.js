// ---------------------------------------------------------------------------
// Listening (Web Audio). The ear runs on the audio thread; two background workers
// recognise sounds (YAMNet) and pieces (the piece library).
// ---------------------------------------------------------------------------
let ctx = null, stream = null, ear = null, listening = false, analyser = null, specBuf = null;
let mind = new CatMind(), extSent = null;
const view = { level: 0, score: 0, music: false, piece: "", said: "" };
const isAscii = s => /^[\x20-\x7E]*$/.test(s);
const ascii = s => (s || "").replace(/[^\x20-\x7E]/g, "").replace(/\s+/g, " ").trim();
const clean = s => (s || "").replace(/\s+/g, " ").trim();

// ---------------------------------------------------------------------------
// Words on the cat's screen. The board's own fonts only have English letters, so the page
// draws the piece's name and the speech bubble's words with this computer's fonts (any
// language: 晴天, Für Elise, 夜に駆ける...) and sends them as small pictures, 4 shades of grey.
// ---------------------------------------------------------------------------
const FONT_FAMILY = '"Helvetica Neue", Arial, "PingFang SC", "PingFang TC", "Hiragino Sans GB", "Hiragino Sans", ' +
  '"Microsoft YaHei", "Microsoft JhengHei", "Noto Sans CJK SC", "Noto Sans CJK TC", "Noto Sans CJK JP", ' +
  '"Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
const BUBBLE_FONT = "bold 14px " + FONT_FAMILY, NAME_FONT = "bold 13px " + FONT_FAMILY;
const BUBBLE_TEXT_W = 94, BUBBLE_LINE_H = 17, BUBBLE_LINES = 6, NAME_W = 300, NAME_H = 16;
const textCan = document.createElement("canvas"), textCtx = textCan.getContext("2d", { willReadFrequently: true });

// split into lines that fit: words stay whole; Chinese, Japanese and Korean can break anywhere
function wrapText(text, font, maxW, maxLines) {
  textCtx.font = font;
  const W = t => textCtx.measureText(t).width;
  const toks = clean(text).match(/[\u2E80-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF00-\uFFEF][\u3001\u3002\uFF01\uFF0C\uFF1F!?,.]*|[^\s\u2E80-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF00-\uFFEF]+|\s+/g) || [];
  const lines = []; let cur = "";
  for (let tok of toks) {
    if (/^\s+$/.test(tok)) { if (cur) cur += " "; continue; }
    while (W(tok) > maxW) {                       // a very long word: break it
      let k = tok.length - 1; while (k > 1 && W(tok.slice(0, k)) > maxW) k--;
      if (cur.trim()) { lines.push(cur.trim()); cur = ""; }
      lines.push(tok.slice(0, k)); tok = tok.slice(k);
    }
    if (W(cur + tok) <= maxW) cur += tok;
    else { if (cur.trim()) lines.push(cur.trim()); cur = tok; }
  }
  if (cur.trim()) lines.push(cur.trim());
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = fitText(lines[maxLines - 1] + "…", font, maxW); }
  return lines;
}
function fitText(text, font, maxW) {               // shorten with "…" until it fits
  textCtx.font = font;
  if (textCtx.measureText(text).width <= maxW) return text;
  let t = text.replace(/…$/, "");
  while (t.length > 1 && textCtx.measureText(t + "…").width > maxW) t = t.slice(0, -1);
  return t.trimEnd() + "…";
}
// lines of text -> "w,h,<base64>": 2 bits a pixel (0 = nothing .. 3 = solid), 4 pixels a byte
function textPicture(lines, font, lineH, baseline, maxW) {
  textCtx.font = font;
  const w = Math.max(1, Math.min(maxW, Math.ceil(Math.max(...lines.map(l => textCtx.measureText(l).width), 1)) + 1));
  const h = Math.max(1, lines.length * lineH);
  textCan.width = w; textCan.height = h;
  textCtx.fillStyle = "#000"; textCtx.fillRect(0, 0, w, h);
  textCtx.font = font; textCtx.fillStyle = "#fff"; textCtx.textBaseline = "alphabetic";
  lines.forEach((l, i) => textCtx.fillText(l, 0, i * lineH + baseline));
  const px = textCtx.getImageData(0, 0, w, h).data, bytes = new Uint8Array(Math.ceil(w * h / 4));
  for (let i = 0; i < w * h; i++) {
    const v = Math.min(3, Math.round(px[i * 4] / 255 * 3));
    bytes[i >> 2] |= v << (6 - 2 * (i & 3));
  }
  return `${w},${h},${toB64(bytes)}`;
}

// ---- worker 1: the sound recogniser (music or not?) and the note-name analysis ----
let brain = null, brainReady = false;
function setYam(state, text) { $("yamDot").className = "dot " + state; $("yamStatus").textContent = text; }
function startBrain() {
  try {
    brain = new Worker("data:text/javascript;charset=utf-8," + encodeURIComponent($("brainCode").textContent));
  } catch (e) {
    setYam("warn", "Sound recogniser: not available in this browser (the cat still listens for a beat)");
    return;
  }
  brain.onerror = () => { brainReady = false; setYam("warn", "Sound recogniser stopped working (the cat still listens for a beat)"); if (ear) ear.port.postMessage({ extMode: false }); };
  brain.onmessage = e => onBrain(e.data);
  brain.postMessage({ init: YAM_INIT });
}
startBrain();

function onBrain(d) {
  if (d.ready) { brainReady = true; setYam("good", "Sound recogniser: ready"); if (ear) ear.port.postMessage({ extMode: true }); return; }
  if (d.error) { setYam("warn", "Sound recogniser couldn't start (the cat still listens for a beat)"); return; }
  if (!listening) return;
  if (d.yam) {
    mind.onYam(d.yam);
    view.score = d.yam.music;
    const top = (d.yam.top || []).map(([name]) => name);
    $("hearText").innerHTML = top.length ? "I hear: <b>" + top.join(" · ") + "</b>" : "I hear: nothing much";
  }
  if (d.chroma) onChroma(d.chroma);
}

// ---- worker 2: the piece recogniser ----
let matcher = null, matcherReady = false;
function startMatcher() {
  try {
    matcher = new Worker("data:text/javascript;charset=utf-8," + encodeURIComponent($("matcherCode").textContent));
  } catch (e) { return; }
  matcher.onmessage = e => onMatcher(e.data);
  matcher.postMessage({ init: SONG_LIB });
  sendTaught();
}
startMatcher();
$("libCount").textContent = new Set(SONG_LIB.meta.map((m) => m[0] + "|" + m[1])).size;   // each tune is stored in 12 keys; count it once

function onMatcher(d) {
  if (d.ready) { matcherReady = true; return; }
  if ("result" in d) onResult(d);
}

// ---------------------------------------------------------------------------
// A "performance": from when music starts until the sound has died away. The cat comments
// right then. If the music comes back within a few seconds (a long pause in the piece), it's
// the same performance carrying on.
// ---------------------------------------------------------------------------
const END_AFTER = 0.8;        // seconds after the music stops before the cat comments
const RESUME_WITHIN = 8;      // music back within this many seconds = the same piece going on
const perf = { on: false, start: 0, lastMusic: 0, nextSearch: 0, guess: null, searching: false, spoke: "", endedAt: -1e9, played: 0 };

// the last ~5 s of sound is kept, so the first notes count even though the music
// is only confirmed about 1.5 s after it starts
const PRE = [], PRE_FRAMES = 40;
function onChroma(raw) {
  if (teach.on) for (const v of raw) teach.raw.push(v);
  for (const v of raw) PRE.push(v);
  if (PRE.length > PRE_FRAMES * 12) PRE.splice(0, PRE.length - PRE_FRAMES * 12);
  if (perf.on && matcher) matcher.postMessage({ raw });
}
function preRoll() {                     // the kept sound, from where the playing started
  const n = PRE.length / 12, e = [];
  for (let f = 0; f < n; f++) { let s = 0; for (let c = 0; c < 12; c++) s += PRE[f * 12 + c]; e.push(s); }
  const ref = Math.max(0, ...e.slice(-8));
  let a = 0; while (a < n && e[a] < 0.03 * ref) a++;
  return Float32Array.from(PRE.slice(a * 12));
}

function tickPerformance(t, music) {
  if (music) {
    if (!perf.on) {
      const carryOn = t - perf.endedAt < RESUME_WITHIN;
      perf.on = true; perf.start = t; perf.nextSearch = t + 0.5; perf.searching = false;
      if (!carryOn) {
        perf.guess = null; perf.spoke = ""; perf.played = 0;
        if (matcher) { matcher.postMessage({ reset: true }); matcher.postMessage({ raw: preRoll() }); }
        setNowPlaying(null);
      }
    }
    perf.lastMusic = t;
    if (t >= perf.nextSearch && !perf.searching && matcherReady && !teach.on) {
      perf.searching = true; perf.nextSearch = t + (perf.guess ? 6 : 1);   // look every second until it knows
      matcher.postMessage({ search: { final: false } });
    }
  } else if (perf.on && t - perf.lastMusic > END_AFTER) {
    perf.on = false; perf.endedAt = t;
    perf.played += perf.lastMusic - perf.start;
    if (teach.on || perf.played < 12) return;       // too short to be a real piece
    catSays(praise(perf.guess));                     // straight away, naming the piece if it knew it
  }
}

function recognised(r) { return r && r.sure && mind.drums < 0.15 ? r : null; }

function onResult(d) {
  perf.searching = false;
  const r = recognised(d.result);
  if (d.final) return;
  if (r && perf.on) {
    perf.guess = r; setNowPlaying(r);
    const name = pieceName(r);
    if (name !== perf.spoke) { perf.spoke = name; catSays(noticed(r)); }   // "Ooo, is that Chopin?"
  }
}

function pieceName(r) { return r.composer ? `${r.composer}: ${r.title}` : r.title; }

function setNowPlaying(r) {
  const text = r ? pieceName(r) : "";
  if (text === view.piece) return;
  view.piece = text;
  $("pieceText").textContent = text || "…";
  let short = r ? ascii(r.composer ? `${r.composer} - ${r.title}` : r.title) : "";
  if (short.length > 40) short = short.slice(0, 39) + ".";
  if (r) send(`NB,${textPicture([fitText(clean(r.composer ? `${r.composer} - ${r.title}` : r.title), NAME_FONT, NAME_W)], NAME_FONT, NAME_H, 12, NAME_W)}\n`, true);
  send(`N,${short || (r ? "?" : "")}\n`, true);
}

// Something nice for the cat to say when you stop
const pick = a => a[Math.floor(Math.random() * a.length)];
// {c} = composer, {t} = title, in PERSONALITY's lines (personality.js, at the top of the page)
const fill = (line, c, t) => line.replace(/\{c\}/g, c || "").replace(/\{t\}/g, t || "");
function praise(r) {
  const S = PERSONALITY.special || {};
  if (r && S[r.title]) return deal(S[r.title].praise);
  const c = r && clean(r.composer), t = r && clean(r.title).length <= 26 ? clean(r.title) : "";
  if (c) return fill(deal(PERSONALITY.praiseComposer), c, t);
  if (t) return fill(deal(PERSONALITY.praiseTitle), c, t);
  if (r) return deal(PERSONALITY.praiseNoName);
  return deal(PERSONALITY.praiseUnknown);
}

// Lines are dealt like cards, so it doesn't say the same one twice in a row.
const decks = new Map();
function deal(lines) {
  let d = decks.get(lines);
  if (!d || !d.length) {
    d = lines.slice().sort(() => Math.random() - 0.5);
    const last = decks.get(lines + "last");
    if (d[0] === last && d.length > 1) d.push(d.shift());
    decks.set(lines, d);
  }
  const line = d.shift(); decks.set(lines + "last", line);
  return line;
}
function noticed(r) {
  const S = PERSONALITY.special || {};
  if (S[r.title]) return deal(S[r.title].noticed);
  const c = clean(r.composer), t = clean(r.title).length <= 22 ? clean(r.title) : "";
  if (c) return fill(deal(PERSONALITY.noticedComposer), c, t);
  if (t) return fill(deal(PERSONALITY.noticedTitle), c, t);
  return deal(PERSONALITY.noticedNoName);
}

// What this page calls the character: PERSONALITY.name, or the name the board sends
// (set in the character's settings.js), or "the cat".
let boardName = "";
function charName(capital) {
  let n = (PERSONALITY.name || boardName || "").trim();
  if (!n || /^cat$/i.test(n)) n = "the cat";
  return capital ? n.charAt(0).toUpperCase() + n.slice(1) : n;
}
function showNames() {
  document.querySelectorAll("[data-name]").forEach(e => { e.textContent = charName(e.dataset.name === "cap"); });
}
showNames();

function catSays(text) {
  view.said = text;
  $("saidText").textContent = "“" + text + "”";
  send(`SB,${textPicture(wrapText(text, BUBBLE_FONT, BUBBLE_TEXT_W, BUBBLE_LINES), BUBBLE_FONT, BUBBLE_LINE_H, 13, BUBBLE_TEXT_W)}\n`, true);
  send(`S,${ascii(text)}\n`, true);
}

// ---------------------------------------------------------------------------
// Teaching the cat a piece: your own playing (or a MIDI file) becomes its reference
// ---------------------------------------------------------------------------
const teach = { on: false, raw: [], started: 0, timer: null };
const STORE = "musiccat-taught-pieces";
function loadTaught() { try { return JSON.parse(localStorage.getItem(STORE) || "[]"); } catch (e) { return []; } }
function saveTaught(list) {
  try { localStorage.setItem(STORE, JSON.stringify(list)); }
  catch (e) { setTeach("bad", "Couldn't save on this laptop (the browser's storage is full or switched off)."); }
  sendTaught(); renderTaught();
}
function sendTaught() { if (matcher) matcher.postMessage({ taught: loadTaught() }); }
function setTeach(state, text) { $("teachDot").className = "dot " + state; $("teachStatus").textContent = text; }
function toB64(bytes) { let s = ""; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return btoa(s); }

function renderTaught() {
  const list = loadTaught(), ul = $("taughtList");
  ul.innerHTML = "";
  list.forEach((p, i) => {
    const li = document.createElement("li");
    const span = document.createElement("span");
    span.textContent = (p.composer ? p.composer + ": " : "") + p.title + (p.secs ? `  (${Math.round(p.secs)} s)` : "  (MIDI)");
    const b = document.createElement("button");
    b.className = "link"; b.textContent = "Forget";
    b.onclick = () => { const l = loadTaught(); l.splice(i, 1); saveTaught(l); };
    li.append(span, b); ul.append(li);
  });
}
renderTaught();

function addTaught(title, composer, raw, secs) {
  const feat = sidFeatures(raw);
  if (feat.length / 12 < 20) return false;
  const list = loadTaught().filter(p => !(p.title === title && (p.composer || "") === composer));
  list.push({ title, composer, packed: toB64(sidPack(feat)), secs });
  saveTaught(list);
  return true;
}

$("teachBtn").onclick = () => {
  const title = $("teachTitle").value.trim();
  if (!title) { setTeach("warn", "Type the piece's name first."); $("teachTitle").focus(); return; }
  if (!listening) { setTeach("warn", "Start listening first (step 2, Use the microphone), then press Start teaching."); return; }
  teach.on = true; teach.raw = []; teach.started = performance.now();
  $("teachBtn").disabled = true; $("teachDoneBtn").disabled = false; $("teachCancelBtn").hidden = false;
  clearInterval(teach.timer);
  teach.timer = setInterval(() => {
    const s = (performance.now() - teach.started) / 1000;
    setTeach("good", `Listening to “${title}”… ${Math.floor(s)} s. Play it now, then press Done.`);
  }, 500);
};
function endTeaching() {
  teach.on = false; clearInterval(teach.timer);
  $("teachBtn").disabled = false; $("teachDoneBtn").disabled = true; $("teachCancelBtn").hidden = true;
}
$("teachCancelBtn").onclick = () => { endTeaching(); setTeach("", "Not teaching"); };
$("teachDoneBtn").onclick = () => {
  const title = $("teachTitle").value.trim(), composer = $("teachWho").value.trim();
  endTeaching();
  // drop the quiet bits at the start and end
  const n = teach.raw.length / 12, e = [];
  for (let f = 0; f < n; f++) { let s = 0; for (let c = 0; c < 12; c++) s += teach.raw[f * 12 + c]; e.push(s); }
  const sorted = e.slice().sort((a, b) => a - b), floor = sorted[Math.floor(n * 0.6)] * 0.02;
  let a = 0, b = n; while (a < n && e[a] < floor) a++; while (b > a && e[b - 1] < floor) b--;
  const raw = Float32Array.from(teach.raw.slice(a * 12, b * 12)), secs = (b - a) / 7.8125;
  if (secs < 15) { setTeach("warn", `That was only ${Math.round(secs)} seconds of playing. Play at least 20 seconds and try again.`); return; }
  addTaught(title, composer, raw, secs);
  setTeach("good", `Saved “${title}”. The cat will recognise it from now on.`);
  catSays(clean(title).length <= 24 ? fill(PERSONALITY.learned, "", clean(title)) : PERSONALITY.learnedLongName);
  $("teachTitle").value = ""; $("teachWho").value = "";
};

// A small MIDI file reader: notes with start and end times in seconds
function readMidi(buf) {
  const d = new DataView(buf); let p = 0;
  const str = n => { let s = ""; for (let i = 0; i < n; i++) s += String.fromCharCode(d.getUint8(p + i)); return s; };
  if (str(4) !== "MThd") throw new Error("not a MIDI file");
  const hl = d.getUint32(4), ntr = d.getUint16(10), div = d.getUint16(12); p = 8 + hl;
  const tempos = [[0, 500000]], raw = [];
  for (let t = 0; t < ntr && p < buf.byteLength; t++) {
    if (str(4) !== "MTrk") break;
    const len = d.getUint32(p + 4); let q = p + 8; const end = q + len; let tick = 0, status = 0;
    const on = new Map();
    const vlq = () => { let v = 0, b; do { b = d.getUint8(q++); v = (v << 7) | (b & 0x7f); } while (b & 0x80); return v; };
    while (q < end) {
      tick += vlq();
      let b = d.getUint8(q);
      if (b & 0x80) { status = b; q++; }
      if (status === 0xff) { const type = d.getUint8(q++), l = vlq(); if (type === 0x51) tempos.push([tick, (d.getUint8(q) << 16) | (d.getUint8(q + 1) << 8) | d.getUint8(q + 2)]); q += l; continue; }
      if (status === 0xf0 || status === 0xf7) { q += vlq(); continue; }
      const hi = status & 0xf0, ch = status & 15;
      if (hi === 0x90 || hi === 0x80) {
        const key = d.getUint8(q), vel = d.getUint8(q + 1); q += 2;
        const k = ch * 128 + key;
        if (hi === 0x90 && vel > 0) on.set(k, tick);
        else if (on.has(k)) { if (ch !== 9) raw.push([key, on.get(k), tick]); on.delete(k); }
      } else q += (hi === 0xc0 || hi === 0xd0) ? 1 : 2;
    }
    p = end;
  }
  tempos.sort((a, b) => a[0] - b[0]);
  const sec = tick => {                      // ticks -> seconds through the tempo changes
    if (div & 0x8000) return tick / ((-(div >> 8) << 24 >> 24) * (div & 0xff));
    let s = 0, lastT = 0, us = 500000;
    for (const [t, u] of tempos) { if (t >= tick) break; s += (t - lastT) * us / div / 1e6; lastT = t; us = u; }
    return s + (tick - lastT) * us / div / 1e6;
  };
  return raw.map(([k, a, b]) => [k, sec(a), sec(b)]).sort((x, y) => x[1] - y[1]);
}
$("midiFile").onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const notes = readMidi(await f.arrayBuffer());
    if (notes.length < 30) throw new Error("too few notes");
    const title = $("teachTitle").value.trim() || f.name.replace(/\.(mid|midi)$/i, "").replace(/[_-]+/g, " ");
    addTaught(title, $("teachWho").value.trim(), chromaFromNotes(notes), 0);
    setTeach("good", `Learned “${title}” from the MIDI file.`);
    $("teachTitle").value = ""; $("teachWho").value = "";
  } catch (err) { setTeach("bad", "Couldn't read that MIDI file (" + err.message + ")."); }
  e.target.value = "";
};

// ---------------------------------------------------------------------------
// Starting and stopping listening
// ---------------------------------------------------------------------------
let sensitivity = 1;
function setAudio(state, text, help) {
  $("audioDot").className = "dot " + state;
  $("audioStatus").textContent = text;
  $("audioHelp").hidden = !help;
  $("audioHelp").textContent = help || "";
}

async function startListening(kind) {
  stopListening();
  const clean = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
  try {
    if (kind === "mic") {
      stream = await navigator.mediaDevices.getUserMedia({ audio: clean });
    } else {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: { ...clean, suppressLocalAudioPlayback: false },
        preferCurrentTab: false, selfBrowserSurface: "exclude", systemAudio: "include",
      });
      if (stream.getAudioTracks().length === 0) {
        stream.getTracks().forEach(t => t.stop()); stream = null;
        setAudio("bad", "No sound came through",
          "In the sharing window, pick a Chrome Tab (not a window), and make sure \"Also share tab audio\" is switched on.");
        return;
      }
      stream.getVideoTracks().forEach(t => t.enabled = false);
    }
  } catch (e) {
    setAudio("bad", "Couldn't start listening",
      kind === "mic"
        ? "Chrome needs permission to use the microphone. Click the icon at the left of the address bar, allow the microphone, then try again."
        : "Sharing was cancelled. Press the button again and pick the tab that's playing music.");
    return;
  }
  stream.getAudioTracks()[0].addEventListener("ended", () => { stopListening(); setAudio("", "Not listening (sharing stopped)"); });
  ctx = new AudioContext();
  await ctx.resume();
  try {
    const code = $("earCode").textContent;
    await ctx.audioWorklet.addModule("data:application/javascript;charset=utf-8," + encodeURIComponent(code));
  } catch (e) {
    setAudio("bad", "This browser can't run the listening code", "Use an up-to-date Google Chrome or Microsoft Edge.");
    stopListening();
    return;
  }
  const source = ctx.createMediaStreamSource(stream);
  ear = new AudioWorkletNode(ctx, "musiccat-ear", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
  ear.port.postMessage({ gain: sensitivity });
  ear.port.postMessage({ extMode: brainReady });
  mind = new CatMind(); extSent = null; perf.on = false;
  if (brain) brain.postMessage({ start: { sr: ctx.sampleRate } });
  ear.port.onmessage = e => {
    const d = e.data;
    if (d.audio) { if (brain && brainReady) brain.postMessage({ audio: d.audio, t: d.t }, [d.audio.buffer]); }
    else onEarReport(d);
  };
  const silent = ctx.createGain();
  silent.gain.value = 0;                     // we only listen; nothing is played back
  analyser = ctx.createAnalyser();           // for the spectrum bars on the cat's screen
  analyser.fftSize = 4096; analyser.smoothingTimeConstant = 0.5;
  specBuf = new Float32Array(analyser.frequencyBinCount);
  source.connect(analyser);
  source.connect(ear);
  ear.connect(silent);
  silent.connect(ctx.destination);
  listening = true;
  setAudio("good", kind === "mic" ? "Listening through the microphone" : "Listening to the shared tab");
  $("stopBtn").disabled = false;
}

function stopListening() {
  listening = false;
  if (stream) stream.getTracks().forEach(t => t.stop());
  if (ctx) ctx.close();
  stream = null; ctx = null; ear = null; analyser = null;
  $("stopBtn").disabled = true;
  setAudio("", "Not listening");
  view.music = false; view.score = 0;
  $("hearText").textContent = "";
  if (teach.on) { endTeaching(); setTeach("warn", "Teaching stopped because listening stopped."); }
  perf.on = false; setNowPlaying(null);
  if (writer && !demoTimer) send("L,0,0,0\n", true);
}
$("tabBtn").onclick = () => startListening("tab");
$("micBtn").onclick = () => startListening("mic");
$("stopBtn").onclick = () => stopListening();
$("sens").oninput = e => {
  sensitivity = Math.pow(2, parseFloat(e.target.value));
  $("sensVal").textContent = sensitivity.toFixed(sensitivity < 1 ? 2 : 1) + "×";
  if (ear) ear.port.postMessage({ gain: sensitivity });
};

// The wave: the loudest moment in each ~21 ms slice, compared with the loudest of the last
// few seconds, so every note's attack and fade shows, in soft music and loud.
let waveEnv = 0.02;
function waveValue(r) {
  const pk = r.peak || 0;
  waveEnv = Math.max(pk, waveEnv * Math.exp(-0.0213 / 2.5), 0.01);
  if (pk < Math.max(0.002, 4 * (r.floor || 0))) return 0;      // background hiss: flat
  return clamp(Math.pow(pk / waveEnv, 1.7), 0, 1);               // steep: loud notes tower over soft ones
}

// The spectrum bars: how loud each slice of pitch is, low notes to high, like the bars of a
// music player's visualiser. 20 slices from 70 Hz to 7 kHz, a third of an octave each,
// tilted so the high notes show as well as the low ones, scaled to the loudest of the last
// few seconds. Sent to the board as one character per bar (0-63).
const NBANDS = 20, BAND_LO = 70, BAND_HI = 7000;
let specTop = -60, bandEdges = null;
function bandValues(gateOpen) {
  const out = new Array(NBANDS).fill(0);
  if (!analyser || !specBuf) return out;
  const sr = ctx.sampleRate, nb = specBuf.length, hz = sr / analyser.fftSize;
  if (!bandEdges || bandEdges.sr !== sr) {
    bandEdges = { sr, e: [] };
    for (let k = 0; k <= NBANDS; k++) bandEdges.e.push(BAND_LO * Math.pow(BAND_HI / BAND_LO, k / NBANDS));
  }
  analyser.getFloatFrequencyData(specBuf);
  const db = [];
  for (let k = 0; k < NBANDS; k++) {
    const f0 = bandEdges.e[k], f1 = bandEdges.e[k + 1];
    let i0 = Math.max(1, Math.floor(f0 / hz)), i1 = Math.min(nb - 1, Math.max(i0, Math.ceil(f1 / hz) - 1));
    let p = 0, peak = 0;
    for (let i = i0; i <= i1; i++) { const v = Math.pow(10, specBuf[i] / 10); p += v; if (v > peak) peak = v; }
    // mostly the strongest partial in the slice (a note), a little of the average
    const pw = 0.7 * peak + 0.3 * p / (i1 - i0 + 1);
    const fc = Math.sqrt(f0 * f1);
    db.push(10 * Math.log10(pw + 1e-12) + 4.5 * Math.log2(fc / 500));   // +4.5 dB per octave up
  }
  const mx = Math.max(...db);
  specTop = Math.max(mx, specTop - 0.06);              // falls ~3 dB a second after loud parts
  if (!gateOpen) return out;
  const RANGE = 30;                                    // dB from the top of a bar to nothing
  for (let k = 0; k < NBANDS; k++) {
    const v = clamp((db[k] - (specTop - RANGE)) / RANGE, 0, 1);
    out[k] = Math.round(v * v * 63);                   // steep, so the bars really jump
  }
  return out;
}
const bandChars = v => v.map(x => String.fromCharCode(48 + x)).join("");

// A report from the ear, ~47 times a second
function onEarReport(r) {
  mind.onEar(r);
  const music = brainReady ? mind.music : r.music;
  if (brainReady && extSent !== music) { ear.port.postMessage({ ext: music }); extSent = music; }
  // the wave on the cat's screen shows any sound; the sway follows the music's loudness
  const wave = waveValue(r);
  view.level = wave; view.music = music;
  tickPerformance(r.t, music);
  const bands = bandValues(wave > 0);
  if (!demoTimer) send(`L,${Math.round(wave * 100)},${music ? 1 : 0},${music ? Math.round(r.energy * 100) : 0},${bandChars(bands)}\n`);
}

// ---------------------------------------------------------------------------
// Pretend music for testing: sway, getting louder, then a message
// ---------------------------------------------------------------------------
let demoTimer = null, demoStart = 0;
function startDemo() {
  stopDemo();
  demoStart = performance.now();
  $("demoBtn").disabled = true;
  let said = false;
  send("N,Brahms - Hungarian Dance No. 5\n", true);
  demoTimer = setInterval(() => {
    const sec = (performance.now() - demoStart) / 1000;
    if (sec > 15) { stopDemo(); send("L,0,0,0\nN,\n", true); return; }
    const music = sec < 10.5, sway = music ? Math.min(1, 0.2 + sec / 9) : 0;
    const wave = music ? clamp(sway * (0.75 + 0.25 * Math.sin(sec * 7.3) * Math.sin(sec * 2.1)), 0, 1) : Math.max(0, 0.2 - (sec - 10.5));
    view.level = wave; view.score = music ? 1 : 0; view.music = music;
    if (!said && sec > 11.5) { said = true; catSays(PERSONALITY.demo); }
    const fake = [];
    for (let k = 0; k < NBANDS; k++) {
      const hump = Math.exp(-Math.pow((k - 6 - 3 * Math.sin(sec * 0.9)) / 5, 2));
      fake.push(Math.round(63 * clamp(wave * (0.35 + 0.65 * hump) * (0.7 + 0.3 * Math.sin(sec * (5 + k) + k * 1.7)), 0, 1)));
    }
    send(`L,${Math.round(wave * 100)},${music ? 1 : 0},${Math.round(sway * 100)},${bandChars(fake)}\n`);
  }, 25);
}
function stopDemo() {
  clearInterval(demoTimer); demoTimer = null;
  if (writer) $("demoBtn").disabled = false;
  if (!listening) { view.music = false; view.score = 0; }
}
$("demoBtn").onclick = () => startDemo();

// ---------------------------------------------------------------------------
// Meters on this page
// ---------------------------------------------------------------------------
function drawMeters() {
  $("levelBar").style.width = (view.level * 100).toFixed(0) + "%";
  $("musicBar").style.width = (view.score * 100).toFixed(0) + "%";
  $("musicText").textContent = (listening || demoTimer) ? (view.music ? "Yes" : "No") : "…";
  if (!listening && !demoTimer) { view.level *= 0.9; view.score *= 0.9; }
  requestAnimationFrame(drawMeters);
}
requestAnimationFrame(drawMeters);
