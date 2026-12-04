// --- the worker's mailbox ---
let yamNet = null, yamLabels = null, brainNow = null;
function b64bytes(s) { const bin = atob(s), out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
async function gunzip(bytes) {
  const ds = new DecompressionStream("gzip");
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer());
}
onmessage = async e => {
  const d = e.data;
  if (d.init) {
    try {
      const w8 = new Int8Array((await gunzip(b64bytes(d.init.weightsGz))).buffer);
      const f32 = s => new Float32Array(b64bytes(s).buffer);
      yamNet = new YamNet(w8, d.init.layers, f32(d.init.win), f32(d.init.mel), f32(d.init.melb));
      yamLabels = d.init.labels;
      if (brainNow) { brainNow.yam = yamNet; brainNow.labels = yamLabels; }
      postMessage({ ready: true });
    } catch (err) { postMessage({ error: String(err) }); }
  } else if (d.start) {
    brainNow = new Brain(d.start.sr, yamNet, yamLabels);
  } else if (d.audio && brainNow) {
    brainNow.push(d.audio, d.t, m => postMessage(m));
  }
};
