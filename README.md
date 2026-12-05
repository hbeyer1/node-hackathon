# node-hackathon

Hand-tracked live music. Current state: a single-page latency demo.

## Demo (`index.html`)

- A soft colour orb on a white screen; your hands show up as a 3D relief pushing through it.
- Pinch thumb + index to play a note. Each hand is its own voice (left hand is an octave lower).
- Controls per hand: height = pitch, finger openness = brightness, distance to camera = dry vs. spacious,
  tilt = shimmer and vibrato, left/right = pan.
- Tap the screen to play directly, as a touch-latency baseline.
- The top-left readout shows camera fps, inference time, frame age and audio output latency.

### Looks

The **Look** button cycles the visual design (and syncs it to every connected screen); `&look=water` etc. picks one
in the link. Sonic sends clean rings out from the middle that follow the sound and that hands distort; Glass, Water
and Pulse light a simulated water surface with glassy reflections; Caustics is sunlight
off pool water; Orb is the original light design. Touching or dragging on any screen disturbs the surface.

### Phone as camera, separate screen

Open the same page on two devices with the same room code:

- Phone: `?role=cam&room=node` — runs the camera and hand tracking, sends the hand landmarks.
- Screen: `?role=view&room=node` — draws the visuals and plays the sound. Any number of screens can join.
  It starts by itself; if the browser blocks sound, one key press or click on that device unlocks it.

The devices talk directly over WebRTC (PeerJS), using PeerJS's public server only to find each other, so
there is no backend to deploy. `&peer=host:port` points both at a self-hosted PeerJS server instead.
Without a `role` the page offers all three modes, including everything on one device (`?role=solo`).

It is one static file (MediaPipe hand tracking + Web Audio + a WebGL shader). The camera needs HTTPS or
`localhost`, so serve it from any HTTPS static host, or locally with `python3 -m http.server`.
