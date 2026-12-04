// A small MIDI file reader: returns the notes as [pitch, start seconds, end seconds], sorted by start.
// Handles format 0 and 1 files, tempo changes and running status. Drum notes (channel 10) are skipped.
"use strict";

function readMidiNotes(buf) {
  let p = 0;
  const u8 = () => buf[p++];
  const u16 = () => (buf[p++] << 8) | buf[p++];
  const u32 = () => ((buf[p++] << 24) >>> 0) + (buf[p++] << 16) + (buf[p++] << 8) + buf[p++];
  const vlq = () => { let v = 0, b; do { b = buf[p++]; v = (v << 7) | (b & 0x7f); } while (b & 0x80); return v; };
  const tag = () => String.fromCharCode(buf[p], buf[p + 1], buf[p + 2], buf[p + 3]);

  if (tag() !== "MThd") throw new Error("not a MIDI file");
  p += 4;
  const hlen = u32(), hstart = p;
  u16();                                   // format (0 or 1; both are read the same way)
  const ntracks = u16(), division = u16();
  p = hstart + hlen;

  const tempos = [];                       // [tick, microseconds per quarter note]
  const raw = [];                          // [onTick, offTick, pitch]
  for (let t = 0; t < ntracks && p < buf.length; t++) {
    while (p < buf.length && tag() !== "MTrk") { p += 4; const l = u32(); p += l; }   // skip unknown chunks
    if (p >= buf.length) break;
    p += 4;
    const len = u32(), end = p + len;
    let tick = 0, status = 0;
    const open = new Map();                // "channel:pitch" -> list of start ticks
    while (p < end) {
      tick += vlq();
      let b = buf[p];
      if (b & 0x80) { status = b; p++; } else if (status === 0) break;
      if (status === 0xff) {               // meta event
        const type = u8(), l = vlq();
        if (type === 0x51 && l === 3) tempos.push([tick, (buf[p] << 16) | (buf[p + 1] << 8) | buf[p + 2]]);
        p += l; status = 0;
        continue;
      }
      if (status === 0xf0 || status === 0xf7) { const l = vlq(); p += l; status = 0; continue; }   // sysex
      const kind = status & 0xf0, ch = status & 0x0f;
      const d1 = u8(), d2 = (kind === 0xc0 || kind === 0xd0) ? 0 : u8();
      if (ch === 9) continue;              // drums
      if (kind === 0x90 && d2 > 0) {
        const k = ch + ":" + d1;
        if (!open.has(k)) open.set(k, []);
        open.get(k).push(tick);
      } else if (kind === 0x80 || (kind === 0x90 && d2 === 0)) {
        const list = open.get(ch + ":" + d1);
        if (list && list.length) raw.push([list.shift(), tick, d1]);
      }
    }
    p = end;
  }

  // ticks -> seconds, following every tempo change
  tempos.sort((a, b) => a[0] - b[0]);
  let toSec;
  if (division & 0x8000) {                 // SMPTE timing: fixed ticks per second
    const fps = 256 - (division >> 8), tpf = division & 0xff;
    toSec = (tick) => tick / (fps * tpf);
  } else {
    const map = [[0, 0, 500000]];          // [tick, seconds at that tick, tempo]
    for (const [tk, us] of tempos) {
      const last = map[map.length - 1];
      const sec = last[1] + (tk - last[0]) * last[2] / 1e6 / division;
      if (tk === last[0]) { last[2] = us; } else map.push([tk, sec, us]);
    }
    toSec = (tick) => {
      let i = map.length - 1;
      while (i > 0 && map[i][0] > tick) i--;
      return map[i][1] + (tick - map[i][0]) * map[i][2] / 1e6 / division;
    };
  }
  const r3 = (x) => Math.round(x * 1000) / 1000;
  return raw.map(([on, off, pitch]) => [pitch, r3(toSec(on)), r3(toSec(off))])
            .filter((n) => n[2] > n[1])
            .sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}

module.exports = { readMidiNotes };
