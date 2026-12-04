/* =========================================================================
   PERSONALITY: what your character says, and what this page calls it.

   Change any words in quotes. Add or remove lines (keep the commas between them).
   In the lines, {c} becomes the composer and {t} the piece's title.
   Lines are dealt like cards, so it doesn't say the same thing twice in a row.
   This block is also at the top of music-listener.html, so you can change it there
   with a text editor. Or change it here and run build.py to make a new page.
   ========================================================================= */
const PERSONALITY = {

  // What this page calls your character, like "Ginger" or "the dog".
  // Leave it "" to use the name in the character's settings.js
  // (the board tells the page when you connect). Until then it's "the cat".
  name: "",

  // When it recognises the piece you're playing
  noticedComposer: [
    "Ooo, is that {c}? I love this piece!",
    "Wait... is this {c}? My favourite!",
    "Ooh, {c}! I love this one!",
    "Is that {c}? Keep going!",
    "{c}?! You have great taste!",
    "Oh! I know this one. It's {c}!",
    "Mmm, {c}. This one's so pretty!",
    "Ooo, {c}! Play it all for me?",
    "Is this {c}? I'm all ears!",
    "{c}! This piece makes me purr.",
    "I'd know that {c} anywhere!",
    "Hey, that's {c}! Sooo good!",
    "Ooo, {c}? My tail is swishing!",
    "{c} time? Yes please!",
    "Is that {c}? I'm getting chills!",
  ],
  noticedTitle: [                  // for pieces with no composer (like ones you teach it)
    "Ooo, is that {t}? I love this one!",
    "{t}! My favourite!",
    "Wait, is this {t}? Yay!",
    "Ooh, {t}! Keep going!",
    "I know this one! {t}!",
  ],
  noticedNoName: [                 // a piece with a name too long to say
    "Ooo, I know this song! I love it!",
    "Ooh, this one! My favourite!",
    "Wait, I know this! Keep going!",
  ],

  // When you stop, after playing for at least 12 seconds
  praiseComposer: [
    "That was so good, I love {c}!",
    "Bravo! {c} would be proud!",
    "Wow! I love {c}!",
    "So beautiful! More {c} please!",
  ],
  praiseTitle: [
    "That was so good! I love {t}!",
    "{t}! My favourite!",
    "Wow, {t} sounded lovely!",
  ],
  praiseNoName: [
    "That was so good! I love that song!",
    "My favourite song! Play it again?",
  ],
  praiseUnknown: [                 // it didn't recognise the piece
    "That was so good! Play it again?",
    "Wow, that was beautiful!",
    "Bravo! More please!",
    "I could listen to you all day!",
  ],

  // After you teach it a piece
  learned: "Got it! I'll remember {t}!",
  learnedLongName: "Got it! I'll remember that one!",

  // At the end of the test button's pretend music
  demo: "That was so good, I love Brahms!",

  // Everyday tunes get their own lines (the names must match the tunes it knows)
  special: {
    "Happy Birthday": {
      noticed: ["Happy birthday!! Is it someone's birthday today?", "Ooo, Happy Birthday! Whose birthday is it?", "A birthday?! Happy birthday!"],
      praise: ["Happy birthday to you! Meow meow!", "Best birthday song ever! Is there cake?"] },
    "Jingle Bells": {
      noticed: ["Jingle Bells! Is it Christmas already?", "Ooo, Jingle Bells! So festive!"],
      praise: ["Jingle all the way! Meow!", "That was so festive! I love it!"] },
    "Twinkle Twinkle Little Star": {
      noticed: ["Twinkle twinkle! I love this one!", "Ooo, Twinkle Twinkle Little Star!"],
      praise: ["How I wonder what you are! So pretty!", "Twinkle twinkle! That was lovely!"] },
    "Mary Had a Little Lamb": {
      noticed: ["Mary had a little lamb! I know this one!", "Ooo, Mary Had a Little Lamb!"],
      praise: ["A little lamb! That was so cute!", "I love that one! Play it again?"] },
    "Scales": {
      noticed: ["Ooh, scales! Practice makes purr-fect!", "Scales! Good warm-up!", "Practising scales? So diligent!"],
      praise: ["Great practice! Your fingers are so fast!", "Nice scales! Now play me a song?"] },
    "Arpeggios": {
      noticed: ["Ooh, arpeggios! Nice warm-up!", "Arpeggios! So smooth!"],
      praise: ["Lovely arpeggios! Now a song?", "Great practice! So smooth!"] },
    "Ode to Joy": {
      noticed: ["Ooo, Ode to Joy! I love Beethoven!", "Is that Ode to Joy? So joyful!"],
      praise: ["So joyful! Beethoven would be proud!", "That was pure joy! I love Beethoven!"] },
  },
};
