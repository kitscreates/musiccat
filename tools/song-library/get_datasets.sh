#!/bin/sh
# Downloads the score collections the song library is built from (about 1 GB) into ./datasets.
# Only needed to rebuild the whole library; adding your own pieces (add_pieces.js) doesn't need them.
set -e
cd "$(dirname "$0")"
mkdir -p datasets && cd datasets
get() { [ -d "$2" ] && echo "already have $2" || git clone --depth 1 "$1" "$2"; }
get https://github.com/fosfrancesco/asap-dataset.git asap
get https://github.com/craigsapp/beethoven-piano-sonatas.git beethoven-piano-sonatas
get https://github.com/craigsapp/mozart-piano-sonatas.git mozart-piano-sonatas
get https://github.com/craigsapp/joplin.git joplin
get https://github.com/pl-wnifc/humdrum-chopin-first-editions.git chopinfe
echo "Done. Next: python3 notes_asap.py && python3 notes_kern.py && python3 everyday_tunes.py && node build_lib.js"
