# EduMinds · AR circuits

An augmented-reality lab: **the physical cards are the components.** Each card carries a code; the phone camera sees the cards and draws the 3D component on top of each one, attached to it as the phone moves. Bring two cards edge to edge and their terminals link, a virtual wire joins them, and the circuit runs: current beads along every lead and wire, glowing parts, live readouts, and parts that really fail (LED, resistor, fuse) and open the circuit. The phone is only the display.

**There is no mat and no reference sheet any more.** Every card is tracked on its own, from any angle, anywhere in view.

```bash
npm install
npm run dev            # http://127.0.0.1:5173  -> "Démarrer la caméra" or "Table de démonstration"
npm run phone          # production build + HTTPS tunnel; open the printed URL on the phone
npm test               # 71 unit tests (cards, circuits, vision on tilted/blurred/cluttered frames)
npm run test:ar        # the real pipeline through a moving synthetic camera + the real getUserMedia path (dev server on :5180)
```

## Plans, VR and teachers

Three tiers (`src/app/plans.ts`, dummy billing: choosing a plan only switches it on this device): **Gratuit** (everything built so far), **Pro** (adds the **VR mode**), **Enseignant** (Pro, plus **your own TPs** and a class code). Free users see the features, not walls: a slim Pro card on Home (dismissible, back after a week), a PRO tag on the AR screen's VR button, a "create your own TPs" card on Labs, the plan in Account and Réglages, all leading to an upgrade sheet or the Offres page (`#/pro`).

- **VR** (`src/ar/Vr.tsx`): the AR screen split in two, one picture per eye. The virtual scene is rendered from two cameras 6.3 cm apart and the video is shifted by the disparity of the table plane, so cards and models still coincide there while everything above gets real parallax. Landscape only (a prompt asks to rotate), fullscreen and orientation lock where the browser allows. Not done: lens-distortion correction for a headset's lenses.
- **Teacher** (`src/app/screens/Teacher.tsx`): `#/enseignant` (class code, my TPs, demo student progress) and an editor (title, summary, objective, level, duration, cards, steps, share). A step succeeds on one of three conditions: cards on the table, N terminal links, or a part in a state (LED on, fuse blown...). TPs are kept on the device and appear in Labs like the built-in ones; "Enregistrer et tester en AR" opens them on the demo table.

## The app around the AR

An installable PWA ("EduMinds Lab"). Hash routes: `#/` home, `#/labs` and `#/labs/:id` (the lab list and each lab's steps, launching AR with that lab), `#/ar` (camera or demo table), `#/cards` (the printable set), `#/reglages` (settings), `#/design` (design system guide), `#/bench` (old virtual breadboard), `#/etabli` (the virtual workbench on the printed mat). First launch shows a short onboarding. State (progress, settings) persists in `localStorage` (`eduminds.v1`).

- **Design system**: `src/design/tokens.css` (colours from the 6-colour palette: navy `#0B132B` / `#1C2541`, steel `#3A506B`, sky `#5BC0DE`, sand `#F4D6B0`, amber `#D97706`, plus derived ramps), type (Manrope), spacing, radii, motion; `components.css` / `ui.tsx` / `icons.tsx` / `Logo.tsx` are the shared parts. Dark theme only. Live reference at `#/design`.
- **PWA**: `public/manifest.webmanifest`, generated icons (`scripts/make-icons.mjs`), `public/sw.js` (shell cache versioned per build, the 13 MB vision engine cached separately after first AR launch, offline fallback, "new version" bar). After the first AR launch the app, tracking and simulation work with no network. Install prompt on Android/Chrome, a hint on iOS.
- Checks on a production build (`npx vite preview --port 5183`): `node scripts/pwa-check.mjs`, `node scripts/pwa-update-check.mjs`. The AR test hooks (`window.__ar`) exist in dev only, so `ar-interact` runs against the dev server.

Other pages: **`/table.html`** is a standalone card table to point the phone at (2D plan, 3D view, drag / rotate / add cards, readability check). **`?mode=bench`** is the earlier virtual breadboard (debugging only).

## Cards

`cards/` is the printable set (code, name, what it is for). It is generated from `src/ar/cards.ts` and rebuilt by `npm run cards` (also before dev, build and test; a test fails if it is stale). The codes are **4×4 ArUco (`DICT_4X4_50`)**: measured to survive blur and tilt much better than the 6×6 codes of the first version, so **cards printed from the earlier set must be reprinted**. Print at 100 %, cut the 45 mm square, stick on card. Wire cards (markers 40-42) close loops.

## How the tracking works (and why it replaced the first version)

The first version found a printed mat's four corner codes, derived one camera pose from them, and placed every card relative to the mat. Any view that lost two of those corners made everything vanish, and a single pose updated at detection speed made models lag behind the video. It is replaced by how marker AR is normally done:

| Step | What | File |
|---|---|---|
| Detect | OpenCV.js ArUco, 4x4 codes, sub-pixel corners. Strict error correction (a wrong id is worse than a missed frame); a new card must be seen twice. | `src/vision/core.ts` |
| Track | Lucas-Kanade optical flow carries each card's 4 corners from frame to frame; the detector runs every 3rd frame (or at once if flow loses a card). | `src/vision/core.ts` |
| Smooth | One-euro filter on the corners: steady when still, no lag when moving. | `src/vision/oneEuro.ts` |
| Pose | Per-card `solvePnP` (IPPE for the first solution, then iterative from the previous pose so the planar flip cannot jump). | `src/vision/core.ts` |
| Predict | Each pose is stamped with its frame's capture time and carried forward by its measured velocity to the display time. | `src/ar/arStore.ts` (`poseNow`) |
| Links | Terminal proximity in 3D (cm), with hysteresis and a short grace period so a pose wobble does not cut a wire. | `src/ar/circuit.ts`, `src/ar/loop.ts` |
| Calibrate | The phone's field of view is measured from the cards themselves (a tilted square pins down the focal length; median of many views, polished by reprojection error). With a wrong lens the circuit never closes, so this runs by default; the manual slider turns it off. | `src/vision/focal.ts`, `src/vision/core.ts` |
| Ground | Full-screen picture (cropped, never letterboxed), soft contact shadow under each part, lights that follow the picture's brightness and colour, a ring when a card is first recognised, a haptic tick when two cards link. | `src/ar/ArScene.tsx`, `src/ar/loop.ts`, `src/ar/ar.css` |
| Render | Camera at the origin with the real focal length; each model is placed by its card's own pose. | `src/ar/ArScene.tsx` |

It runs in a Web Worker so the display never waits for it. The field of view starts at 66° and is then measured from the cards (about 2 % off on a synthetic 85° lens, circuit alive 86-100 % of the time instead of 0 %). It needs a few tilted views, so the app asks for a slight tilt while it measures.

## Verified, on the real pipeline

Headless Chrome, the actual AR page with the real vision worker, fed by a synthetic camera that tilts, orbits, shakes and blurs. The camera advances in virtual time (one frame per frame the pipeline takes), so results do not depend on how fast this computer is.

| Condition | Cards tracked | Overlay error (1280 px frame) |
|---|---|---|
| tilt 37°, 60°, 75°, still | 100 % | ~1 px |
| close up (22 cm), tilt 45° | 100 % | ~1 px |
| orbiting camera, 30 fps / 10 fps | 100 % | 4-6 px |
| shaking + motion blur, 30 fps / 10 fps | 100 % | 3 px |
| tilt 60° + orbit + blur | 100 % tracked; circuit stays closed 94 % of the time at 30 fps, 69 % at 10 fps | 3-8 px |

- Ground-truth unit tests: pose error 0.1-0.4 cm and under 1° on the card normal up to 75° tilt.
- No wrong ids over 48 cluttered frames, and no phantom card on an empty cluttered desk.
- The production build tracks the same way.

## Limits (read these)

- **Not tried on a physical phone, a printed card or real lighting.** The camera here is synthetic: perfect optics, controlled blur, no glare, no rolling shutter. Expect to tune the field of view and the link distance.
- The 10 fps + fast orbit + 60° + blur corner case drops the circuit about a third of the time (links wobble past the 3 cm range even though every card is tracked).
- A new card takes about two detections (~0.2 s) to appear: that is the price of no false cards.
- Cards must lie flat for the circuit geometry; lighting that blows out the white margin or glare on glossy paper will hurt detection.
- Only one card per id exists, so one LED, one supply, three wire cards.
- A terminal joins its nearest partner only (plus any within 1.2 cm of it), so a card sliding between two parts cannot bridge them; wire cards are the way to make a junction.
- The tunnel is public and the app has no login.

# Atelier (`#/atelier`): the fully virtual workbench

Only the mat is physical: four ArUco 4x4_50 codes at its corners, **24 top-left, 11 top-right, 2 bottom-left, 6 bottom-right**
(`src/bench/mat.ts`, one line to change). Every component is digital: you pull it from the tray onto the bench.

- **Mat tracking** (`src/vision/core.ts` mat mode + `src/bench/bench.ts`): one pose from all visible corner codes (works with 1-2 in view),
  one-euro filtered, velocity-predicted, 3-of-5 presence debounce, frozen through a short loss. Links are computed in the mat's own
  coordinates, so camera shake never links or unlinks parts.
- **Size**: the bench is the rectangle through the codes' outer edges, as measured by the camera (A4 sheet, A3 sheet or a whole desk).
  Parts do **not** grow with it: they are 2.1x a 4.5 cm card on an A3 mat and stay between 1.7x and 2.7x (`PART_BASE`, `PART_SCALE`), so a bigger mat means more room.
- **Interaction** (`src/bench/controller.ts`): pinch (MediaPipe hands, `src/bench/hands.ts`), touch or mouse through one pointer path:
  drag from the tray, magnet snap, tap toggles a switch, double tap or the rotate button turns a part, drop on the bin to remove.
  Landscape only (rotate prompt + tilt hint). Tray: the lesson's own parts first, resistors by value.
- **Printables**: `cards/tapis-a3.pdf` (A3 mat with the four codes) and `cards/coins-tapis/` (one A4 sheet per corner, labelled, for a
  mat of any size; codes must stay upright, the arrow points to the top of the mat). Generated by `npm run cards` / `npm run cards:pdf`.
- **Tests**: `node scripts/bench-interact.mjs` (real page + worker + demo camera; `SCENE=mat-big DIST=95` or `SCENE=mat-small DIST=38`
  checks the size rule), `node scripts/bench-continuity.mjs` (per-frame lock and error under sway/orbit/shake/blur/10 fps and a hand
  covering codes: `?hand=1|2` on the demo camera), `tests/mat.test.ts`.

# Virtual breadboard bench (`?mode=bench`)

A browser app where a student builds the EduMinds lab circuits (TP1 LED + resistor, TP2 regulator + potentiometer + sensor, TP3 fuse + button) on a 3D breadboard, and watches the electricity: current beads along every wire and lead, glowing parts, voltage and connection views, and parts that really fail (LED flare, resistor smoke, fuse blowing) and open the circuit.

Stack: three.js + React Three Fiber + drei, `@react-three/postprocessing` (bloom), zustand, zod, a TypeScript solver in a Web Worker, Vitest, and Puppeteer (driving the system Chrome) for UI checks.

```bash
npm install
npm run dev          # http://127.0.0.1:5173  (add ?preset=tp3&view=voltage&speed=1)
npm test             # 35 unit tests: connectivity, solver, failures, flow
npm run test:ui      # 11 scripted browser checks + screenshots in ./shots (dev server must be up on :5180, see below)
```

`?preset=` accepts `tp1-1k`, `tp1-220`, `tp1-open`, `tp2`, `tp3`, `empty`; also `view=normal|voltage|connections`, `speed=`, `paused=1`, `press=1` (hold the TP3 button).

## How it works

| Layer | Files | Rule |
|---|---|---|
| Geometry | `src/core/geometry.ts` | Holes are integers: `bb:c12`, `bb:t+7`. Positions are derived from the address, nets from the address. Never from mesh geometry. |
| Parts | `src/core/parts.ts` | One definition per part: named pins, integer offsets, zod-validated params. Rotation is integer quarter turns, so a part can span the centre channel. |
| Connectivity | `src/core/connectivity.ts` | Union-find over sockets. Every hole maps to a strip key (a–e and f–j per column, four rails), strips are pre-fused. Wires and pins attach to strips. Validation: hole conflicts, off-board, supply short, redundant wires. |
| Operations | `src/core/ops.ts` | Immutable add/move/remove/setParams. Every refusal returns a reason. Undo/redo falls out of it. |
| Solver | `src/sim/mna.ts` | Line-for-line port of the Python engine's MNA (piecewise-linear diodes), so numbers can be compared. |
| Circuit | `src/sim/circuit.ts` | Layout + nets → MNA elements. Open parts (burned, blown) simply contribute nothing. |
| Engine | `src/sim/engine.ts` | Solves only when topology or a part state changes; integrates each part's own physics every substep. Heat and damage are part state, not animation. |
| Flow | `src/core/flow.ts` | Wires are ideal, so their currents come from a spanning tree of each net (current on an edge = sum injected behind it). |
| Worker | `src/sim/worker.ts` | Engine runs off the main thread, posts snapshots (stale ones are dropped by layout version). |
| Scene | `src/scene/*` | Reads state only. Leads are tubes between the hole and the body, wires are tubes with droop, both rebuilt from addresses. |

## Failure model (tuned so effects show in seconds)

| Part | Stress | Fails when | Effect | Circuit |
|---|---|---|---|---|
| Resistor | `P = I²R`, `dT/dt = (P − (T−25)/300)/0.01` | T ≥ 300 °C (~0.92 W on a ¼ W part) | glows from 120 °C, smoke, charred | open |
| LED | damage += 2·((I/Imax)⁴ − 1)·dt | damage ≥ 1 (≈ 0.12 s at 45 mA, ≈ 4 s at 32 mA) | flare, sparks, smoke, dark | open |
| Fuse | melt += (I² − Irated²)·dt | melt ≥ 1 A²s (118 A: one substep, 1 A: ~1.3 s) | filament glow, spark flash, soot, gap | open |
| Sensor | instant | V > 3.3 V | smoke | open |
| Regulator | | Vin < 3.3 V + 1 V dropout | state `dropout`, output off | |
| Supply | I > 3 A for 0.3 s | trips | sparks; **Réarmer** resets it | output off |

Constants live at the top of `src/sim/engine.ts`. They are visual-pedagogical, not datasheet values (see Limits).

## Verified

- Hole addressing round-trips for all 300 terminal and 100 rail holes; snapping never picks a neighbour.
- 20 parts + 20 wires placed and removed: zero conflicting nets, 0 nets left afterwards.
- **Parity with the Python engine** (ideal supply): TP1 1 kΩ 9.99 mA, TP1 220 Ω 45.2487 mA, TP2 sensor 3.142857 V, TP3 118.81 A.
- Each failure fires its event exactly once and opens the circuit; replacing a part keeps its state until **Pièces neuves**.
- Wire currents satisfy KCL in every net.
- In a real Chrome (software WebGL): place, snap to integer holes, refuse occupied/off-board, rotate, draw wires between supply posts and holes, hover highlight, undo/redo, select/delete, click the switch to light the LED, all scenes render without console errors.

### Running the UI checks

```bash
npx vite --port 5180 --host 127.0.0.1 &
npm run test:ui          # uses /usr/bin/google-chrome; set CHROME=… to override
```

## Limits (not done, and what that means)

- **Option A (free pin-to-pin wiring on a bench)** is not built as a mode. The core already supports it (a wire is two sockets of any kind and the supply posts already work that way), but parts can only be placed on the breadboard.
- **No ngspice oracle yet.** The solver is checked against the Python engine and closed-form values, not against SPICE.
- **Part models are procedural.** No Blender/glTF hero models, no KiCad models (licence to read first).
- **Thresholds are tuned for visibility**, not real I²t curves or datasheet ratings.
- **Voltage view colours strips and wires**, not individual leads. Current beads run on wires and part leads, not through the strips.
- Wire loops carry current only on a spanning tree (ideal-wire convention).
- The EduMinds camera/ArUco pipeline is not connected; this app is the 3D student-facing side only.
