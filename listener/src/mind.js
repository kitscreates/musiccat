// MusicCat "mind" (runs in the page): puts together what the ear and the sound recogniser say,
// and decides whether music is playing right now.
"use strict";

class CatMind {
  constructor() {
    this.patches = [];
    this.music = false; this.why = "";
    this.quiet = true; this.resumedAt = -1e9; this.offAt = -1e9; this.onAt = -1e9; this.offWhy = "";
    this.useYam = false; this.t = 0; this.log = [];
    this.drums = 0;
  }

  note(t, what) { this.log.push([+t.toFixed(2), what]); if (this.log.length > 200) this.log.shift(); }

  setMusic(on, t, why) {
    if (on === this.music) return;
    this.music = on; this.why = why;
    if (on) this.onAt = t; else { this.offAt = t; this.offWhy = why; }
    this.note(t, (on ? "music on (" : "music off (") + why + ")");
  }

  // patches heard since the sound last came back after a silence
  fresh() { return this.patches.filter(p => p.t - 0.975 >= this.resumedAt - 0.4); }

  onEar(r) {
    this.t = r.t;
    if (!r.quiet && this.quiet) this.resumedAt = r.t;
    this.quiet = r.quiet;
    // silence stops the cat quickly (a short gap between notes doesn't)
    if (this.music && r.quiet && r.quietFor >= 0.45) this.setMusic(false, r.t, "quiet");
    if (!this.useYam) {                                      // no recogniser (yet): trust the ear
      if (r.own !== this.music && !(r.own && r.quiet)) this.setMusic(r.own, r.t, "ear");
    } else if (!this.music && r.own && !r.quiet) {
      // the ear hears a steady groove: go, unless the recogniser thinks it isn't music
      const P = this.fresh(), p = P[P.length - 1], q = P[P.length - 2];
      if (p && q && p.music + q.music >= 0.8 && p.speech < 0.5 && r.t - this.offAt > 3) this.setMusic(true, r.t, "groove");
    }
  }

  onYam(p) {
    this.useYam = true;
    this.patches.push(p); if (this.patches.length > 12) this.patches.shift();
    if (this.music) this.drums += (p.drums - this.drums) * 0.1;
    const P = this.fresh();
    const a = P[P.length - 1], b = P[P.length - 2];
    if (!this.music) {
      if (this.quiet || !a) return;
      // a short pause in music that had been playing a while
      const resume = this.offWhy === "quiet" && p.t - this.offAt < 5 && this.offAt - this.onAt > 4;
      if ((b && Math.min(a.music, b.music) >= 0.55 && a.music + b.music >= 1.4 && a.speech < 0.6) || (resume && a.music >= 0.75 && a.speech < 0.5))
        this.setMusic(true, p.t, resume ? "resumed" : "recogniser");
    } else {
      const x = this.patches[this.patches.length - 1], y = this.patches[this.patches.length - 2];
      if (x && y && x.music < 0.25 && y.music < 0.25) this.setMusic(false, p.t, "not music");
      else if (x && y && x.music < 0.35 && x.speech > 0.6 && y.music < 0.5) this.setMusic(false, p.t, "talking");
    }
  }
}

if (typeof module !== "undefined") module.exports = { CatMind };
