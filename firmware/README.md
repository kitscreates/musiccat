# Firmware

`MusicCat/` is the program for the ESP32-2432S028 board. Open `MusicCat/MusicCat.ino` in the Arduino IDE 2 (with the **esp32** boards and the **LovyanGFX** library installed), choose **ESP32 Dev Module**, and upload. [docs/BUILD.md](../docs/BUILD.md) has every step.

| File | What's in it |
| --- | --- |
| `config.h` | Settings: board fixes, timing, sleepiness, the light on the back |
| `theme.h` | The look: colors, the visualiser, the glow, words on screen |
| `character.h` | The character's drawings, made by [`character/make_character.js`](../character). Don't edit it by hand |
| `display_setup.h` | Screen and touch wiring for the different board versions |
| `MusicCat.ino` | The animation, the moods and the drawing |

`example-themes/` has other `theme.h` files. To use one, copy it into `MusicCat/` and rename it `theme.h`.

See [docs/CUSTOMIZE.md](../docs/CUSTOMIZE.md) for what each setting does.
