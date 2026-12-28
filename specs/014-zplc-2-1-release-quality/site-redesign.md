# Spec 014, S-26: the site, redesigned. Brief for the site subagent

**Written by**: the reviewer, 2026-12-22, on `origin/feat/plant-simulation` at `857a4f011`. The site was built from the documentation
of `0479d895e` (four files of `docs/` differ, none of them of the landing page). The reviewer writes no page of it and judges it at each
stop. It goes into the repository unchanged as `specs/014-zplc-2-1-release-quality/site-redesign.md`.

**Second version**, 2026-12-22, after two more decisions of the owner. It changes SR-04, adds SR-23 and SR-24, and touches W0, W1 and
section 10. It replaces the first one (SHA-256 `12217438…3096`).

`IDE/` is `packages/zplc-ide/`. `LAND/` is `docs/src/components/LandingPage/`. `IMG/` is `docs/static/img/`.

## 1. The owner's statement

S-26 (2026-12-22): "hay otra cosa que puede ir haciendo el agente. un rediseno de la web, revision de la documentacion y regeneracion de
las imagenes del sition web y recapturas de pantallas. para la regeneracion de las imagenes usar nano banana 3 a traves de agy cli
(antigravity cli)", and "podemos hacer un rediseno de ese sitio web con opus 5.6".

The same day, on this brief: "Con respecto al texto en la pagina de que ninguna placa se probo, no es necesario ponerlo. pero si
incentivar la descarga y pruebas. hace en soporte multiidioma de una."

The review of the documentation and the captures were already in scope (S-22, PUB-001 to PUB-005). The redesign and the new images are
a decision of the owner after the freeze (FRZ-002), as S-23 and S-25 were. Record it in `spec.md` (section 5.1 and the traceability
table) and as rows of `scope.md`, in the first commit.

**It never holds the candidate.** If STOP 2 is not approved when everything else is ready for C, 2.1.0 ships with the page of today and
its captures, and the redesign is published later without a release: `deploy-docs.yml` accepts by hand a ref that descends from the
release tag and changes nothing outside `docs/` (`tools/ci/docs-dispatch-guard.ts`). That is why unit W0 does first what lives
outside `docs/`, and W2 touches nothing else than `docs/`.

## 2. What the site is for

A person arrives without knowing ZPLC. In ten seconds they know what it is and see it working. In one click they download it or start to
learn. Two readers with equal weight, as `docs/PRODUCT.md` says: who builds a controller and who learns. The documentation then answers
one question at a time, and shows the screen when the question is about a screen.

## 3. Where it stands today

Looked at on 2026-12-22, English, light, headless Chromium. Pictures in `.cache/claude-ux-review/site-redesign/today/`.

| # | What is seen | Measure |
|---|---|---|
| W1 | **The first screen has no button and no picture.** Title, a paragraph and four rows of text fill it | At 1440x900 the first button starts at 1017 px and the picture at 896 px. The same happens at 1366x768 and 390x844. The page's own contract puts both on the first screen (`docs/.impeccable/surfaces/src-pages-index-js.md`) |
| W2 | The page is long and is mostly text | 12,278 px at 1440x900 (13.6 screens), 1,816 words; 16,218 px on a phone (19 screens) |
| W3 | Languages, Debug and Learn are laid out around captures that are pending, so half of each is empty | 28 markers in `LAND/captures.js` |
| W4 | "No board has run it" is said again and again | Eight phrases: hero, what's new, portability (twice), boards (title and text), and two rows of At a glance |
| W5 | The course chart was drawn for 12 modules and now holds 20: the names of modules 8 to 11 touch the squares of 12 to 15 | Rows 97 px apart with labels of two and three lines |
| W6 | "Start the first lesson" opens a page with a yellow warning, "Unlisted page", and a list of facts. It is not the lesson and does not say that the lesson opens in the application | `docs/docs/learn/lessons/first-blink-simulation.md`; the same on the published site |
| W7 | Two thirds of the pages are hidden from search engines and carry that warning | 239 of 356 have `unlisted: true`: 127 lessons, 21 modules, 21 scenes, 68 learner kits, 2 more |
| W8 | The documentation of a 3D plant has no picture of it | 33 pages in `plant/`, 0 with a picture. The same in `ide/` (9), `languages/` (6), `learn/` (156). Of the 79 pages written by hand, 68 have none |
| W9 | The plant is the news of 2.1 and it sits in Reference, Projects and tools | `docs/sidebars.js` |
| W10 | Pages that answer everything at once | `ide/features.md`: 7,774 words, 21,000 px, no picture. `plant/parts.md`: 9,074 words |
| W11 | `/docs/` answers "Page Not Found" | A person who shortens the address gets there |
| W12 | The hero picture is a belt on a grey patch, with labels nobody can read at that size | `IMG/landing/plant-belt-to-sensor-*.png`; the second look of the plant (S-25) replaces it |
| W13 | The three files of the first hero image are published and no page uses them | `IMG/generated/hero-rung-to-terminal*.avif` |

What is good and stays: it is fast and quiet, dark mode is whole, the two languages match, the download page finds the system of the
visitor, the ladder rungs and the scan diagram are the trade's own notation, and every claim has its evidence.

## 4. What never changes

- **The truth.** `bun run check:docs` and the claims guard (`tools/docs/check_capability_claims.ts`) pass with no new entry in an
  allowlist. No invented customer, quote, benchmark, certificate or board record.
- **Originality** (P17, SCN-003, BAR-004). No other product's site, screen, name or picture is opened as a model, copied, described in a
  prompt or given as a reference image. General knowledge of good web design is enough.
- **The addresses.** A page that moves leaves a redirect in both languages. `onBrokenLinks` and `onBrokenAnchors` stay on `throw`.
- **English and Spanish together**, "usted" in Spanish, never voseo.
- **The site turns to 2.1 with the release** (PUB-005). Nobody runs `deploy-docs.yml` but the owner.
- **The mark** (`tools/brand/mark.svg`), and state colours only for state: green conducts, amber warns, red is a fault.
- No new dependency, no tracker, no font or script from another server.
- `IMG/generated/` holds illustrations and `IMG/` captures; the two are never mixed (section 6).

Everything else is open: composition, order and number of sections, type, scale, colour beyond the mark, motion, style of the images.
`docs/design/design-brief.md` and the surface contract describe the page of today; the approved direction rewrites both.

## 5. The redesign

- **SR-01 The first screen.** At 1366x768, 1440x900 and 390x844, in both languages: what ZPLC is, the download, the way to learn, and the
  product itself in a picture. Nothing cut, nothing under the fold that a person needs to decide.
- **SR-02 The product is the image.** The face of the page is the real application: a program and the plant it moves. The plant in
  motion is a video of the recorded run at its real speed (`landing/run/plant-<look>.webm` and `.mp4`; owner, 2026-12-23), on the first
  screen and on the page of what is new. It has a still for `prefers-reduced-motion`, and a control to stop it.
- **SR-03 Half the length.** At most 7 screens at 1440x900 and 900 words. A section stays if it changes what the visitor does. What
  leaves goes to the documentation, with a link.
- **SR-04 The page invites, and claims nothing it cannot back.**
  - The landing page and the download page carry no notice about evidence, in any language: no "cross-build only", no "nobody has run it".
    The eight phrases of W4 leave, and so does "at every step it says what has been verified". It is the owner's decision (2026-10-24, and
    again in S-26); on these two pages it replaces what PUB-004 took from section 2 of the spec.
  - Silence is not a claim. The page does not say or let a reader conclude that a board works, was tested or controls a machine. The title
    of today, "to a board that controls a machine", goes: without the notice it would promise what no record backs. The claims guard stays as
    it is.
  - What it says about boards is true today: the runtime builds for seven of them, and it is there to be tried.
  - The notice stays where a person decides about a board: `tutorials/first-board`, `guides/flash-firmware`, `getting-started`,
    `safety-and-limitations` and `reference/capabilities-evidence`. The board action of the page leads to `tutorials/first-board`.
- **SR-24 Downloading and trying is the thread of the page.**
  - The download is one click from the first screen and is at hand again where a section has just convinced the reader.
  - Without a board: what a person will have running a few minutes after installing, step by step, up to the first program in the
    simulator. The minutes are the ones measured in `journeys.md`, or none are given.
  - With a board: "Try it on your board and tell us how it went" leads to the tutorial and then to the board report
    (`.github/ISSUE_TEMPLATE/board_report.yml`). Whoever tries it does something that matters to the project, and the page says so.
- **SR-23 Ready for more languages from the first line.**
  - English and Spanish are whole at every stop, STOP 1 included. Neither is a translation added later.
  - A new language for the landing and download pages enters with files only: its texts, its entry in the configuration and its captures.
    Today it cannot: one `content.js` of 1,032 lines holds both languages, `Boards.js:14` asks whether the language is Spanish, and
    `boards.json` carries the two inside each board. One file of texts for each language; no component asks which language it is.
  - A test proves it with an invented language whose texts are 40 % longer: the page builds, nothing is cut and nothing overflows at 390
    and 1440 px. A text or a capture that is missing falls back to English.
  - No text inside a generated image. Search engines get `hreflang`. The language selector is reachable from the first screen, on a phone too.
  - Only the languages the owner names are published. For 2.1 they are English and Spanish. A guard outside `docs/` that has "en" and "es"
    written in it is changed only if a landing page in a third language needs it.
- **SR-05 A section never depends on a missing picture.** Before its capture exists it is whole; with it, better. No empty half.
- **SR-06 The first lesson is reachable.** The link of the site says that the course runs in the application, and leads to the download
  and to the page of the lesson, which says the same at its top.
- **SR-07 The lessons and the scenes can be found.** They stop being unlisted, or the reason to keep them hidden is written and the
  visitor sees no warning. Three generators in `tools/docs` write the flag, and `tools/docs/docs_structure.test.ts` and
  `generate_course_pages.test.ts` hold today's rule: a page out of the sidebar must be unlisted. LRN-035 (spec 011) asks for the pages, not
  for hiding them.
- **SR-08 Reach.** WCAG 2.2 AA in both themes, whole by keyboard, no horizontal scroll from 360 px. Lighthouse on a phone profile, on the
  built site: accessibility 100, performance not under today's figure, layout shift under 0.1. Measure today first.
- **SR-09 It belongs to ZPLC.** Next to a capture of Studio, the page looks like the same product. It does not look like a template: no
  centred slogan over a row of three cards, no gradient blobs, no icon on every sentence.

## 6. The images, with Nano Banana 3 through `agy`

What a generated image may be: an illustration of an idea, or the machine that a lesson talks about. What it may never be: a screen of
ZPLC, a real or recognisable board, a person, text, or a scene that can be read as proof that a board ran a machine. Its `alt` starts with
"Illustration:" ("Ilustración:"). A place where a real capture of ZPLC says the same uses the capture.

- **SR-10 The list comes from the design.** After STOP 1, list the images the chosen direction needs, each with its job. Today's four
  subjects of the course (tank, conveyor, motor, crossing) and the boards are made again in the new style or leave. W13 leaves. The
  social card (`IMG/social-card.png`) is made from the mark and a real capture by `tools/ci/brand/generate-icons.ts`, not generated.
- **SR-11 The tool.** The official `agy`, unmodified, in headless mode (`agy -p`), from a scratch folder outside the repository that holds
  only the prompt and our own reference images. Google's FAQ allows this use from another agent
  (`https://antigravity.google/docs/faq/`). It never runs with the repository as its folder, nor with a flag that skips every permission.
- **SR-12 The model.** Nano Banana 3 reached `agy` for personal accounts from 2026-12-08 (`https://antigravity.google/blog/nano-banana-3`).
  First thing: `agy --version`, update if it is older than 1.5.26 (the oldest version seen reported with it), and make one test image.
  Look for the model in the output and in the run's own record. If it names another image model, stop and tell the owner. If it names
  none, write "not reported" with the version and the date, as `provenance.json` does today. Never switch to a key that is paid apart.
- **SR-13 A run is good when the file is.** The exit code proves nothing. Check that the file exists, its type by its first bytes and its
  size, open it at full size, and write what is wrong with it. Record the native size: reports speak of about one megapixel. Never enlarge
  a picture without writing it down; an image is shown at half its native width or less, or it is asked for larger.
- **SR-14 The record.** The prompt in `docs/design/prompts/`, and in `IMG/generated/provenance.json` and its README: tool, version, model
  as reported, date, attempt kept and conversion. `docs/docs/reference/licences.md` and its Spanish twin count the files.
  `bun tools/ci/oss-licences.ts` passes.
- **SR-15 One hand.** All the images look made by the same person, in light and in dark, and beside a capture of the application.
  Transparent background where it helps. At most three attempts for each; after that, change the idea and not the adjective.
- When the quota ends, stop the images and go on with the rest.

## 7. The captures

- **SR-16 Provisional now, final in D.** To judge the design, take provisional captures and show them only in the preview.
  `ZPLC_DOC_SHOTS_OUT` works for `--site` alone; the other modes write into `IMG/`, so run them in a throwaway worktree. None is committed. The final ones are taken from C and enter in D with
  their markers (PUB-003, `cut-plan.md`), after the 3D is closed.
- **SR-17 The list of captures is made again from the design and the pages.** A picture nobody uses leaves the list; a picture that is
  missing gets its command in `tools/docs/capture-screenshots.ts`, its marker and its test. Tests that count markers change with it.
- **SR-18 One picture for each scene.** The 21 pages of `docs/docs/plant/scenes/` open with their scene: one file for both languages, no
  labels. The generator writes the marker or the picture by itself, so D changes no generator. The same, by family, for `plant/parts.md`.
- One Electron at a time on the machine, under `xvfb`, agreed with the 3D front.

## 8. The documentation

- **SR-19 Every page is read against the product**, those that 2.1 touched (branch `docs/2-1-finish-pages`) and those that come from 2.0.
  A false step, a control with another name or a missing step is a finding with its page and line.
- **SR-20 The order a person needs.** The plant has its own place in the sidebar. `/docs/` has a page. `ide/features.md` and
  `plant/parts.md` are split by the question they answer, with redirects.
- **SR-21 A page about a screen shows it**, once, near the step that needs it.
- **SR-22 The documentation wears the new design**: same type, colours and rhythm as the landing page; reading width, tables and code
  comfortable at 1440, 1024 and 390 px.

The reviewer's own review of the area Documentation (`spec.md`, section 7) comes after this and does not replace it.

## 9. Units and stops

| Unit | What | Ends with |
|---|---|---|
| W0 | S-26 recorded. Today's measures of SR-08. Tests of the landing page (`tools/docs/landing_page.test.ts`) ask for what PUB-004 asks (what ZPLC is, what the release adds, the install, the first lesson, both languages, no version by hand) and not for a layout or a count of markers. SR-07 and the generator part of SR-18. A test that fails on a notice of SR-04 in the landing or the download page. One test image with `agy` | gate and merge |
| W1 | **Three directions**, different in idea and not in colour. For each: the first screen and one more section as real pages, at 1440x900 and 390x844, light and dark, in English and in Spanish, with provisional captures. Nothing merged | **STOP 1**: the owner chooses one |
| W2 | The landing page and the download page in that direction, both languages, both themes, with the images of section 6. `design-brief.md`, `content-outline.md` and the surface contract rewritten | **STOP 2**: the owner approves it |
| W3 | The documentation: design, order, `/docs/`, unlisted pages (SR-07, SR-20, SR-22) | gate and merge |
| W4 | The documentation: reading against the product, pictures and markers (SR-16 to SR-19, SR-21) | gate and merge |

W3 and W4 may start after STOP 1. W2 merges only with the owner's word at STOP 2. W1 needs nothing of the 3D; the final hero uses the plant
as S-25 leaves it.

**Base**: `feat/plant-simulation` once `docs/2-1-evidence` and `docs/2-1-finish-pages` are merged: they touch the same pages.

**Who**: a writer and, for each unit, a different verifier, both on `claude-opus-5-6` with effort `high` (`.claude/agents/site-design.md`,
in the manner of `plant-3d.md`). The model of the subagent's own record goes to the logbook before the first line. If it is not Opus 5.6,
or it cannot open a picture, stop and say it.

**At each stop**: pictures before and after, at the same sizes, what is still wrong in each one, and the reviewer looks before the owner.

## 10. Done

1. SR-01 to SR-24 with their measure, or a line that says which is not met and why.
2. `bun run check:docs` with nothing left but the pending captures (until D), `bun run docs:generate` with no difference, the build of the site in both languages, and the tests of `tools/docs`
   and `tools/ci` pass. No list of exceptions grew.
3. A person who does not know ZPLC looks at the first screen for ten seconds and says what it is and what they would press. The owner can
   ask it in the three G7 sessions.
