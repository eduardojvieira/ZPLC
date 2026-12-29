# Originality review of the 43 plant lessons (SCN-003)

**Date:** 2026-12-29. **Reviewer:** outside reviewer. **Scope:** a comparison with the public manual of another product, not a
legal opinion.

## What was compared

- The public manual of another product.
- The 16 goals of its scenes.
- The titles and summaries of the 43 plant lessons.
- The worked examples of 27 of those lessons.
- 23 pictures.

## What was not compared

- Videos.
- The program itself.
- Every Spanish sentence.

## Result

No copied paragraph, program, mark or picture was found. Three corrections were made:

| Id | Correction | Commit |
|---|---|---|
| O-01 | The balanced production line uses 4 s and 7 s machine cycles, states its goal anew, and all the seconds it names are up to date; the scenario was proven unchanged in its expected counts. | `fa699e333` |
| O-02 | The counted-queue lessons are titled "Count a batch of three boxes" and "Count a batch of three boxes in Ladder", with the title updated wherever it was quoted. | `8d112f693` |
| O-03 | The holding station, "Put a lid on each base" and "Carry a crate between two sensors" replace the three old texts wherever they appeared. | `ae1824673` |

The comment in `packages/zplc-compiler/src/compiler/stdlib/process.ts` that claimed anti-windup for `PID_Compact` was corrected in
`a4b860705`; nothing was renamed and the reference was not changed.

## Decided by the owner on 2026-12-29

- **O-04:** the controller keeps the name `PID_Compact` in 2.1. The reference and the two lessons that use it say that it is
  ZPLC's own block and what it does not do. A neutral name is an idea for 2.2.
- **O-05:** the set of 21 scenes answers one by one to a list of scenes of that product. It is accepted as it is. Scenes of
  our own are an idea for 2.2.

This is a comparison and not a legal opinion.
