# Review: plant view, after the 21 scenes were redrawn

**Area**: plant view (spec 014, section 7). **Date**: 2026-12-30. **Reviewer**: outside the run (REV-001).
**Source**: `feat/plant-simulation` at `78f00e36c`; pictures of `ae959e256` (the two commits after it touch Problems and a shell test, not the plant).
**Evidence level**: host, pictures of software rendering. Nothing here is evidence of a GPU, of macOS or of a board.

## 1. Answer

**It passes. No blocker.** The owner can sign the 21 scenes and the machine pictures of the 43 plant lessons. Two findings are visible and
worth fixing before the candidate, because they touch the numbers of the tank. Two are for later.

## 2. Method

- The 21 scenes at 1280x720 light, 480x640, dark, high contrast, low and high quality, and reduced motion (88 captures of
  `pass-ae959e256/plant-3d/`), with zooms at 1920x1080 on displays, sensors, lamps and tags.
- The three before and after sheets the owner signs (`_run/pics/l3/stop3-1..3.png`), with items in motion.
- The machine pictures of the 43 plant lessons: 21 different ones, in Spanish.
- `git diff` of the scenes, their maps and `src/plant/core` since `0479d895e`.
- Criteria: `plant-look-2.md` PL-01 to PL-25.

**Not checked:** the movement live on a graphics card, the frame rate at this commit, macOS, VoiceOver. They stay in the owner's steps.

## 3. What is good

- Tags are readable at the opening view and none hides a sensor. Every state has a cue other than its colour, in the four themes.
- Inductive and capacitive sensors show a short field and not a beam; diffuse and retro ones show theirs.
- Nothing floats. The pallet, the crates and the lifts stand on something.
- No machine picture names a part or a signal that its scene does not have.

## 4. Findings

| Id | Severity | Finding | Measure | Place |
|---|---|---|---|---|
| **P5-01** | visible | **The level display cannot be read in high contrast.** Red digits on a grey window. A person who chose that mode chose it to read. The scale of `weight-sorting` shows the way: white digits in that mode. The marks of the potentiometer are grey on grey for the same reason. | digits (255, 0, 0) on (107, 109, 112): **1.3:1**; text of that size asks for 4.5:1. `tank-level-control` and its tank lessons | `packages/zplc-ide/src/plant/view/models/operator.ts:540`, `:547` (`signalRed` on `lens`); `src/plant/view/look.ts` (high contrast lightens the colours of the parts) |
| **P5-02** | visible | **The decimal point of the level display merges with the digits at the opening view**: 0.28 reads almost as 028. | seen at 1280x720, still touching at 1920x1080. The gap between two digits is 0.022 - 0.014 = 0.008 m and the dot takes 0.005 of it, so 0.0015 m stay free on each side | same file, `NUMERIC_DISPLAY` `:508-515` and `decimalPoint` `:544-548`. A wider cell for the point, or a wider pitch with the window that follows |
| **P5-03** | later | In _Vision sorting_, at the opening view, the arm that comes back covers about two thirds of the green lamp of `Beacon`, the signal that says the work is done. | picture | `vision-sorting`: the place of `Beacon` or the opening camera |
| **P5-04** | later | In _Three-axis palletizing_ a soft shadow on the waiting box looks like a stain at the opening view. | picture | the scene and its light |

## 5. A condition of `plant-look-2.md` that no longer holds by its letter

Condition 3 asks for an empty diff of the graded files. It is not empty: `33926e4fe` puts the pallet of _Layer palletizer_ on the floor (its message says that verdicts
and times are the same, and the trace hash was pinned again), and `fa699e333` changes two cycles to 4 s and 7 s for originality. Both are fixes with their own reason and not part of the look. Write that in the close of the wave; do not say "diff empty".

## 6. Reproduce

`tools` of the repository made every picture: `packages/zplc-ide/scripts/plant/capture.ts` for the scenes. The contrast is the WCAG ratio of the two colours read from the picture of
`tank-level-control` in high contrast at 1920x1080.

## State, by the run that corrected them (2026-12-30)

Each finding was reproduced in the code before it was corrected. The corrections of train 33 (#56) were read by another run.

| Finding | State |
| --- | --- |
| P5-01 | corrected, e391b16e2 and 38c1189d9: the window stays dark in high contrast, 4.8:1 (it was 1.3:1); the digits of the scale and of the vision sensor lose the outline that filled them |
| P5-02 | corrected, e391b16e2: 1.4 strokes of free space beside the point (it was 0.37), on the display and the scale |
| P5-03, P5-04 | left to 2.2: `ideas-2-2.md`, by the owner's order of 2026-12-30 ("later" findings do not enter 2.1) |
| Section 5, condition 3 | written in the row of unit L4 of scope.md |
