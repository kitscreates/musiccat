// =============================================================================
//  make_character.js: turns a character's drawings and settings.js into the
//  file the board needs, firmware/MusicCat/character.h.
//
//    node make_character.js cat         (or the name of your own folder)
//
//  It also writes, in that folder:
//    preview.png    the character in each mood, exactly as the board will show it
//    guide.png      your drawing with every position from settings.js marked on it
//
//  First time only: run  npm install  in this folder.
//  You shouldn't need to change anything in this file.
// =============================================================================
"use strict";
const fs = require("fs"), path = require("path");
let createCanvas, loadImage;
try { ({ createCanvas, loadImage } = require("@napi-rs/canvas")); }
catch (e) { fail("The drawing library isn't installed yet. In this folder, run:  npm install"); }

function fail(msg) { console.error("\n" + msg + "\n"); process.exit(1); }

// ---------------------------------------------------------------------------
// Numbers shared with the board (MusicCat.ino reads them from character.h)
// ---------------------------------------------------------------------------
const SCREEN_W = 320, SCREEN_H = 240;
const FEET_AT = [160, 232];                    // where the middle of the feet goes on the screen
const LEAN_MAX = 8, LEAN_STEPS = 33;           // body lean while swaying: -8..+8 degrees
const TILT_MAX = 14, TILT_STEPS = 17;          // head tilt while vibing: -14..+14 degrees
const BREATH_STEPS = 8, BREATH_SX = 0.025, BREATH_SY = 0.035;
const TAIL_STEPS = 24, STAIL_STEPS = 8, SETTLE_STEPS = 6;
const DROWSY_LIDS = [0.36, 0.55, 0.72, 0.86];
const REF_EYE = { rx: 24.94, ry: 19.0678 };    // the eye size the expressions were drawn for
const ROOM_FOR_CHARACTER = 880 * 1024;         // about what's left on the board for the drawings
const MOOD_COLORS = {                          // the default theme.h colors, for preview.png
  sitting: ["#B9CBE6", "#93A9CC"], vibing: ["#C9B1E8", "#A98ED0"], talking: ["#B9CBE6", "#93A9CC"],
  sleepy: ["#9097C6", "#7179AA"], asleep: ["#3B4C80", "#2C3A66"], petted: ["#B9CBE6", "#93A9CC"], startled: ["#C9B1E8", "#A98ED0"] };

const rad = d => d * Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const round1 = v => Math.round(v * 10) / 10;

let P = null;                                  // the character (from settings.js)
const IMG = { body: null, head: null, headFront: null };

// ---------------------------------------------------------------------------
// Reading settings.js and the drawings
// ---------------------------------------------------------------------------
function svgSize(text, file) {
  const tag = (text.match(/<svg\b[^>]*>/i) || [])[0];
  if (!tag) fail(`${file} isn't an SVG drawing.`);
  const attr = n => { const m = tag.match(new RegExp(`\\s${n}\\s*=\\s*["']([^"']*)["']`, "i")); return m ? m[1] : null; };
  let vb = (attr("viewBox") || "").trim().split(/[\s,]+/).map(Number);
  if (vb.length !== 4 || vb.some(isNaN)) {
    const w = parseFloat(attr("width")), h = parseFloat(attr("height"));
    if (!(w > 0 && h > 0)) fail(`${file} has no size (no viewBox, width or height).`);
    vb = [0, 0, w, h];
  }
  // draw it with 1 drawing unit = 1 pixel
  let newTag = tag.replace(/\s(width|height|viewBox)\s*=\s*["'][^"']*["']/gi, "");
  newTag = newTag.replace(/<svg\b/i, `<svg viewBox="${vb.join(" ")}" width="${vb[2]}" height="${vb[3]}"`);
  return { text: text.replace(tag, newTag), w: vb[2], h: vb[3] };
}

async function readDrawing(dir, file, what) {
  if (!file) return null;
  const full = path.join(dir, file);
  if (!fs.existsSync(full)) fail(`settings.js says the ${what} drawing is "${file}", but there's no such file in ${dir}.`);
  if (/\.svg$/i.test(file)) {
    const s = svgSize(fs.readFileSync(full, "utf8"), file);
    return { img: await loadImage(Buffer.from(s.text)), w: s.w, h: s.h, file };
  }
  if (/\.png$/i.test(file)) {
    const img = await loadImage(fs.readFileSync(full));
    return { img, w: img.width, h: img.height, file };
  }
  fail(`${file}: drawings must be .svg or .png files.`);
}

// where a drawing's pixels are see-through or not (for guessing positions)
function opaqueBox(im, w, h) {
  const c = createCanvas(Math.ceil(w), Math.ceil(h)), x = c.getContext("2d");
  x.drawImage(im, 0, 0, w, h);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1; const bottomXs = [];
  for (let y = 0; y < c.height; y++) for (let i = 0; i < c.width; i++)
    if (d[(y * c.width + i) * 4 + 3] > 100) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  for (let i = 0; i < c.width; i++) for (let y = y1; y >= y1 - 3; y--) if (d[(y * c.width + i) * 4 + 3] > 100) { bottomXs.push(i); break; }
  const feetX = bottomXs.length ? (Math.min(...bottomXs) + Math.max(...bottomXs)) / 2 : (x0 + x1) / 2;
  return { x0, y0, x1, y1, feetX };
}

const isPoint = p => Array.isArray(p) && p.length === 2 && p.every(v => typeof v === "number" && isFinite(v));
function need(cond, msg) { if (!cond) fail("settings.js: " + msg); }

async function loadCharacter(dir) {
  const file = path.join(dir, "settings.js");
  if (!fs.existsSync(file)) fail(`There's no settings.js in ${dir}. Copy the cat folder to start a new character.`);
  let S;
  try { S = require(file); }
  catch (e) {
    const where = (e.stack || "").split("\n").find(l => l.includes("settings.js")) || "";
    fail(`settings.js has a mistake (often a missing comma, quote or bracket):\n  ${e.message}\n  ${where.trim()}`);
  }
  const E = S.eyes || {}, B = S.blush || {}, T = S.tail || {};
  need(S.body, 'body: the name of the body drawing is missing, like body: "body.svg"');
  need(S.head, 'head: the name of the head drawing is missing, like head: "head.svg"');

  const body = await readDrawing(dir, S.body, "body");
  const head = await readDrawing(dir, S.head, "head");
  const front = await readDrawing(dir, S.front, "front");
  for (const d of [head, front]) if (d && (Math.abs(d.w - body.w) > 0.5 || Math.abs(d.h - body.h) > 0.5))
    console.warn(`Warning: ${d.file} is ${d.w} x ${d.h}, but ${body.file} is ${body.w} x ${body.h}. Export every layer from the same canvas so they line up.`);
  IMG.body = body.img; IMG.head = head.img; IMG.headFront = front ? front.img : null;

  const guessed = [];
  const box = opaqueBox(body.img, body.w, body.h), hbox = opaqueBox(head.img, body.w, body.h);
  if (!box) fail(`${body.file} looks empty (nothing that isn't see-through).`);
  let feet = S.feet, neck = S.neck, size = S.size;
  if (!isPoint(feet)) { feet = [round1(box.feetX), round1(box.y1 + 1)]; guessed.push(`feet: [${feet}]`); }
  if (!isPoint(neck)) { neck = [round1((box.x0 + box.x1) / 2), round1(box.y0 + (box.y1 - box.y0) * 0.1)]; guessed.push(`neck: [${neck}]`); }
  if (!(typeof size === "number" && size > 0)) {
    const top = Math.min(box.y0, hbox ? hbox.y0 : box.y0);
    size = Math.round(clamp(205 / Math.max(feet[1] - top, 1), 0.2, 1.6) * 100) / 100; guessed.push(`size: ${size}`);
  }
  const drawEyes = E.draw !== false;
  let left = E.left, right = E.right, ew = E.halfWidth, eh = E.halfHeight;
  if (drawEyes && (!isPoint(left) || !isPoint(right)) && hbox) {
    const cx = (hbox.x0 + hbox.x1) / 2, cy = hbox.y0 + (hbox.y1 - hbox.y0) * 0.55, hw = hbox.x1 - hbox.x0;
    left = [round1(cx - hw * 0.2), round1(cy)]; right = [round1(cx + hw * 0.2), round1(cy)];
    if (!(ew > 0)) ew = round1(hw * 0.12);
    if (!(eh > 0)) eh = round1(hw * 0.1);
    guessed.push(`eyes left: [${left}], right: [${right}], halfWidth: ${ew}, halfHeight: ${eh}`);
  }
  if (drawEyes) need(isPoint(left) && isPoint(right) && ew > 0 && eh > 0, "eyes need left, right, halfWidth and halfHeight (or set draw: false).");
  const blushOn = B.on !== false && isPoint(B.left) && isPoint(B.right);
  const tailOn = T.on !== false && Array.isArray(T.points) && T.points.length >= 2;
  if (T.on !== false && !tailOn) need(false, "tail: points needs at least two points (or set on: false).");
  if (tailOn) need(T.points.every(isPoint), "tail: every point needs to look like [x, y].");

  P = {
    name: S.name || "Character", canvas: { w: body.w, h: body.h }, scale: size,
    points: { ground: feet, neck },
    eyes: {
      draw: drawEyes, left, right, rx: ew, ry: eh, tilt: E.tilt || 0,
      white: E.color || "#FFFFFF", pupil: E.pupilColor || "#000000",
      pupilRx: E.pupilHalfWidth || ew * 0.36, pupilRy: E.pupilHalfHeight || eh * 0.68,
      pupilLeft: isPoint(E.pupilShiftLeft) ? E.pupilShiftLeft : [0, 0], pupilRight: isPoint(E.pupilShiftRight) ? E.pupilShiftRight : [0, 0],
      closedColor: E.closedColor || "#F2F2F2", lidColor: E.eyelidColor || "#2D2D2D", lidLineColor: E.eyelidEdgeColor || "#161616",
    },
    blush: { on: blushOn, left: B.left, right: B.right, rx: B.halfWidth || 12, ry: B.halfHeight || 6, color: B.color || "#E5739F", opacity: B.opacity ?? 0.72 },
    tail: { on: tailOn, color: T.color || "#2D2D2D", width: T.thickness || 16, points: tailOn ? T.points : [],
            outline: T.outlineColor || null, outlineWidth: T.outlineWidth ?? 2.5,
            swing: T.swish ?? 14, wave: T.curl ?? 11, sleepAngle: T.asleepAngle ?? -46 },
  };
  return guessed;
}

// ---------------------------------------------------------------------------
// Drawing the layers (all in the drawing's own units)
// ---------------------------------------------------------------------------
function placement() {
  const S = P.scale;
  return { S, px: FEET_AT[0] / S - P.points.ground[0], py: FEET_AT[1] / S - P.points.ground[1] };
}
function drawBody(ctx, lean, sx, sy) {
  const [gx, gy] = P.points.ground;
  ctx.save(); ctx.translate(gx, gy); ctx.rotate(rad(lean)); ctx.scale(sx, sy); ctx.translate(-gx, -gy);
  ctx.drawImage(IMG.body, 0, 0, P.canvas.w, P.canvas.h);
  ctx.restore();
}
function drawHead(ctx, kind, o = {}) {
  const [nx, ny] = P.points.neck;
  ctx.save(); ctx.translate(nx, ny); ctx.translate(0, o.dy || 0); ctx.rotate(rad(o.tilt || 0)); ctx.translate(-nx, -ny);
  ctx.drawImage(IMG.head, 0, 0, P.canvas.w, P.canvas.h);
  if (P.eyes.draw) drawEyes(ctx, kind, o.look || 0, o.lid || 0);
  if (o.pink && P.blush.on) drawBlush(ctx);
  if (IMG.headFront) ctx.drawImage(IMG.headFront, 0, 0, P.canvas.w, P.canvas.h);
  ctx.restore();
}
function drawEyes(ctx, kind, look, lid) {
  const E = P.eyes, fx = E.rx / REF_EYE.rx, fy = E.ry / REF_EYE.ry;
  const eyes = [{ c: E.left, rot: E.tilt, pup: E.pupilLeft }, { c: E.right, rot: -E.tilt, pup: E.pupilRight }];
  const oval = (cx, cy, rx, ry, rot, color) => { ctx.beginPath(); ctx.ellipse(cx, cy, Math.max(rx, 0.1), Math.max(ry, 0.1), rad(rot), 0, 2 * Math.PI); ctx.fillStyle = color; ctx.fill(); };
  const line = (c, half, y0, yc, w) => {                 // a closed eye: one curved line
    const [cx, cy] = c;
    ctx.beginPath(); ctx.moveTo(cx - half * fx, cy + y0 * fy); ctx.quadraticCurveTo(cx, cy + yc * fy, cx + half * fx, cy + y0 * fy);
    ctx.lineWidth = w * fx; ctx.lineCap = "round"; ctx.strokeStyle = E.closedColor; ctx.stroke();
  };
  const whites = (kx = 1, ky = 1) => eyes.forEach(e => oval(e.c[0], e.c[1], E.rx * kx, E.ry * ky, e.rot, E.white));
  const pupils = (dy = 0) => eyes.forEach(e => oval(e.c[0] + e.pup[0], e.c[1] + e.pup[1] + dy, E.pupilRx, E.pupilRy, 0, E.pupil));
  switch (kind) {
    case "open":
      whites();
      if (!look) pupils();
      else eyes.forEach(e => oval(e.c[0] + Math.sign(look) * 11 * fx, e.c[1] + e.pup[1], E.pupilRx, E.pupilRy, 0, E.pupil));
      break;
    case "wide":                                          // startled: bigger whites, small pupils
      whites(28 / REF_EYE.rx, 22 / REF_EYE.ry);
      eyes.forEach(e => oval(e.c[0], e.c[1] - fy, E.pupilRx * 6 / 9, E.pupilRy * 9 / 13, 0, E.pupil));
      break;
    case "blink":  eyes.forEach(e => line(e.c, 19, 2, 7, 3.6)); break;
    case "savor":  eyes.forEach(e => line(e.c, 18, 2, -5, 3.8)); break;   // listening: soft, nearly flat
    case "happy":  eyes.forEach(e => line(e.c, 17, 7, -15, 4.2)); break;  // ^ ^
    case "closed": eyes.forEach(e => line(e.c, 18, -1, 11, 3.6)); break;  // asleep
    case "drowsy":                                        // heavy eyelids, "lid" of the way down
      whites(); pupils(7 * fy * lid);
      eyes.forEach(e => {
        const [cx, cy] = e.c, edge = cy - E.ry + 2 * E.ry * lid;
        ctx.save();
        ctx.beginPath(); ctx.ellipse(cx, cy, 27.5 * fx, 21.5 * fy, rad(e.rot), 0, 2 * Math.PI); ctx.clip();
        ctx.translate(cx, cy); ctx.rotate(rad(-e.rot * 1.3)); ctx.translate(-cx, -cy);
        ctx.beginPath(); ctx.moveTo(cx - 32 * fx, cy - 34 * fy); ctx.lineTo(cx + 32 * fx, cy - 34 * fy); ctx.lineTo(cx + 32 * fx, edge - 3 * fy);
        ctx.quadraticCurveTo(cx, edge + 7 * fy, cx - 32 * fx, edge - 3 * fy); ctx.closePath(); ctx.fillStyle = E.lidColor; ctx.fill();
        ctx.beginPath(); ctx.moveTo(cx - 32 * fx, edge - 3 * fy); ctx.quadraticCurveTo(cx, edge + 7 * fy, cx + 32 * fx, edge - 3 * fy);
        ctx.lineWidth = 3 * fx; ctx.lineCap = "round"; ctx.strokeStyle = E.lidLineColor; ctx.stroke();
        ctx.restore();
      });
      break;
  }
}
function drawBlush(ctx) {
  const B = P.blush;
  ctx.save(); ctx.globalAlpha = B.opacity; ctx.fillStyle = B.color;
  for (const c of [B.left, B.right]) { ctx.beginPath(); ctx.ellipse(c[0], c[1], B.rx, B.ry, 0, 0, 2 * Math.PI); ctx.fill(); }
  ctx.restore();
}

// --- the tail: a smooth line through its points, with a swish and a curl that travels along it
function evenly(pts, n) {                                 // n+1 points evenly spaced along a line
  const d = [0];
  for (let i = 1; i < pts.length; i++) d.push(d[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = d[d.length - 1], out = [];
  let j = 0;
  for (let k = 0; k <= n; k++) {
    const s = L * k / n;
    while (j < d.length - 2 && d[j + 1] < s) j++;
    const f = (s - d[j]) / Math.max(1e-9, d[j + 1] - d[j]);
    out.push([pts[j][0] + (pts[j + 1][0] - pts[j][0]) * f, pts[j][1] + (pts[j + 1][1] - pts[j][1]) * f]);
  }
  return out;
}
let tailPtsCache = null;
function tailPts() {                                      // 41 evenly spaced points, base first
  if (tailPtsCache) return tailPtsCache;
  const Q = P.tail.points, n = Q.length;
  const ext = [[2 * Q[0][0] - Q[1][0], 2 * Q[0][1] - Q[1][1]], ...Q, [2 * Q[n - 1][0] - Q[n - 2][0], 2 * Q[n - 1][1] - Q[n - 2][1]]];
  const dense = [];
  for (let i = 1; i < ext.length - 2; i++) {             // a Catmull-Rom curve through every point
    const [p0, p1, p2, p3] = [ext[i - 1], ext[i], ext[i + 1], ext[i + 2]];
    for (let s = 0; s < 40; s++) {
      const t = s / 40, t2 = t * t, t3 = t2 * t;
      dense.push([0, 1].map(k => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t3)));
    }
  }
  dense.push(Q[n - 1]);
  return (tailPtsCache = evenly(dense, 40));
}
function tailShape(swing, amp, phase, k = 0.85) {
  const T = tailPts(), base = T[0], a = rad(swing), n = T.length, out = [];
  for (let i = 0; i < n; i++) {
    let [x, y] = T[i];
    const u = i / (n - 1), p0 = T[Math.max(0, i - 1)], p1 = T[Math.min(n - 1, i + 1)];
    const tx = p1[0] - p0[0], ty = p1[1] - p0[1], tl = Math.hypot(tx, ty) || 1;
    const off = amp * Math.pow(u, 1.4) * Math.sin(2 * Math.PI * k * u - phase);
    x += (-ty / tl) * off; y += (tx / tl) * off;
    const dx = x - base[0], dy = y - base[1];
    out.push([base[0] + dx * Math.cos(a) - dy * Math.sin(a), base[1] + dx * Math.sin(a) + dy * Math.cos(a)]);
  }
  return out;
}
function drawTail(ctx, swing, amp, phase) {
  if (!P.tail.on) return;
  const p = tailShape(swing, amp, phase);
  ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]);
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
    ctx.bezierCurveTo(b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, c[0], c[1]);
  }
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  if (P.tail.outline) {                                   // a darker edge, like the drawing's outlines
    ctx.lineWidth = P.tail.width + 2 * P.tail.outlineWidth; ctx.strokeStyle = P.tail.outline; ctx.stroke();
  }
  ctx.lineWidth = P.tail.width; ctx.strokeStyle = P.tail.color; ctx.stroke();
}
const tailBase = () => P.tail.on ? P.tail.points[0] : P.points.ground;

// where the neck and tail base move when the body leans or swells (screen pixels)
function anchorOffsets(lean, sx, sy) {
  const [gx, gy] = P.points.ground, a = rad(lean), S = P.scale;
  const moved = p => { const x = (p[0] - gx) * sx, y = (p[1] - gy) * sy; return [gx + x * Math.cos(a) - y * Math.sin(a), gy + x * Math.sin(a) + y * Math.cos(a)]; };
  const n = moved(P.points.neck), t = moved(tailBase());
  return [(n[0] - P.points.neck[0]) * S, (n[1] - P.points.neck[1]) * S, (t[0] - tailBase()[0]) * S, (t[1] - tailBase()[1]) * S];
}

// ---------------------------------------------------------------------------
// The list of pictures the board needs (MusicCat.ino uses these names and this order)
// ---------------------------------------------------------------------------
const leanOf = i => -LEAN_MAX + 2 * LEAN_MAX * i / (LEAN_STEPS - 1);
const tiltOf = i => -TILT_MAX + 2 * TILT_MAX * i / (TILT_STEPS - 1);
function frameList() {
  const F = [], T = P.tail;
  const add = (name, layer, draw, anchors) => F.push({ name, layer, draw, anchors });
  for (let i = 0; i < TAIL_STEPS; i++) { const ph = 2 * Math.PI * i / TAIL_STEPS; add(`tail_${i}`, "tail", c => drawTail(c, T.swing * Math.sin(ph), T.wave, ph + Math.PI / 2)); }
  for (let i = 0; i < STAIL_STEPS; i++) { const ph = 2 * Math.PI * i / STAIL_STEPS; add(`stail_${i}`, "tail", c => drawTail(c, T.sleepAngle + 2 * Math.sin(ph), T.wave * 4 / 11, ph)); }
  for (let i = 0; i < SETTLE_STEPS; i++) {
    const u = (i + 1) / (SETTLE_STEPS + 1), e = 0.5 - 0.5 * Math.cos(Math.PI * u);
    add(`settle_${i}`, "tail", c => drawTail(c, T.sleepAngle * e, T.wave * (1 - 7 / 11 * e), Math.PI / 2 * (1 - e)));
  }
  for (let i = 0; i < LEAN_STEPS; i++) { const l = leanOf(i); add(`body_l${i}`, "body", c => drawBody(c, l, 1, 1), anchorOffsets(l, 1, 1)); }
  for (let i = 1; i < BREATH_STEPS; i++) {
    const b = 0.5 - 0.5 * Math.cos(Math.PI * i / (BREATH_STEPS - 1)), sx = 1 + BREATH_SX * b, sy = 1 + BREATH_SY * b;
    add(`body_b${i}`, "body", c => drawBody(c, 0, sx, sy), anchorOffsets(0, sx, sy));
  }
  add("body_pet", "body", c => drawBody(c, 0, 1.03, 0.97), anchorOffsets(0, 1.03, 0.97));
  add("body_wake", "body", c => drawBody(c, 0, 0.97, 1.05), anchorOffsets(0, 0.97, 1.05));
  for (let i = 0; i < TILT_STEPS; i++) { const t = tiltOf(i); add(`head_v${i}`, "head", c => drawHead(c, "savor", { tilt: t })); }
  for (let i = 0; i < TILT_STEPS; i++) { const t = tiltOf(i); add(`head_vb${i}`, "head", c => drawHead(c, "savor", { tilt: t, pink: true })); }
  add("head_open", "head", c => drawHead(c, "open"));
  add("head_blink", "head", c => drawHead(c, "blink"));
  add("head_lookl", "head", c => drawHead(c, "open", { look: -8 }));
  add("head_lookr", "head", c => drawHead(c, "open", { look: 8 }));
  add("head_sleep", "head", c => drawHead(c, "closed", { tilt: 4, dy: 9 }));
  DROWSY_LIDS.forEach((lid, i) => add(`head_drowsy${i + 1}`, "head", c => drawHead(c, "drowsy", { lid })));
  add("head_doze", "head", c => drawHead(c, "closed"));
  add("head_wide", "head", c => drawHead(c, "wide", { dy: -3 }));
  add("head_pet1", "head", c => drawHead(c, "happy", { tilt: -6, pink: true }));
  add("head_pet2", "head", c => drawHead(c, "happy", { tilt: 6, pink: true }));
  return F;
}
let FRAMES = [], FRAME_BY_NAME = new Map();
function renderFrame(f) {                                 // one layer, upright, on a see-through 320x240
  const c = createCanvas(SCREEN_W, SCREEN_H), ctx = c.getContext("2d");
  const { S, px, py } = placement();
  ctx.setTransform(S, 0, 0, S, S * px, S * py);
  f.draw(ctx);
  return c;
}

// ---------------------------------------------------------------------------
// Packing for the board: crop each picture, share one palette of 255 colors with
// 4 levels of see-through, and squeeze each row into runs.
// ---------------------------------------------------------------------------
const ALPHA_LEVELS = [0, 64, 128, 192, 255];
const COLOR_BUDGET = { 255: 200, 192: 18, 128: 18, 64: 18 };
const alphaLevel = a => ALPHA_LEVELS.reduce((best, l) => Math.abs(l - a) < Math.abs(best - a) ? l : best, 0);

function medianCut(hist, ncol) {
  // hist: Map(15-bit color key -> [count, sumR, sumG, sumB]); returns {colors, keyToIndex}
  const boxes = [[...hist.keys()]];
  const ch = (k, c) => (k >> (10 - 5 * c)) & 31;
  const range = keys => { let best = -1, c = 0; for (let i = 0; i < 3; i++) { let lo = 99, hi = -1; for (const k of keys) { const v = ch(k, i); if (v < lo) lo = v; if (v > hi) hi = v; } if (hi - lo > best) { best = hi - lo; c = i; } } return [best, c]; };
  const weight = keys => keys.reduce((s, k) => s + hist.get(k)[0], 0);
  while (boxes.length < ncol) {
    let pick = -1, score = 0;
    boxes.forEach((b, i) => { if (b.length < 2) return; const s = range(b)[0] * Math.sqrt(weight(b)); if (s > score) { score = s; pick = i; } });
    if (pick < 0) break;
    const b = boxes[pick], c = range(b)[1];
    b.sort((x, y) => ch(x, c) - ch(y, c));
    const half = weight(b) / 2; let acc = 0, cut = 1;
    for (let i = 0; i < b.length - 1; i++) { acc += hist.get(b[i])[0]; if (acc >= half) { cut = i + 1; break; } cut = i + 1; }
    boxes.splice(pick, 1, b.slice(0, cut), b.slice(cut));
  }
  const keyToIndex = new Map(), colors = [];
  boxes.forEach((b, i) => {
    let n = 0, r = 0, g = 0, bl = 0;
    for (const k of b) { const h = hist.get(k); n += h[0]; r += h[1]; g += h[2]; bl += h[3]; keyToIndex.set(k, i); }
    colors.push([Math.round(r / n), Math.round(g / n), Math.round(bl / n)]);
  });
  return { colors, keyToIndex };
}

function packAll(images) {                                // images: [{name, data: RGBA 320x240}]
  const W = SCREEN_W, H = SCREEN_H, boxes = [], levels = [];
  for (const im of images) {
    const lv = new Uint8Array(W * H);
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let i = 0; i < W * H; i++) {
      const l = alphaLevel(im.data[i * 4 + 3]); lv[i] = l;
      if (l) { const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 < 0) { x0 = 0; y0 = 0; x1 = 0; y1 = 0; }          // nothing in it (no tail): one see-through pixel
    boxes.push([x0, y0, x1 + 1, y1 + 1]); levels.push(lv);
  }
  const palRGB = [[0, 0, 0]], palA = [0], maps = {};
  for (const lev of [255, 192, 128, 64]) {
    const hist = new Map();
    images.forEach((im, fi) => {
      const [x0, y0, x1, y1] = boxes[fi], lv = levels[fi];
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const i = y * W + x; if (lv[i] !== lev) continue;
        const r = im.data[i * 4], g = im.data[i * 4 + 1], b = im.data[i * 4 + 2], k = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
        const h = hist.get(k); if (h) { h[0]++; h[1] += r; h[2] += g; h[3] += b; } else hist.set(k, [1, r, g, b]);
      }
    });
    if (!hist.size) continue;
    const { colors, keyToIndex } = medianCut(hist, COLOR_BUDGET[lev]);
    const base = palRGB.length;
    colors.forEach(c => { palRGB.push(c); palA.push(lev); });
    maps[lev] = { base, keyToIndex };
  }
  const data = [], rowStart = [], row0 = [];
  images.forEach((im, fi) => {
    const [x0, y0, x1, y1] = boxes[fi], lv = levels[fi], w = x1 - x0;
    row0.push(rowStart.length);
    for (let y = y0; y < y1; y++) {
      rowStart.push(data.length);
      const row = new Uint8Array(w);
      for (let x = x0; x < x1; x++) {
        const i = y * W + x, l = lv[i];
        if (!l) continue;
        const r = im.data[i * 4], g = im.data[i * 4 + 1], b = im.data[i * 4 + 2], k = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
        row[x - x0] = maps[l].base + maps[l].keyToIndex.get(k);
      }
      for (let x = 0; x < w;) { const v = row[x]; let n = 1; while (x + n < w && row[x + n] === v && n < 255) n++; data.push(n, v); x += n; }
    }
  });
  return { palRGB, palA, boxes, data, rowStart, row0 };
}

const rgb565 = ([r, g, b]) => ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3);
function cArray(name, ctype, vals, per = 24) {
  const lines = [];
  for (let i = 0; i < vals.length; i += per) lines.push("  " + vals.slice(i, i + per).join(", ") + ",");
  return `static const ${ctype} ${name}[] = {\n${lines.join("\n")}\n};\n`;
}
function headerText(pk, folder) {
  const names = FRAMES.map(f => f.name);
  const box = n => pk.boxes[FRAME_BY_NAME.get(n).index];
  const head = box("head_open"), body = box(`body_l${(LEAN_STEPS - 1) / 2}`);
  const { S, px, py } = placement();
  const toScreen = p => [S * (p[0] + px), S * (p[1] + py)];
  const eyesMid = P.eyes.draw ? toScreen([(P.eyes.left[0] + P.eyes.right[0]) / 2, (P.eyes.left[1] + P.eyes.right[1]) / 2]) : [(head[0] + head[2]) / 2, (head[1] + head[3]) / 2];
  const safeName = (P.name || "Character").replace(/[^\x20-\x7E]/g, "").replace(/["\\]/g, "").slice(0, 24) || "Character";
  const anchors = [];
  FRAMES.filter(f => f.layer === "body").forEach(f => anchors.push(...f.anchors.map(v => Math.round(v))));
  let s = `// ${safeName}: animation pictures in layers (tail, body, head).
// Made by character/make_character.js from character/${folder}/. Don't edit this file by hand:
// change character/${folder}/settings.js or the drawings, and run make_character.js again.
#pragma once
#include <stdint.h>

#define CHAR_NAME "${safeName}"
// where things are on the 320 x 240 screen, when the character stands upright
#define CHAR_X ${FEET_AT[0]}              // middle of the feet
#define CHAR_GROUND_Y ${FEET_AT[1]}       // bottom of the feet
#define CHAR_TOP_Y ${Math.min(head[1], body[1])}           // top of the head
#define CHAR_HEAD_X ${Math.round(eyesMid[0])}         // between the eyes
#define CHAR_HEAD_Y ${Math.round(eyesMid[1])}
#define CHAR_HEAD_HALF_W ${Math.round((head[2] - head[0]) / 2)}     // half the head's width
#define CHAR_BODY_HALF_W ${Math.round((body[2] - body[0]) / 2)}     // half the body's width

#define CAT_FRAMES ${names.length}
#define TAIL_STEPS ${TAIL_STEPS}
#define STAIL_STEPS ${STAIL_STEPS}
#define SETTLE_STEPS ${SETTLE_STEPS}
#define DROWSY_STEPS ${DROWSY_LIDS.length}
#define LEAN_STEPS ${LEAN_STEPS}
#define LEAN_MAX ${LEAN_MAX.toFixed(1)}f
#define TILT_STEPS ${TILT_STEPS}
#define TILT_MAX ${TILT_MAX.toFixed(1)}f
#define BREATH_STEPS ${BREATH_STEPS}

enum CatFrame {
${names.map((n, i) => `  F_${n.toUpperCase()} = ${i},`).join("\n")}
};

`;
  const pal = pk.palRGB.map(rgb565); while (pal.length < 256) pal.push(0);
  const pa = pk.palA.slice(); while (pa.length < 256) pa.push(0);
  s += cArray("CAT_PAL565", "uint16_t", pal);
  s += cArray("CAT_PAL_ALPHA", "uint8_t", pa);
  s += cArray("FRAME_X", "int16_t", pk.boxes.map(b => b[0]));
  s += cArray("FRAME_Y", "int16_t", pk.boxes.map(b => b[1]));
  s += cArray("FRAME_W", "int16_t", pk.boxes.map(b => b[2] - b[0]));
  s += cArray("FRAME_H", "int16_t", pk.boxes.map(b => b[3] - b[1]));
  s += cArray("FRAME_ROW0", "uint16_t", pk.row0);
  s += "// where the head (neck) and the tail base move to, for each body frame: neck dx, dy, tail dx, dy\n";
  s += cArray("BODY_ANCHOR", "int8_t", anchors, 20);
  s += cArray("CAT_ROW_START", "uint32_t", pk.rowStart, 16);
  s += cArray("CAT_DATA", "uint8_t", pk.data, 40);
  return s;
}
const byteSize = pk => pk.data.length + pk.rowStart.length * 4 + 768 + pk.boxes.length * 10 + FRAMES.filter(f => f.layer === "body").length * 4;

// the packed pictures turned back into images, exactly as the board will draw them
function decodeAll(pk) {
  const pal = pk.palRGB.map(c => { const v = rgb565(c); return [((v >> 11) & 31) * 255 / 31, ((v >> 5) & 63) * 255 / 63, (v & 31) * 255 / 31].map(Math.round); });
  return pk.boxes.map(([x0, y0, x1, y1], fi) => {
    const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0), c = createCanvas(w, h);
    const ctx = c.getContext("2d"), img = ctx.createImageData(w, h);
    for (let y = 0; y < y1 - y0; y++) {
      let p = pk.rowStart[pk.row0[fi] + y], x = 0;
      while (x < x1 - x0) {
        const n = pk.data[p], idx = pk.data[p + 1]; p += 2;
        if (idx) for (let i = 0; i < n; i++) { const o = (y * w + x + i) * 4; img.data.set(pal[idx], o); img.data[o + 3] = pk.palA[idx]; }
        x += n;
      }
    }
    ctx.putImageData(img, 0, 0);
    return { canvas: c, x: x0, y: y0 };
  });
}

// ---------------------------------------------------------------------------
// preview.png: each mood, stacked the way the board stacks the layers
// ---------------------------------------------------------------------------
function pose(mode, t) {
  const tailAt = speed => `tail_${Math.floor(((t * speed) % 1) * TAIL_STEPS)}`;
  const bodyBreath = period => { const br = 0.5 - 0.5 * Math.cos(2 * Math.PI * t / period), bi = Math.round(br * (BREATH_STEPS - 1)); return bi === 0 ? `body_l${(LEAN_STEPS - 1) / 2}` : `body_b${bi}`; };
  const vb = tilt => clamp(Math.round((tilt + TILT_MAX) / (2 * TILT_MAX / (TILT_STEPS - 1))), 0, TILT_STEPS - 1);
  const p = { tail: tailAt(0.22), body: bodyBreath(3.2), head: "head_open", headDy: 0, lift: 0 };
  switch (mode) {
    case "looking": p.head = "head_lookl"; break;
    case "vibing": {
      const s = Math.sin(2 * Math.PI * t / 2.4), lean = 6.5 * s;
      p.body = `body_l${clamp(Math.round((lean + LEAN_MAX) / (2 * LEAN_MAX / (LEAN_STEPS - 1))), 0, LEAN_STEPS - 1)}`;
      p.head = `head_v${vb(1.75 * lean)}`; p.headDy = Math.round(2.2 * s * s); p.tail = tailAt(0.8);
      break;
    }
    case "talking": p.head = `head_vb${vb(6 * Math.sin(2 * Math.PI * t / 3.4))}`; break;
    case "sleepy": p.head = "head_drowsy3"; p.tail = tailAt(0.1); break;
    case "asleep": p.head = "head_sleep"; p.body = bodyBreath(4.6); p.tail = `stail_${Math.floor(((t * 0.12) % 1) * STAIL_STEPS)}`; break;
    case "petted": p.body = "body_pet"; p.head = "head_pet1"; break;
    case "startled": p.body = "body_wake"; p.head = "head_wide"; p.lift = -9; break;
  }
  return p;
}
function previewSheet(pk, frames) {
  const moods = [["sitting", 1, "Sitting"], ["looking", 1, "Looking around"], ["vibing", 0.6, "Vibing to music"], ["talking", 0.85, "Saying something nice"],
                 ["sleepy", 1, "Getting sleepy"], ["asleep", 1, "Asleep"], ["petted", 0.1, "Being petted"], ["startled", 0, "Startled awake"]];
  const cols = 4, gap = 12, label = 26, W = cols * SCREEN_W + (cols + 1) * gap, H = 2 * (SCREEN_H + label) + 3 * gap;
  const c = createCanvas(W, H), g = c.getContext("2d");
  g.fillStyle = "#FFFFFF"; g.fillRect(0, 0, W, H);
  const bodyBox = pk.boxes[FRAME_BY_NAME.get(`body_l${(LEAN_STEPS - 1) / 2}`).index];
  moods.forEach(([mode, t, name], i) => {
    const ox = gap + (i % cols) * (SCREEN_W + gap), oy = gap + Math.floor(i / cols) * (SCREEN_H + label + gap);
    const [wall, floor] = MOOD_COLORS[mode] || MOOD_COLORS.sitting;
    g.save(); g.translate(ox, oy);
    g.beginPath(); g.rect(0, 0, SCREEN_W, SCREEN_H); g.clip();
    g.fillStyle = wall; g.fillRect(0, 0, SCREEN_W, SCREEN_H);
    g.fillStyle = floor; g.fillRect(0, 220, SCREEN_W, 20);
    const p = pose(mode, t), an = FRAME_BY_NAME.get(p.body).anchors.map(Math.round);
    g.fillStyle = "rgba(0,0,0,0.18)"; g.beginPath();
    g.ellipse(FEET_AT[0], FEET_AT[1] - 1, (bodyBox[2] - bodyBox[0]) / 2 + 7 + p.lift, 5, 0, 0, 2 * Math.PI); g.fill();
    const put = (name, dx, dy) => { const fr = frames[FRAME_BY_NAME.get(name).index]; g.drawImage(fr.canvas, fr.x + dx, fr.y + dy); };
    put(p.tail, an[2], an[3] + p.lift);
    put(p.body, 0, p.lift);
    put(p.head, an[0], an[1] + p.headDy + p.lift);
    g.restore();
    g.fillStyle = "#333333"; g.font = "16px sans-serif"; g.textAlign = "center";
    g.fillText(name, ox + SCREEN_W / 2, oy + SCREEN_H + 19);
  });
  return c;
}

// ---------------------------------------------------------------------------
// guide.png: the drawing with every position from settings.js marked on it
// ---------------------------------------------------------------------------
function guideSheet() {
  const k = Math.min(3, 700 / P.canvas.h), margin = 40, legendH = 140;
  const W = Math.ceil(P.canvas.w * k) + 2 * margin, H = Math.ceil(P.canvas.h * k) + 2 * margin + legendH;
  const c = createCanvas(Math.max(W, 520), H), g = c.getContext("2d");
  g.fillStyle = "#FFFFFF"; g.fillRect(0, 0, c.width, H);
  g.save(); g.translate(margin, margin); g.scale(k, k);
  g.fillStyle = "#F3F1F8"; g.fillRect(0, 0, P.canvas.w, P.canvas.h);
  // grid every 50 drawing pixels
  g.lineWidth = 1 / k; g.strokeStyle = "#D9D4E6";
  for (let x = 0; x <= P.canvas.w; x += 50) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, P.canvas.h); g.stroke(); }
  for (let y = 0; y <= P.canvas.h; y += 50) { g.beginPath(); g.moveTo(0, y); g.lineTo(P.canvas.w, y); g.stroke(); }
  drawTail(g, 0, 0, 0);
  drawBody(g, 0, 1, 1);
  drawHead(g, "open", { pink: true });
  g.restore();
  // grid labels
  g.fillStyle = "#8A84A0"; g.font = "12px sans-serif"; g.textAlign = "center";
  for (let x = 0; x <= P.canvas.w; x += 50) g.fillText(String(x), margin + x * k, margin - 8);
  g.textAlign = "right";
  for (let y = 0; y <= P.canvas.h; y += 50) g.fillText(String(y), margin - 6, margin + y * k + 4);
  const at = p => [margin + p[0] * k, margin + p[1] * k];
  const dot = (p, color, r = 6, ring = false) => {
    const [x, y] = at(p); g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI);
    if (ring) { g.lineWidth = 3; g.strokeStyle = color; g.stroke(); } else { g.fillStyle = color; g.fill(); g.lineWidth = 2; g.strokeStyle = "#FFFFFF"; g.stroke(); }
  };
  const tag = (p, text, color, dx = 10, dy = -10) => { const [x, y] = at(p); g.font = "bold 13px sans-serif"; g.textAlign = "left"; g.lineWidth = 4; g.strokeStyle = "#FFFFFF"; g.strokeText(text, x + dx, y + dy); g.fillStyle = color; g.fillText(text, x + dx, y + dy); };
  if (P.tail.on) {
    P.tail.points.forEach((p, i) => { dot(p, "#2F6FD6", i === 0 ? 8 : 5); tag(p, String(i + 1), "#2F6FD6", 8, -8); });
  }
  if (P.blush.on) for (const p of [P.blush.left, P.blush.right]) dot(p, "#D6457A", 7, true);
  if (P.eyes.draw) {
    for (const p of [P.eyes.left, P.eyes.right]) dot(p, "#7A4FD6", 8, true);
    dot([P.eyes.left[0] + P.eyes.pupilLeft[0], P.eyes.left[1] + P.eyes.pupilLeft[1]], "#111111", 4);
    dot([P.eyes.right[0] + P.eyes.pupilRight[0], P.eyes.right[1] + P.eyes.pupilRight[1]], "#111111", 4);
  }
  dot(P.points.neck, "#E08A1E", 8); tag(P.points.neck, "neck", "#C0700A");
  dot(P.points.ground, "#2F8F5B", 8); tag(P.points.ground, "feet", "#2F8F5B", 10, -12);
  // legend
  const ly = H - legendH + 18;
  const items = [["#2F8F5B", "feet"], ["#E08A1E", "neck"], ["#7A4FD6", "eyes: left, right (pupils in black)"],
                 ["#D6457A", "blush: left, right"], ["#2F6FD6", "tail: points, 1 joins the body"]];
  g.font = "14px sans-serif"; g.textAlign = "left";
  items.forEach(([col, text], i) => {
    const x = margin, y = ly + i * 20;
    g.beginPath(); g.arc(x + 6, y - 5, 6, 0, 2 * Math.PI); g.fillStyle = col; g.fill();
    g.fillStyle = "#333333"; g.fillText(text, x + 20, y);
  });
  g.fillStyle = "#8A84A0"; g.font = "12px sans-serif";
  g.fillText(`Positions are in the drawing's pixels (${P.canvas.w} x ${P.canvas.h}); grid lines every 50.`, margin, H - 8);
  return c;
}

// ---------------------------------------------------------------------------
async function main() {
  const name = process.argv[2];
  if (!name) fail("Which character? For example:  node make_character.js cat");
  const dir = path.resolve(__dirname, name);
  if (!fs.existsSync(dir)) fail(`There's no folder called "${name}" here. Make one by copying the cat folder.`);
  const guessed = await loadCharacter(dir);
  if (guessed.length) {
    console.log("Some positions weren't in settings.js, so I guessed them. Check guide.png, then write them in settings.js:");
    for (const gss of guessed) console.log("   " + gss);
  }
  FRAMES = frameList();
  FRAME_BY_NAME = new Map(FRAMES.map((f, i) => [f.name, Object.assign(f, { index: i })]));
  tailPtsCache = null;
  process.stdout.write(`Drawing ${FRAMES.length} pictures of ${P.name}...`);
  const images = FRAMES.map(f => ({ name: f.name, data: renderFrame(f).getContext("2d").getImageData(0, 0, SCREEN_W, SCREEN_H).data }));
  const pk = packAll(images);
  console.log(" done.");
  fs.writeFileSync(path.join(dir, "guide.png"), guideSheet().toBuffer("image/png"));
  fs.writeFileSync(path.join(dir, "preview.png"), previewSheet(pk, decodeAll(pk)).toBuffer("image/png"));
  console.log(`Wrote ${path.join(name, "preview.png")} (how it will look) and ${path.join(name, "guide.png")} (the positions on your drawing).`);
  const kb = byteSize(pk) / 1024, room = ROOM_FOR_CHARACTER / 1024;
  if (kb > room) fail(`Too big for the board: the drawings take ${kb.toFixed(0)} KB, but only about ${room.toFixed(0)} KB fits.\nMake size smaller in settings.js and run this again. (character.h was not changed.)`);
  const text = headerText(pk, name);
  fs.writeFileSync(path.join(dir, "character.h"), text);
  const fw = path.resolve(__dirname, "..", "firmware", "MusicCat", "character.h");
  fs.writeFileSync(fw, text);
  console.log(`The drawings take ${kb.toFixed(0)} KB of the board's memory (about ${room.toFixed(0)} KB is free for them), ${pk.palRGB.length - 1} colors.`);
  console.log(`Wrote firmware/MusicCat/character.h (and a copy in ${name}/). Now upload MusicCat.ino from the Arduino IDE.`);
}
main().catch(e => fail("Something went wrong: " + (e && e.stack || e)));
