# Make it yours

MusicCat keeps everything you might want to change in a few small files, each written to be changed without reading the rest of the code:

| To change… | Where | How it reaches the board |
| --- | --- | --- |
| [The character](#the-character) | `character/cat/settings.js` and the drawings next to it | Run `make_character.js`, then upload |
| [The look](#the-look-themeh): colors, visualiser, glow, light, words on screen | `firmware/MusicCat/theme.h` | Upload |
| [The behavior](#the-behavior-configh): timing, sleepiness, the light, screen fixes | `firmware/MusicCat/config.h` | Upload |
| [The personality](#the-personality): its name and what it says | `listener/src/personality.js` | Rebuild the page |
| [The pieces it knows](#the-pieces-it-knows) | The listener page, or `tools/song-library` | Teach it, or rebuild the page |

"Upload" means: open `firmware/MusicCat/MusicCat.ino` in the Arduino IDE, click **Disconnect** on the listener page if it's connected, and click **Upload**.

![The default cat, the cat with the Sunset theme, and the ginger cat example](images/make-it-yours.png)

## The character

The character lives in the `character` folder, one folder per character:

```
character/
    cat/
        body.svg, head.svg, head-front.svg    the drawings
        settings.js                           where the eyes, blush and tail go, their colors, the size...
    ginger/                                   a second example: the same cat in ginger
    make_character.js                         turns a character folder into firmware/MusicCat/character.h
```

The board can't read drawings or settings directly, so `make_character.js` draws all 127 pictures the board needs (every lean, tilt, blink and mood), packs them into `firmware/MusicCat/character.h`, and you upload that.

### One-time setup

1. Install **Node.js** (the LTS version) from [nodejs.org](https://nodejs.org).
2. Open a terminal in the `character` folder:
   - Mac: open **Terminal**, type `cd` and a space, drag the `character` folder into the Terminal window, and press Return.
   - Windows: open the `character` folder in File Explorer, click the address bar, type `cmd` and press Enter.
3. Run:

   ```sh
   npm install
   ```

   This downloads the drawing library the tool uses. You only do it once.

### Change the cat

Everything about the cat that isn't the drawing itself is in `character/cat/settings.js`. Open it in any text editor (VS Code, Notepad, TextEdit in plain-text mode). It looks like this:

```js
module.exports = {
  name: "Cat",
  body: "body.svg",
  head: "head.svg",
  front: "head-front.svg",
  size: 0.55,
  feet: [172, 378],
  neck: [168, 172],

  eyes: {
    left: [128.9, 122.3],
    right: [207.9, 122.3],
    halfWidth: 24.9,
    color: "#FFFFFF",
    pupilColor: "#000000",
    // ...
  },
  blush: { color: "#E5739F", opacity: 0.72, /* ... */ },
  tail: { color: "#2D2D2D", thickness: 18, points: [[116, 304], /* ... */], /* ... */ },
};
```

Each line has a comment saying what it does. Change a value, save, and in the terminal (in the `character` folder) run:

```sh
node make_character.js cat
```

It takes about a second, and writes:

- `firmware/MusicCat/character.h`, the file the board needs. Upload `MusicCat.ino` again to see the change.
- `character/cat/preview.png`, the character in every mood, exactly as the board will show it. Check it before uploading.
- `character/cat/guide.png`, the drawing with every position from `settings.js` marked on it, over a grid.

Some things to try:

| To… | Change |
| --- | --- |
| Make it bigger or smaller | `size` (bigger number = bigger) |
| Give it green eyes | In `eyes`: `color: "#B8F5A0"` |
| Make the pupils rounder | In `eyes`: set `pupilHalfWidth` and `pupilHalfHeight` to the same number |
| Change the blush | In `blush`: `color`, and `opacity` (1 = solid) |
| A longer or thinner tail | In `tail`: add or move `points`, or change `thickness` |
| A livelier tail | In `tail`: `swish` (how far it swings) and `curl` |
| Give the tail an outline | In `tail`: `outlineColor` and `outlineWidth` (the ginger cat has one) |
| Remove the tail or the blush | `tail: { on: false }` or `blush: { on: false }` |

If you make a typing mistake in `settings.js` (a missing comma is the usual one), the tool tells you which line to look at.

### Use your own drawing

**1. Draw it in layers.** In any drawing app (Figma, Procreate, Inkscape, Illustrator…), draw your character facing forward, sitting or standing. Export each layer on its own, **all from the same canvas size**, with a see-through background, as SVG or PNG:

| File | What goes in it |
| --- | --- |
| `body` | Everything below the head: body, legs, paws. No tail and no head. |
| `head` | Head, ears, nose, mouth. **Leave the eyes out:** the tool draws them from `settings.js`, so they can blink, close, look around and get sleepy. |
| `front` (optional) | Things that sit on top of the eyes, like whiskers or glasses. |

Leave the tail out too: the tool draws it as a smooth line through the points in `settings.js`, so it can swish and curl. (If you'd rather draw eyes into the head yourself, set `eyes.draw: false`. They won't blink or close then.)

**2. Make a folder for it.** Copy the `cat` folder inside `character` and give the copy a name, like `bunny`. Put your drawings in it, replacing the cat's (or use your own file names and change `body`, `head` and `front` in `settings.js` to match). If there's no front layer, set `front: null`.

**3. Run the tool once** to get a starting point:

```sh
node make_character.js bunny
```

Open `bunny/guide.png`. It shows your drawing with the cat's positions on it, which will be in the wrong places, over a grid numbered in your drawing's pixels.

Tip: if you delete the `feet`, `neck` and `size` lines and the eyes' `left` and `right` lines from `settings.js`, the tool guesses them from your drawing and prints its guesses. Copy them back into `settings.js` and adjust from there.

**4. Put each position in the right place.** Every position is `[x, y]` in the drawing's own pixels: `x` counts from the left edge and `y` counts down from the top. Read them off the grid in `guide.png`, or from your drawing app (select a spot or a small shape and look at its X and Y).

| Setting | Where it goes |
| --- | --- |
| `feet` | The middle of the bottom of the feet. The character stands here, and leans from here when it sways. |
| `neck` | Where the head joins the body. The head tilts and bobs around this point. |
| `eyes.left`, `eyes.right` | The middle of each eye. Then set the eyes' size with `halfWidth` and `halfHeight`. |
| `eyes.pupilShiftLeft`, `eyes.pupilShiftRight` | How far each pupil sits from the middle of its eye. `[0, 0]` looks straight ahead. Pointing them slightly inward looks at you. |
| `blush.left`, `blush.right` | The middle of each cheek. |
| `tail.points` | Points along the tail, starting where it joins the body and ending at the tip. Use as many as you need for the shape. |

Set the colors too: `eyes.eyelidColor` should match the face, since the eyelids close over the eyes when it gets sleepy.

**5. Repeat** steps 3 and 4 until `guide.png` and `preview.png` look right, then upload `MusicCat.ino`.

If the tool says the character is too big for the board, make `size` smaller. The character has to fit in the 320 × 240 screen, standing on the floor with room above its head.

### Switch characters

Run the tool with the other folder's name, then upload:

```sh
node make_character.js ginger
node make_character.js cat
```

Each character folder also keeps a copy of its last `character.h`. To switch without Node.js, copy that file into `firmware/MusicCat/`, replacing the one there.

## The look: theme.h

`firmware/MusicCat/theme.h` holds every color and the visualiser's style. Colors are written like web colors without the `#`: `0xFF8800` is orange. Some are hues, positions on the color wheel in degrees (0 red, 60 yellow, 120 green, 180 cyan, 240 blue, 270 violet, 330 pink).

| Part | What you can change |
| --- | --- |
| The room | Wall and floor colors for each mood: sitting (`CHILL`), music playing (`VIBING`), getting sleepy (`DROWSY`) and asleep (`ASLEEP`). They fade smoothly into each other. |
| Floating things | Music notes and hearts. |
| The speech bubble | Its color and the color of its words. |
| The visualiser bars | Their colors (a hue at the bottom that turns toward another at the top and drifts slowly), solid bars or little blocks, the falling caps, and the reflection on the floor. |
| The glow | Whether it follows the bars' colors or stays one color, how strong it is, and its size. |
| The light on the back | The two colors it blinks between. |
| Words on screen | "Waiting for music...", "Sleeping" and the rest. The board's built-in font only has English letters. (Piece names and speech bubbles come from the laptop as pictures, so those can be in any language.) |

`firmware/example-themes/theme-sunset.h` is a complete example: a peach room, orange-to-gold solid bars, a warm glow and an orange and amber light (the middle picture above). To use it, copy it into `firmware/MusicCat` and rename it to `theme.h`, replacing the one there. Keep a copy of the original if you might want it back.

## The behavior: config.h

`firmware/MusicCat/config.h` holds the settings that change how it behaves.

| Setting | What it changes | Starts as |
| --- | --- | --- |
| `BOARD_TYPE` | Which screen your board has: `0` works it out. Use `1` (one USB port) or `2` (two USB ports) if the screen stays white or black | `0` |
| `SCREEN_ROTATION` | `1` = USB on the right, `3` = turned the other way | `1` |
| `FLIP_COLORS`, `SWAP_RED_BLUE` | Fixes for screens with inverted or swapped colors | `false` |
| `BRIGHTNESS` | Screen brightness, 0 to 255 | `200` |
| `SWAY_SECONDS` | How long one sway takes, left and back again. Bigger = lazier | `2.4f` |
| `VISUALIZER` | `1` = spectrum bars, `2` = the simple loudness wave, `0` = none | `1` |
| `GLOW` | The glow behind the character while music plays | `true` |
| `MESSAGE_SECONDS` | How long the speech bubble stays up | `7` |
| `SLEEPY_AFTER_SECONDS` | Seconds of quiet before it starts getting sleepy | `30` |
| `DOZE_SECONDS` | Seconds from sleepy to fully asleep | `25` |
| `DIM_SECONDS`, `SLEEP_BRIGHTNESS` | Once asleep, how long the screen takes to darken, and how dim it gets | `15`, `30` |
| `MUSIC_LED` | Whether the light on the back blinks with the music | `true` |
| `LED_ACCENT` | How much stronger than the notes around it a note must be to blink the light. Bigger = fewer blinks | `1.45f` |
| `LED_BRIGHTNESS` | How bright the light gets, 0 to 255 | `220` |

## The personality

What the character says comes from the laptop page, so changing it doesn't need an upload. The words are in one block, `PERSONALITY`, which looks like this:

```js
const PERSONALITY = {
  name: "",                               // what the page calls it ("" = the name from the character's settings.js)
  noticedComposer: [                      // when it recognises the piece ({c} = the composer)
    "Ooo, is that {c}? I love this piece!",
    "Wait... is this {c}? My favourite!",
    // ...
  ],
  praiseComposer: [                       // when you stop playing
    "That was so good, I love {c}!",
    // ...
  ],
  // ... lines for pieces without a composer, unknown pieces, teaching, and
  // special lines for Happy Birthday, Jingle Bells, scales and the other everyday tunes
};
```

Change any words in quotes, and add or remove lines (keep the commas between them). `{c}` becomes the composer and `{t}` the piece's title. Lines are dealt like cards, so it doesn't repeat itself.

There are two ways to change it:

- **Quick:** open `listener/music-listener.html` in a text editor (VS Code works well, since the file has a few very long lines further down). The block is at the top, from line 14. Save, then reload the page in Chrome.
- **For your own copy of the project:** edit `listener/src/personality.js`, then run `python3 listener/src/build.py` to make a new `music-listener.html`. (It checks the file for mistakes like a missing comma first.)

The character's name normally comes from the board (`name` in the character's `settings.js` ends up in `character.h`), so the ginger cat's page says "Connect Ginger" without any change here. Set `name` only to call it something else on the page.

## The pieces it knows

There are three ways, depending on who should get the pieces:

1. **Just you, on your laptop:** teach it on the listener page (play the piece once, or choose a MIDI file). It's saved in that browser. See [BUILD.md](BUILD.md#teach-it-a-piece).
2. **Everyone who uses your copy of the page:** build pieces into the page from MIDI files. This needs [Node.js](https://nodejs.org) and Python 3.
   1. Put MIDI files in `tools/song-library/my-pieces`, named `Composer - Title.mid`, like `Joe Hisaishi - Summer.mid`. (Without ` - `, the whole name is the title.)
   2. In a terminal, in `tools/song-library`, run `node add_pieces.js`.
   3. Run `python3 ../../listener/src/build.py` to make the new page.

   To remove a piece, delete its file and run both again. A MIDI file of the full piece works best, and pieces are recognised in the key they're written in.
3. **A different library altogether:** `tools/song-library/README.md` explains how the built-in library was made from public score collections, and how to rebuild it.

The everyday tunes (Happy Birthday and friends) are in `tools/song-library/everyday_tunes.py` as simple note lists, if you'd like to add one. Give it its own lines in the personality's `special` section, using the same title.

## Going further

[HOW-IT-WORKS.md](HOW-IT-WORKS.md) describes the messages between the page and the board, how the character is drawn, and where each behavior lives in the code. `MusicCat.ino` has comments on every part.
