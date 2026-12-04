# Listener

`music-listener.html` is the laptop half of MusicCat. Open it in Google Chrome or Microsoft Edge, connect the board, and choose the microphone or a browser tab. It works offline. Everything runs in the browser.

`src/` holds the parts it's built from. After changing any of them, run:

```sh
python3 src/build.py
```

The part you're most likely to change is `src/personality.js`: the character's name and everything it says. See [docs/CUSTOMIZE.md](../docs/CUSTOMIZE.md#the-personality), and [docs/HOW-IT-WORKS.md](../docs/HOW-IT-WORKS.md) for the rest.
