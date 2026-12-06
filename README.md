# node-hackathon

Body-tracked live music for a room: a phone watches the room, a computer plays the sound and the visuals.

Tracking and sound design follow [byjonny/humanintheloop](https://github.com/byjonny/humanintheloop); this repo adds
the visual looks below. Links, relative to wherever the page is hosted:

- Phone: `?role=cam&room=node`
- Computer: `?role=view&room=node`
- Everything on one device: `?role=solo`
- No camera, a stand-in figure plays (touch takes over): `?role=demo`
- Try the new piano chords without a camera: `?role=demo&sound=piano&stats=0`
- Phone remote (no camera or audio): `remote.html`

## Phone remote

Open the screen with `?role=view`, then use **Phone remote** to copy its link to another phone.
Everything joins the single shared **node** room automatically — no code entry or pairing step.
Keep just one sound/visual screen open so multiple screens do not play the same music.

The remote chooses any background and instrument, switches Bass on/off,
and adjusts bass volume from silent to the normal configured level. It stays silent and requests no camera.
The room screen still needs one local tap/key press to allow sound; a network command cannot bypass
the browser's audio permission.

**Try without a camera:** open `?role=demo&stats=0` on the screen and
`remote.html` on the phone. The demo plays itself while you change settings.
Local changes on the screen also update every connected remote.

Settings use the two public MQTT WebSocket relays in `config.js` independently of the optional camera
relay. Changes are acknowledged by the screen, retried briefly, deduplicated across both routes, and
never retained by the broker. Controls disable if the screen stops responding; reopening/reconnecting
the remote fetches the screen's current settings rather than replaying an old slider value.
Both devices need internet access to at least one of the same relays. A same-browser channel also
supports trying the screen and remote in two tabs. No new server or build step is required.

Protocol tests (Node 22+): `node --test tests/room-control.test.mjs`.

## Soft bass and piano chords

- **Bass: on/off** adds a deep, rounded bass under each harmony change, with a soft bloom and no reverb.
  It starts on: a stronger centred sine, a mellow triangle an octave up, and a quiet, gently detuned
  stereo body above that. Only the higher layer spreads out; the chest-weight low end stays mono.
  This replaces the earlier nasal harmonic stack rather than simply making that stack louder.
- **Piano** is the fourth instrument band, alongside Strings, Flute and Harp. Four recorded acoustic
  piano keys follow the current harmony, softened by the original preview's low-pass filter, gentle
  attack and decay, then the room's existing echo and reverb. Select it with Sound on the screen or
  Instrument on the remote; there is no separate piano switch.
- **Sound: Piano** fixes the right hand to piano chords; **Sound: Room** follows the left-hand bands.
  In the camera-free demo, drag up/down to change register and left/right to steer the harmony.

`config.js` has `subBass` (level, `body`, upper-body `width`, and envelopes) and `piano` (chord density).
Set `subBass.body` to `0` for just the deep sine, or `width` to `0` for a centred upper layer too.
No shimmer or tape effects are added
to the live room. The existing pad keeps playing; piano chords sit above it. Piano uses recorded Yamaha C5
keys from Alexander Holm's Salamander Grand Piano ([CC BY 3.0](https://creativecommons.org/licenses/by/3.0/));
see [sample credits](audio/piano/README.md). The 21 keys ship with the app (~1.4 MB), load before the screen
starts, and are cached by the browser. No sample CDN or synthesized-piano fallback is used. If a download
fails, the start screen reports it and lets you retry. Camera-only phones do not load piano recordings.
The other instruments and bass still use Web Audio synthesis; helpers live in `room-sound.js`.

To verify the additions, serve the repository and open `tests/room-sound.html`: deterministic offline
renders check root/register preservation, bass silence/bounds/cleanup, small-speaker-filtered output,
and piano-chord headroom/release. Filtered checks approximate bass roll-off; they are not hardware tests.

## The room

```
          left wall (y = 0): calm chords
        ┌───────────────────────────────────────┐
  phone ▶  Strings  │  Flute  │  Harp  │  Piano  │
 (0, 2) │        z: 0 m → 8 m along the room    │
        └───────────────────────────────────────┘
          right wall (y = 4 m): darker chords
```

- One phone stands in the middle of the front wall, held sideways (landscape), back camera looking down the
  room. It runs MoveNet MultiPose Lightning (TensorFlow.js, on the phone's GPU) and sends only 13 body keypoints
  (a few hundred bytes per frame) to the computer.
- MultiPose looks at the whole picture at 512 px (`&det=640` for more), so it still finds people at the far end
  of the room. On photos of this room, shrunk to look further away, it found a person about 60 px tall; the
  single-person MoveNet Thunder needed twice that, and MediaPipe's BlazePose (which finds people through their
  face) missed people seen from behind.
- From that one view the computer works out where you stand (the direction the phone sees you in, and how big
  you look) and what your arms do. A second phone at the back wall can be added with `&cams=front,back`.

## Playing

**Several people can be in the room** (up to 6, `people` in `config.js`), walking in and out. The person nearest
the phone leads: they are at full loudness and their gestures count (kick, crouch, steering the chords). Everyone
else plays quietly in the background with their own right-hand voice and their own instrument. When someone else
comes clearly nearer, they take over with a short crossfade. The screen draws the two nearest people as figures and
shows everyone as a dot on the room map. With several people in view, everyone is placed from one phone.

Everything is measured against your own body (in torso lengths from the hips), so it works anywhere in the room.

- **Right hand plays.** Its height picks the note (hanging low = low, straight up = high), snapped to the current
  chord. The more the arm moves, the louder and brighter; when it stops, the note fades.
- **Right hand out to the side** steers the harmony: close to the body the chords stay calm and at home, far out
  they get darker.
- **Left hand height picks the instrument**, in 4 bands from low to high: Strings, Flute, Harp, Piano. A border
  only counts once the hand is clearly past it, so it doesn't flicker. The left arm itself is silent.
- Loop recording is **off** for now (`loop.on` in `config.js`); holding both hands together for about 2 s still
  stops the beat. When on: **both hands together, then let go** records a loop of what the right arm plays for 8 beats: a rising beep
  starts it, a tick marks each beat, a falling beep ends it, and a red bar shows the progress. It then repeats and
  follows the chords. Up to 4 loops; a fifth fades the oldest out. **Keep the hands together** (about 2 s) to clear
  all loops.
- Leg kicks are **off** for now (`kick.on` in `config.js`): leg movement does nothing. When on, a **leg kick**
  plays a drum and sets a beat going: a kick drum on every beat, a bass note on the chord's root in
  between and a light hi-hat, for 8 bars after the last kick (`groove` in `config.js`). Clearing the loops stops it.
  A kick is one foot leaving its resting place while the other stays; a small one is enough.
- The crouch is **off** for now (`crouch.on` in `config.js`). When on, **crouch**: going down plays a falling sweep, muffles the sound and brings up a rumble. Standing back up hits and
  opens the sound again. It is read from the shoulders dropping, so it works even when the legs are not seen.
- **Ambient**: when the arms are still for a moment, the room takes over. Where you stand across the room (left
  wall calm, right wall darker) steers the chords, walking swells the pad, and the back of the room is brighter.
- A string pad plays the chords, a new one every 3 s, picked by a small algorithm (which chords naturally follow,
  how close each is to what you ask for, how smoothly the voices move). With nobody in the room the harmony
  drifts home.
- All sound is synthesized in the browser (Web Audio), no samples.

### Tuning and testing

- **`config.js`** holds every mapping and threshold (band borders and dead zones, kick speed, crouch depth, loop
  length, ambient timing). Edit, save, reload.
- **Debug overlay**: the Debug button or the `D` key (or `&debug=1`) shows the tracked joints, the left hand's
  band and which gestures are firing, with the live values next to their thresholds.
- Without a camera: touch / mouse plays the right arm (up/down = height, moving = loudness, left/right = chords),
  `K` = kick, hold `C` = crouch, `L` = record a loop, `X` = clear all loops. "Sound: Room" can be switched to one fixed instrument.
- With Stats on, the readout shows the phone (fps, inference, frame age, network) and the end-to-end latency.

## Looks

The **Look** button on the computer cycles the visual design; `&look=glass` etc. picks one in the link.

- **Sonic** (default): clean rings travel out from the middle of a soft circle of the harmony's two colours on a white
  page, their height
  following the sound;
  they bend a white light seen through them. Moving arms pull the rings and the light towards them, like a lens.
- **Glass**, **Water**, **Pulse**: a simulated water surface lit with glassy reflections and colour fringes; the
  wrists drag wakes through it.
- **Caustics**: a drifting net of warm light, like sun off pool water.
- **Orb**: the original light design.

## Setting it up

Open the same page with the same room code. Both links start by themselves:

- Phone: `?role=cam&room=node` — shows its camera picture with the skeleton it finds, for aiming.
- Computer: `?role=view&room=node` — plays the sound and draws the visuals. If the browser blocks sound, one key
  press or click on the computer unlocks it.

Options on the links:

| Option | Where | Default | Meaning |
|---|---|---|---|
| `len`, `wid` | computer | `8`, `4` | room size in metres |
| `front` | computer | `0,2` | where the phone stands, as `z,y` in metres (it is aimed at the middle of the room) |
| `cams` | computer | `front` | which phones to listen to; `front,back` adds a phone `&cam=back` at the back wall |
| `movemin`, `movefull` | computer | `0.4`, `2.5` | arm speed (torso lengths per second) where sound starts / is at full; raise `movemin` if still arms make sound |
| `det` | phone | `512` | the largest detection resolution (multiple of 32); `640` finds people further away, costs more GPU time. |
| `autosize` | phone | off | `1` = the phone picks 256 / 384 / up to `det` by itself from how big the person looks (near people need a small picture). Experimental |
| `fov` | phone | `106` (`67` with `lens=wide`) | the camera's field of view across the long side of the picture, in degrees |
| `lens` | phone | `ultra` | the iPhone's ultra-wide (0.5x) back camera: sees the whole 4 m width from 1.5 m in front of the phone, and people near the phone stay small enough for the model. `wide` = the normal 1x camera: sees further, but loses people who stand close. A phone without an ultra-wide camera uses the normal one |
| `backend` | phone | `auto` | `auto` times WebGPU (iOS 26 Safari, Chrome) against WebGL on the first start and keeps the faster on that phone; `webgl` / `webgpu` force one |
| `facing` | phone | `environment` | `user` = use the front (selfie) camera |

The devices talk directly over WebRTC (PeerJS), using PeerJS's public server only to find each other, so
there is no backend to deploy. Because that pairing and the direct link can fail on mobile data, `&relay=1` on both links
(or `net.relay` in `config.js`) also sends every frame through public MQTT relays; the screen takes whichever
copy arrives first. It is off by default. `&peer=host:port` points everything at a self-hosted PeerJS server instead.
Stats start hidden by default. Use the **Stats** button or `&stats=1` to show them;
`&ui=0` also hides the buttons and all labels, for a screen nobody can tap.

Without a `role` the page offers all modes, including everything on one device (`?role=solo`).

It is one static page plus `config.js` (MoveNet via TensorFlow.js + Web Audio + a WebGL shader) plus the model files in `models/`
(~9 MB, downloaded once per phone). The camera needs HTTPS or `localhost`, so serve it from any HTTPS static
host, or locally with `python3 -m http.server`.
