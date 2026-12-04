// Rebuilds the whole song library from the score datasets (see README.md), and writes
// ../../listener/src/lib_payload.js. Run notes_asap.py, notes_kern.py and everyday_tunes.py first.
// (To just add a few pieces of your own, use add_pieces.js instead; it doesn't need the datasets.)
const fs = require("fs"), zlib = require("zlib"), path = require("path");
const S = require("../../listener/src/songid");
const here = (f) => path.join(__dirname, f);
const ORD = { 1: "1st", 2: "2nd", 3: "3rd", 4: "4th", 5: "5th" };
function asapTitle(id) {
  const p = id.split("/"), c = p[0], rest = p.slice(1);
  let m;
  if (c === "Bach") {
    if (rest[0] === "Fugue" || rest[0] === "Prelude") return `${rest[0]} BWV ${rest[1].replace("bwv_", "")} (Well-Tempered Clavier)`;
    return rest.join(" ").replace(/_/g, " ");
  }
  if ((m = rest.join("/").match(/^Piano_Sonatas\/(\d+)-(\d+)/))) return `Piano Sonata No. ${+m[1]}, ${ORD[+m[2]] || m[2]} movement`;
  if ((m = rest.join("/").match(/^Keyboard_Sonatas\/(\d+)-(\d+)/))) return `Keyboard Sonata No. ${+m[1]}, ${ORD[+m[2]] || m[2]} movement`;
  if (c === "Chopin") {
    const r = rest.join("/");
    if ((m = r.match(/^Ballades\/(\d)/))) return `Ballade No. ${m[1]}`;
    if ((m = r.match(/^Etudes_op_(\d+)\/(\d+)/))) return `Etude Op. ${m[1]} No. ${m[2]}`;
    if ((m = r.match(/^Scherzos\/(\d+)/))) return `Scherzo Op. ${m[1]}`;
    if ((m = r.match(/^Polonaises\/(\d+)/))) return `Polonaise Op. ${m[1]}`;
    if ((m = r.match(/^Sonata_(\d)\/(\d)/))) return `Piano Sonata No. ${m[1]}, ${ORD[+m[2]]} movement`;
  }
  return rest.join(", ").replace(/_/g, " ").replace(/\bop\b/g, "Op.").replace(/ op\. ?/i, " Op. ");
}
const CHOPIN_IN_ASAP = new Set([23, 38, 47, 52, 60, 57, 10, 25, 53, 20, 31, 39, 35, 58]);
const NAMES = { Rachmaninoff: "Rachmaninoff", Schumann: "Schumann", Schubert: "Schubert" };
const pieces = [];
for (const p of JSON.parse(fs.readFileSync(here("notes/asap_notes.json")))) {
  const c = p.id.split("/")[0];
  if (c === "Beethoven" || c === "Mozart") continue;            // the Humdrum editions have every movement
  pieces.push({ composer: NAMES[c] || c, title: asapTitle(p.id), notes: p.score, src: "asap:" + p.id });
}
const seen = new Set(pieces.map(p => p.composer + "|" + p.title));
for (const p of JSON.parse(fs.readFileSync(here("notes/kern_notes.json")))) {
  if (p.composer === "Chopin") { const op = +p.id.split("-")[1]; if (CHOPIN_IN_ASAP.has(op)) continue; }
  const key = p.composer + "|" + p.title;
  if (seen.has(key)) continue;
  seen.add(key);
  pieces.push({ composer: p.composer, title: p.title, notes: p.score, src: "kern:" + p.id });
}
// everyday tunes (Happy Birthday and friends), in every key, with and without chords
for (const t of JSON.parse(fs.readFileSync(here("tunes_lib.json"))))
  for (const v of t.versions)
    for (let k = -6; k < 6; k++)
      pieces.push({ composer: t.composer, title: t.title, notes: v.map(([p, on, off]) => [p + k, on, off]), src: "tune" });
const meta = [], blobs = [];
let total = 0;
for (const p of pieces) {
  const f = S.sidFeatures(S.chromaFromNotes(p.notes));
  const b = S.sidPack(f);
  meta.push([p.composer, p.title, b.length / 6]); blobs.push(b); total += b.length;
}
const all = new Uint8Array(total); let o = 0; for (const b of blobs) { all.set(b, o); o += b.length; }
const gz = zlib.gzipSync(Buffer.from(all), { level: 9 });
fs.writeFileSync(here("../../listener/src/lib_payload.js"), "const SONG_LIB = " + JSON.stringify({ meta, data: gz.toString("base64") }) + ";\n");
console.log(pieces.length, "entries,", total / 6, "frames,", gz.length, "bytes gzipped");
const byC = {}; for (const p of pieces) byC[p.composer || "(everyday tunes)"] = (byC[p.composer || "(everyday tunes)"] || 0) + 1; console.log(byC);
console.log("Wrote listener/src/lib_payload.js. If you have pieces in my-pieces, run add_pieces.js again, then python3 ../../listener/src/build.py");
