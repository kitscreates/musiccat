/*
  =====================================================================
   config.h - SETTINGS: your board, timing and behaviour
  =====================================================================
   Change a number, then upload again. The look (colors, words) is in
   theme.h, and the character's drawings are in character.h.
*/
#pragma once

// ---------------------------- your board ----------------------------

// Which screen your board has. 0 = work it out automatically (try this first).
// If the screen stays white or black: 1 = boards with one USB port, 2 = boards with two USB ports.
#define BOARD_TYPE 0

// Screen direction: 1 = USB on the right, 3 = turned the other way.
#define SCREEN_ROTATION 1

// If the colors look like a photo negative (a dark character looks white), change to true.
#define FLIP_COLORS false

// If the night sky is brown instead of blue, change to true.
#define SWAP_RED_BLUE false

// Screen brightness, 0 to 255.
#define BRIGHTNESS 200

// ---------------------------- moving to music ----------------------------

// How long one sway takes, left and back again (seconds). Bigger = lazier.
#define SWAY_SECONDS 2.4f

// The music visualiser behind the character: 1 = spectrum bars (low notes to high),
// 2 = the simple loudness wave, 0 = none. Its colors are in theme.h.
#define VISUALIZER 1

// The glow behind the character while music plays: true or false. Its color is in theme.h.
#define GLOW true

// How long the speech bubble stays up (seconds).
#define MESSAGE_SECONDS 7

// ---------------------------- getting sleepy ----------------------------

// When it's quiet, the character gets sleepy, then falls asleep, then the screen dims.
// Seconds of quiet before it starts getting sleepy (heavy eyelids, nodding off):
#define SLEEPY_AFTER_SECONDS 30
// Seconds it takes to go from sleepy to fully asleep:
#define DOZE_SECONDS 25
// Once asleep: seconds the screen takes to darken, and how dim it gets (0 to 255).
#define DIM_SECONDS 15
#define SLEEP_BRIGHTNESS 30

// ---------------------------- the light on the back ----------------------------

// Make the light on the back of the board blink with the music? (true/false)
// It blinks on strong notes (downbeats and accents), switching between two colors
// (set in theme.h), and stays lit as long as that note rings.
#define MUSIC_LED true

// How much stronger than the notes around it a note must be to blink the light.
// Bigger = fewer blinks (try 1.8). Smaller = more (1.0 blinks on most notes).
#define LED_ACCENT 1.45f

// How bright that light gets, 0 to 255.
#define LED_BRIGHTNESS 220
