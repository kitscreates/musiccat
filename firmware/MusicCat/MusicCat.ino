/*
  =====================================================================
   MusicCat - a character that vibes to your music
   For the ESP32-2432S028 ("Cheap Yellow Display")
  =====================================================================

   The files in this folder:
     config.h        SETTINGS: your board, timing, sleepiness, the light on the back
     theme.h         THE LOOK: colors, the visualiser, the glow, words on screen
     character.h     THE CHARACTER: its drawings. Made by character/make_character.js
                     from the drawings and settings.js in the character folder.
                     Don't edit it by hand; change settings.js and make a new one.
     display_setup.h how to talk to the screen (you shouldn't need to touch it)
     MusicCat.ino    this file: what the character does

   How it works:
     Your laptop listens (with the page music-listener.html). It decides
     whether it's music, how loud it is, and which piece you're playing,
     and sends that down the USB cable. This program animates the character:
       - quiet              -> sitting, breathing, blinking, looking around
       - quiet for a while  -> getting sleepy: heavy eyelids, slow blinks, nodding off
       - then               -> asleep, breathing slowly; the screen slowly darkens
       - music              -> vibing: swaying side to side (further the louder
                               it gets), tail curling, head bobbing
       - music stops        -> blushes and says something nice in a speech bubble
     A music visualiser runs behind it: bars on both sides, low notes nearest
     the character and high notes at the edges, with little caps that float on top
     and fall, a reflection on the floor, and a steady glow behind it.
     Tap the screen to pet it.

   Needs the "LovyanGFX" library (Arduino IDE: Tools > Manage Libraries).
*/

#include "config.h"
#include "theme.h"
#include "display_setup.h"

// ---- BRAIN START ----
// Everything from here down to "BRAIN END" decides what the cat does
// and draws the scene around it.

#include <math.h>
#include <stdio.h>
#include <string.h>
#include "character.h"    // the character, in layers (made by character/make_character.js)

static const int SCREEN_W = 320;
static const int SCREEN_H = 240;
static const int FLOOR_Y  = 220;   // where the floor starts
static const int CAT_X    = CHAR_X;   // middle of the character's feet, from the left
static const int WAVE_Y   = 112;   // the middle line of the audio wave
static const int WAVE_N   = 64;    // how many slices of sound the wave shows (one bar each)
static const int WAVE_BAR = 5;     // pixels per bar: 4 of bar, 1 of gap
static const int WAVE_MAX = 92;    // tallest bar, up and down from the middle line

// Color slots for the background layer (the cat has its own colors).
static const int C_BG = 0, C_FLOOR = 1, C_SHADOW = 2, C_WORDS = 3, C_WAVE = 4,
                 C_STAR = 5, C_NOTE1 = 6, C_NOTE2 = 7, C_HEART1 = 8, C_HEART2 = 9,
                 C_BUBBLE = 10, C_INK = 11, C_WAVE2 = 12, C_WAVE3 = 13;

enum Mood { MOOD_SLEEPY, MOOD_IDLE, MOOD_VIBE, MOOD_DROWSY };

// Which picture of each layer to show, and how far to move them.
// (Declared before any function, because the Arduino IDE adds its own list of
// functions above the first one, and that list mentions Pose.)
struct Pose { int tail, body, head, headDy, lift; };
void drawBubble(uint32_t now);
static const char* MOOD_NAMES[] = { "asleep", "chill", "vibing", "drowsy" };

// Background for each mood: { wall, floor, words } (the colors are in theme.h)
static const uint32_t MOOD_BG[4][3] = {
  { WALL_ASLEEP, FLOOR_ASLEEP, WORDS_COLOR_NIGHT },
  { WALL_CHILL,  FLOOR_CHILL,  WORDS_COLOR },
  { WALL_VIBING, FLOOR_VIBING, WORDS_COLOR },
  { WALL_DROWSY, FLOOR_DROWSY, WORDS_COLOR },
};

// The speech bubble is drawn in its own small picture and laid over the cat,
// so the cat never covers it while swaying.
static LGFX_Sprite bubble;
static const int BUB_X = 198, BUB_Y = 14, BUB_W = 120, BUB_H = 120;
static int bubbleRows = 0;                   // how many rows of it to show (0 = no bubble)
static uint16_t bubbleInk[5];                // 1 ink, 2 paper, 3 and 4 in between (for smooth letters)

// Words drawn by the laptop with its own fonts (so any language works: 晴天, Für Elise...),
// sent as small pictures: 2 bits a pixel (0 = nothing .. 3 = solid), 4 pixels a byte.
struct TextPic { int w, h; uint32_t gotMs; bool fresh; uint8_t* data; int maxW, maxH; };
static const int MSGPIC_W = 96, MSGPIC_H = 6 * 17, NAMEPIC_W = 300, NAMEPIC_H = 16;
static uint8_t msgPicData[(MSGPIC_W * MSGPIC_H + 3) / 4], namePicData[(NAMEPIC_W * NAMEPIC_H + 3) / 4];
static TextPic msgPic = { 0, 0, 0, false, msgPicData, MSGPIC_W, MSGPIC_H };
static TextPic namePic = { 0, 0, 0, false, namePicData, NAMEPIC_W, NAMEPIC_H };
static bool nameLabelOn = false;             // draw the laptop's picture of the piece's name this frame
static inline int picLevel(const TextPic& p, int x, int y) {
  int i = y * p.w + x;
  return (p.data[i >> 2] >> (6 - 2 * (i & 3))) & 3;
}

// Floating things: music notes, z's and hearts
enum { P_NOTE, P_NOTE2, P_ZZZ, P_HEART };
struct Particle { bool alive; uint8_t kind; uint8_t color; float x, y, vx, vy, age, life; };
static Particle parts[24];

// The spectrum bars (VISUALIZER 1): NB bars on each side of the cat, rising from the floor
static const int NB = 20;             // bars on each side
static const int BAR_STEP = 5;        // a bar every 5 pixels...
static const int BAR_W = 4;           // ...4 pixels wide
static const int SEG = 5;             // each bar is a stack of 4-pixel blocks with 1-pixel gaps
static const int BAR_MAX = 175;       // the tallest a bar can be, in pixels above the floor
static const int SPEC_LEFT = 100;     // the left-hand bars end here (low notes nearest the cat)
static const int SPEC_RIGHT = 220;    // the right-hand bars start here
static const int GLOW_Y = CHAR_TOP_Y + (CHAR_GROUND_Y - CHAR_TOP_Y) * 3 / 5;   // middle of the glow
static uint16_t barGrad[BAR_MAX + 2]; // each height's color, worked out every frame
static uint16_t capColor = 0xFFFF, glowColor = 0xFFFF;
static int barPx[NB], capPx[NB];
static int glowR = 0;
static uint8_t glowLUT[65];

struct Brain {
  // from the laptop
  bool     everConnected = false;
  uint32_t lastPacketMs = 0;
  bool     musicIn = false;   // the laptop thinks this is music
  float    swayIn = 0;        // how loud the music is, 0..1 (sets how far the cat sways)
  float    waveIn = 0;        // how loud any sound is, 0..1 (for the wave)
  char     message[112] = "";
  uint32_t messageUntilMs = 0;
  bool     messageIsPic = false;   // the laptop sent a picture of the words
  char     nowPlaying[64] = "";
  bool     nowPlayingIsPic = false;

  // what the cat is doing
  Mood     mood = MOOD_IDLE;
  bool     playing = false;
  uint32_t quietSinceMs = 0;
  float    level = 0;         // smoothed loudness
  float    amp = 0;           // how far it sways right now (degrees)
  float    swayPhase = 0, tailPhase = 0, breathPhase = 0;
  float    clock = 0;
  uint32_t blinkUntilMs = 0, nextBlinkMs = 2000;
  uint32_t lookUntilMs = 0, nextLookMs = 6000;
  int      lookHead = F_HEAD_OPEN;
  uint32_t petUntilMs = 0, surpriseUntilMs = 0;
  uint32_t nextNoteMs = 0, nextZzzMs = 0, nextHeartMs = 0;

  // getting sleepy and falling asleep
  float    drowsy = 0;        // 0 = wide awake .. 1 = about to drop off
  uint32_t nodUntilMs = 0, nextNodMs = 0;
  int      tailStage = 0;     // 0 awake, 1 finishing its last swish, 2 curling up, 3 curled up
  float    settleTarget = 0, settleT = 0;
  float    night = 0;         // how far the stars have come out, 0..1
  float    dim = 0;           // how far the screen has dimmed, 0..1
  float    backlight = BRIGHTNESS;

  // the spectrum bars: what the laptop hears in each slice of pitch, and how the bars move
  uint8_t  bandIn[NB] = {0};
  float    band[NB] = {0}, cap[NB] = {0}, capV[NB] = {0};
  uint32_t capHoldMs[NB] = {0};
  float    glow = 0;          // the soft light behind the cat, 0..1
  uint32_t nextLoveHeartMs = 0;

  // the audio wave: a ring of recent loudness values
  uint8_t  wave[WAVE_N] = {0};
  int      waveHead = 0;
  float    waveIdle = 0;

  float    bgR = 0xB9, bgG = 0xCB, bgB = 0xE6, flR = 0x93, flG = 0xA9, flB = 0xCC;
  // the light on the back: it follows one note at a time
  bool     noteOn = false;      // is the newest note still ringing?
  int      noteBand = 0;        // which bar it's in
  float    notePeak = 1, noteLevel = 0;   // how loud it started, and how loud it is now (0..1 of that)
  uint32_t lastNoteMs = 0, ledGapUntilMs = 0;
  uint8_t  prevBand[NB] = {0};      // the bars in the last packet
  float    jumpPrev[NB] = {0};      // how much each bar jumped in the last packet
  float    flux1 = 0, flux2 = 0;    // how much the bars jumped, one and two packets ago
  float    onsetAvg = 40;           // how strong notes have been lately
  bool     ledGapFrame = false;     // make sure the gap lasts at least one frame
  float    ledLevel = 0;        // how brightly the light is lit, 0..1
  bool     ledPink = false;     // the newest note's color: pink or purple
  uint8_t  ledFlash = 0;      // 1 = pink flash (petted), 2 = purple flash (it talks)
  uint32_t ledFlashUntilMs = 0;
  uint8_t  ledR = 0, ledG = 0, ledB = 0;   // what the light shows right now
} brain;

static const uint32_t NOD_MS = 2600;   // one nod: the head sinks for ~2.2 s, then jerks back up


// ---------- small math helpers ----------
static uint32_t rngState = 2463534242UL;
static float rnd() {                       // random number from 0 to 1
  rngState ^= rngState << 13; rngState ^= rngState >> 17; rngState ^= rngState << 5;
  return (rngState & 0xFFFFFF) / 16777216.0f;
}
static float rndRange(float a, float b) { return a + (b - a) * rnd(); }
static float clampf(float v, float lo, float hi) { return v < lo ? lo : (v > hi ? hi : v); }
// move "cur" toward "target"; bigger rate = faster
static float approach(float cur, float target, float rate, float dt) {
  return cur + (target - cur) * clampf(rate * dt, 0.0f, 1.0f);
}

static void spawn(uint8_t kind, uint8_t color, float x, float y, float vx, float vy, float life) {
  for (auto& p : parts) {
    if (!p.alive) { p = { true, kind, color, x, y, vx, vy, 0, life }; return; }
  }
}

// ---------- colors ----------
static uint16_t pal565[16];         // background colors, ready for the screen
static uint16_t catPal565[256];     // the cat's colors, ready for the screen

static uint16_t to565(uint8_t r, uint8_t g, uint8_t b) {
  return ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3);
}
// apply the FLIP_COLORS / SWAP_RED_BLUE fixes to a screen color
static uint16_t fix565(uint16_t c) {
  if (SWAP_RED_BLUE) c = (uint16_t)(((c & 0x001F) << 11) | (c & 0x07E0) | ((c >> 11) & 0x001F));
  if (FLIP_COLORS) c = (uint16_t)~c;
  return c;
}
static void setColor(int idx, uint32_t rgb) {
  pal565[idx] = fix565(to565((rgb >> 16) & 0xFF, (rgb >> 8) & 0xFF, rgb & 0xFF));
}
static uint32_t rgb(float r, float g, float b) {
  return ((uint32_t)clampf(r, 0, 255) << 16) | ((uint32_t)clampf(g, 0, 255) << 8) | (uint32_t)clampf(b, 0, 255);
}
// a color from hue (degrees), saturation and brightness (0..1)
static void hsv(float h, float sat, float val, float& r, float& g, float& bl) {
  h = fmodf(h, 360.0f); if (h < 0) h += 360.0f;
  float c = val * sat, x = c * (1 - fabsf(fmodf(h / 60.0f, 2.0f) - 1)), m = val - c;
  float r1 = 0, g1 = 0, b1 = 0;
  if (h < 60) { r1 = c; g1 = x; } else if (h < 120) { r1 = x; g1 = c; } else if (h < 180) { g1 = c; b1 = x; }
  else if (h < 240) { g1 = x; b1 = c; } else if (h < 300) { r1 = x; b1 = c; } else { r1 = c; b1 = x; }
  r = (r1 + m) * 255; g = (g1 + m) * 255; bl = (b1 + m) * 255;
}

// mix two screen colors: a = 0 (all background) .. 255 (all cat)
static inline uint16_t blend565(uint16_t fg, uint16_t bg, uint8_t a) {
  uint32_t a5 = (a + 4) >> 3;
  uint32_t f = (fg | ((uint32_t)fg << 16)) & 0x07E0F81F;
  uint32_t b = (bg | ((uint32_t)bg << 16)) & 0x07E0F81F;
  uint32_t m = ((f * a5 + b * (32 - a5)) >> 5) & 0x07E0F81F;
  return (uint16_t)(m | (m >> 16));
}

// ---------- messages from the laptop ----------
// L,<wave 0-100>,<music 0/1>,<sway 0-100>,<bars>   about 47 times a second
// <bars> is one character per spectrum bar, '0' (quiet) to 'o' (loud), low notes first.
void onLevelPacket(int wave, int music, int sway, const char* bars, uint32_t now) {
  Brain& b = brain;
  for (int k = 0; k < NB; k++) {
    int v = (bars && bars[k] >= '0' && bars[k] <= 'o') ? bars[k] - '0' : 0;
    if (bars && !bars[k]) bars = nullptr;            // fewer bars than expected: the rest are quiet
    b.bandIn[k] = (uint8_t)v;
  }
  // The light blinks on the strong notes: downbeats and accents, not every note.
  // A note's strength is how much the bars jump up together when it starts (a new chord or
  // bass note on a downbeat makes a big jump). A note counts if it's clearly stronger than the
  // notes lately; in very even playing, a note still counts if there hasn't been a blink for
  // a while. The light then stays on while that note rings, and goes out once it dies away.
  {
    float flux = 0, jump[NB];
    for (int k = 0; k < NB; k++) { jump[k] = (float)b.bandIn[k] - b.prevBand[k]; if (jump[k] > 0) flux += jump[k]; b.prevBand[k] = b.bandIn[k]; }
    // the packet before this one was the peak of a jump: that's where a note started
    if (music && b.flux1 > 25 && b.flux1 >= b.flux2 && b.flux1 > flux) {
      float strength = b.flux1;
      bool accent = (strength >= LED_ACCENT * b.onsetAvg && now - b.lastNoteMs > 350) ||
                    (strength >= 1.0f * b.onsetAvg && now - b.lastNoteMs > 3000);
      b.onsetAvg += (strength - b.onsetAvg) * 0.12f;
      if (accent) {
        int best = 0;
        for (int k = 1; k < NB; k++) if (b.jumpPrev[k] + jump[k] > b.jumpPrev[best] + jump[best]) best = k;
        if (b.noteOn) { b.ledGapUntilMs = now + 50; b.ledGapFrame = true; }   // a tiny dark gap between blinks
        b.noteOn = true; b.noteBand = best; b.notePeak = fmaxf(b.bandIn[best], 8); b.noteLevel = 1;
        b.ledPink = !b.ledPink;                      // pink, purple, pink, purple...
        b.lastNoteMs = now;
      }
    }
    if (b.noteOn) {
      b.noteLevel = b.bandIn[b.noteBand] / b.notePeak;
      if (b.noteLevel < 0.3f || !music) b.noteOn = false;
    }
    for (int k = 0; k < NB; k++) b.jumpPrev[k] = jump[k];
    b.flux2 = b.flux1; b.flux1 = flux;
  }
  b.everConnected = true;
  b.lastPacketMs = now;
  b.musicIn = music == 1;
  b.swayIn = clampf(sway / 100.0f, 0, 1);
  b.waveIn = clampf(wave / 100.0f, 0, 1);
  b.wave[b.waveHead] = (uint8_t)(b.waveIn * 255);
  b.waveHead = (b.waveHead + 1) % WAVE_N;
}

// S,<words>   the cat says something in a speech bubble
// SB,<w>,<h>,<base64> and NB,...   a picture of the next message's words, or of the piece's name
static int b64val(char c) {
  if (c >= 'A' && c <= 'Z') return c - 'A';
  if (c >= 'a' && c <= 'z') return c - 'a' + 26;
  if (c >= '0' && c <= '9') return c - '0' + 52;
  if (c == '+') return 62;
  if (c == '/') return 63;
  return -1;
}
void onPicture(TextPic& p, const char* text, uint32_t now) {
  int w = 0, h = 0, n = 0;
  if (sscanf(text, "%d,%d,%n", &w, &h, &n) != 2 || n == 0) return;
  if (w < 1 || h < 1 || w > p.maxW || h > p.maxH) return;
  const char* q = text + n;
  int bytes = (w * h + 3) / 4, got = 0, acc = 0, bits = 0;
  while (*q && got < bytes) {
    int v = b64val(*q++);
    if (v < 0) continue;
    acc = (acc << 6) | v; bits += 6;
    if (bits >= 8) { bits -= 8; p.data[got++] = (uint8_t)(acc >> bits); acc &= (1 << bits) - 1; }
  }
  if (got < bytes) return;                         // cut short: ignore it
  p.w = w; p.h = h; p.gotMs = now; p.fresh = true;
}

// While it talks, the cat blushes and hearts float up around it.
void onMessage(const char* text, uint32_t now) {
  brain.messageIsPic = text[0] && msgPic.fresh && now - msgPic.gotMs < 2000;   // its picture came just before
  msgPic.fresh = false;
  strncpy(brain.message, text, sizeof(brain.message) - 1);
  brain.message[sizeof(brain.message) - 1] = 0;
  brain.messageUntilMs = text[0] ? now + MESSAGE_SECONDS * 1000UL : 0;
  if (text[0]) {
    brain.ledFlash = 2; brain.ledFlashUntilMs = now + 450;
    for (int i = 0; i < 4; i++) {                 // a little burst of hearts to start
      float side = (i & 1) ? 1.0f : -1.0f;
      spawn(P_HEART, (i & 2) ? C_HEART2 : C_HEART1, CHAR_HEAD_X + side * (CHAR_HEAD_HALF_W + rndRange(-2, 33)),
            CHAR_HEAD_Y + rndRange(-21, 34),
            side * rndRange(4, 14), -rndRange(28, 40), rndRange(1.6f, 2.2f));
    }
    brain.nextLoveHeartMs = now + 500;
  }
}

// N,<name>   the piece the laptop thinks you're playing (empty = don't know)
void onNowPlaying(const char* text, uint32_t now) {
  brain.nowPlayingIsPic = text[0] && namePic.fresh && now - namePic.gotMs < 2000;
  namePic.fresh = false;
  strncpy(brain.nowPlaying, text, sizeof(brain.nowPlaying) - 1);
  brain.nowPlaying[sizeof(brain.nowPlaying) - 1] = 0;
}

void petCat(uint32_t now) {
  Brain& b = brain;
  if (now > b.petUntilMs && b.mood == MOOD_SLEEPY) b.surpriseUntilMs = now + 900;
  b.petUntilMs = now + 2500;
  b.quietSinceMs = now;          // being petted wakes it up for a while
  b.ledFlash = 1;                // a pink flash
  b.ledFlashUntilMs = now + 300;
}

void setupCat(uint32_t now) {
  brain.quietSinceMs = now;
  for (int i = 0; i < 256; i++) catPal565[i] = fix565(CAT_PAL565[i]);
  setColor(C_NOTE1, NOTE_COLOR_1);
  setColor(C_NOTE2, NOTE_COLOR_2);
  setColor(C_HEART1, HEART_COLOR_1);
  setColor(C_HEART2, HEART_COLOR_2);
  setColor(C_BUBBLE, BUBBLE_COLOR);
  setColor(C_INK, BUBBLE_INK);
  bubbleInk[1] = pal565[C_INK]; bubbleInk[2] = pal565[C_BUBBLE];
  bubbleInk[3] = blend565(pal565[C_INK], pal565[C_BUBBLE], 95);
  bubbleInk[4] = blend565(pal565[C_INK], pal565[C_BUBBLE], 175);
  bubble.setColorDepth(4);
  bubble.createSprite(BUB_W, BUB_H);
  bubble.createPalette();
}

// ---------- the brain: runs every frame ----------
void updateBrain(float dt, uint32_t now) {
  Brain& b = brain;
  b.clock += dt;
  bool connected = b.everConnected && ((int32_t)(now - b.lastPacketMs) < 1500);
  b.playing = connected && b.musicIn;
  if (b.playing) b.quietSinceMs = now;

  // the mood: awake -> getting sleepy -> asleep, the longer it stays quiet
  Mood was = b.mood;
  const uint32_t quiet = now - b.quietSinceMs;
  const uint32_t drowsyAt = SLEEPY_AFTER_SECONDS * 1000UL, asleepAt = drowsyAt + DOZE_SECONDS * 1000UL;
  if (b.playing) b.mood = MOOD_VIBE;
  else if (quiet > asleepAt) b.mood = MOOD_SLEEPY;
  else if (quiet > drowsyAt) b.mood = MOOD_DROWSY;
  else b.mood = MOOD_IDLE;
  b.drowsy = b.mood == MOOD_SLEEPY ? 1.0f
           : b.mood == MOOD_DROWSY ? (quiet - drowsyAt) / (DOZE_SECONDS * 1000.0f) : 0.0f;
  if (was == MOOD_SLEEPY && b.mood == MOOD_VIBE) b.surpriseUntilMs = now + 700;   // music woke it up!
  if (was != b.mood) { Serial.print("MOOD "); Serial.println(MOOD_NAMES[b.mood]); }
  if (b.mood == MOOD_SLEEPY && was != MOOD_SLEEPY) {
    // just dropped off: finish the tail's swish, then curl it up
    const float TWO_PI_F = 2 * (float)M_PI;
    b.tailStage = 1;
    b.settleTarget = ceilf(b.tailPhase / TWO_PI_F - 0.02f) * TWO_PI_F;
  }
  if (b.mood != MOOD_SLEEPY) b.tailStage = 0;
  if (b.mood == MOOD_DROWSY && was != MOOD_DROWSY) b.nextNodMs = now + 4000;

  // movement: everything glides, nothing jumps
  b.level = approach(b.level, b.playing ? b.swayIn : 0.0f, 1.0f / 0.35f, dt);
  b.amp = approach(b.amp, b.playing ? 2.0f + 6.0f * b.level : 0.0f, 1.0f / 0.6f, dt);
  b.swayPhase += 2 * (float)M_PI * dt / SWAY_SECONDS;
  float tailSpeed = b.playing ? 0.35f + 0.6f * b.level
                  : b.mood == MOOD_SLEEPY ? (b.tailStage == 1 ? 0.3f : 0.12f)
                  : 0.22f - 0.14f * b.drowsy;                    // slows down as it gets sleepy
  b.tailPhase += 2 * (float)M_PI * dt * tailSpeed;
  if (b.tailStage == 1 && b.tailPhase >= b.settleTarget) { b.tailStage = 2; b.settleT = 0; }
  if (b.tailStage == 2) {
    b.settleT += dt / 2.2f;                                         // curl up over about 2 seconds
    if (b.settleT >= 1) { b.tailStage = 3; b.tailPhase = 0; }
  }
  b.breathPhase += 2 * (float)M_PI * dt / (3.2f + 1.4f * b.drowsy);   // breathing slows down too
  if (b.swayPhase > 2 * M_PI * 1000) b.swayPhase -= 2 * M_PI * 1000;
  if (b.tailPhase > 2 * M_PI * 1000) b.tailPhase -= 2 * M_PI * 1000;

  // without a laptop the wave slowly flattens out
  if (!connected) {
    b.waveIdle += dt * 47;
    while (b.waveIdle >= 1) { b.waveIdle -= 1; b.wave[b.waveHead] = 0; b.waveHead = (b.waveHead + 1) % WAVE_N; }
  }

  // blinking and looking around (when sitting awake); sleepy blinks are slow and heavy
  if (now > b.nextBlinkMs) {
    bool sleepy = b.mood == MOOD_DROWSY;
    b.blinkUntilMs = now + (sleepy ? 350 + (uint32_t)(800 * b.drowsy) : 150);
    b.nextBlinkMs = now + (sleepy ? 2200 : 2500) + (uint32_t)(rnd() * 3000);
  }
  // nodding off: the head slowly sinks, then jerks back up
  if (b.mood == MOOD_DROWSY && b.drowsy > 0.3f && b.drowsy < 0.82f && now > b.nextNodMs) {
    b.nodUntilMs = now + NOD_MS;
    b.nextNodMs = now + NOD_MS + 2500 + (uint32_t)(rnd() * 3000);
  }
  if (b.mood != MOOD_DROWSY) b.nodUntilMs = 0;
  if (now > b.nextLookMs) {
    b.lookHead = rnd() < 0.5f ? F_HEAD_LOOKL : F_HEAD_LOOKR;
    b.lookUntilMs = now + 1300;
    b.nextLookMs = now + 5000 + (uint32_t)(rnd() * 5000);
  }

  // background colors glide toward the mood's colors (slowly at dusk and nightfall)
  const uint32_t* target = MOOD_BG[b.mood];
  const float bgRate = b.mood == MOOD_DROWSY ? 0.12f : b.mood == MOOD_SLEEPY ? 0.2f : 1.2f;
  b.bgR = approach(b.bgR, (target[0] >> 16) & 0xFF, bgRate, dt);
  b.bgG = approach(b.bgG, (target[0] >> 8) & 0xFF, bgRate, dt);
  b.bgB = approach(b.bgB, target[0] & 0xFF, bgRate, dt);
  b.flR = approach(b.flR, (target[1] >> 16) & 0xFF, bgRate, dt);
  b.flG = approach(b.flG, (target[1] >> 8) & 0xFF, bgRate, dt);
  b.flB = approach(b.flB, target[1] & 0xFF, bgRate, dt);

  // once asleep, the stars slowly come out and the screen slowly dims; waking brings it back fast
  const bool asleep = b.mood == MOOD_SLEEPY;
  b.night = clampf(b.night + (asleep ? dt / 10.0f : -dt * 2.0f), 0, 1);
  b.dim = clampf(b.dim + (asleep ? dt / DIM_SECONDS : -dt / 0.4f), 0, 1);
  {
    float e = b.dim * b.dim * (3 - 2 * b.dim);                    // ease in and out
    float g0 = powf(BRIGHTNESS / 255.0f, 1 / 2.2f), g1 = powf(SLEEP_BRIGHTNESS / 255.0f, 1 / 2.2f);
    b.backlight = 255 * powf(g0 + (g1 - g0) * e, 2.2f);           // even steps to the eye
  }
  setColor(C_BG, rgb(b.bgR, b.bgG, b.bgB));
  setColor(C_FLOOR, rgb(b.flR, b.flG, b.flB));
  setColor(C_SHADOW, rgb(b.flR * 0.7f, b.flG * 0.7f, b.flB * 0.7f));
  setColor(C_WAVE, rgb(b.bgR + (255 - b.bgR) * 0.42f, b.bgG + (255 - b.bgG) * 0.42f, b.bgB + (255 - b.bgB) * 0.42f));
  setColor(C_WAVE3, rgb(b.bgR + (255 - b.bgR) * 0.75f, b.bgG + (255 - b.bgG) * 0.75f, b.bgB + (255 - b.bgB) * 0.75f));
  setColor(C_WAVE2, rgb(255, 255, 255));
  setColor(C_STAR, rgb(b.bgR + (((STAR_COLOR >> 16) & 0xFF) - b.bgR) * b.night, b.bgG + (((STAR_COLOR >> 8) & 0xFF) - b.bgG) * b.night,
                       b.bgB + ((STAR_COLOR & 0xFF) - b.bgB) * b.night));
  setColor(C_WORDS, MOOD_BG[b.mood][2]);

  // floating things: notes while vibing, z's while asleep, hearts while petted
  if (b.mood == MOOD_VIBE && now > b.nextNoteMs) {
    float side = rnd() < 0.5f ? -1.0f : 1.0f;
    spawn(rnd() < 0.5f ? P_NOTE : P_NOTE2, rnd() < 0.5f ? C_NOTE1 : C_NOTE2,
          CAT_X + side * (CHAR_HEAD_HALF_W + rndRange(21, 55)), CHAR_HEAD_Y + rndRange(19, 59),
          side * rndRange(4, 14), -rndRange(20, 34), rndRange(2.4f, 3.2f));
    b.nextNoteMs = now + (uint32_t)(2200 - 1200 * b.level);
  }
  if (b.mood == MOOD_SLEEPY && b.tailStage == 3 && now > b.nextZzzMs) {
    spawn(P_ZZZ, C_STAR, CHAR_HEAD_X + CHAR_HEAD_HALF_W + 4, CHAR_HEAD_Y - 31, 10, -14, 3.0f);
    b.nextZzzMs = now + 1500;
  }
  if (now < b.petUntilMs && now > b.nextHeartMs) {
    float side = rnd() < 0.5f ? -1.0f : 1.0f;
    spawn(P_HEART, rnd() < 0.5f ? C_HEART1 : C_HEART2, CHAR_HEAD_X + side * (CHAR_HEAD_HALF_W + rndRange(1, 28)),
          CHAR_HEAD_Y + rndRange(-31, 4), side * rndRange(2, 10), -35, 1.6f);
    b.nextHeartMs = now + 300;
  }
  for (auto& p : parts) {
    if (!p.alive) continue;
    p.age += dt;
    if (p.age >= p.life || (p.y < 30 && p.kind != P_ZZZ)) { p.alive = false; continue; }
    float wobble = (p.kind <= P_NOTE2) ? 10 * sinf(p.age * 4 + p.y * 0.05f) : 0;
    p.x += (p.vx + wobble) * dt;
    p.y += p.vy * dt;
  }

  // while it's saying something nice: hearts keep floating up
  if (now < b.messageUntilMs && now > b.nextLoveHeartMs && b.mood != MOOD_SLEEPY) {
    float side = rnd() < 0.5f ? -1.0f : 1.0f;
    spawn(P_HEART, rnd() < 0.5f ? C_HEART1 : C_HEART2, CHAR_HEAD_X + side * (CHAR_HEAD_HALF_W + rndRange(-7, 38)),
          CHAR_HEAD_Y + rndRange(-6, 44), side * rndRange(3, 12), -rndRange(26, 38), rndRange(1.8f, 2.4f));
    b.nextLoveHeartMs = now + 420 + (uint32_t)(rnd() * 300);
  }

  // the spectrum bars: jump up with each note, sink back smoothly; the caps on top hang
  // for a moment, then drop as if they're falling
  for (int k = 0; k < NB; k++) {
    float target = connected ? b.bandIn[k] / 63.0f : 0.0f;
    if (target > b.band[k]) b.band[k] = approach(b.band[k], target, 35.0f, dt);
    else b.band[k] = fmaxf(target, b.band[k] - 2.0f * dt);
    if (b.band[k] >= b.cap[k]) { b.cap[k] = b.band[k]; b.capV[k] = 0; b.capHoldMs[k] = now + 320; }
    else if (now > b.capHoldMs[k]) { b.capV[k] += 2.4f * dt; b.cap[k] = fmaxf(b.band[k], b.cap[k] - b.capV[k] * dt); }
    barPx[k] = (int)(b.band[k] * BAR_MAX);
    capPx[k] = (int)(b.cap[k] * BAR_MAX);
  }
  // the bars' colors (theme.h): one hue at the bottom to another at the top, slowly drifting;
  // fainter when it isn't vibing, and much fainter at night
  {
    float fade = b.mood == MOOD_VIBE ? 0.0f : 0.3f;
    fade = fade + (0.75f - fade) * b.night;
    float h0 = BARS_HUE_BOTTOM + BARS_HUE_DRIFT * sinf(b.clock * 2 * (float)M_PI / BARS_DRIFT_SECONDS);
    for (int i = 0; i <= BAR_MAX + 1; i++) {
      float u = i / (float)BAR_MAX, r, g, bl;
      hsv(h0 + BARS_HUE_RANGE * u, BARS_SATURATION_BOTTOM + (BARS_SATURATION_TOP - BARS_SATURATION_BOTTOM) * u,
          BARS_BRIGHTNESS, r, g, bl);
      r += (b.bgR - r) * fade; g += (b.bgG - g) * fade; bl += (b.bgB - bl) * fade;
      barGrad[i] = fix565(to565((uint8_t)r, (uint8_t)g, (uint8_t)bl));
    }
    float r, g, bl;
    hsv(h0 + BARS_HUE_RANGE, 0.15f, 1.0f, r, g, bl);
    r += (b.bgR - r) * fade; g += (b.bgG - g) * fade; bl += (b.bgB - bl) * fade;
    capColor = fix565(to565((uint8_t)r, (uint8_t)g, (uint8_t)bl));
    // the glow: a strong, steady circle of light behind the character while the music plays.
    // It fades in when you start and out when you stop, but doesn't flicker with the notes.
    b.glow = approach(b.glow, (GLOW && b.playing) ? 1.0f : 0.0f, b.playing ? 1.5f : 1.0f, dt);
    glowR = GLOW_SIZE;
    if (GLOW_FOLLOWS_BARS) hsv(h0 + GLOW_HUE_SHIFT, GLOW_SATURATION, 1.0f, r, g, bl);
    else { r = (GLOW_COLOR >> 16) & 0xFF; g = (GLOW_COLOR >> 8) & 0xFF; bl = GLOW_COLOR & 0xFF; }
    glowColor = fix565(to565((uint8_t)r, (uint8_t)g, (uint8_t)bl));
    float ga = GLOW_STRENGTH * b.glow * (1 - fade);
    for (int q = 0; q <= 64; q++) { float f = 1 - q / 64.0f; glowLUT[q] = (uint8_t)fminf(255.0f, ga * powf(f, 0.55f)); }
  }

  // The light on the back, in its two colors (theme.h). Strong notes light it up, switching
  // color each time, and it stays lit as long as that note rings, fading as the note fades.
  // Off between them and in silence.
  {
    // bright when the note starts, dimming as it fades, out when it's gone
    float target = (b.playing && b.noteOn) ? 0.3f + 0.7f * clampf((b.noteLevel - 0.3f) / 0.7f, 0, 1) : 0.0f;
    if (now < b.ledGapUntilMs || b.ledGapFrame) { target = 0; b.ledLevel = 0; b.ledGapFrame = false; }
    if (target > b.ledLevel) b.ledLevel = approach(b.ledLevel, target, 50.0f, dt);
    else b.ledLevel = approach(b.ledLevel, target, 14.0f, dt);
    if (b.ledLevel < 0.03f) b.ledLevel = 0;
    float r, g, bl;
    const uint32_t c = b.ledPink ? LIGHT_COLOR_1 : LIGHT_COLOR_2;
    r = (c >> 16) & 0xFF; g = (c >> 8) & 0xFF; bl = c & 0xFF;
    float k = b.ledLevel;
    if (now < b.ledFlashUntilMs) {                // a short flash when petted or when it talks
      k = 1;
      const uint32_t f = b.ledFlash == 1 ? LIGHT_COLOR_1 : LIGHT_COLOR_2;
      r = (f >> 16) & 0xFF; g = (f >> 8) & 0xFF; bl = f & 0xFF;
    }
    b.ledR = (uint8_t)(r * k); b.ledG = (uint8_t)(g * k); b.ledB = (uint8_t)(bl * k);
  }
}

// ---------- which layers to show right now ----------

static int clampi(int v, int lo, int hi) { return v < lo ? lo : (v > hi ? hi : v); }

Pose pickPose(uint32_t now) {
  Brain& b = brain;
  Pose p;
  p.headDy = 0; p.lift = 0;
  int tailStep = ((int)floorf(b.tailPhase / (2 * (float)M_PI) * TAIL_STEPS)) % TAIL_STEPS;
  p.tail = F_TAIL_0 + tailStep;

  if (now < b.surpriseUntilMs) {                 // startled awake: a little hop, wide eyes
    p.body = F_BODY_WAKE; p.head = F_HEAD_WIDE; p.lift = -9;
    return p;
  }
  if (now < b.petUntilMs) {                      // happy wiggle
    p.body = F_BODY_PET; p.head = (((int)(b.clock * 4)) % 2) ? F_HEAD_PET2 : F_HEAD_PET1;
    return p;
  }
  if (b.mood == MOOD_VIBE || b.amp > 0.4f) {     // swaying: lean, tilt the head, dip at each side
    float s = sinf(b.swayPhase), lean = b.amp * s;
    float step = 2 * LEAN_MAX / (LEAN_STEPS - 1);
    p.body = F_BODY_L0 + clampi((int)lroundf((lean + LEAN_MAX) / step), 0, LEAN_STEPS - 1);
    float tilt = 1.75f * lean, tstep = 2 * TILT_MAX / (TILT_STEPS - 1);
    p.head = (now < b.messageUntilMs ? F_HEAD_VB0 : F_HEAD_V0) + clampi((int)lroundf((tilt + TILT_MAX) / tstep), 0, TILT_STEPS - 1);
    p.headDy = (int)lroundf(2.2f * s * s * clampf(b.amp / 4, 0, 1));
    return p;
  }
  // sitting or sleeping: breathing (only the body swells)
  float breath = 0.5f - 0.5f * cosf(b.breathPhase);
  int bi = (int)lroundf(breath * (BREATH_STEPS - 1));
  p.body = bi == 0 ? F_BODY_L0 + LEAN_STEPS / 2 : F_BODY_B1 + bi - 1;
  if (now < b.messageUntilMs && b.mood != MOOD_SLEEPY) {
    // saying something nice: blushing, eyes closed happily, head tilting slowly side to side
    float tilt = 6.0f * sinf(b.clock * 2 * (float)M_PI / 3.4f), tstep = 2 * TILT_MAX / (TILT_STEPS - 1);
    p.head = F_HEAD_VB0 + clampi((int)lroundf((tilt + TILT_MAX) / tstep), 0, TILT_STEPS - 1);
  } else if (b.mood == MOOD_SLEEPY) {
    p.head = F_HEAD_SLEEP;
    if (b.tailStage == 2) p.tail = F_SETTLE_0 + clampi((int)(b.settleT * SETTLE_STEPS), 0, SETTLE_STEPS - 1);
    else if (b.tailStage == 3)
      p.tail = F_STAIL_0 + ((int)floorf(b.tailPhase / (2 * (float)M_PI) * STAIL_STEPS)) % STAIL_STEPS;
  } else if (b.mood == MOOD_DROWSY) {
    // eyelids come down bit by bit
    int lid = clampi((int)(b.drowsy * DROWSY_STEPS), 0, DROWSY_STEPS - 1);
    p.head = F_HEAD_DROWSY1 + lid;
    if (b.drowsy > 0.86f) {                       // drifting off for good: the head sinks and stays down
      float s = clampf((b.drowsy - 0.86f) / 0.14f, 0, 1);
      s = s * s * (3 - 2 * s);
      p.head = s > 0.3f ? F_HEAD_DOZE : F_HEAD_DROWSY4;
      p.headDy = (int)lroundf(5 * s);
    } else if (now < b.nodUntilMs) {              // nodding off...
      float u = 1 - (b.nodUntilMs - now) / (float)NOD_MS;
      if (u < 0.86f) {                            // ...the head slowly sinks and the eyes close...
        float s = u / 0.86f;
        s = s * s * (3 - 2 * s);
        p.headDy = (int)lroundf(5 * s);
        p.head = s > 0.55f ? F_HEAD_DOZE : F_HEAD_DROWSY1 + clampi(lid + 1, 0, DROWSY_STEPS - 1);
      } else {                                    // ...then it jerks back up, eyes a bit wider
        p.headDy = -1;
        p.head = F_HEAD_DROWSY1;
      }
    } else if (now < b.blinkUntilMs) p.head = F_HEAD_DOZE;
  } else if (now < b.blinkUntilMs) p.head = F_HEAD_BLINK;
  else if (now < b.lookUntilMs) p.head = b.lookHead;
  else p.head = F_HEAD_OPEN;
  return p;
}

// ---------- the scene behind the cat ----------
static const int16_t STARS[][2] = {
  {20,30},{58,18},{95,44},{130,12},{205,24},{238,52},{300,84},{18,96},{70,70},{250,110},{290,150},{30,150},{110,96},{215,80}
};

// wrap the message into lines that fit the bubble
static int wrapLines(const char* text, char lines[][28], int maxLines, int maxW) {
  int n = 0; char word[28]; char cur[28] = "";
  const char* p = text;
  while (*p && n < maxLines) {
    int wl = 0;
    while (*p == ' ') p++;
    while (*p && *p != ' ' && wl < 27) word[wl++] = *p++;
    word[wl] = 0;
    if (!wl) break;
    char trial[56];
    snprintf(trial, sizeof(trial), cur[0] ? "%s %s" : "%s%s", cur, word);
    if (bubble.textWidth(trial) <= maxW && strlen(trial) < 28) strcpy(cur, trial);
    else {
      if (cur[0]) { strcpy(lines[n++], cur); }
      strncpy(cur, word, 27); cur[27] = 0;
    }
  }
  if (cur[0] && n < maxLines) strcpy(lines[n++], cur);
  return n;
}

void drawScene(uint32_t now, const Pose& pose) {
  Brain& b = brain;
  float t = b.clock;
  nameLabelOn = false;
  canvas.fillScreen(C_BG);

  if (b.night > 0.01f) {                         // night sky: the stars come out slowly
    for (int i = 0; i < 14; i++) {
      bool on = ((int)(t * 1.5f + i * 2.7f)) % 6 != 0;
      if (on) canvas.fillCircle(STARS[i][0], STARS[i][1], (i % 3 == 0) ? 2 : 1, C_STAR);
    }
    canvas.fillCircle(272, 48, 17, C_STAR);      // the moon...
    canvas.fillCircle(280, 41, 15, C_BG);        // ...with a bite out of it
  }

  // the audio wave: one bar for each slice of sound (newest on the right), as tall as the
  // loudest moment in that slice, mirrored around the middle. Each bar glows brighter toward
  // its middle, has white tips, and the loudest moments light up the whole bar.
  if (VISUALIZER == 2) {
    const int w = WAVE_BAR - 1;
    for (int i = 0; i < WAVE_N; i++) {
      int v = b.wave[(b.waveHead + i) % WAVE_N];
      if (!v) continue;
      int h = 2 + (int)(v / 255.0f * WAVE_MAX);
      int x = i * WAVE_BAR;
      bool loud = v > 185;
      canvas.fillRect(x, WAVE_Y - h, w, 2 * h, loud ? C_WAVE3 : C_WAVE);
      int core = loud ? h - 3 : h / 2;
      if (core > 1) canvas.fillRect(x, WAVE_Y - core, w, 2 * core, loud ? C_WAVE2 : C_WAVE3);
      int tip = loud ? 3 : 2;
      canvas.fillRect(x, WAVE_Y - h, w, tip, C_WAVE2);
      canvas.fillRect(x, WAVE_Y + h - tip, w, tip, C_WAVE2);
    }
  }

  canvas.fillRect(0, FLOOR_Y, SCREEN_W, SCREEN_H - FLOOR_Y, C_FLOOR);
  canvas.fillEllipse(CAT_X, CHAR_GROUND_Y - 1, CHAR_BODY_HALF_W + 7 + pose.lift, 5, C_SHADOW);

  // floating things
  canvas.setFont(&fonts::Font2);
  canvas.setTextDatum(textdatum_t::middle_center);
  for (auto& p : parts) {
    if (!p.alive) continue;
    int x = (int)p.x, y = (int)p.y;
    if (p.kind == P_NOTE) {
      canvas.fillEllipse(x, y, 5, 4, p.color);
      canvas.fillRect(x + 3, y - 16, 2, 16, p.color);
      canvas.fillTriangle(x + 4, y - 16, x + 11, y - 10, x + 4, y - 11, p.color);
    } else if (p.kind == P_NOTE2) {
      canvas.fillEllipse(x, y, 5, 4, p.color);
      canvas.fillEllipse(x + 13, y - 3, 5, 4, p.color);
      canvas.fillRect(x + 3, y - 17, 2, 17, p.color);
      canvas.fillRect(x + 16, y - 20, 2, 17, p.color);
      canvas.fillTriangle(x + 3, y - 17, x + 18, y - 20, x + 18, y - 16, p.color);
      canvas.fillTriangle(x + 3, y - 17, x + 3, y - 13, x + 18, y - 16, p.color);
    } else if (p.kind == P_ZZZ) {
      canvas.setTextColor(p.color);
      canvas.setTextSize(1.0f + 1.5f * (p.age / p.life));
      canvas.drawString("z", x, y);
    } else if (p.kind == P_HEART) {
      canvas.fillCircle(x - 4, y, 5, p.color);
      canvas.fillCircle(x + 4, y, 5, p.color);
      canvas.fillTriangle(x - 9, y + 2, x + 9, y + 2, x, y + 12, p.color);
    }
  }

  // words in the top-left corner
  canvas.setTextSize(1);
  canvas.setTextColor(C_WORDS);
  canvas.setTextDatum(textdatum_t::top_left);
  bool connected = b.everConnected && ((int32_t)(now - b.lastPacketMs) < 1500);
  if (!b.everConnected) canvas.drawString(TEXT_WAITING_FOR_LAPTOP, 6, 4);
  else if (!connected) canvas.drawString(TEXT_NO_SIGNAL, 6, 4);
  else if (b.playing && b.nowPlaying[0] && b.nowPlayingIsPic) nameLabelOn = true;   // drawn later, on top
  else if (b.playing && b.nowPlaying[0]) canvas.drawString(b.nowPlaying, 6, 4);
  else if (b.playing) canvas.drawString(TEXT_LISTENING, 6, 4);
  else if (b.mood == MOOD_SLEEPY) canvas.drawString(TEXT_ASLEEP, 6, 4);
  else if (b.mood == MOOD_DROWSY) canvas.drawString(TEXT_GETTING_SLEEPY, 6, 4);
  else canvas.drawString(TEXT_WAITING_FOR_MUSIC, 6, 4);
  if (now < b.petUntilMs) {
    canvas.setTextDatum(textdatum_t::top_right);
    canvas.drawString(TEXT_PETTED, SCREEN_W - 6, 4);
  }

  drawBubble(now);
}

// The speech bubble, to the right of the cat's head: 0 = see-through, 1 = ink, 2 = paper
void drawBubble(uint32_t now) {
  Brain& b = brain;
  bubbleRows = 0;
  if (!b.message[0] || now >= b.messageUntilMs) return;
  bubble.fillScreen(0);
  bubble.setFont(&fonts::FreeSansBold9pt7b);
  char lines[6][28];
  int n = b.messageIsPic ? 0 : wrapLines(b.message, lines, 6, 94);
  const int bx = 16, bw = BUB_W - bx - 2, lh = 17, bh = 10 + (b.messageIsPic ? msgPic.h : n * lh);
  bubble.fillRoundRect(bx, 0, bw, bh, 9, 1);
  bubble.fillRoundRect(bx + 2, 2, bw - 4, bh - 4, 8, 2);
  bubble.fillTriangle(bx + 2, 24, bx - 14, 40, bx + 2, 36, 1);       // the little tail pointing at the cat
  bubble.fillTriangle(bx + 3, 27, bx - 9, 37, bx + 3, 34, 2);
  bubble.setTextColor(1);
  bubble.setTextDatum(textdatum_t::top_left);
  for (int i = 0; i < n; i++) bubble.drawString(lines[i], bx + 7, 6 + i * lh);
  if (b.messageIsPic)                              // the laptop's picture of the words
    for (int y = 0; y < msgPic.h; y++)
      for (int x = 0; x < msgPic.w; x++) {
        int lv = picLevel(msgPic, x, y);
        if (lv) bubble.drawPixel(bx + 7 + x, 5 + y, lv == 3 ? 1 : (lv == 2 ? 4 : 3));
      }
  bubbleRows = bh > 42 ? bh : 42;
}

// ---------- put the cat on top of the scene ----------
// Draws one layer (a tail, body or head picture) into screen rows y0 .. y0+rows-1.
static void blendLayer(int y0, int rows, int frame, int dx, int dy, uint16_t* out) {
  const int fx = FRAME_X[frame] + dx, fy = FRAME_Y[frame] + dy, fw = FRAME_W[frame], fh = FRAME_H[frame];
  for (int y = y0; y < y0 + rows; y++) {
    int cy = y - fy;
    if (cy < 0 || cy >= fh) continue;
    uint16_t* o = out + (y - y0) * SCREEN_W;
    const uint8_t* run = CAT_DATA + CAT_ROW_START[FRAME_ROW0[frame] + cy];
    int x = fx;
    const int xEnd = fx + fw;
    while (x < xEnd) {
      uint8_t n = run[0], idx = run[1];
      run += 2;
      if (idx) {
        uint16_t c = catPal565[idx];
        uint8_t a = CAT_PAL_ALPHA[idx];
        int i0 = x < 0 ? -x : 0, i1 = (x + n > SCREEN_W) ? SCREEN_W - x : n;
        if (a == 255) for (int i = i0; i < i1; i++) o[x + i] = c;
        else          for (int i = i0; i < i1; i++) o[x + i] = blend565(c, o[x + i], a);
      }
      x += n;
    }
  }
}

// The visualiser, drawn into one screen row, only where the background shows
// (so the words, notes, hearts and the cat stay in front of it).
static inline uint8_t sceneColorAt(const uint8_t* src, int x) {
  uint8_t v = src[x >> 1];
  return (x & 1) ? (v & 0x0F) : (v >> 4);
}
static void drawSpectrumRow(int y, uint16_t* o, const uint8_t* src) {
  // the soft glow behind the cat
  if (glowR > 0 && glowLUT[0] > 2) {
    int dy = y - GLOW_Y;
    if (dy > -glowR && dy < glowR) {
      int r2 = glowR * glowR, w = (int)sqrtf((float)(r2 - dy * dy));
      int x0 = CAT_X - w < 0 ? 0 : CAT_X - w, x1 = CAT_X + w > SCREEN_W ? SCREEN_W : CAT_X + w;
      for (int x = x0; x < x1; x++) {
        if (sceneColorAt(src, x) != C_BG) continue;
        int dx = x - CAT_X, q = ((dx * dx + dy * dy) << 6) / r2;
        uint8_t a = glowLUT[q > 64 ? 64 : q];
        if (a) o[x] = blend565(glowColor, o[x], a);
      }
    }
  }
  if (y < FLOOR_Y) {
    // the bars, standing on the floor
    int h = FLOOR_Y - y;                         // 1 = just above the floor
    if (h > BAR_MAX + 3) return;
    bool gap = BARS_BLOCKS && (h % SEG) == 0;    // the thin line between blocks
    for (int k = 0; k < NB; k++) {
      uint16_t col;
      if (h <= barPx[k] && !gap) col = barGrad[h];
      else if (BARS_CAPS && capPx[k] > 3 && h > capPx[k] && h <= capPx[k] + 2) col = capColor;   // the cap
      else continue;
      int xl = SPEC_LEFT - (k + 1) * BAR_STEP, xr = SPEC_RIGHT + k * BAR_STEP + 1;
      for (int i = 0; i < BAR_W; i++) {
        if (sceneColorAt(src, xl + i) == C_BG) o[xl + i] = col;
        if (sceneColorAt(src, xr + i) == C_BG) o[xr + i] = col;
      }
    }
  } else if (BARS_REFLECTION) {
    // their reflection on the floor, fading out
    int h = y - FLOOR_Y + 1;
    if (BARS_BLOCKS && (h % SEG) == 0) return;
    uint8_t a = (uint8_t)(120 * (SCREEN_H - y) / (SCREEN_H - FLOOR_Y));
    for (int k = 0; k < NB; k++) {
      if (h > barPx[k]) continue;
      uint16_t col = barGrad[h];
      int xl = SPEC_LEFT - (k + 1) * BAR_STEP, xr = SPEC_RIGHT + k * BAR_STEP + 1;
      for (int i = 0; i < BAR_W; i++) {
        uint8_t cl = sceneColorAt(src, xl + i), cr = sceneColorAt(src, xr + i);
        if (cl == C_FLOOR || cl == C_SHADOW) o[xl + i] = blend565(col, o[xl + i], a);
        if (cr == C_FLOOR || cr == C_SHADOW) o[xr + i] = blend565(col, o[xr + i], a);
      }
    }
  }
}

// Fills "out" with screen rows y0 .. y0+rows-1: background, visualiser, then tail, body and head.
void composeRows(int y0, int rows, const Pose& p, uint16_t* out) {
  const uint8_t* scene = (const uint8_t*)canvas.getBuffer();
  for (int y = y0; y < y0 + rows; y++) {
    uint16_t* o = out + (y - y0) * SCREEN_W;
    const uint8_t* src = scene + y * (SCREEN_W / 2);   // 2 pixels per byte
    for (int x = 0; x < SCREEN_W; x += 2) {
      uint8_t v = src[x >> 1];
      o[x] = pal565[v >> 4];
      o[x + 1] = pal565[v & 0x0F];
    }
    if (VISUALIZER == 1) drawSpectrumRow(y, o, src);
  }
  const int8_t* an = BODY_ANCHOR + (p.body - F_BODY_L0) * 4;   // where the neck and tail base are
  blendLayer(y0, rows, p.tail, an[2], an[3] + p.lift, out);
  blendLayer(y0, rows, p.body, 0, p.lift, out);
  blendLayer(y0, rows, p.head, an[0], an[1] + p.headDy + p.lift, out);
  // the piece's name, drawn by the laptop, in the top-left corner
  if (nameLabelOn) {
    const uint16_t ink = pal565[C_WORDS];
    for (int y = y0; y < y0 + rows; y++) {
      int ny = y - 4;
      if (ny < 0 || ny >= namePic.h) continue;
      uint16_t* o = out + (y - y0) * SCREEN_W + 6;
      for (int x = 0; x < namePic.w; x++) {
        int lv = picLevel(namePic, x, ny);
        if (lv) o[x] = lv == 3 ? ink : blend565(ink, o[x], lv * 85);
      }
    }
  }
  // the speech bubble goes on top of everything
  if (bubbleRows > 0) {
    const uint8_t* bb = (const uint8_t*)bubble.getBuffer();
    for (int y = y0; y < y0 + rows; y++) {
      int by = y - BUB_Y;
      if (by < 0 || by >= bubbleRows) continue;
      uint16_t* o = out + (y - y0) * SCREEN_W + BUB_X;
      const uint8_t* src = bb + by * (BUB_W / 2);
      for (int x = 0; x < BUB_W; x++) {
        uint8_t v = (x & 1) ? (src[x >> 1] & 0x0F) : (src[x >> 1] >> 4);
        if (v) o[x] = bubbleInk[v <= 4 ? v : 1];
      }
    }
  }
}
// ---- BRAIN END ----


// ======================= THE BOARD ITSELF =======================

// The RGB light on the back of the board. It turns ON when the pin is LOW, so the
// brightness is written upside down (255 = off). Dimmed smoothly with PWM.
static const int LED_R = 4, LED_G = 16, LED_B = 17;

static void ledBegin() {
#if defined(ESP_ARDUINO_VERSION) && ESP_ARDUINO_VERSION >= ESP_ARDUINO_VERSION_VAL(3, 0, 0)
  ledcAttach(LED_R, 5000, 8); ledcAttach(LED_G, 5000, 8); ledcAttach(LED_B, 5000, 8);
#else
  ledcSetup(0, 5000, 8); ledcSetup(1, 5000, 8); ledcSetup(2, 5000, 8);
  ledcAttachPin(LED_R, 0); ledcAttachPin(LED_G, 1); ledcAttachPin(LED_B, 2);
#endif
}
static void ledWrite(int pin, int ch, uint8_t v) {
  // even steps to the eye, then upside down for this light
  int duty = 255 - (int)lroundf(255 * powf(v / 255.0f, 2.2f) * LED_BRIGHTNESS / 255.0f);
#if defined(ESP_ARDUINO_VERSION) && ESP_ARDUINO_VERSION >= ESP_ARDUINO_VERSION_VAL(3, 0, 0)
  (void)ch; ledcWrite(pin, duty);
#else
  (void)pin; ledcWrite(ch, duty);
#endif
}
static void showLed(uint8_t r, uint8_t g, uint8_t b) {
  static int last = -1;
  int key = (r << 16) | (g << 8) | b;
  if (key == last) return;
  last = key;
  ledWrite(LED_R, 0, r); ledWrite(LED_G, 1, g); ledWrite(LED_B, 2, b);
}

// Messages from the laptop, one per line:
//   L,63,1,40,<bars>   sound level 0-100, music 0/1, sway 0-100, spectrum bars (about 47 a second)
//   SB,w,h,<base64>    a picture of the next speech bubble's words (any language)
//   S,That was lovely! the cat says this in a speech bubble
//   NB,w,h,<base64>    a picture of the piece's name
//   N,Chopin - Nocturne the piece you're playing (shown in the top-left corner)
//   ?                  the laptop asks if we're here; we answer "MEOW" and the character's name
static char lineBuf[4096];                         // big enough for a picture of words
static uint16_t lineLen = 0;

static void handleLine(const char* text, uint32_t now) {
  if (text[0] == '?') { Serial.print("MEOW "); Serial.println(CHAR_NAME); return; }   // hello, and the character's name
  if (text[0] == 'S' && text[1] == 'B' && text[2] == ',') { onPicture(msgPic, text + 3, now); return; }
  if (text[0] == 'N' && text[1] == 'B' && text[2] == ',') { onPicture(namePic, text + 3, now); return; }
  if (text[0] == 'S' && text[1] == ',') { onMessage(text + 2, now); return; }
  if (text[0] == 'N' && text[1] == ',') { onNowPlaying(text + 2, now); return; }
  int wave, music, sway;
  if (text[0] == 'L' && sscanf(text, "L,%d,%d,%d", &wave, &music, &sway) == 3) {
    const char* bars = nullptr;                    // the bars come after the 4th comma (if any)
    int commas = 0;
    for (const char* q = text; *q; q++) if (*q == ',' && ++commas == 4) { bars = q + 1; break; }
    onLevelPacket(wave, music, sway, bars, now);
  }
}

static void readLaptop(uint32_t now) {
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\n' || c == '\r') {
      if (lineLen > 0) { lineBuf[lineLen] = 0; handleLine(lineBuf, now); lineLen = 0; }
    } else if (lineLen < sizeof(lineBuf) - 1) {
      lineBuf[lineLen++] = c;
    } else {
      lineLen = 0;   // too long: garbage, start over
    }
  }
}

// The picture is sent to the screen in strips, 24 rows at a time.
static const int STRIP_ROWS = 24;
static uint16_t strip[SCREEN_W * STRIP_ROWS];

void setup() {
  Serial.setRxBufferSize(8192);       // room for the pictures of words while the screen is drawing
  Serial.begin(115200);
  if (MUSIC_LED) {
    ledBegin();
    showLed(0, 0, 0);
  }

  if (!tft.init()) {
    // The screen wasn't recognised. Try BOARD_TYPE 1 or 2 in config.h.
    Serial.println("Screen not found. Try BOARD_TYPE 1 or 2.");
    pinMode(LED_R, OUTPUT);
    while (true) { digitalWrite(LED_R, LOW); delay(300); digitalWrite(LED_R, HIGH); delay(300); }
  }
  tft.setRotation(SCREEN_ROTATION);
  tft.setBrightness(BRIGHTNESS);

  canvas.setColorDepth(4);           // the background: 16 colors, small enough to fit in memory
  if (!canvas.createSprite(SCREEN_W, SCREEN_H)) {
    tft.fillScreen(TFT_RED);
    tft.drawString("Not enough memory", 10, 10);
    while (true) delay(1000);
  }
  canvas.createPalette();
  setupCat(millis());
  Serial.print("MEOW "); Serial.print(CHAR_NAME); Serial.println(" ready");
}

void loop() {
  static uint32_t lastMs = millis();
  static uint32_t lastTouchCheck = 0;

  uint32_t now = millis();
  float dt = (now - lastMs) / 1000.0f;
  lastMs = now;
  if (dt > 0.1f) dt = 0.1f;

  readLaptop(now);

  // Touch the screen to pet the cat
  if (now - lastTouchCheck > 60) {
    lastTouchCheck = now;
    int32_t tx, ty;
    if (tft.getTouch(&tx, &ty)) petCat(now);
  }

  updateBrain(dt, now);
  Pose pose = pickPose(now);
  drawScene(now, pose);
  tft.startWrite();
  for (int y = 0; y < SCREEN_H; y += STRIP_ROWS) {
    composeRows(y, STRIP_ROWS, pose, strip);
    tft.pushImage(0, y, SCREEN_W, STRIP_ROWS, (const lgfx::rgb565_t*)strip);
  }
  tft.endWrite();

  // the screen's backlight: dims slowly while the cat sleeps
  static int lastBacklight = -1;
  int bl = (int)lroundf(brain.backlight);
  if (bl != lastBacklight) { tft.setBrightness(bl); lastBacklight = bl; }

  if (MUSIC_LED) showLed(brain.ledR, brain.ledG, brain.ledB);
}
