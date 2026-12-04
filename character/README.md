# Characters

Each folder here is a character: its drawings and a `settings.js` that says where the eyes, blush and tail go, their colors and the size.

- `cat/`: the default cat
- `ginger/`: a ginger cat, as a second example

To change a character, edit its `settings.js` (each line has a comment saying what it does), then in this folder run:

```sh
npm install                    # once, the first time
node make_character.js cat     # or the name of another folder
```

That writes `firmware/MusicCat/character.h` for the board, and two pictures in the character's folder to check before you upload:

- `preview.png`: the character in every mood, exactly as the board will show it
- `guide.png`: the drawing with every position from `settings.js` marked on it

[docs/CUSTOMIZE.md](../docs/CUSTOMIZE.md#the-character) explains everything, including how to use your own drawing.

![The cat in every mood](cat/preview.png)
