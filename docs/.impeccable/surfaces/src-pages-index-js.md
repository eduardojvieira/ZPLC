---
version: 2
slug: 'src-pages-index-js'
primary_target: 'src/pages/index.js'
related_targets: ['src/components/LandingPage', 'src/pages/download.js', 'src/components/DownloadPage', 'src/texts']
---

# Landing page and download page

Scope: `docs/src/pages/index.js`, `docs/src/pages/download.js`, their components and their texts, in every language of the site.
Mode: Persuade. Specification: `specs/014-zplc-2-1-release-quality/site-redesign.md`, SR-01 to SR-06, SR-08 to SR-10, SR-23 and SR-24.

Audience and job: people who build control systems and people who learn PLC programming, with equal weight (PRODUCT.md). In ten seconds
the visitor knows what ZPLC is and sees it working; in one click they download it or start to learn. Constraints: no notice about
evidence and no claim in its place (SR-04), counts that match the repository, English and Spanish together, "usted", one file of texts
for each language.

Rework type: a new composition in the incumbent world (Wiring Ledger, `docs/design/design-brief.md`). Three directions were built as
real pages and the owner chose the first at STOP 1 (2026-12-22), with one section of each of the other two.

## Direction contract

THESIS: The page is one run of the product. A visitor watches a program of four rungs move a machine, reads why in one sentence, and is
asked to write the next one. It refuses the slogan over a row of cards, the picture of a window nobody can read, and the drawn stand-in
of the application: what moves is what ZPLC recorded.

OWN-WORLD: Wiring Ledger, inherited. Drawing Sheet light and Commissioning Spine dark, graphite ink on tinted paper, 1 px rules, square
frames, cobalt for actions, green only for what is TRUE. Inter, with JetBrains Mono only for designations: signals, step numbers,
transitions, file names.

STORY: See it run. Then the way to a first program, drawn as a sequential function chart that divides in two: a plant in 3D without a
board, or a board of one's own. Then the machines that wait for a program. Then what the release adds and what a builder looks for. Then
the download again.

FIRST VIEWPORT, at 1366 by 768, 1440 by 900 and 390 by 844, with nothing under the fold that a person needs to decide: the promise, what
ZPLC is, the download, the way to learn, the way to a board, and the whole run. On a wide window the program stands at its own size on
the left, and on the right the plant, the sentence and the chart of the signals. On a phone the rung that acts is shown alone, at a size
that can be read, above the plant it moves.

SIGNATURE INTERACTION: the run. It plays once by itself when it is in view, never with reduced motion, and stops. A push button plays it
again or stops it, and the chart is a slider that goes to any moment. A screen reader hears it only once the visitor has asked for it.

NOTATION: the chart of steps is right for a person who reads SFC. Double border on step 0, a transition after every step, one line where
the branches divide and one where they join, a jump back to step 0. A phone keeps the two branches side by side.

FINISH: STOP 2, with the owner's word. The captures of the page are provisional until the release candidate is captured.
