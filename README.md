# node-hackathon

Body-tracked live music for a room: a phone watches the room, a computer plays the sound and the visuals.

Tracking and sound design follow [byjonny/humanintheloop](https://github.com/byjonny/humanintheloop); this repo adds
the visual looks below. Links, relative to wherever the page is hosted:

- Phone: `?role=cam&room=node`
- Computer: `?role=view&room=node`
- Everything on one device: `?role=solo`
- No camera, a stand-in figure plays (touch takes over): `?role=demo`

## The room

```
          left wall (y = 0): calm chords
        ┌───────────────────────────────────────┐
  phone ▶  Strings  │  Flute  │  Harp  │ Celesta │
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

- **Move your arms** to play, like bowing: the more an arm moves, the louder and brighter its voice; when it stops,
  the note fades. Walking around doesn't count, only the arms moving against the body.
- **Arm height** picks the note: hanging low = low, straight up = high. Notes snap to the current chord.
  Each arm is its own voice; the left arm plays lower.
- **Where you stand along the room (z)** picks the instrument: Strings (violin / cello), Flute, Harp, Celesta from
  front to back, crossfading over a metre at each border.
- **Where you stand across the room (y)** steers the harmony: near the left wall the chords stay calm and at home,
  near the right wall they get darker (borrowed chords). A string pad plays the chords, a new one every 3 s,
  or already on the next beat (after at least 1.5 s) when you have walked far across the room, picked by a small algorithm (which chords naturally follow, how close each is to what you ask for, how smoothly
  the voices move). With nobody in the room the harmony drifts home.
- All sound is synthesized in the browser (Web Audio), no samples.
- On the computer, touch / mouse plays the right arm without a camera (up/down = height, moving = loudness,
  left/right = chords). "Sound: Room" can be switched to one fixed instrument.
- With Stats on, the readout shows the phone (fps, inference, frame age, network) and the end-to-end latency,
  and a small map shows the zones, the phone and where you stand.

## Looks

The **Look** button on the computer cycles the visual design; `&look=glass` etc. picks one in the link.

- **Sonic** (default): clean rings travel out from the middle of a soft circle of the harmony's two colours on a white
  page, their height
  following the sound;
  they bend a white light seen through them. Moving arms pull the rings and the light towards them, like a lens.
- **Glass**, **Water**, **Pulse**: a simulated water surface lit with glassy reflections and colour fringes; the
  wrists drag wakes through it.
- **Caustics**: a drifting net of warm light, like sun off pool water.
- **Cymatics**: a dish of dark, thick oil under a ring lamp. Each arm's note makes the oil slowly stand in a symmetric
  pattern, like a bowl on a speaker: higher notes give finer patterns, each chord a different petal count.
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
| `det` | phone | `512` | detection resolution (multiple of 32); `640` finds people further away, costs more GPU time |
| `fov` | phone | `67` (`106` with `lens=ultra`) | the camera's field of view across the long side of the picture, in degrees |
| `lens` | phone | `wide` | `ultra` = the iPhone's ultra-wide back camera: sees the whole 4 m width from 1.5 m in front of the phone (the normal one from 3 m), but people look half as big, so the far end is harder |
| `backend` | phone | `auto` | `auto` times WebGPU (iOS 26 Safari, Chrome) against WebGL on the first start and keeps the faster on that phone; `webgl` / `webgpu` force one |
| `facing` | phone | `environment` | `user` = use the front (selfie) camera |

The devices talk directly over WebRTC (PeerJS), using PeerJS's public server only to find each other, so
there is no backend to deploy. `&peer=host:port` points everything at a self-hosted PeerJS server instead.
Without a `role` the page offers all modes, including everything on one device (`?role=solo`).

It is one static page (MoveNet via TensorFlow.js + Web Audio + a WebGL shader) plus the model files in `models/`
(~9 MB, downloaded once per phone). The camera needs HTTPS or `localhost`, so serve it from any HTTPS static
host, or locally with `python3 -m http.server`.
