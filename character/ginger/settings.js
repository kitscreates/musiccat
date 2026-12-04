// =============================================================================
//  The ginger cat. Change anything here, then run (in the character folder):
//      node make_character.js ginger
//  and upload MusicCat.ino again.
//
//  Positions are [x, y] in the drawings' own pixels: x counts from the left
//  edge, y counts down from the top edge. Open guide.png to see every
//  position marked on the drawing. preview.png shows each mood.
//  Colors are web colors, like "#E5739F".
// =============================================================================
module.exports = {

  // The name the laptop page uses ("Connect Ginger"). "Cat" shows as "the cat".
  name: "Ginger",

  // The drawings, in this folder. Export them all from the same canvas size,
  // with see-through backgrounds, as .svg or .png.
  body: "body.svg",           // everything below the head: body, legs, paws (no tail, no head)
  head: "head.svg",           // the head WITHOUT eyes (they're drawn from the settings below, so they can blink)
  front: "head-front.svg",    // things on top of the eyes, like whiskers or glasses. null if there are none

  // How big it is on the screen: 1 = one drawing pixel per screen pixel.
  // The screen is 320 x 240. Leave some room above the head.
  size: 0.55,

  // The middle of the bottom of the feet. It stands here, and leans from here when it sways.
  feet: [172, 378],

  // Where the head joins the body. The head tilts and bobs around this point.
  neck: [168, 172],

  eyes: {
    draw: true,                   // false if your head drawing has its own eyes (they won't blink or close then)
    left: [128.9, 122.3],         // the middle of each eye
    right: [207.9, 122.3],
    halfWidth: 24.9,              // half an eye's width
    halfHeight: 19.1,             // half its height
    tilt: 5.8,                    // degrees: the left eye turns this way, the right eye the other way
    color: "#FFFFFF",             // the whites of the eyes
    pupilColor: "#1A1A1A",
    pupilHalfWidth: 9,
    pupilHalfHeight: 13,
    pupilShiftLeft: [7.3, -1.5],  // how far each pupil sits from the middle of its eye
    pupilShiftRight: [-5.7, -1.5],//   (pointing them inward makes it look at you)
    closedColor: "#3B1E0E",       // the curved line of a closed, blinking or happy eye
    eyelidColor: "#E5893B",       // the eyelids when it gets sleepy (usually the face's color)
    eyelidEdgeColor: "#3B1E0E",   // the line along the edge of the eyelids
  },

  blush: {                        // pink cheeks when it's petted or says something nice
    on: true,
    left: [110, 146],             // the middle of each cheek
    right: [226, 146],
    halfWidth: 13,
    halfHeight: 6.5,
    color: "#F0607F",
    opacity: 0.8,                // 1 = solid, 0 = invisible
  },

  tail: {
    on: true,                     // false for no tail
    color: "#E5893B",
    thickness: 18,
    outlineColor: "#3B1E0E",      // a darker edge around the tail (leave it out for none)
    outlineWidth: 2.5,
    // A smooth line through these points, starting where the tail joins the body
    // and ending at the tip. Use as many points as you like (at least 2).
    points: [[116, 304], [102, 302], [80, 283], [63, 259], [45, 236], [29, 220], [19, 214], [9, 215]],
    swish: 14,                    // how far it swings side to side while vibing (degrees)
    curl: 11,                     // how much it curls as it swings
    asleepAngle: -46,             // how far it turns down when asleep, in degrees (minus = to the left)
  },
};
