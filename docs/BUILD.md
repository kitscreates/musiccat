# Build a MusicCat, step by step

This guide assumes you've never used an Arduino board before. It takes about 45 minutes the first time, mostly waiting for downloads. After that, starting the cat takes a minute.

## What you need

| Item | Details |
| --- | --- |
| The board | An **ESP32-2432S028**, often sold as the "Cheap Yellow Display" (CYD). Look at its edge: some have **one** USB port (micro-USB), newer ones have **two** (USB-C and micro-USB). Both work. |
| A USB **data** cable | Plugs into the board on one end and your laptop on the other. Many cheap cables only charge and can't carry data. A cable that came with a phone is usually fine. On a two-port board, either port works. |
| A laptop | Windows, Mac or Linux, with **Google Chrome** or **Microsoft Edge**. Safari and Firefox can't talk to USB devices this way. |

You don't need to solder or wire anything.

## Get the files

1. On this project's GitHub page, click the green **Code** button, then **Download ZIP**.
2. Unzip it.
   - Windows: open File Explorer, go to **Downloads**, right-click the zip, choose **Extract All**, then **Extract**. (Double-clicking only shows the files inside the zip, and the Arduino IDE can't use them from there.)
   - Mac: double-click the zip in **Downloads**. A folder appears next to it.
3. Inside, find the `firmware/MusicCat` folder. It holds `MusicCat.ino` (the program) and four `.h` files that go with it. Keep them together: the Arduino IDE needs the folder and the `.ino` file to have the same name, `MusicCat`.

## Step 1: Install the Arduino IDE and ESP32 support

The Arduino IDE is the free app that sends the program to the board. It needs an add-on that teaches it about ESP32 chips.

1. Go to [arduino.cc/en/software](https://www.arduino.cc/en/software) and download **Arduino IDE 2**.
   - Windows: run the `.exe` installer and accept the defaults.
   - Mac: open the `.dmg` file and drag Arduino IDE into Applications.
2. Open the Arduino IDE, then open its settings: **File > Preferences** on Windows, **Arduino IDE > Settings** on a Mac.
3. In **Additional boards manager URLs**, paste this address and click **OK**:
   `https://espressif.github.io/arduino-esp32/package_esp32_index.json`
4. Open the Boards Manager (**Tools > Board > Boards Manager**, or the second icon in the left sidebar).
5. Search for `esp32`, find **esp32 by Espressif Systems** and click **Install**. (Not "Arduino ESP32 Boards", which is for a different board.) It's a big download: 5 to 15 minutes.

## Step 2: Install the display library

A library is ready-made code other people wrote. MusicCat uses **LovyanGFX** to draw on the screen.

1. Open the Library Manager (**Sketch > Include Library > Manage Libraries**, or the books icon in the left sidebar).
2. Search for `LovyanGFX`, find **LovyanGFX by lovyan03**, and click **Install**. If it offers extra libraries, choose **Install all**.

MusicCat was tested with LovyanGFX 1.3.0 and esp32 3.3.12.

## Step 3: Plug in the board and find its port

The "port" is the name your laptop gives the board when it's plugged in.

1. Plug the board in. The screen may show a demo the seller loaded. That's fine.
2. In the Arduino IDE, open **Tools > Port**.
   - Windows: something like **COM3** or **COM5**.
   - Mac: something like **/dev/cu.usbserial-110** or **/dev/cu.wchusbserial110**. Ignore anything with "Bluetooth" in it.
   - Not sure which is the board? Unplug it and look again: the one that disappeared is your board. Plug it back in.

**If no port shows up**, try these in order:

1. **Another cable.** A charge-only cable is the most common cause: the board lights up, but the laptop can't see it.
2. **Another USB port** on the laptop, plugged in directly rather than through a hub.
3. **The USB driver.** The board talks over USB through a chip called CH340.
   - Windows: open **Device Manager** and expand **Ports (COM & LPT)**. If there's no "USB-SERIAL CH340", download **CH341SER.EXE** from the chip maker, [wch-ic.com](https://www.wch-ic.com), run it, click **Install**, then unplug and replug the board.
   - Mac: recent macOS versions include a driver. If nothing appears, install WCH's [CH34x driver for Mac](https://www.wch-ic.com/downloads/CH34XSER_MAC_ZIP.html), restart, and look again.

## Step 4: Upload the program to the board

1. In the Arduino IDE, choose **File > Open** and open `MusicCat.ino` from the `firmware/MusicCat` folder. It opens with a tab for each file.
2. Choose the board: **Tools > Board > esp32 > ESP32 Dev Module**.
3. Choose the port from Step 3: **Tools > Port**.
4. Click **Upload** (the round arrow at the top left).
5. Wait. The first time, the IDE takes 1 to 3 minutes to build the program. Then the bottom panel says **Connecting…** and shows percentages as it writes to the board.
6. If it stays on **Connecting…** for more than a few seconds, press and hold the **BOOT** button on the board (one of the two tiny buttons near the USB port) until the percentages start, then let go.
7. When it says **Done uploading**, your cat appears, with "Waiting for the laptop..." in the corner.

Try it now: **tap the screen** to pet the cat. Leave it alone for 30 seconds and it gets sleepy.

If the screen stays white or black, or the colors look wrong, see [Troubleshooting](#troubleshooting).

## Step 5: Start the music listener on your laptop

Only one program can use the board's USB connection at a time, so close the Arduino IDE's **Serial Monitor** first (or the whole IDE).

1. Open `listener/music-listener.html` in **Chrome** or **Edge**. On a Mac, right-click it and choose **Open With > Google Chrome**. Double-clicking may open Safari.
2. Click **Connect the cat**, pick the entry that says **USB Serial** or **CH340**, and click **Connect**. The status turns green: "Connected. The cat says hi!"
   - Not in the list? Click **My board isn't in the list** to see every port.
3. Optional check: click **Show the cat**. With no music at all, the cat sways to pretend music for 15 seconds, then says something nice.
4. Choose what it listens to:
   - **Listen to a browser tab** when the music plays on this laptop (YouTube, Spotify on the web). In the sharing window, choose the **Chrome Tab** option, click the tab that's playing, make sure **Also share tab audio** is on, and click **Share**. The cat then hears only the music, never the room.
   - **Use the microphone** for a speaker, a phone, or you playing an instrument. Click **Allow** when Chrome asks.
5. Play some music. About 1.5 seconds later **Music?** turns to **Yes** and the cat starts swaying. If it knows the piece, it usually names it within 5 to 10 seconds. About a second after you stop, it blushes and tells you what it thought.

Keep the page open while the cat listens. You can switch to other tabs or windows.

### Teach it a piece

The cat already knows over 500 classical piano pieces and some everyday tunes. To teach it anything else:

1. Start the microphone.
2. Type the piece's name (any language works).
3. Press **Start teaching**, play the piece once (at least 20 seconds, but the whole piece is best), then press **Done, save it**.

You can also teach it from a MIDI file of the piece. Taught pieces are saved in this browser on this laptop. To build pieces into the page itself, so everyone who uses your copy gets them, see [CUSTOMIZE.md](CUSTOMIZE.md#the-pieces-it-knows).

### What the cat does

| What's happening | What the cat does |
| --- | --- |
| Music starts | Starts moving about 1.5 seconds later, quiet classical included |
| Music stops | Stops swaying within about a second. If you played for at least 12 seconds, it blushes and says something nice while hearts float up |
| Talking, clapping, typing, a fan | Ignores them |
| Quiet, not for long | Breathes, blinks, looks around and curls its tail |
| Quiet for 30 seconds | Gets sleepy: drooping eyelids, slow blinks, nodding off, and the sky turns to dusk |
| Quiet for about 55 seconds | Falls asleep under the stars and the screen dims. Music or a tap wakes it straight up |
| Music starts while it's asleep | Wakes up startled, with wide eyes and a "!" |
| You tap the screen | Blushes with happy eyes while hearts float up |

## Unplugging

You can just unplug the board. There's nothing to eject. The only time not to is while the Arduino IDE is uploading.

## Troubleshooting

Many fixes mean changing a setting in `config.h` (a tab in the Arduino IDE). Change the value, click **Disconnect** on the listener page, then click **Upload** again.

| Problem | Fix |
| --- | --- |
| Upload fails with "Unable to verify flash chip connection" or "No more data to read from the serial port" | The connection is too fast for the board's USB chip (common on Macs). Set **Tools > Upload Speed** to **115200** and upload again. |
| Upload stops at **Connecting…** or says "Failed to connect to ESP32" | Upload again and hold **BOOT** while it says Connecting. Still failing? Set **Tools > Upload Speed** to **115200** and try another cable. |
| Upload says the port is busy or access is denied | The listener page is still connected. Click **Disconnect** on the page (or close its tab) and upload again. |
| Error: `LovyanGFX.hpp: No such file or directory` | The display library isn't installed. Do Step 2. |
| Error: `config.h` (or another `.h` file): No such file or directory | The files aren't all in the same folder as `MusicCat.ino`. Open `MusicCat.ino` from the unzipped `firmware/MusicCat` folder, with all five files next to it. |
| Screen stays white or black | Set `BOARD_TYPE` to `1` if your board has one USB port, or `2` if it has two. |
| Colors look like a photo negative (the cat is white) | Set `FLIP_COLORS` to `true`. |
| The night sky is brown instead of blue | Set `SWAP_RED_BLUE` to `true`. |
| The cat is upside down | Set `SCREEN_ROTATION` to `3`. |
| The page says "Couldn't open the board" | Close the Arduino IDE's Serial Monitor (or the whole IDE), unplug and replug the board, and click Connect again. |
| The page connects, but the cat never says hi or never moves | The board has an older or different program, or you picked the wrong port. Upload `MusicCat.ino` from this same download (the page and the board program must come from the same version), then press **RST** on the board. |
| The screen says "no signal" | The listener page stopped sending. Check that its tab is still open and connected. |
| The page says "No sound came through" | In the sharing window, choose **Chrome Tab** (not Window or Entire Screen) and turn on **Also share tab audio**. |
| Music is playing but **Music?** stays **No** | Check that the page says "Sound recogniser: ready". Then turn **Sensitivity** up, turn the music up, or use **Listen to a browser tab**. |
| The cat pauses when people talk over the music | Loud talking near the microphone can drown out the music. Use **Listen to a browser tab** if the music plays on the laptop. |
| The page says the sound recogniser couldn't start | Update Chrome or Edge and reload. Until then the cat still works, but only listens for a beat, so it starts slower and can miss classical music. |
| It doesn't name the piece I'm playing | It only names pieces it knows, and only when it's sure. Teach it the piece, and play for at least 15 seconds. Piano works best. |
| It names the wrong piece | This should be rare. If it keeps happening with one piece, teach it the piece you were really playing. Then it knows the difference. |
