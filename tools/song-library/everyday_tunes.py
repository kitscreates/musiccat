# Everyday tunes the cat should know (so it doesn't mistake them for classical pieces), plus scales and
# arpeggios. Writes tunes_lib.json; build_lib.js adds each one in all 12 keys, with and without chords.
#
# To add a tune: add a line to TUNES (melody as semitones above the key note + length in beats, chords as
# beat + chord name), then add it to LIB with the composer and title the cat should say.
import json, os
R = None   # rest
# name: (beats per bar, [(semitones from the key note, beats), ...], [(beat, chord), ...])
TUNES = {
 "happy_birthday": (3, [(-5,.75),(-5,.25),(-3,1),(-5,1),(0,1),(-1,2),(-5,.75),(-5,.25),(-3,1),(-5,1),(2,1),(0,2),
                        (-5,.75),(-5,.25),(7,1),(4,1),(0,1),(-1,1),(-3,1),(5,.75),(5,.25),(4,1),(0,1),(2,1),(0,2)],
                    [(0,"I"),(3,"V"),(6,"V"),(9,"I"),(12,"I"),(15,"IV"),(18,"I"),(19.5,"V"),(21,"I")]),
 "twinkle": (4, [(0,1),(0,1),(7,1),(7,1),(9,1),(9,1),(7,2),(5,1),(5,1),(4,1),(4,1),(2,1),(2,1),(0,2),
                 (7,1),(7,1),(5,1),(5,1),(4,1),(4,1),(2,2),(7,1),(7,1),(5,1),(5,1),(4,1),(4,1),(2,2)],
             [(0,"I"),(4,"IV"),(6,"I"),(8,"IV"),(10,"I"),(12,"V"),(14,"I"),(16,"I"),(18,"IV"),(20,"V"),(22,"I"),(24,"IV"),(26,"V")]),
 "ode_to_joy": (4, [(4,1),(4,1),(5,1),(7,1),(7,1),(5,1),(4,1),(2,1),(0,1),(0,1),(2,1),(4,1),(4,1.5),(2,.5),(2,2),
                    (4,1),(4,1),(5,1),(7,1),(7,1),(5,1),(4,1),(2,1),(0,1),(0,1),(2,1),(4,1),(2,1.5),(0,.5),(0,2)],
                [(0,"I"),(4,"V"),(8,"I"),(12,"V"),(16,"I"),(20,"V"),(24,"I"),(28,"I")]),
 "mary_lamb": (4, [(4,1),(2,1),(0,1),(2,1),(4,1),(4,1),(4,2),(2,1),(2,1),(2,2),(4,1),(7,1),(7,2),
                   (4,1),(2,1),(0,1),(2,1),(4,1),(4,1),(4,1),(4,1),(2,1),(2,1),(4,1),(2,1),(0,4)],
               [(0,"I"),(8,"V"),(10,"I"),(16,"I"),(20,"V"),(24,"I")]),
 "jingle_bells": (4, [(4,1),(4,1),(4,2),(4,1),(4,1),(4,2),(4,1),(7,1),(0,1.5),(2,.5),(4,4),
                      (5,1),(5,1),(5,1.5),(5,.5),(5,1),(4,1),(4,1),(4,.5),(4,.5),(4,1),(2,1),(2,1),(4,1),(2,2),(7,2)],
                  [(0,"I"),(8,"I"),(12,"IV"),(16,"I"),(20,"V"),(24,"V")]),
}
CH = {"I": [0, 4, 7], "IV": [5, 9, 12], "V": [7, 11, 14], "vi": [9, 12, 16]}
LIB = {"happy_birthday": ("", "Happy Birthday"), "twinkle": ("", "Twinkle Twinkle Little Star"),
       "ode_to_joy": ("Beethoven", "Ode to Joy"), "mary_lamb": ("", "Mary Had a Little Lamb"),
       "jingle_bells": ("", "Jingle Bells")}
out = []
for key, (composer, title) in LIB.items():
    meter, mel, chords = TUNES[key]
    spb = 0.6; t = 0; m = []
    for st, beats in mel:
        m.append([72 + st, round(t, 3), round(t + beats * spb * 0.95, 3)]); t += beats * spb
    c = []
    for i, (beat, ch) in enumerate(chords):
        nb = chords[i + 1][0] if i + 1 < len(chords) else beat + 2
        for st in CH[ch]: c.append([48 + st, round(beat * spb, 3), round(min(nb * spb, beat * spb + 2.5), 3)])
    out.append({"composer": composer, "title": title, "versions": [m, sorted(m + c, key=lambda n: n[1])]})
# practice material: scales and arpeggios, two octaves up and down (the cat cheers you on)
def run(steps, dur=0.25):
    t = 0; m = []
    for st in steps: m.append([60 + st, round(t, 3), round(t + dur * 0.95, 3)]); t += dur
    return m
major, hminor = [0, 2, 4, 5, 7, 9, 11], [0, 2, 3, 5, 7, 8, 11]
def two_oct(sc): up = [o * 12 + d for o in range(2) for d in sc] + [24]; return up + up[-2::-1]
def arp(tri): up = [o * 12 + d for o in range(2) for d in tri] + [24]; return up + up[-2::-1]
out.append({"composer": "", "title": "Scales", "versions": [run(two_oct(major)), run(two_oct(hminor))]})
out.append({"composer": "", "title": "Arpeggios", "versions": [run(arp([0, 4, 7]), 0.3), run(arp([0, 3, 7]), 0.3)]})
json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "tunes_lib.json"), "w"))
print("wrote tunes_lib.json:", [o["title"] for o in out])
