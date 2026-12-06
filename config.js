// Every gesture mapping and threshold in one place. Edit, save, reload the page.
// Distances are in torso lengths (shoulder line to hip line), so they don't change with distance to the phone.
// Heights run 0 (arm hanging) … ~0.5 (shoulder height) … 1 (straight up).
export const CONFIG = {
  build: 22,           // shown on the readouts next to the page's own number; raise both together
  // ---- soft foundation and an alternative to the celesta ----
  subBass: {
    on: true,           // a centred sub + warm, broad upper body follow each pad root; no reverb
    gain: 0.2,
    body: 0.85,         // rounded octave body; 0 = just the deep sine foundation
    width: 0.65,        // spread only the quiet upper layer; the deep bass always stays mono
    attackS: 0.3,
    releaseS: 0.5,
  },
  piano: {
    on: true,           // fourth band plays felt-piano chords; Keys button or &piano=0 restores celesta
    minGapS: 0.35,      // prevents rapid hand changes from stacking a dense wall of chords
  },
  // ---- several people in the room ----
  // The person nearest the phone (the one who looks biggest) leads: full loudness, and their gestures count.
  // Everyone else plays quietly in the background with their own voice and instrument.
  people: {
    on: true,          // false = follow one person only, as before
    max: 6,            // most people at once (the model finds at most 6)
    mains: 2,          // how many of the nearest people are drawn full size; everyone else is a smaller, fainter silhouette
    backSize: [0.4, 0.75], // size of a background silhouette: [furthest away, almost as near as the leader] (1 = full size)
    backGlow: [0.3, 0.7],  // how strongly a background silhouette shows, same order (1 = as strong as a main figure)
    spread: 0.3,       // how far left and right of the middle the figures stand on screen (0.5 = to the edges)
    backLevel: 0.25,   // loudness of everyone but the nearest person (0 = silent, 1 = as loud as the nearest)
    backGestures: false, // true = people in the background can also kick, crouch, record and steer the chords
    frontMargin: 0.2,  // someone must look this much bigger (0.2 = 20%) than the current nearest to take over
    fadeS: 0.5,        // seconds to fade between loud and background when the nearest person changes
    confirmFrames: 3,  // a new person must be seen this many frames in a row before they can play
    goneMs: 1500,      // someone not seen for this long has left
    matchDist: 1.5,    // how far (in their torso lengths) someone may move between two frames and stay the same player
  },
  // ---- how the phone reaches the screen ----
  net: {
    // Off: the devices use the direct link only. true (or &relay=1 on BOTH links) also sends every frame through
    // the public MQTT relays below, for networks where the direct link fails (mobile data). &relay=0 = off.
    relay: false,
    relays: ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'],
    mqttLib: 'https://unpkg.com/mqtt@5.17.0/dist/mqtt.min.js',
  },
  // ---- body tracking on the phone: the detection size follows how big the person looks ----
  tracking: {
    autoSize: false,   // true (or &autosize=1 on the phone link) = shrink the picture for people close to the phone
    torsoMaxPx: 85,    // torso longer than this in the detection picture → use a smaller picture (near person)
    torsoMinPx: 38,    // …shorter than this → use a larger picture (far person)
    missFrames: 6,     // nobody found for this many frames → try the next size
    holdMs: 400,       // a joint that drops out is still used for this long (at half confidence or better)
  },
  // ---- smoothing: [steadiness when still (Hz, lower = steadier, slower), quickness when moving (higher = less lag)] ----
  smooth: {
    arm: [1.5, 1.0],   // the wrists: note height and arm speed
    body: [2, 1.0],    // hips and shoulders, which everything is measured against
    torso: [0.5, 0.2], // torso length (the unit of all distances): changes slowly
    figure: [1.5, 0.8],// the figure drawn on screen
    attackS: 0.035,    // seconds for a note to come in once the arm moves (was 0.06)
    releaseS: 0.7,     // …and to fade once it stops
  },
  // ---- arm movement → loudness ----
  move: {
    min: 0.4,          // arm speed (torso lengths / s) where sound starts (link option &movemin= overrides)
    full: 2.5,         // …and the extra speed where it is at full loudness (&movefull=)
  },
  // ---- right hand up/down → pitch ----
  pitch: {
    offset: 0.1,       // added to the wrist's height above the hips before scaling
    span: 2.2,         // torso lengths from the lowest note to the highest
  },
  // ---- right hand left/right → harmony (how far the hand is out from the body's midline) ----
  harmony: {
    xMin: 0.3,         // hand this close to the midline = calm, home chords
    xMax: 1.3,         // hand this far out = darkest chords
    smoothS: 0.3,      // seconds for the steering to follow the hand
  },
  // ---- left hand up/down → instrument (low to high: Strings, Flute, Harp, Piano/Celesta) ----
  bands: {
    edges: [0.25, 0.5, 0.75],  // heights of the borders between the 4 bands
    deadZone: 0.04,    // the hand must pass a border by this much before the band switches (no flicker)
    blendS: 0.15,      // seconds to crossfade from one instrument to the next
    leftArmPlays: false,       // true = the left arm also plays its own lower voice, as before
  },
  // ---- leg kick → drum, and it sets a beat going ----
  kick: {
    on: false,         // false = leg movement does nothing (the K key still starts the beat, for testing)
    reach: 0.22,       // how far one foot must leave its resting place, against the other foot (torso lengths)
    speed: 0.7,        // …while moving at least this fast (torso lengths / s), so a slow shuffle doesn't count
    minScore: 0.15,    // leg joints count from this confidence (legs are often seen worse than arms)
    restS: 1.2,        // seconds for a new stance to become the resting place
    refractoryMs: 250, // shortest time between two kicks
    gain: 0.9,
  },
  // ---- the beat a kick starts: kick drum on every beat, bass on the chord's root in between, light hi-hat ----
  groove: {
    on: false,         // true = a kick (or the K key) starts the beat; false = no beat at all
    bars: 8,           // it runs this many bars (4 beats each) after the last kick, fading over the final bar
    kick: 0.7,         // loudness of the kick drum
    bass: 0.3,         // …of the bass
    hat: 0.06,         // …of the hi-hat
  },
  // ---- crouch → drop ----
  crouch: {
    on: false,         // false = crouching does nothing: no sweep, rumble, muffling or hit
    down: 0.4,         // 0..1: this deep = crouched
    up: 0.2,           // …and back above this = standing again (fires the hit)
    fullDrop: 1.0,     // shoulders this far below standing (torso lengths) = depth 1
    kneeWeight: 0.8,   // how much "knees up at the hips" counts when the knees are seen (0 = shoulders only)
    baseS: 0.8,        // seconds for a lower shoulder height to become the new standing height
    maxHoldS: 8,       // a crouch held longer than this is taken as the new standing height (no hit)
    filterHz: 350,     // how far the sound is muffled at the bottom of the crouch
    rumble: 0.5,       // loudness of the low rumble while crouched
    fallGain: 0.5,     // loudness of the falling sweep on the way down
    hitGain: 0.9,      // loudness of the hit on standing up
  },
  // ---- both hands together, then let go → record a loop; keep holding → clear all loops ----
  loop: {
    on: false,         // false = no loop recording (holding the hands together still stops the beat)
    together: 0.5,     // wrists closer than this = "hands together"
    holdMs: 250,       // together for this long arms it; letting go then starts the recording
    clearMs: 1800,     // still together after this long: all loops are cleared instead
    beats: 8,          // length of a loop (a tick sounds on each beat while recording)
    maxLayers: 4,      // a 5th loop fades the oldest out
    fadeS: 3,          // how long that fade takes
    level: 0.8,        // playback loudness against live playing
  },
  // ---- ambient: walking around with still arms ----
  ambient: {
    armActive: 0.08,   // arm movement (0..1) above this counts as "using the arms"
    idleMs: 1500,      // arms still for this long → the room position takes over the harmony
    walkMin: 0.15,     // walking speed (m / s) below which you count as standing
    walkFull: 1.2,     // walking speed (m / s) at which the pad is fully swelled
    padBoost: 0.6,     // extra pad loudness at that speed
    toneFront: 700,    // pad brightness (Hz) at the front of the room…
    toneBack: 2600,    // …and at the back
  },
  // ---- debug overlay ----
  debug: {
    on: false,         // show it from the start (&debug=1 on the link does the same)
    key: 'd',          // key that toggles it
  },
};
