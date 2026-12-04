/*
  =====================================================================
   theme.h - THE LOOK: colors, the visualiser, the light, words on screen
   (example theme "Sunset": a peach room, orange-to-gold solid bars and a
   warm glow. To use it, copy it into the MusicCat folder as theme.h.)
  =====================================================================
   Colors are written 0xRRGGBB, like web colors without the "#":
   0xFF0000 is red, 0xFFFFFF is white. Any color picker shows these codes.

   Some colors are "hues": a position on the color wheel, in degrees.
     0 red   30 orange   60 yellow   120 green   180 cyan
     240 blue   270 violet   300 magenta   330 pink   360 red again
*/
#pragma once

// ---------------------------- the room ----------------------------
// The wall and floor colors for each mood. They fade smoothly into each other.

#define WALL_CHILL      0xB9CBE6   // sitting, no music: soft sky
#define FLOOR_CHILL     0x93A9CC
#define WALL_VIBING     0xF7D9C4   // music playing: peach
#define FLOOR_VIBING    0xE3B497
#define WALL_DROWSY     0x9097C6   // getting sleepy: dusk
#define FLOOR_DROWSY    0x7179AA
#define WALL_ASLEEP     0x3B4C80   // asleep: night
#define FLOOR_ASLEEP    0x2C3A66

#define WORDS_COLOR       0x5A2E1A // the words in the top-left corner
#define WORDS_COLOR_NIGHT 0xEDEBFF // ...and at night
#define STAR_COLOR        0xEDEBFF // stars, moon and z's at night

// ---------------------------- floating things ----------------------------

#define NOTE_COLOR_1  0xFFFFFF     // music notes that float up while it vibes
#define NOTE_COLOR_2  0x7A3B1E
#define HEART_COLOR_1 0xE0457B     // hearts when you pet it, or when it says something nice
#define HEART_COLOR_2 0xF7A1C4

// ---------------------------- the speech bubble ----------------------------

#define BUBBLE_COLOR  0xFFFFFF
#define BUBBLE_INK    0x2A2238     // the words in it

// ---------------------------- the visualiser bars ----------------------------
// Each bar fades from one hue at the bottom to another at the top, and the whole
// thing drifts slowly around a little.

#define BARS_HUE_BOTTOM  15        // orange-red
#define BARS_HUE_RANGE   45        // how far the hue turns from bottom to top (15 + 45 = gold)
#define BARS_HUE_DRIFT   10        // how far the colors drift back and forth (0 = they stay put)
#define BARS_DRIFT_SECONDS 18      // how long one drift takes
#define BARS_SATURATION_BOTTOM 0.75f   // 0 = grey/white .. 1 = full color
#define BARS_SATURATION_TOP    0.45f
#define BARS_BRIGHTNESS        0.97f   // 0 = black .. 1 = full brightness
#define BARS_BLOCKS     false      // true = bars made of little blocks, false = solid bars
#define BARS_CAPS       true       // little caps that float on top of the bars and fall
#define BARS_REFLECTION true       // a faint reflection of the bars on the floor

// ---------------------------- the glow ----------------------------
// A soft circle of light behind the character while music plays (turn it off in config.h).

#define GLOW_FOLLOWS_BARS false    // true = its color drifts along with the bars;
#define GLOW_COLOR  0xFFE9B0       //   false = always this color
#define GLOW_HUE_SHIFT     45      // (when following the bars) how far its hue sits from the bars'
#define GLOW_SATURATION    0.42f
#define GLOW_STRENGTH      255     // how solid it is in the middle, 0 to 255
#define GLOW_SIZE          118     // its radius, in pixels

// ---------------------------- the light on the back ----------------------------
// It blinks with the music, switching between these two colors.
// (It's a small LED: deep, saturated colors look best.)

#define LIGHT_COLOR_1 0xFF3C00     // orange (also flashes when you pet it)
#define LIGHT_COLOR_2 0xFFA000     // amber (also flashes when it talks)

// ---------------------------- words on screen ----------------------------
// The board's built-in font only has English letters. (Piece names and the speech
// bubble come from the laptop as pictures, so those can be in any language.)

#define TEXT_WAITING_FOR_LAPTOP "Waiting for the laptop..."
#define TEXT_NO_SIGNAL          "no signal"
#define TEXT_LISTENING          "Listening..."
#define TEXT_WAITING_FOR_MUSIC  "Waiting for music..."
#define TEXT_GETTING_SLEEPY     "Getting sleepy..."
#define TEXT_ASLEEP             "Sleeping"
#define TEXT_PETTED             "purr"     // top-right corner while you pet it
