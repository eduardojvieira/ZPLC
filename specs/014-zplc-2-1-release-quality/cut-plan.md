# The cut of 2.1.0 (plan B)

**Status**: the owner's decision of 2026-12-05, choice B. The tag goes on the docs commit D, not on the candidate C.
Agents prepare and check; the owner tags and publishes. No agent creates a tag, a release or a pull request, publishes a
draft, or dispatches a deploy.

## 1. Why B

- The release comes out of the run of its own tag (REL-016 of spec 011): `.github/workflows/release.yml` builds every
  installer from the tagged commit and creates the draft only from that run (`release.yml:16-19`, `:900-926`).
- RCN-006 asks for the documentation captures inside the cut, with the version, the compiler version and the changelog.
- With the tag on C (choice A), the tagged commit still holds `capture-pending:` markers. A publishing run fails on them
  in `validate-version` (`release.yml:90-96`, checked by `tools/ci/release-gate.test.ts:80-110`), and the site would be
  built from the tag without its pictures (`deploy-docs.yml:9-11`, `:111`). The capture gate is not loosened.
- So the installers are made again from D. An earlier note (logbook L1163) said the captures could enter "without
  rebuilding the installers"; that was wrong and is replaced by this plan.

## 2. The two commits

| Commit | What it holds |
|---|---|
| C, the candidate | Everything of 2.1.0: version 2.1.0 (no rc) in every package (`bun run check:versions`), the compiler version, the CHANGELOG, the release notes, and the 90 `capture-pending:` markers still in place |
| D, the docs commit | A child of C with only the captures: docs images under `docs/static/img/`, `docs/static/img/manifest.json`, and each page or site source that loses its markers. A marker is removed, or replaced by the one line that shows its picture (the 42 of the scene pages by their generator) |

D is a docs-only commit. Its installers differ from those of C only because they are built again.

## 3. Preconditions in C

These are code or text, so they must be in C; D cannot carry them (guard a).

1. The scope list of FRZ-001 shows nothing open but the rows of the cut (`scope.md`).
2. **Done.** Every marked picture has a capture command in `tools/docs/capture-screenshots.ts` (`captureCommandOf`; `--check` fails for a marker without one, even
   with `--allow-pending`): the 20 `editors/*` with `--editors`, the
   4 `learn/lesson-checked-*` with `--learn`, and the 8 `screens/*` and 12 `whats-new/*` with
   `--site`. `--site` runs journey 73 (`packages/zplc-ide/scripts/journeys/siteCaptures.ts`, the first lesson of the
   Structured Text plant path) and journey 72 (the board picture) once per language. The run of the landing page and of the page of
   what is new, `landing/run/*`, with `--landing` (`tools/docs/landing-run.ts`): for each look a video (WebM and MP4) and its first
   frame, 12 pictures of the program, and `run.json`. It needs `ffmpeg` on the computer that captures, and its four runs take about
   half an hour. `ZPLC_DOC_SHOTS_OUT=<folder>` runs a mode of these two or `--scenes` into a scratch folder and leaves the manifest
   alone. The 21 `plant/scenes/*`, one picture for both languages, with
   `--scenes`: `packages/zplc-ide/scripts/plant/capture.ts` draws them, and the mode then runs the generator of the scene pages,
   which swaps their 42 markers (SR-18). It runs after the default run, which must see a clean checkout.
3. **Done.** Each Markdown page that shows a picture shows it from one line, so D only swaps each marker for at most one line
   in one of the three forms `check-cut.ts` accepts, with nothing else on the line:
   `![<alt>](/img/<picture>)` in a Markdown page, `<img src={useBaseUrl('/img/<picture>')} alt="<alt>" />` in JSX, or
   a data entry `<key>: '<picture>',`. The Markdown pages take the Markdown image form.
   The landing page takes none of them: it finds its captures by their file when the site is built (`docs/site-captures.js`), and
   shows none that a marker still waits for. Its 5 markers are in `docs/src/components/LandingPage/`: one for each
   `learn/lesson-checked-*` in `Steps.js`, and one for the whole run, `landing/run/run.json`, in `recordedRun.js`. D only removes
   those lines (`docs/src/components/LandingPage/landing.test.js`; `tools/docs/check-site-pages.ts` refuses a pending picture on
   the built page).
4. **Open: the owner's statement S-24 of 2026-12-06 (logbook L1366).** C waits for each of these:
   - **The journey walk** (JRN-001, JRN-003, JRN-008): journeys 1, 3, 4 and 5 walked again against the documentation and
     the packaged Linux app of the day, and journey 2 marked on its documentation (it is walked at the bench); each
     journey with its documented time target and step count; every step still GAP or WRONG in `journeys.md` fixed.
   - **The automated journeys 1 and 3** (JRN-005): written with a person's actions, with no `/src` import and no hook,
     so they run on the installer. Journey 5 corrected.
   - **The capture of every step of journeys 1, 3, 4 and 5**, en and es, on a packaged app, with the seven surfaces of
     UXV-009 covered at least once. It runs on C's rehearsal installers at step 4; before C its routes run on a local
     packaged build (assumption of the writer: the routes are what C must hold, the capture of C itself follows it).

## 4. The steps

| # | Step | Who | Done when |
|---|---|---|---|
| 1 | Fix C: the commit of section 2, on the integration branch, pushed | agent, owner names C | `bun run check:versions` passes on C; C is written into the logbook |
| 2 | Rehearsal of C: dispatch `release.yml` with `version` 2.1.0, `rehearsal` ticked, on the branch at C | owner | the run is green; it lists the pending captures in its summary (`--allow-pending`, `release.yml:96`) and publishes nothing (`scripts/release/resolve-release.ts:6-7`, `:63`); the installers are the `release-bundle-*-preview` artifacts (`release.yml:1190`, `:1319`, `:1456`) |
| 3 | RCN-002: the journeys on the rehearsal installers, Linux under xvfb and Windows | agent | the journey report of each installer, no failure |
| 4 | UXV-009, the final pass (guard e): whole in development on the exact sources of C, and every step of journeys 1, 3, 4 and 5, en and es, captured and measured (UXV-004) on the rehearsal installers of Windows, macOS and Linux, each compared with the same step in development | agent, the owner reads the sheets and checks the plant view on macOS by hand | the sheets and every difference between installer and development, each explained as a finding; a blocker gives a new C and the plan starts again at step 1 (RCN-005) |
| 5 | D-34, the signature: the five journeys of D-30 on the rehearsal installers, Linux and Windows, one walk in each language, with the sheets of step 4 | owner | the owner signs C; what is signed says, surface by surface, whether it was seen on an installer, and on which systems, or only in development (D-34, S-24), and the verification limits of section 7 |
| 6 | The capture run from a clean checkout of C (guard b) | agent | `bun run docs:screenshots` (the default run, which writes the manifest's `commit` and `productVersion`) and every capture command of precondition 2, en and es, light and dark where the page shows both; `manifest.json` names C with `worktreeClean: true` and records the version of C |
| 7 | Make D: each marker removed or swapped for its picture line; `bun tools/docs/capture-screenshots.ts --check` (no `--allow-pending`) and `bun run check:docs` pass; one `docs:` commit on C, pushed | agent | D is pushed and written into the logbook |
| 8 | Guards a and b: `bun tools/ci/release/check-cut.ts --candidate <C> --docs <D>` | agent, then owner | it prints `git diff --name-status C D` and `cut: D differs from C only in captures`, exit 0. Any `refused:` line stops the cut |
| 9 | The pull request of C..D into `master`, merged without squash or rebase, so D itself reaches `master` | owner | D is on `master` with the hash checked at step 8 |
| 10 | The tag: `v2.1.0` on D, pushed | owner | the tag run of `release.yml` passes `validate-version` with no pending capture and creates the **draft** (`release.yml:900-926`) |
| 11 | Guard c: RCN-002 and D-30 again, on the installers of the draft (step 3 by the agent, step 5's five journeys by the owner) | agent and owner | the same reports as steps 3 and 5, on the draft's files |
| 12 | The owner's first launch: the first-run check on a real Mac and a real Windows machine, and the records of gate 6 on the draft's firmware images (REL-016, HIL-009, `handoff.md` row 9) | owner | the records exist |
| 13 | Publication: the owner publishes the draft | owner | `deploy-docs.yml` builds the site from the tag (`:9-11`, `:111`) and `update-channels.yml` runs (`:13-14`); the site is checked at its public address (PUB-005) |

### Usage: the journeys and the capture on an installer (steps 3, 4 and 11)

`ZPLC_JOURNEY_EXECUTABLE=<the executable of the unpacked app>` makes `bun run smoke:journeys` and `bun run capture:uxv` start
that app through `launchPackagedApp` (`packages/zplc-ide/scripts/journeyApp.ts`) instead of Vite and Electron. The private
profile, the CDP port and `ZPLC_JOURNEY_ONLY` work as in a development run. A folder the journey opens is reached from Recent
projects. What needs the development server (a page script that imports `/src`) or a dev-only hook (the folder dialog answer,
the update feed answer, DevFaultProbe, the WebGL journeys' own window) ends `NOT POSSIBLE ... not runnable on a packaged app:
<reason>` in the journey report and in the capture's `manifest.json`. It is never skipped in silence. The packaged app still
refuses those hooks.

Run from a checkout of C, in `packages/zplc-ide`, after `bun install --frozen-lockfile`. The automated golden journeys are
`Golden journey 1, the Learner`, `Golden journey 3, the Teacher`, and `JRN-005 Journey 4` and `JRN-005 Journey 5` of D-30
(`scripts/journeys014/`); `ZPLC_JOURNEY_ONLY=JRN-005` selects journeys 3, 4 and 5, and journey 2 is walked at the bench
(JRN-006). On the local Linux build of 2026-12-06 the four passed on the packaged app, in en and es.

Linux, under xvfb (the AppImage of the rehearsal or the draft, extracted; a local `electron-builder --linux dir` gives
`dist-electron/linux-unpacked/zplc` instead):

```sh
./zplc-2.1.0-linux-x64.AppImage --appimage-extract    # writes squashfs-root/
export ZPLC_JOURNEY_EXECUTABLE=$PWD/squashfs-root/zplc ZPLC_NATIVE_SIM_BIN=<zplc_runtime>
# step 3 and step 11
HOME=$(mktemp -d) ZPLC_PERSIST_ROOT=$(mktemp -d) ZPLC_JOURNEY_ONLY=JRN-005 \
  env -u WAYLAND_DISPLAY xvfb-run -a -s "-screen 0 1920x1200x24" bun run smoke:journeys
# step 4: every step of journeys 1, 3, 4 and 5, per locale, into one new run folder; then the same in development and the report
run=<repository>/.cache/claude-ux-review/uxv-009-<C>
for loc in en es; do for j in "Golden journey 1" "Golden journey 3" "JRN-005 Journey 4" "JRN-005 Journey 5"; do
  HOME=$(mktemp -d) ZPLC_PERSIST_ROOT=$(mktemp -d) ZPLC_JOURNEY_CAPTURE=$run/packaged-$loc ZPLC_JOURNEY_LOCALE=$loc \
    ZPLC_JOURNEY_ONLY="$j" env -u WAYLAND_DISPLAY xvfb-run -a -s "-screen 0 1920x1200x24" bun run smoke:journeys
done; done
# the same loop without ZPLC_JOURNEY_EXECUTABLE into $run/dev-en, $run/dev-es and $run/dev-en-repeat, then:
bun run capture:journeys-report $run     # writes $run/differences.md, the pair sheets and crops/
```

Windows, PowerShell (the setup of the rehearsal or the draft, installed silently into a folder of its own, as `release.yml` does):

```powershell
$target = Join-Path $env:TEMP 'zplc-candidate'
Start-Process .\zplc-2.1.0-win-x64-setup-unsigned.exe -ArgumentList '/S', "/D=$target" -Wait
$env:ZPLC_JOURNEY_EXECUTABLE = Join-Path $target 'zplc.exe'
$env:ZPLC_NATIVE_SIM_BIN = '<zplc_runtime.exe>'
$env:ZPLC_PERSIST_ROOT = (New-Item -ItemType Directory (Join-Path $env:TEMP "zplc-persist-$(Get-Random)")).FullName
$env:ZPLC_JOURNEY_ONLY = 'JRN-005'; bun run smoke:journeys          # step 3 and step 11
# step 4: the loop of the Linux block, with $env:ZPLC_JOURNEY_CAPTURE, $env:ZPLC_JOURNEY_LOCALE and $env:ZPLC_JOURNEY_ONLY
```

`capture:uxv` on a packaged app reaches only the surfaces whose route needs no page script (`shell.welcome`,
`shell.commandBar` idle, `shell.activityRail` in the trial of 2026-12-06). That subset is not UXV-009 evidence (S-24): it loads
no editor, lesson or plant. Step 4 is the per-step capture above (`scripts/journeys014/stepCapture.ts`): the journeys inject the
detectors of `scripts/ux` as source and import nothing from `/src`, and the packaged app's guard against the hooks stays as it
is. The report compares each step with the same step in development and gives every changed region a cause (live values,
antialias, rasterization, scrollbar, state, text, presence, layout) with its crop; nothing is left unexplained, and a build
difference a user would see is a finding. The trial of 2026-12-06 (`jrn-steps-864a37505-run2`, explained in
`explained-aa7fa3fd6.md`) covered the seven surfaces; the one difference caused by the build is expected: Preferences shows the `zplc-mcp` config
preview packaged and the missing-command line in development, which carries no `zplc-mcp`. The rest of the surfaces are
captured in development on C. The known limit for 2.2 is capture routes that drive the app without development modules, so the
whole set runs packaged.

## 5. Guards

- **a. D is only captures.** `tools/ci/release/check-cut.ts` (test `tools/ci/release/check-cut.test.ts`) lists
  `git diff --name-status --no-renames C D`, from the root of the repository whatever the working folder, and refuses,
  naming each path, anything that is not:
  - a picture under `docs/static/img/` (`.png`, `.webp`, `.jpg`, `.jpeg`) whose bytes are a PNG, WebP or JPEG;
  - the four videos of the run in `docs/static/img/landing/run/`, whose bytes are WebM or MP4, and its `run.json`, as the manifest
    records them;
  - the capture manifest;
  - a modified text file under `docs/` whose every hunk removes only whole `capture-pending:` marker lines and blank
    lines (ASCII spaces and tabs only), and adds blank lines and, per removed marker, at most one line in a form of
    precondition 3 that shows that marker's picture.

  A mode change, a type change (a symbolic link, a submodule), a binary file outside the pictures, and a D that does
  not descend from C are refused too. It runs at step 8; the owner can run it again before step 10. It is not wired
  into a workflow: the tag run cannot know C, and the step is one command.
- **b. The manifest names C; the captures show 2.1.0.** The capture tool records `git rev-parse HEAD` and the version of
  the root `package.json` (`capture-screenshots.ts:378-384`, `:437`, `:514`, `:566`), and the application it captures is
  built from that checkout. So the capture run of step 6 runs on a clean checkout of C, which already says 2.1.0 (the
  rehearsal of step 2 refuses a version that differs from `package.json`, `resolve-release.ts:57-60`). `check-cut.ts`
  refuses a picture of D that the manifest records from another commit, a manifest whose `productVersion` is not the
  version of C's `package.json`, and a C whose version has a prerelease label.
- **c.** Steps 3 and 5 run again on the installers of the draft (step 11), before the owner's first launch (step 12).
- **d.** Section 6.
- **e.** UXV-009, as the owner decided on 2026-12-06 (S-24, logbook L1366), at step 4, before the captures (step 6): whole
  in development on the exact sources of C; and on the rehearsal installers of C (Windows, macOS, Linux), every step of
  journeys 1, 3, 4 and 5, en and es, captured, measured (UXV-004) and compared with the same step in development, every
  difference a finding to explain. Across the four journeys, at least once each: a text editor with a program, a graphical
  editor, a reading with a figure, the Guide with a Check result, the plant with the scene running, Preferences and the
  Assistant panel; a missing one is added as a step. The subset the tool reaches today (welcome, command bar, rail) does
  not count. The packaged-app guard is not touched: routes stop importing `/src`, no hook is enabled. On macOS the plant
  view is the owner's check by hand.

## 6. When the first launch fails with the tag pushed (guard d)

A pushed tag only makes a draft. The tag run creates the release with `gh release create --draft --verify-tag` and
refuses to touch a published one (`release.yml:921-926`); every upload checks that the release is still a draft
(`release.yml:1215`, `:1344`, `:1481`, `:1595`). The site and the update channels move only when a person publishes
(`deploy-docs.yml:9-11`, `update-channels.yml:13-14`). So a failure at step 11 or 12 has reached nobody.

A published tag never moves. The path:

1. The draft of v2.1.0 is not published, and the tag `v2.1.0` stays on D, unmoved.
2. If the failure is not in the code (a runner, an upload, a signing service), the owner keeps the draft and runs
   `release.yml` again on the same tag with the rehearsal unticked (`resolve-release.ts:63-66`). The run refreshes
   that draft (`release.yml:921-923`); had the draft been deleted, it would create a new one (`release.yml:925`).
   Steps 11 and 12 then run again on the new files.
3. If the failure is in the code, the owner deletes the draft (the release only, keeping the tag), so it cannot be
   published by mistake; `v2.1.0` then names a version that was never released. The fix goes through a branch and
   `master` as usual, and 2.1.1 is cut from it with this same plan: C' with version 2.1.1, its rehearsal, UXV-009 on
   what the fix touches, the captures again from C' (they must show 2.1.1), D', the tag `v2.1.1`. The CHANGELOG of
   2.1.1 says that 2.1.0 was tagged and not published.

## 7. Verification limits

What the owner signs at step 5 (D-34) includes this list: the states of `screens.md` that no capture produces, so
they were seen neither on an installer nor in development. Owner decision of 2026-12-06 (logbook L1411, item 2): what
remains is a limit of the verification, written in what is signed.

Source: `statesNotProduced` of the newest merged run, `.cache/claude-ux-review/uxv-2026-12-06-77a381522/manifest.json`
(58 surfaces, 149 states), minus the 30 states that the two open branches now capture:
`origin/uxv/xr02-states-editor` (run `states-editor-ba6db35e0`) and `origin/uxv/xr02-states-learn-plant` (runs
`states-learn-plant-3078d63a3` and `states-learn-plant-dedda69dc-checking`, which adds `secondary.guide` checking).
The reasons are those the runs record (`stateReasons`), else those of `stateReason` in
`packages/zplc-ide/scripts/ux/routes.ts`; "not routed yet" means the capture tool has no safe route to the state.
Assumption: the two branches merge before the signature; if one does not, its states return to this list.

**119 states on 55 surfaces.** Not in the count: `editor.controller` and `shell.toast`, not shown in 2.1 (`screens.md`,
"Not shown in 2.1"), and `activity.learn` a module expanded, listed in `screens.md` on 2026-12-06 with a capture route
that no merged run has taken yet.

| Surface | States not produced: reason |
|---|---|
| `shell.welcome` | a recent project that is gone, preferences shown: not routed yet |
| `shell.commandBar` | compiled, busy, disabled: not routed yet; hardware connected: needs a board, which a capture never touches (AGENTS.md rule 8) |
| `shell.activityRail` | one view active, primary sidebar hidden: not routed yet |
| `shell.status` | error: not routed yet; hardware connected: needs a board, which a capture never touches (AGENTS.md rule 8) |
| `shell.statusDetails` | error, hidden: not routed yet |
| `shell.notifications` | empty: draws nothing |
| `shell.updateNotice` | hidden: draws nothing; error: an answer that could not be had shows nothing (REL-021) |
| `shell.recovery` | hidden: draws nothing |
| `shell.boundaryBadge` | hardware: needs a board, which a capture never touches (AGENTS.md rule 8); replay: not routed yet |
| `activity.project` | empty, full, declarations, library folder, renaming: not routed yet |
| `activity.search` | full: not routed yet |
| `activity.tests` | no project, empty, running, cancelled: not routed yet |
| `activity.tests.interlocks` | covered, uncovered, error: not routed yet |
| `activity.plant.group` | no scene, add a plant: not routed yet |
| `activity.learn` | lesson in the Guide, failed assertion, grade unavailable: not routed yet |
| `secondary.guide` | no lesson: not routed yet |
| `secondary.inspector` | empty, an element, online values: not routed yet |
| `secondary.assistant` | loading, waiting for the provider: not routed yet |
| `results.output` | empty, full, error: not routed yet |
| `results.problems` | warnings, full: not routed yet |
| `results.tests` | running, cancelled: not routed yet |
| `results.trace` | stopped at a breakpoint: a breakpoint in the native simulator is not routed yet; full: not routed yet |
| `results.watch` | empty, prepared: not routed yet |
| `results.terminal` | connected, error: not routed yet |
| `editor.il` | modified, online values: not routed yet; breakpoint: a breakpoint in the native simulator is not routed yet |
| `editor.ld` | empty, selection: not routed yet; forced: forcing a value is not routed yet (the native simulator would allow it) |
| `editor.fbd` | empty, selection: not routed yet; forced: forcing a value is not routed yet (the native simulator would allow it); breakpoint: a breakpoint in the native simulator is not routed yet |
| `editor.sfc` | empty, active step: not routed yet; forced: forcing a value is not routed yet (the native simulator would allow it); breakpoint: a breakpoint in the native simulator is not routed yet |
| `editor.fbInstance` | live values: not routed yet |
| `editor.config.tasks` | empty, invalid value: not routed yet |
| `editor.config.io` | empty: not routed yet; a channel the board does not have: needs a board, which a capture never touches (AGENTS.md rule 8) |
| `editor.config.plantMap` | empty (no plant), unbound signal, type mismatch: not routed yet |
| `editor.config.network` | invalid value: not routed yet; disabled by the board: needs a board, which a capture never touches (AGENTS.md rule 8) |
| `editor.config.communication` | invalid value: not routed yet; disabled by the board: needs a board, which a capture never touches (AGENTS.md rule 8) |
| `editor.config.target` | firmware building, firmware error: needs a board, which a capture never touches (AGENTS.md rule 8) |
| `editor.settings` | invalid value: not routed yet |
| `editor.preferences` | assistant section, changed: not routed yet |
| `editor.learn` | progress, offline: not routed yet |
| `editor.changes` | a difference, saved: not routed yet |
| `editor.plant` | loading, no runtime: not routed yet |
| `learn.tryIt` | running, switch on: not routed yet |
| `learn.exercise` | checking, passed, failed assertion: not routed yet |
| `learn.result` | passed, grade unavailable: not routed yet |
| `learn.boardTrack` | wiring, waiting for the learner: not routed yet |
| `learn.lab` | live, paused, fault: not routed yet |
| `plant.operate` | running: not routed yet; operated from the keyboard: not routed yet |
| `plant.chooser` | a scene chosen: not routed yet |
| `plant.editor` | empty: not routed yet |
| `plant.live` | replay: not routed yet |
| `plant.faceplate` | offline: not routed yet |
| `dialog.palette` | results, no result, disabled commands: not routed yet |
| `dialog.newProject` | from an example, invalid name: not routed yet |
| `dialog.explorer` | invalid name, confirm delete: not routed yet |
| `dialog.generatedCode` | assembly: not routed yet |
| `dialog.deploy` | deploying: not routed yet |
