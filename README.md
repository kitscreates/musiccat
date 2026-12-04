<img src="docs/images/logo.svg" alt="MusicCat logo: a black cat's face" width="140">

# MusicCat

Made by kitscreates.

A little character on a cheap touchscreen board that listens to music with you. It sways when music plays (further the louder it gets), names the piece if it knows it, and when you stop it blushes and says something nice while hearts float up. When it's quiet for a while it gets sleepy, dozes off, and the screen dims.

It was made for a piano player, so it knows over 500 classical piano pieces, but it reacts to any music: a song on YouTube, a speaker in the room, or you playing an instrument.

![The cat swaying to a Chopin nocturne, with the piece's name at the top and the visualiser behind it](docs/images/cat-listening.png)

## What it does

- **Moves to music.** It sways, bobs its head and curls its tail, with a music visualiser (bars from low notes to high) and a soft glow behind it. The light on the back of the board blinks on strong notes.
- **Ignores everything else.** Talking, clapping, typing and fans don't count, because the laptop checks that the sound really is music first, using Google's YAMNet sound recogniser.
- **Recognises pieces.** It compares what it hears with a library of classical piano pieces (Bach, Beethoven, Chopin, Mozart, Joplin and more) and everyday tunes like Happy Birthday. It only names a piece when it's sure. You can teach it any other piece by playing it once.
- **Has a personality.** It comments when it recognises a piece and praises you when you stop. Names in any language (晴天, Für Elise) show up on the board.
- **Gets sleepy.** After 30 seconds of quiet it starts nodding off, then falls asleep under the stars. Music or a tap wakes it up.
- **Likes being petted.** Tap the screen.

![The cat blushing with hearts, saying "That was so good, I love Chopin!"](docs/images/cat-praise.png)

## How it works

```
  your laptop (Chrome or Edge)                         the board (ESP32-2432S028)
  ┌─────────────────────────────────┐    USB cable    ┌──────────────────────────┐
  │ music-listener.html             │ ──────────────▶ │ MusicCat firmware        │
  │  · hears the mic or a tab       │  loudness,      │  · animates the character│
  │  · is it music? (YAMNet)        │  20 note bands, │  · visualiser, glow, LED │
  │  · which piece? (note matching) │  piece names,   │  · moods, sleep, petting │
  │  · what to say (personality)    │  speech bubbles │                          │
  └─────────────────────────────────┘                 └──────────────────────────┘
```

The board doesn't listen to anything itself, so there's nothing to solder or wire: the USB cable powers it and carries the music data. Everything runs on your laptop, with no internet or sign-up needed.

## Build one

You need:

- An **ESP32-2432S028** board, often sold as the "Cheap Yellow Display" or CYD (usually under US$20 online). Versions with one USB port and with two both work.
- A **USB data cable** for it (a charge-only cable won't work).
- A **laptop** with Google Chrome or Microsoft Edge (Windows, Mac or Linux).

**[docs/BUILD.md](docs/BUILD.md)** walks through every step for beginners. It takes about 45 minutes the first time, mostly waiting for downloads.

If you've used Arduino before, the short version is:

1. In the Arduino IDE 2, install **esp32 by Espressif Systems** (Boards Manager) and **LovyanGFX by lovyan03** (Library Manager).
2. Open `firmware/MusicCat/MusicCat.ino`, choose **ESP32 Dev Module** and your port, and upload.
3. Open `listener/music-listener.html` in Chrome or Edge, click **Connect**, then **Use the microphone** or **Listen to a browser tab**.

## Make it yours

Everything you might want to change has its own place, written so you don't have to read the rest of the code.

![The same project three ways: the default cat, the cat with the Sunset theme, and the ginger cat example](docs/images/make-it-yours.png)

| To change… | Use | Then |
| --- | --- | --- |
| The **character**: your own drawing, its eyes, blush and tail | `character/cat/settings.js` and the drawings next to it | Run `node make_character.js cat` in the `character` folder, then upload |
| **Colors**, the visualiser's look, the glow, the light's colors, words on screen | `firmware/MusicCat/theme.h` | Upload |
| **Timing and behavior**: sleepiness, sway speed, the light, screen fixes | `firmware/MusicCat/config.h` | Upload |
| Its **name** and **what it says** | `listener/src/personality.js` (also at the top of `music-listener.html`) | Run `python3 listener/src/build.py`, or edit the page directly |
| The **pieces it knows** | Teach it on the page, or add MIDI files with `tools/song-library` | Nothing else |

**[docs/CUSTOMIZE.md](docs/CUSTOMIZE.md)** explains each one, with examples. There's a second character, a ginger cat, in `character/ginger/`, and a warm color theme in `firmware/example-themes/` to try.

## What's in here

```
firmware/MusicCat/        the board program (open MusicCat.ino in the Arduino IDE)
    config.h              settings: board fixes, timing, sleepiness, the light
    theme.h               the look: colors, visualiser, glow, words on screen
    character.h           the character's drawings (made by character/make_character.js)
    display_setup.h       screen and touch wiring for the different board versions
    MusicCat.ino          everything else: the animation, moods and drawing
firmware/example-themes/  other theme.h files to try
listener/
    music-listener.html   the laptop page (ready to use)
    src/                  the parts it's built from, and build.py
character/
    cat/                  the cat: its drawings and settings.js (eyes, blush, tail, size...)
    ginger/               a ginger cat, as a second example
    make_character.js     turns a character folder into firmware/MusicCat/character.h
tools/song-library/       add pieces from MIDI files, or rebuild the whole library
tools/yamnet/             how the sound recogniser was packed into the page (rarely needed)
docs/                     the build guide, the customizing guide and how it works
```

**[docs/HOW-IT-WORKS.md](docs/HOW-IT-WORKS.md)** describes how the parts talk to each other, for anyone who wants to change more.

## Credits

MusicCat recognises sounds with Google's YAMNet, and pieces with a library built from public collections of piano scores. Some of those collections are licensed for **non-commercial use only** (CC BY-NC-SA 4.0), so the listener page, which contains the library, can be built, shared and changed, but not sold. [CREDITS.md](CREDITS.md) lists every source.
