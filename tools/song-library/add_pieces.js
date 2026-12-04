// Adds your own pieces to the cat's song library from MIDI files.
//
//   1. Put MIDI files in the my-pieces folder, named "Composer - Title.mid"
//      (for example "Joe Hisaishi - Summer.mid"). Without " - ", the whole name is the title.
//   2. Run:  node add_pieces.js
//   3. Rebuild the page:  python3 ../../listener/src/build.py
//
// Every run first removes the pieces it added last time, then adds what is in my-pieces now,
// so to remove a piece, delete its file and run this again.
"use strict";
const fs = require("fs"), path = require("path"), zlib = require("zlib");
const S = require("../../listener/src/songid");
const { readMidiNotes } = require("./midi");

const FOLDER = path.join(__dirname, "my-pieces");
const LIB_FILE = path.join(__dirname, "../../listener/src/lib_payload.js");

function loadLibrary(file) {
  const text = fs.readFileSync(file, "utf8");
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  const lib = JSON.parse(json);
  const bytes = zlib.gunzipSync(Buffer.from(lib.data, "base64"));
  const entries = []; let o = 0;
  for (const m of lib.meta) { const n = m[2] * 6; entries.push({ meta: m, packed: bytes.subarray(o, o + n) }); o += n; }
  return entries;
}

function saveLibrary(file, entries) {
  const meta = entries.map((e) => e.meta);
  const all = Buffer.concat(entries.map((e) => Buffer.from(e.packed)));
  const gz = zlib.gzipSync(all, { level: 9 });
  fs.writeFileSync(file, "const SONG_LIB = " + JSON.stringify({ meta, data: gz.toString("base64") }) + ";\n");
}

function nameFromFile(f) {
  const base = path.basename(f).replace(/\.midi?$/i, "").trim();
  const i = base.indexOf(" - ");
  return i < 0 ? ["", base] : [base.slice(0, i).trim(), base.slice(i + 3).trim()];
}

const entries = loadLibrary(LIB_FILE).filter((e) => e.meta[3] !== "mine");   // drop last run's additions
const files = fs.existsSync(FOLDER) ? fs.readdirSync(FOLDER).filter((f) => /\.midi?$/i.test(f)).sort() : [];
if (!files.length) console.log("No MIDI files in my-pieces. (Removing any pieces added before.)");
for (const f of files) {
  const [composer, title] = nameFromFile(f);
  let notes;
  try { notes = readMidiNotes(fs.readFileSync(path.join(FOLDER, f))); }
  catch (err) { console.log(`  skipped ${f}: ${err.message}`); continue; }
  if (notes.length < 20) { console.log(`  skipped ${f}: only ${notes.length} notes`); continue; }
  const packed = S.sidPack(S.sidFeatures(S.chromaFromNotes(notes)));
  // a piece with the same name as one already in the library replaces it
  for (let i = entries.length - 1; i >= 0; i--) if (entries[i].meta[0] === composer && entries[i].meta[1] === title) entries.splice(i, 1);
  entries.push({ meta: [composer, title, packed.length / 6, "mine"], packed });
  const secs = Math.round(notes[notes.length - 1][2]);
  console.log(`  added ${composer ? composer + ": " : ""}${title}  (${notes.length} notes, ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")})`);
}
saveLibrary(LIB_FILE, entries);
console.log(`The library now has ${entries.length} entries. Next: python3 ../../listener/src/build.py`);
