// --- the piece recogniser's mailbox (runs in its own background worker) ---
let LIB = [], TAUGHT = [], RAW = [], ready = false;

function b64bytes(s) { const bin = atob(s), out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
async function gunzipBytes(bytes) {
  const ds = new DecompressionStream("gzip");
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer());
}

const WIN = 48;                 // frames in one search window (~12 s)

function library() { return TAUGHT.concat(LIB); }
const nameOf = p => p.composer + "|" + p.title;

// Is the best match really this piece, or just something that sounds a bit like it?
// Two checks:
//  - it must beat the next-best *different* piece by a clear margin, and
//  - it must fit far better than "chance": the same notes moved into the 11 other keys find
//    nothing nearly as good. Simple tunes (Happy Birthday, scales, chord patterns) fit some
//    stretch of some piece about equally well in any key, so they fail this.
// A very clear fit names the piece at once; a fairly clear one has to happen twice in a row.
let last = null;                // the previous search's best piece, and how clear it was
function search() {
  const lib = library();
  if (!lib.length) return null;
  let F = sidFeatures(Float32Array.from(RAW));
  const n = F.length / 12;
  if (n < 11) return null;                                   // under ~3 s: too short to tell
  if (n > WIN) F = F.subarray((n - WIN) * 12);
  const r = sidRank(F, lib);
  const best = r[0], top = lib[best.k];
  const second = r.find(z => nameOf(lib[z.k]) !== nameOf(top));
  const gap = second ? second.cost - best.cost : 1;
  let clear = 0;                                             // 0 no, 1 fairly, 2 very
  if (gap >= 0.015) {
    const veryClear = n < 16 ? 0.5 : 0.6;                    // stricter on the first ~4 s
    const chance = sidChance(F, lib, top.name, best.cost / 0.75, best.cost / veryClear);
    const ratio = best.cost / Math.max(chance, 1e-6);
    if (ratio <= veryClear && gap >= 0.03) clear = 2;
    else if (ratio <= 0.75) clear = 1;
  }
  const again = last && last.name === nameOf(top) && last.clear >= 1;
  const sure = clear === 2 || (clear === 1 && again);
  last = { name: nameOf(top), clear };
  return { composer: top.composer, title: top.title, taught: !!top.taught, cost: +best.cost.toFixed(3), gap: +gap.toFixed(3), clear, sure };
}

onmessage = async e => {
  const d = e.data;
  if (d.init) {
    try {
      const bytes = await gunzipBytes(b64bytes(d.init.data));
      let o = 0;
      LIB = d.init.meta.map(([composer, title, n]) => { const feat = sidUnpack(bytes.subarray(o, o + n * 6)); o += n * 6; return { composer, title, name: composer + "|" + title, feat }; });
      ready = true;
      postMessage({ ready: LIB.length });
    } catch (err) { postMessage({ error: String(err) }); }
  } else if (d.taught) {
    TAUGHT = d.taught.map(t => ({ composer: t.composer || "", title: t.title, name: (t.composer || "") + "|" + t.title, taught: true, feat: sidUnpack(b64bytes(t.packed)) }));
  } else if (d.reset) {
    RAW = []; last = null;
  } else if (d.raw) {
    for (const v of d.raw) RAW.push(v);
    if (RAW.length > 12 * 7.8 * 600) RAW.splice(0, RAW.length - 12 * 7.8 * 600);   // keep the last 10 minutes
  } else if (d.search) {
    const t0 = performance.now();
    const r = ready ? search() : null;
    postMessage({ result: r, final: d.search.final, id: d.search.id, ms: Math.round(performance.now() - t0) });
  }
};
