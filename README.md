<p align="center"><img src="public/brand/logo-stacked-color.svg" alt="EduMinds" height="120" /></p>

# EduMinds

**A circuit workshop on your table, in augmented reality.**

Print one sheet of paper, put it on a table, point your phone at it. A workshop opens on the sheet, with resistors, LEDs, fuses, batteries and more. Pinch a part in the air, drop it on the mat, pull a wire from one terminal to another, and watch the current flow. Wire a resistor too small and the LED burns out, right there, like it would on a real bench.

It is made for students learning electronics, and for teachers who want guided practical work (TP) that checks itself.

## What it does

- **Virtual workshop.** The only physical thing is the mat: four black corner codes on a sheet of paper. The phone finds them and anchors the workshop to the table. Every component is digital. The workshop is as big as the mat, from an A4 sheet to a whole desk, and the parts stay a comfortable size.
- **Hand control.** Move parts by pinching thumb and index in front of the camera. Pinch a terminal to draw a wire. No screen taps needed.
- **A real simulation.** Voltage, current, heat and failures are calculated live: LEDs that light or burn, fuses that blow, diodes that block, bulbs that glow.
- **Guided TP.** Six lessons so far (a seventh is coming), each with steps the app verifies on its own. Progress is saved.
- **Teacher tools.** Teachers can write their own TP and follow a class. VR mode (split screen for a cardboard headset) is part of the Pro plan. Billing is a demo: nothing is charged.
- **An installable app.** It works as a PWA: add it to your home screen, use it full screen, even offline. Portrait and landscape.

## Try it

```bash
npm install
npm run dev          # http://127.0.0.1:5173, or "Voir une démonstration" if you have no mat
npm run phone        # production build + HTTPS tunnel, to open on a real phone
npm test             # unit tests
npm run cards:pdf    # regenerate the printable mat and corner sheets
```

The phone camera needs HTTPS, which is why `npm run phone` opens a tunnel. The mat is in `public/tapis/` (A3 sheet, or four A4 corners for any table).

## How it works

| | |
|---|---|
| `src/vision` | Finds the four corner codes (ArUco, OpenCV in a worker), tracks them between frames and filters the noise. |
| `src/bench` | The workshop: the mat is measured once, then locked in place and never moves. Parts, wires, hand tracking (MediaPipe) and the pinch controller. |
| `src/sim` | The circuit simulator. |
| `src/ar` | The 3D scene, the parts and the camera. |
| `src/app`, `src/design` | The screens, the brand design system and the app shell. |

The mat's four codes are 24, 11, 2 and 6 (top-left, top-right, bottom-left, bottom-right). They can be changed in one line in `src/bench/mat.ts`.

## Honest notes

- Built and tested with a simulated camera and a simulated hand. Behaviour on a range of real phones and printed mats still needs more testing.
- The vision engine (a 13 MB file) is copied by `npm run vendor`, so it is not in the repository.
- Some older test scripts in `scripts/` were written for earlier versions of the interface.

## Brand

Logos, colours and fonts (Outfit and Inter) follow the EduMinds brand sheet, kept in `public/brand/`.
