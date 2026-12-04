# Song library tools

These scripts make `listener/src/lib_payload.js`, the library of pieces the listener page recognises. After changing it, run `python3 ../../listener/src/build.py` to make a new `music-listener.html`.

You need [Node.js](https://nodejs.org) for the `.js` scripts and Python 3 for the `.py` ones.

## Add your own pieces (easy)

1. Put MIDI files in `my-pieces/`, named `Composer - Title.mid` (for example `Joe Hisaishi - Summer.mid`). Without ` - `, the whole name is the title.
2. Run `node add_pieces.js` in this folder.
3. Run `python3 ../../listener/src/build.py`.

Each run first removes the pieces it added last time, then adds what's in `my-pieces/` now. To remove a piece, delete its file and run both steps again. A piece with the same composer and title as one already in the library replaces it.

Tips: a MIDI file of the whole piece works best, and the piano part alone is better than a full arrangement with drums and bass. Pieces are recognised in the key the MIDI file is in.

## Rebuild the whole library (advanced)

The built-in library comes from public collections of piano scores (see [CREDITS.md](../../CREDITS.md)):

| Collection | Used for |
| --- | --- |
| [ASAP](https://github.com/fosfrancesco/asap-dataset) | Bach, Chopin, Haydn, Liszt, Schubert, Schumann, Rachmaninoff, Ravel, Debussy and others |
| [Beethoven piano sonatas](https://github.com/craigsapp/beethoven-piano-sonatas) (Craig Sapp) | Every Beethoven sonata movement |
| [Mozart piano sonatas](https://github.com/craigsapp/mozart-piano-sonatas) (Craig Sapp) | Every Mozart sonata movement |
| [Joplin](https://github.com/craigsapp/joplin) (Craig Sapp) | Scott Joplin's rags |
| [Chopin first editions](https://github.com/pl-wnifc/humdrum-chopin-first-editions) (The Fryderyk Chopin Institute) | Chopin pieces not in ASAP |
| `everyday_tunes.py` | Happy Birthday, Twinkle Twinkle, Ode to Joy, Mary Had a Little Lamb, Jingle Bells, scales and arpeggios |

Steps:

```sh
./get_datasets.sh                                   # downloads the collections into datasets/ (about 1 GB)
pip install pretty_midi music21
python3 notes_asap.py                               # -> notes/asap_notes.json
python3 notes_kern.py                               # -> notes/kern_notes.json (takes a few minutes)
python3 everyday_tunes.py                           # -> tunes_lib.json
node build_lib.js                                   # -> ../../listener/src/lib_payload.js
node add_pieces.js                                  # if you have pieces in my-pieces/
python3 ../../listener/src/build.py
```

To leave a collection out, delete its folder from `datasets/` before running the `notes_` scripts, or skip it in `build_lib.js`.

| File | What it does |
| --- | --- |
| `add_pieces.js` | Adds MIDI files from `my-pieces/` to the existing library |
| `midi.js` | A small MIDI file reader used by `add_pieces.js` |
| `get_datasets.sh` | Downloads the score collections |
| `notes_asap.py`, `notes_kern.py` | Read the scores into note lists (pitch, start and end in seconds) |
| `everyday_tunes.py` | The everyday tunes as note lists. Add a tune here to have it known in every key |
| `build_lib.js` | Turns all the note lists into the packed library |
