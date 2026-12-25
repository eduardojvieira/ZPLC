# Spec 014, S-25: the plant, second look. Brief for the 3D subagent

**Written by**: the reviewer, 2026-12-22, on `origin/feat/plant-simulation` at `0479d895e`. The reviewer writes no code of it and
judges it at each stop. It goes into the repository unchanged as `specs/014-zplc-2-1-release-quality/plant-look-2.md`.

`IDE/` is `packages/zplc-ide/`. `VIEW/` is `IDE/src/plant/view/`.

## 1. The owner's statement

S-25 (2026-12-22): "antes de hacer revision rehagamos las escenas y los elementos 3d para hacerlos mas fotorealista y educativos".

It is a decision of the owner after the freeze (FRZ-002), as S-23 was. It raises the bar of D-27, VIS-014 and VIS-015; it adds no new
part and no new scene. Record it in `spec.md` (section 5.1 and the traceability table), and as rows of `scope.md`, in the first commit.

## 2. What a person must see

Two questions, and both must be answered yes on every scene:

1. **Does it look like a photograph of a small factory?** The target is ours: the four images of
   `specs/012-zplc-2-1-plant-simulation/concepts/`, first of all `concept-station.jpg`.
2. **Does a person who has never been in a factory learn something true by looking?** What each device is, how it works, which signal it
   gives or takes, and what state it is in now.

When the two pull apart, the second wins.

## 3. Where it stands today

Looked at on 2026-12-22: the 21 scenes and the 90 cells of the catalogue at the high level in light mode, software GL. The pictures are
in `.cache/claude-ux-review/plant-look-2/today/`.

| # | What is seen | Where |
|---|---|---|
| T1 | **Almost nobody sees the good look.** Automatic quality gives `low` (no texture, no environment light, no shadow) to every GPU whose name matches `Radeon…Graphics`, Intel, Iris or Apple M, and never more than `medium` to the others. It measures nothing | `VIEW/quality.ts`, `INTEGRATED` and `chooseInitialQuality` |
| T2 | The machine can do much more: the Radeon 760M drew belt-to-sensor at 1556, 488 and 284 frames per second (low, medium, high) and balanced-production-line at 550, 339 and 163, uncapped. Measured on 2026-11-24, before the catalogue; measure again | logbook L303 |
| T3 | The floor reads as snow: white, with a relief like footprints. Nothing reflects in it | every scene |
| T4 | There is no factory: machines stand in an empty white field, with no horizon and no scale | every scene |
| T5 | The opening camera looks from the front and from above. Boxes hide the start button and the sensors are a few pixels | most scenes |
| T6 | Belts move with no motor. Pushers, stops and diverters move with no cylinder and no air hose. Nothing has a cable | conveyors, flow |
| T7 | Inductive and capacitive sensors shine a red light beam. A real one has no beam: it has a short sensing field. The part reference in the documentation calls it a beam too | `VIEW/models/sensors.ts`; `docs/docs/plant/parts.md`, inductive and capacitive |
| T8 | A layer palletizer with its jaws open and with them closed look the same, and its plates hang in the air | catalogue |
| T9 | Drawn alone, the scale is a plate that floats over its shadow | catalogue |
| T10 | The control station of timed-tank is a steel slab the size of a wall | `VIEW/models/operator.ts`, `stationBody` |
| T11 | Tank pipes start and end in the air | tank-level-control, timed-tank |
| T12 | The collecting bin stands through the end of the belt that feeds it: its legs and the frame of the belt share the same place | weight-sorting, colour-separation, counted-queue |
| T13 | White triangles the size of a hand lie on every belt | conveyors |
| T14 | A carton is a brown block: no flaps, no tape, no print | items |
| T15 | The label on hover gives the name of the part and the names of its signals. It does not say what the device is, which variable of the program it is, or its value | `IDE/src/plant/ui/PlantCanvas.tsx`, `partLabel` |

## 4. What never changes

- **What is graded.** The files of `IDE/plant-scenes/*/scene.json`, the plant core (`IDE/src/plant/core`), the scenarios, their hashes
  and the positions, sizes and timing of everything physical. `git diff` on those paths is empty at the end. A drawn shape stays inside,
  or attached to, the body the core moves; an item is drawn inside its collision box.
- **Geometry is generated in code** (PRT-009, VIS-014). No model file. A texture is generated in code, or bundled with its record
  (VIS-019). Nothing is loaded from the network (VIS-012); the content security policy is not touched.
- **Originality** (P17, SCN-003, BAR-004). Work from the concept images, from this brief and from general knowledge of industrial
  hardware. Do not look for, open or describe another product's scenes or screens. No brand, logo or model number on any device.
- **States** (VIS-003, VIS-016): every state keeps a cue other than colour, and each pair differs by at least 1 % of the part's box in
  each display mode. **Item colours** (VIS-018). **The whole scene in the first view** (VIS-017). **Operating by pointer and keyboard**
  (VIS-010). **Dark, high contrast and reduced motion** (VIS-009). **The schematic** (VIS-007).
- **Low stays low**: no texture, no environment, for a machine that needs it.
- **English and Spanish** for every word (VIS-011).

## 5. Requirements

### 5.1 The look

- **PL-01 Automatic quality measures.** The first time a scene opens, Studio measures and picks the highest level whose slowest 5 % of
  frames stays at 60 or more, and steps down by itself when it falls under 30 for some seconds. The result is kept. A software renderer
  gets `low`. A choice made in Preferences is never overridden. Tests: a fake probe and a fake clock for each outcome.
- **PL-02 Light.** The reflections come from an industrial hall made in code (rows of ceiling lights, a bright door, darker walls), so
  aluminium and steel show bright and dark at once. One soft key light, soft shadows, darkening where surfaces meet.
- **PL-03 Floor.** Sealed grey concrete: smooth, with a soft reflection of what stands on it, faint clouds in the finish, slab joints and
  a painted walkway line that give it scale.
- **PL-04 Hall.** Around the cell, a quiet backdrop with depth: racking with cartons, columns, a far wall, lost in a light haze. It is not
  a part: it cannot be picked, it is not in the bounds of the scene, it never touches a machine and never competes with one.
- **PL-05 Opening camera.** Three-quarter view from standing height or a little above, computed by the view and fitted to the scene; the
  scene files do not change. The choice of side is the one that hides the fewest sensors and controls.
- **PL-06 Materials.** Anodised profile, brushed steel, painted steel, moulded plastic, rubber belt, glass, liquid and cardboard are told
  apart at a glance and up close. No relief that reads as pitted or dirty.
- **PL-07 Budget.** On the reference machine (Radeon 760M, 1920 by 1080), at the level that PL-01 picks, the largest scene stays at 60
  typically and never under 30 (VIS-004). The whole plant adds at most 50 MB to an installer (VIS-013). Report both before and after.

### 5.2 The parts

- **PL-10 Each part is a machine, not a shape**: what moves it, what holds it, what connects it. By family:

| Family | At least |
|---|---|
| Conveyors | A gear motor with its fan cover and terminal box, at the drive end; end plates with bearings, bolts and a belt tensioner; gussets at the legs; side guides where they do not hide a sensor; a belt with a visible joint. The roller bed with its drive |
| Flow | Pneumatic cylinders with rod, end caps, fittings and air hoses for the stop, the pusher and the diverter; a frame that holds them |
| Sensors | The housing of its kind, its bracket, its cable with a connector, its output light |
| Operator panel | Enclosures and stations of a believable size, with legend plates; a lens that glows; the emergency stop on its yellow box |
| Manipulators | Linear axes with carriage, servo motor and cable chain; jaws that are plainly open or closed; the palletizer's plates held by its frame |
| Stations | The machining centre, the lift with its hoist, the scale on its base, the rack and the crane |
| Process | The tank on its legs with pipes that come from a header and go to a drain, valves with actuators, a level gauge |
| Items | Cartons with flaps, tape and plain handling marks; a pallet with its nails; plastic and metal workpieces that look moulded or machined |

- **PL-11 Nothing floats** and nothing passes through anything else, at rest and at the ends of each stroke.

### 5.3 What it teaches

- **PL-20 The tag.** Every device carries an engraved plate with the name it has in the scene (`EyeFar`, `StartButton`), readable from
  the opening camera or after one step of zoom.
- **PL-21 The card.** On hover, on keyboard focus and on selection: the name; what the device is in a real plant, in one sentence; and for
  each signal, the variable of the program, its address, its direction and its value now. In both languages. The sentences exist already in
  the machine tables of the plant lessons (`IDE/lessons/plant-*/reading.*.md`): one source for both. It does not cover the device.
- **PL-22 The true principle.** What a sensor shows is what the real one does. Photoelectric: a beam, and its spot on the object it meets.
  Retro-reflective: the beam goes to the reflector and comes back. Inductive and capacitive: a short field in front of the face, never a
  beam. Colour: the lit spot takes the colour it reads. Light array: the beams that are cut. Limit switch: the lever that the item pushes.
  The documentation says the same words.
- **PL-23 The state is on the device**, where a technician looks for it: the output light of the sensor, the shaft and the fan of the
  motor, the rod of the cylinder, the lamp behind the lens, the level in the gauge.
- **PL-24 Motion marks belong to the machine.** A running belt is known by its belt, its joint and its motor. The triangles go in light
  and dark mode with motion on. Reduced motion and high contrast keep a still mark of a sensible size.
- **PL-25 SHOULD: show all signals.** One control of the 3D view turns on every tag with its live value, for a teacher in front of a class.

## 6. The work, and the three stops

Base: `origin/feat/plant-simulation` after the train of 2026-12-22 is merged, because PR #14 and `fix/plant-light-contrast` change
`VIEW/look.ts` and the capture tools. One branch, one worktree, one writer at a time on `VIEW/renderer.ts`.

| Unit | What | Then |
|---|---|---|
| L0 | S-25 recorded; PL-01; the capture of today as the "before" set | merge on its own: it is a gain by itself |
| L1 | PL-02 to PL-06 on all 21 scenes; belt-to-sensor complete, with PL-10, PL-11 and PL-20 to PL-24 for its four parts and its carton | **STOP 1** |
| L2 | The families of PL-10, one unit each: conveyors, flow, sensors, operator, manipulators, stations, process and items | **STOP 2** |
| L3 | The 21 scenes one by one: camera, tags, clearances, states in motion. PL-25 if there is time | **STOP 3** |
| L4 | What shows the old look: the 86 machine images of the 43 plant lessons (`bun scripts/learn/machine-images.ts`), every alt text and sentence that describes them, `docs/docs/plant/` in both languages, the changelog | gate and merge |

At a stop: no further unit starts. The owner gets one page of pictures, today beside new, with the concept image where there is one, and
three lines: what changed, frames per second per level, what is still not right. The reviewer looks first. A stop is passed by the
owner's word only. L2 and L3 merge family by family once STOP 1 is passed.

Found by the verification of L1, for L2:

- **The card is cut (PL-21).** At 1366×768 and 1024×768 the 3D view of a lesson is 256 px high. The card of a device with three or more
  signals is taller, and the edge of the panel cuts it: 377 px for the stop blade, 353 for the stack light, 840 for the pick and place and
  1091 for the stacker crane. It cannot be scrolled. It must show all of itself or scroll, also with the keyboard.
- **The pushed button in high contrast** passes with no margin: 1.02 % against the 1 % that the check asks for.
- **The arrows of a running roller conveyor in high contrast** need the size of the marks of PL-24.

Rules that hold it honest:

- **Look at every picture you make**, at full size, before you say it is done, and write what is wrong with it. A picture nobody opened is
  not evidence.
- Red test first; the existing checks of the look stay (`bun scripts/plant/capture.ts --check states` and `--check colours`, the journeys
  `plantLook` and `plantFraming`). A test that froze the old look changes with a line that says why the new value is right.
- A verifier who is not the writer checks each unit: the pictures, the states in the three display modes, PL-11, and that section 4 holds.
- Captures run under xvfb with software GL. Their timing proves nothing about a GPU.
- Frames per second need the real GPU and open a window on the owner's desktop: put the exact command in the owner queue and go on.
- No entry is added to a debt list. Nothing goes to `master`.

## 7. The subagent

- Model `claude-opus-5-6`, effort `high`, for the writer and for the verifier. The owner chose the model for this work: if the session
  cannot serve it, stop and say so instead of going on with another.
- Before the first line of code, check it in `/tasks`, which names the model a subagent runs on, and write what it says in the logbook.
- The writer must be able to open PNG files and describe them. If it cannot, it is the wrong model for this work.

## 8. What waits for this, and what does not

- **Waits**: WP4 of `finish.md` (the final visual run), the 3D rows of UXV, the documentation captures, the reviewer's areas "Plant view"
  and "Look", and the candidate C.
- **Does not wait**: the train and the rest of WP2, WP3, the lost-text fix, WP5 except the plant pages, the bench with the boards.

## 9. Done when

1. PL-01 to PL-24 have a check or a picture that the owner approved, and `scope.md` says which.
2. The three stops are passed, with the owner's words quoted in the logbook.
3. `git diff` from the base is empty on `IDE/plant-scenes/`, `IDE/src/plant/core/` and every `scenario.json`.
4. The frame rates of PL-07 are recorded from the reference machine at the commit that is merged.
5. No image, page or lesson still shows or describes the old look.
