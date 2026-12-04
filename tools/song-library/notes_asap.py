# Notes (pitch, start, end in seconds) from the ASAP score MIDIs, and from one human performance of each.
import pretty_midi, json, os, glob, csv, warnings
warnings.filterwarnings("ignore")
HERE = os.path.dirname(os.path.abspath(__file__))
A = os.path.join(HERE, "datasets", "asap") + "/"
meta = list(csv.DictReader(open(A + "metadata.csv")))
pieces = []
for d in sorted({os.path.dirname(p) for p in glob.glob(A + "**/midi_score.mid", recursive=True)}):
    rel = d[len(A):]
    if rel.endswith("_no_repeat") or "_no_" in rel or rel.endswith("_repeat"): continue     # keep one version
    def notes(f):
        pm = pretty_midi.PrettyMIDI(f)
        return sorted([(n.pitch, round(n.start, 3), round(n.end, 3)) for inst in pm.instruments if not inst.is_drum for n in inst.notes], key=lambda x: x[1])
    perf = [f for f in glob.glob(d + "/*.mid") if not f.endswith("midi_score.mid")]
    parts = rel.split("/")
    pieces.append({"id": rel, "composer": parts[0], "title": " ".join(parts[1:]).replace("_", " "),
                   "score": notes(d + "/midi_score.mid"), "perf": notes(perf[0]) if perf else None})
os.makedirs(os.path.join(HERE, "notes"), exist_ok=True)
json.dump(pieces, open(os.path.join(HERE, "notes", "asap_notes.json"), "w"))
print(len(pieces), sum(len(p["score"]) for p in pieces), "notes")
