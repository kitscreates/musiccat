# Builds ../music-listener.html from the parts in this folder. Run it after changing anything here:
#   python3 build.py
# (personality.js is the easy one to change: the cat's name and what it says.)
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
def read(name): return open(os.path.join(HERE, name), encoding="utf-8").read()

page = read("page_template.html")
songid = read("songid.js")
parts = {
    "/*PERSONALITY*/": read("personality.js"),
    "/*EAR_CODE*/": read("ear.js"),
    "/*BRAIN_CODE*/": "\n".join([read("judge.js"), songid, read("yamnet.js"), read("brain.js"), read("worker_glue.js")]),
    "/*MATCHER_CODE*/": songid + "\n" + read("matcher_glue.js"),
    "/*YAM_PAYLOAD*/": read("yam_payload.js").rstrip() + "\nYAM_INIT.labels = " + json.dumps(json.loads(read("labels.json"))) + ";\n",
    "/*SONG_LIB*/": read("lib_payload.js"),
    "/*SONGID_CODE*/": songid,
    "/*MIND_CODE*/": read("mind.js"),
    "/*PAGE_CODE*/": read("page_code.js"),
}
for key, code in parts.items():
    if "</script" in code.lower():
        sys.exit(f"{key} contains '</script', which would break the page")
    if page.count(key) != 1:
        sys.exit(f"page_template.html should contain {key} exactly once")
    page = page.replace(key, code)

# quick syntax check of the personality, so a missing comma gives a clear message here instead of a blank page
try:
    import subprocess
    r = subprocess.run(["node", "-e", read("personality.js") + "\nif (typeof PERSONALITY !== 'object') throw new Error('PERSONALITY is missing');"],
                       capture_output=True, text=True)
    if r.returncode:
        sys.exit("personality.js has a mistake (often a missing comma or quote just before this line):\n"
                 + "\n".join(r.stderr.strip().replace("[eval]:", "line ").splitlines()[:6]))
except FileNotFoundError:
    pass  # Node isn't installed; skip the check

out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "music-listener.html")
open(out, "w", encoding="utf-8").write(page)
print("wrote", os.path.normpath(out), len(page.encode()) // 1024, "KB")
