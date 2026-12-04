# Credits

MusicCat includes, or was built from, the work of others, listed here with their licenses. Thank you to all of them.

## Inside the listener page

**YAMNet**, Google's sound classifier, recognises music, talking and other sounds. Its weights are packed into `listener/src/yam_payload.js` and run by `listener/src/yamnet.js`.
License: [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0). Model: [tensorflow/models, research/audioset/yamnet](https://github.com/tensorflow/models/tree/master/research/audioset/yamnet).

**AudioSet ontology.** YAMNet's class names (`listener/src/labels.json`) come from Google's AudioSet ontology.
License: [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Source: [audioset/ontology](https://github.com/audioset/ontology).

**The piece library** (`listener/src/lib_payload.js`) holds chroma features (how much of each of the 12 notes sounds over time) computed from these score collections. No scores are included, but the library is derived from them, so their licenses apply to it:

| Collection | Author | License |
| --- | --- | --- |
| [ASAP: A dataset of aligned scores and performances for piano transcription](https://github.com/fosfrancesco/asap-dataset) | Francesco Foscarin, Andrew McLeod, Philippe Rigaux, Florent Jacquemard, Masahiko Sakai | [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) |
| [A digital edition of Mozart piano sonatas](https://github.com/craigsapp/mozart-piano-sonatas) | Copyright (C) 2004-2018 Craig Stuart Sapp | [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) |
| [A Digital Edition of Scott Joplin's Music](https://github.com/craigsapp/joplin) | Copyright (C) 2004-2021 Craig Stuart Sapp | [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) |
| [Beethoven piano sonatas](https://github.com/craigsapp/beethoven-piano-sonatas) | Craig Stuart Sapp | No license is stated in the repository |
| First Editions of Fryderyk Chopin's Music | see below | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

The Chopin first editions ask for this acknowledgment:

```
First Editions of Fryderyk Chopin's Music
Copyright 2017-2021 The Fryderyk Chopin Institute (https://nifc.pl)
Website: https://chopinscores.org
Digital scores: https://github.com/pl-wnifc/humdrum-chopin-first-editions
License: https://creativecommons.org/licenses/by/4.0
```

**Because parts of the library are licensed for non-commercial use only (CC BY-NC-SA 4.0), the library, and the listener page that contains it, may be shared and changed but not used commercially**, and changed versions of the library should be shared under the same license. If you want to use MusicCat commercially, rebuild the library without those collections (see `tools/song-library/README.md`) or with your own pieces.

The everyday tunes (Happy Birthday, Twinkle Twinkle Little Star, Ode to Joy, Mary Had a Little Lamb, Jingle Bells) are traditional or public domain melodies, written out for MusicCat in `tools/song-library/everyday_tunes.py`.

## On the board

**[LovyanGFX](https://github.com/lovyan03/LovyanGFX)** by lovyan03 draws on the screen. It isn't included here. The Arduino IDE installs it. License: FreeBSD (BSD 2-Clause), with some parts under MIT and other licenses. See its repository.

**[Arduino core for the ESP32](https://github.com/espressif/arduino-esp32)** by Espressif Systems. Installed by the Arduino IDE.

The board's screen and touch settings follow the community notes on the [ESP32 Cheap Yellow Display](https://github.com/witnessmenow/ESP32-Cheap-Yellow-Display).

## The characters

The cat (`character/cat/`, and the default `firmware/MusicCat/character.h`) was drawn by kitscreates, inspired by Jiji from Studio Ghibli's *Kiki's Delivery Service*. The ginger cat (`character/ginger/`) is the same drawing recolored, as an example of a second character.

## Tools

[music21](https://github.com/cuthbertLab/music21) (BSD 3-Clause) and [pretty_midi](https://github.com/craffel/pretty-midi) (MIT) read the scores. They aren't included. You install them with pip if you rebuild the library.

[@napi-rs/canvas](https://github.com/Brooooooklyn/canvas) (MIT) draws the character's pictures in `character/make_character.js`. It isn't included. Running `npm install` in the `character` folder installs it.
