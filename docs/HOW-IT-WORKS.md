# How it works

MusicCat is two programs joined by a USB cable. The laptop page does all the listening and decides what's going on. The board only animates. This page is for anyone who wants to change more than [CUSTOMIZE.md](CUSTOMIZE.md) covers.

## The listener page

`listener/music-listener.html` is one self-contained file, so it works offline and opens from anywhere. `listener/src/build.py` puts it together from these parts:

| File | Runs in | What it does |
| --- | --- | --- |
| `page_template.html` | the page | The layout, the buttons, and the USB connection (Web Serial, Chrome and Edge only) |
| `page_code.js` | the page | Starts listening, sends the level messages, decides when a piece has ended, picks what to say, and draws words as pictures for the board |
| `personality.js` | the page | The character's lines and name |
| `ear.js` | the audio thread | Every ~11 ms: a small spectrum, how loud it is, how much each pitch band jumped (note starts), how tonal it sounds. Every 0.25 s: the tempo and beats |
| `mind.js` | the page | Combines the ear and the sound recogniser into one answer: is music playing right now? |
| `brain.js`, `yamnet.js`, `judge.js`, `worker_glue.js` | a background worker | Resamples to 16 kHz and runs Google's YAMNet every 0.48 s (music, speech, clapping and 518 other kinds of sound), plus a note tracker |
| `songid.js`, `matcher_glue.js` | another background worker | Recognises the piece (below) |
| `yam_payload.js`, `labels.json` | | YAMNet's weights and class names, packed |
| `lib_payload.js` | | The piece library, packed |

### Recognising a piece

`songid.js` turns sound into **chroma**: how much of each of the 12 notes (C, C♯, D … B) is sounding, about four times a second, smoothed so that the exact rhythm and octave matter less than the harmony and melody. Every piece in the library was turned into the same kind of chroma from its score.

While you play, the last 12 seconds or so are compared with every piece using **subsequence dynamic time warping**, which finds the best-matching stretch anywhere in each piece while allowing you to play faster or slower than written. The best match isn't trusted on its own: the same playing is also shifted into the 11 other keys and matched again, which shows how well a wrong answer can fit by chance. A piece is named only when its match is much better than chance and clearly better than the runner-up. That's why a simple tune it doesn't know isn't mistaken for Chopin. Everyday tunes and scales are in the library in all 12 keys so they're recognised as themselves.

Taught pieces are recorded the same way (from the microphone or a MIDI file) and saved in the browser's storage.

## The messages

The page sends lines of text at 115200 baud. Each ends with a newline.

| Message | Meaning |
| --- | --- |
| `L,<wave>,<music>,<sway>,<bars>` | About 47 times a second. `wave` (0 to 100) is the loudness, `music` is 1 when music is playing, `sway` (0 to 100) is how strongly to move, and `bars` is 20 characters from `0` (quiet) to `o` (loud), one per spectrum band, low notes first |
| `SB,<w>,<h>,<base64>` | A picture of the next speech bubble's words: `w`×`h` pixels, 2 bits each (4 shades) |
| `S,<text>` | Say something. Uses the picture just sent, or `text` (English letters only) if there wasn't one. An empty `S,` clears the bubble |
| `NB,<w>,<h>,<base64>` | A picture of the piece's name |
| `N,<text>` | The piece now playing (empty = don't know) |
| `?` | "Who are you?" The board answers `MEOW <name>`, and also prints `MEOW <name> ready` when it starts. The page uses this to check it's talking to a MusicCat and to learn the character's name |

The words travel as pictures because the board's font only has English letters, while the laptop can draw any language.

## The board program

`firmware/MusicCat/MusicCat.ino` is split in two. Everything between `BRAIN START` and `BRAIN END` is the character and its scene. Below that is the part that talks to the hardware.

Every frame, `loop()`:

1. **Reads the laptop** (`readLaptop` → `handleLine`), passing each message to `onLevelPacket`, `onPicture`, `onMessage` or `onNowPlaying`. `onLevelPacket` also spots the strong notes that blink the light.
2. **Updates the brain** (`updateBrain`): the mood (idle, vibing, drowsy, asleep), smoothed sway and loudness, timers for blinking, looking around, nodding off and dimming, and the floating notes, hearts, stars and z's.
3. **Picks a pose** (`pickPose`): which tail, body and head pictures to show, and where.
4. **Draws the scene** (`drawScene`) into a 16-color background picture: the room, the wave, the floating things, the words, the speech bubble.
5. **Composes and sends** the screen in strips of 24 rows (`composeRows`): the background, the spectrum bars and glow, and the character's layers on top, blended in full color.

Touching the screen calls `petCat`.

`config.h` and `theme.h` are only `#define`s, read by this file. `display_setup.h` describes the screen and touch wiring for the two board versions and is used by LovyanGFX.

## The character

The character is drawn in three layers so it can move smoothly without storing every combination: a **tail** (swishing, curling and asleep), a **body** (leaning from the feet and breathing), and a **head** (tilting and bobbing at the neck, with every eye state: open, looking, blinking, savoring the music, happy, drowsy, closed, startled). The board picks one of each per frame and stacks them.

`character.h` holds 127 of these pictures, made by `character/make_character.js`:

- `CHAR_NAME` and the `CHAR_*` positions (feet, top of the head, between the eyes, widths), which the scene uses to place the shadow, hearts, notes and glow.
- A shared palette of up to 255 colors, each with one of four see-through levels for smooth edges.
- Each picture's position and size, run-length packed row by row, plus how far each body picture moves the neck (so the head follows the lean).

`make_character.js` draws every picture from the layers and `settings.js` with the same leans, tilts and eye shapes for any character (using Skia, the 2D graphics engine Chrome uses), picks the palette, packs it, and writes the file. It draws `preview.png` from the packed pictures, so the preview matches what the board shows.

## Tools

- `tools/song-library/` makes `lib_payload.js`: `add_pieces.js` adds MIDI files to the existing library. The other scripts rebuild the library from the public score collections. See its README.
- `tools/yamnet/` turned Google's YAMNet TensorFlow Lite model into `yam_payload.js`. You shouldn't need it.
- `character/make_character.js` makes `character.h` from a character folder (see [CUSTOMIZE.md](CUSTOMIZE.md#the-character)).
- `listener/src/build.py` rebuilds the listener page from its parts.
