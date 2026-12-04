# Notes (pitch, start s, end s) + names from Humdrum scores: Beethoven & Mozart sonatas, Joplin rags,
# Chopin first editions (one edition per work). Parsed with music21 (no code from the files runs).
import glob, os, re, json, sys, warnings
from multiprocessing import Pool
warnings.filterwarnings("ignore")
HERE = os.path.dirname(os.path.abspath(__file__))
S = os.path.join(HERE, "datasets") + "/"
ORD = {1: "1st", 2: "2nd", 3: "3rd", 4: "4th", 5: "5th"}

def jobs():
    J = []
    for f in sorted(glob.glob(S + "beethoven-piano-sonatas/kern/*.krn")):
        m = re.search(r"sonata(\d+)-(\d+)", os.path.basename(f))
        if m: J.append((f, "Beethoven", f"Piano Sonata No. {int(m.group(1))}, {ORD.get(int(m.group(2)), m.group(2))} movement", f"beethoven-{int(m.group(1))}-{int(m.group(2))}"))
    for f in sorted(glob.glob(S + "mozart-piano-sonatas/kern/*.krn")):
        m = re.search(r"sonata(\d+)-(\d+)", os.path.basename(f))
        if m: J.append((f, "Mozart", f"Piano Sonata No. {int(m.group(1))}, {ORD.get(int(m.group(2)), m.group(2))} movement", f"mozart-{int(m.group(1))}-{int(m.group(2))}"))
    for f in sorted(glob.glob(S + "joplin/kern/*.krn")):
        J.append((f, "Joplin", None, "joplin-" + os.path.basename(f)[:-4]))
    seen = set()
    for f in sorted(glob.glob(S + "chopinfe/kern/*.krn")):
        b = os.path.basename(f)
        m = re.match(r"(\d{3})(?:_(\d+))?(?:sep)?-[^-]+-[^-]+(?:-(\d{3}))?", b)
        if m:
            op = int(m.group(1)); num = int(m.group(3)) if m.group(3) else (int(m.group(2)) if m.group(2) and "et" not in b else 0)
            key = ("op", op, num)
        else:
            key = ("x", b.split("-")[0], 0)
        if key in seen or "et" in b.split("-")[0]: continue
        seen.add(key)
        J.append((f, "Chopin", None, f"chopin-{key[1]}-{key[2]}"))
    return J

def header(f, tag):
    for line in open(f, encoding="utf-8", errors="ignore"):
        if line.startswith(f"!!!{tag}:"): return line.split(":", 1)[1].strip()
    return ""

def run(job):
    f, composer, title, key = job
    from music21 import converter, note, chord
    try:
        s = converter.parse(f, format="humdrum")
        notes = []
        for e in s.flatten().secondsMap:
            el = e["element"]
            if isinstance(el, (note.Note, chord.Chord)):
                t0 = e["offsetSeconds"]; d = e["durationSeconds"]
                if d <= 0: continue
                for p in (el.pitches if isinstance(el, chord.Chord) else [el.pitch]):
                    notes.append((int(p.midi), round(t0, 3), round(t0 + d, 3)))
        notes.sort(key=lambda x: x[1])
        if title is None:
            if composer == "Joplin":
                title = header(f, "OTL") or key
            else:
                genre = header(f, "AGN").title() or "Piece"
                ops = header(f, "OPS")
                op = re.search(r"(\d+)", key.split("-")[1]) if key.startswith("chopin-") and key.split("-")[1].isdigit() else None
                num = int(key.split("-")[2]) if key.startswith("chopin-") else 0
                title = genre + (f" Op. {int(key.split('-')[1])}" if key.split("-")[1].isdigit() else "") + (f" No. {num}" if num else "")
        return {"id": key, "composer": composer, "title": title, "score": notes}
    except Exception as ex:
        return {"id": key, "error": str(ex)[:120]}

if __name__ == "__main__":
    J = jobs(); print(len(J), "files", file=sys.stderr)
    with Pool(4) as p: R = p.map(run, J, chunksize=4)
    ok = [r for r in R if "score" in r and len(r["score"]) > 30]
    bad = [r for r in R if "error" in r]
    os.makedirs(os.path.join(HERE, "notes"), exist_ok=True)
    json.dump(ok, open(os.path.join(HERE, "notes", "kern_notes.json"), "w"))
    print(len(ok), "pieces ok,", len(bad), "failed:", [b["id"] for b in bad][:10])
