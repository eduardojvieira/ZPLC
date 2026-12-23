# Contributing to ZPLC

Thank you for helping. ZPLC runs near machines, so a change is judged by what it
proves as well as by what it does. This page gets you from a fresh clone to a
checked change: set-up, build, the test command of each layer with how long it
takes, and how to send the result.

- Contributions target `master`. Issues and pull requests may be in English or
  Spanish.
- Be kind: [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md). Vulnerabilities go to a
  private advisory: [SECURITY.md](SECURITY.md).
- History is rewritten once for decision D-05 (a schematic and old build trees
  leave it). Old clones need a reset: [History rewrite](docs/docs/development/history-rewrite.md).
- How the repository fits together: [ARCHITECTURE.md](ARCHITECTURE.md). The rules
  a change must respect, in plain language: [Engineering principles](docs/docs/contributing/principles.md).

## What you need

| Tool                                    | Version                                                                                   | Needed for                                                                                                                     |
| --------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| [Bun](https://bun.sh)                   | 1.3.14 (the version CI uses)                                                              | Everything TypeScript, and the task runner                                                                                     |
| CMake and a C99 compiler (gcc or clang) | CMake 3.20 or newer                                                                       | The C core and the native runtime                                                                                              |
| clang-format                            | 23.1.3 exactly (`pipx install clang-format==23.1.3`; set `CLANG_FORMAT` if not on `PATH`) | `bun run format` and `format:check`, for the C files only                                                                      |
| Chrome or Chromium                      | Any recent version (`ZPLC_CHROMIUM_BIN` if not on `PATH`)                                 | The browser tests of `bun run test:ide:ci` (nine `*.browser.test.ts` files)                                                    |
| clang and lld                           | Any recent version                                                                        | The WebAssembly tests, which are skipped without them                                                                          |
| Python                                  | 3.10 or newer                                                                             | The generators, validators and the firmware method                                                                             |
| Node.js                                 | 20                                                                                        | The documentation site build and `bun run release:rehearsal`                                                                   |
| Zephyr SDK                              | 1.0.1                                                                                     | The firmware layer only; `tools/firmware-test/setup.sh` creates the workspace and `west` and tells you when the SDK is missing |
| A display                               | X11 or Wayland                                                                            | The end-to-end journeys only                                                                                                   |

The commands below are written for Linux and macOS shells. Windows contributors
should use WSL 2 for the firmware layer.

## Set up

```bash
git clone https://github.com/eduardojvieira/ZPLC.git
cd ZPLC
bun run setup
```

`bun run setup` installs the locked dependencies, builds the compiler and builds
the native runtime (`zplc_runtime` only: it builds no `zplc_loopback`, so the
communication tests that need it are skipped until you build it
with the CMake commands of the [README](README.md#runtime-on-your-computer)). Some
checks also need a browser, or clang and lld: see the table above. Run `bun run`
with no argument to list every recipe.

## One task runner

The entry point is `bun run <recipe>` at the repository root; `package.json`
holds the recipes, and CI calls the same ones. The `justfile` only forwards to
them.

| Recipe                                        | What it does                                                                                                                                                                          |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `setup`                                       | Install dependencies, build the compiler, build the native runtime                                                                                                                    |
| `build:runtime`                               | Build the native runtime into `firmware/lib/zplc_core/build/zplc_runtime`                                                                                                             |
| `build:compiler`, `build:ide`                 | Build the compiler package, or typecheck and bundle ZPLC                                                                                                                              |
| `lint`, `typecheck`                           | ESLint with the type-aware promise rules, and the strict type-check of every TypeScript program (needs `build:compiler` first)                                                        |
| `test:core`                                   | C suites under the address and undefined-behaviour sanitizers                                                                                                                         |
| `test:compiler:ci`, `test:ide:ci`, `test:ci`  | TypeScript suites, judged against the list of expected failures                                                                                                                       |
| `test:journeys`                               | End-to-end journeys on the real application                                                                                                                                           |
| `setup:firmware`, `test:firmware`             | Firmware suites on Linux (Zephyr)                                                                                                                                                     |
| `contract:check`                              | The generated binary contract is in step with its source                                                                                                                              |
| `format`, `format:check`                      | Prettier (TypeScript, JavaScript, CSS, JSON, Markdown) and clang-format (C): write the layout, or check it and the line limit (needs `clang-format` 23.1.3)                           |
| `check:line-length`                           | No hand-written source line is over 140 columns (the last step of `format:check`)                                                                                                     |
| `lint:c`                                      | `clang-tidy` over the core, the POSIX HAL and the host application, every finding an error (needs `clang-tidy` 23.1.3 exactly)                                                        |
| `check:test-sources`                          | No test reads the text of product source or matches generated assembly, except the files listed for replacement                                                                       |
| `simulate <project>`                          | Run a project's scenario tests on the native runtime                                                                                                                                  |
| `dev`                                         | Run ZPLC in development mode against the native runtime                                                                                                                               |
| `docs:start`, `check:docs`                    | Serve the site, or generate, check and build it                                                                                                                                       |
| `check:docs-samples`                          | Compile every documentation sample marked runnable, and run those that state a result (needs the compiler and the native runtime built)                                               |
| `check:docs-config`                           | Build every configuration fragment of a page (`json zplc-fragment`), run every scenario of a page (`json zplc-scenario`) and validate every board entry of a page (`json zplc-board`) |
| `check:doc-claims`, `check:capability-claims` | Every name a page mentions exists in the source; no sentence of the public text states a capability that nothing executed backs                                                       |
| `docs:screenshots`                            | Capture the screenshots of the tutorial in the real application (needs a display) and write their manifest                                                                            |
| `release:rehearsal`                           | The checks the release workflow runs before it builds anything                                                                                                                        |

## Build

```bash
bun run build:runtime      # native runtime, about 5 s
bun run build:compiler     # compiler package, about 1 s
bun run build:ide          # typecheck and bundle ZPLC, about 15 s; needs Bun 1.3.14 but not clang
```

`build:runtime` is these two commands, in case you do not have Bun yet:

```bash
cmake -S firmware/lib/zplc_core -B firmware/lib/zplc_core/build -DCMAKE_BUILD_TYPE=Release
cmake --build firmware/lib/zplc_core/build --target zplc_runtime --parallel
```

ZPLC finds the runtime at `firmware/lib/zplc_core/build/zplc_runtime`, or at
the path in `ZPLC_NATIVE_SIM_BIN`. The runtime is the simulator: it runs the same
core as the board, on your computer.

## Test, layer by layer

Run the command of every layer you touched before you open a pull request. The
times were measured on 2026-10-10 on a Linux x86-64 desktop with warm caches while
other jobs were running, so read them as an order of magnitude.

| Layer                              | Command                                                     | Typical time                                           | What a pass shows                                                                                                                                                               | What it does not show                          |
| ---------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| C core, loader, host runtime       | `bun run test:core`                                         | about 1 min, the first run included                    | The C suites pass with the address and undefined-behaviour sanitizers on a 64-bit host                                                                                          | Behaviour on a 32-bit target or a board        |
| Compiler and assembler             | `bun run test:compiler:ci`                                  | about 6 s                                              | The compiler tests pass and every failure is a listed one                                                                                                                       | Behaviour of the generated code in the VM      |
| Application, CLI, MCP, conformance | `bun run test:ide:ci`                                       | about 1 h, or 8 shards of about 8 min (CI, 2026-12-22) | Compiled programs run in the real VM and give the expected memory; the logic of the application and the Tool API behave                                                         | A rendered screen in the real application      |
| Lint and types                     | `bun run lint`, `bun run typecheck` and `bun run build:ide` | about 35 s, 20 to 40 s and 15 s                        | ESLint is clean, including the rules that reject an unhandled promise; every TypeScript program, tests and scripts included, type-checks with the strict flags; and ZPLC builds | Behaviour                                      |
| Binary contract                    | `bun run contract:check`                                    | about 1 s                                              | Generated C, TypeScript, Python and docs files match `contract.json`, and the golden numbers hold                                                                               | Anything outside the contract                  |
| The real application               | `bun run test:journeys`                                     | about 44 min on 4 cores                                | The end-to-end journeys pass in Electron: open, edit, build, simulate, watch, break, force, save                                                                                | A physical board                               |
| Firmware on Linux                  | `bun run test:firmware` (after `bun run setup:firmware`)    | about 4 min; set-up about 6 min once                   | The Zephyr suites pass on `native_sim` (64 and 32 bit) and QEMU Cortex-M3 and M0, and every image is inside its flash and RAM budget                                            | Timing, interrupts and drivers of a real board |

Notes that save time:

- **Expected failures.** Any intentionally failing conformance case is tracked in
  `tools/ci/expected-failures.json` with the requirement that will fix it (the
  list is currently empty, so every test is expected to pass). `bun run
test:compiler:ci` and `bun run test:ide:ci` compare the JUnit output against
  that list: they pass only when every failure is listed, and fail on any
  unlisted failure or any listed case that now passes (remove its entry then).
- **Hardware, display and real-model steps.** Checks that drive a physical board
  (`tools/hil/`), open the real Electron window (`bun run test:journeys`, `bun
run docs:screenshots`) or call a live AI model (`tools/ai-eval/` outside dry
  mode) require a bench, a display or model credentials respectively, and are not
  run during a headless clean-clone check. A person always starts physical board
  operations.
- **One file or one case.** `bun test <path>` inside `packages/zplc-ide` or
  `packages/zplc-compiler` runs one file. `ZPLC_JOURNEY_ONLY=<text> bun run
test:journeys` runs the journeys whose name contains the text.
- **Journeys** use `packages/zplc-ide/node_modules/electron/dist`. If it is
  missing, run `bun run --cwd packages/zplc-ide electron:install`, then
  `bun run --cwd packages/zplc-ide build`, `build:assets` and `electron:compile`.
- **Firmware** modes can be run one at a time, for example
  `tools/firmware-test/run.sh native`. [Firmware testing](docs/docs/development/firmware-testing.md)
  explains each mode and the size budgets.
- **Evidence levels.** Host, QEMU, target build, bench and manual results are
  different levels, and a lower one never proves a higher one. Name the level in
  your pull request.

## Simulate

```bash
bun run simulate packages/zplc-ide/projects/motor_plant
```

This runs the project's scenario tests on the native runtime, headless, in under a
second, and prints `test passed` or the failing assertion. To work in the
application instead, `bun run dev` builds the runtime and starts ZPLC in
development mode (it needs a display). The **Simulation** target uses the
same runtime.

## Documentation

```bash
bun run docs:start         # serve the site with live reload
bun run check:docs         # generate, check and build English and Spanish, about 39 s warm, 2 min cold
```

`check:docs` regenerates the reference pages from the C headers and the board
manifest, fails on a page that stops mid-sentence, that the sidebar neither lists nor leads to, that has
no twin in the other language or a twin of a different structure, fails on a name
that the source does not have and on a sentence that states a capability that no
executed check backs, compiles every code sample whose fence says `runnable` (and
runs the ones that state a result; the convention is on the
[Contributing](docs/docs/contributing/index.md#runnable-documentation-samples)
page), builds every configuration fragment, and builds both languages. It needs the compiler and the native runtime
built (`bun run build:compiler`, `bun run build:runtime`). Links between pages
are relative `.md` paths. A user-visible change updates
`docs/docs/` and `docs/i18n/es/` in the same pull request.

## Release rehearsal

```bash
bun run release:rehearsal  # about 5 s
```

It runs, without building any installer, what the release workflow checks first:
that every package carries the same version, the release helpers and the
integrity bundle, the workflow action pins, the release evidence and board
manifest validators, the repository hygiene audit and the contract check.
Installers are built by the release workflow; to package ZPLC on your own
machine use `bun run --cwd packages/zplc-ide electron:build:linux` (or `:mac`,
`:win`).

## Formatting and line length

One formatter per language, run by `bun run format` and enforced in CI by the
`format` job (`bun run format:check`): Prettier for TypeScript, JavaScript, CSS,
JSON and Markdown, clang-format for C. Their output changes between versions, so
both are pinned: Prettier as an exact devDependency, clang-format as
`pipx install clang-format==23.1.3`. The settings are in `.prettierrc.json`,
`.clang-format` and `.editorconfig`; the style is the one the code already had
(single quotes, semicolons, two spaces, four in the compiler package, the LLVM
base for C).

The limit is 140 columns for hand-written source code (TypeScript, JavaScript,
CSS, C and headers). It was chosen from the line lengths of the tree: 3 per cent
of the lines were over 140 and 5.7 per cent over 120, and at 120 the formatters
left 4163 lines that need a hand edit against 1476 at 140. Prettier and
clang-format wrap code but never a string or a comment, so `format` also runs
`tools/ci/wrap-long-lines.ts`, which cuts a long string at a space (`'a ' + 'b'`,
the same value) and re-wraps a long comment; what it cannot cut is reported by
`bun run check:line-length` and is wrapped by hand.

What the limit does not cover, and why:

- Markdown is formatted (`proseWrap: preserve`, so no paragraph is re-wrapped) but
  not held to the limit: prose is not source code, and a line break inside a
  paragraph changes how it reads in a diff, not on the page. The pages of
  `docs/` are read as MDX, as Docusaurus reads them.
- JSON is formatted, and is data: a string in it cannot be wrapped.
- The messages of the interface catalogs (`packages/zplc-ide/src/i18n/`): each is one
  literal whose type `t()` reads for its `{name}` placeholders.
- The files a tool writes whole are in `.prettierignore`, each with the generator
  that owns its bytes. The generated blocks inside a hand-written page or header
  are left alone as well.

When a change fails `format:check`, run `bun run format` and commit the result.

`bun run hooks:install` installs a pre-push hook that runs the format check and the type check; it does not replace a
different hook. A clang-format outside `PATH` is named with the `CLANG_FORMAT` environment variable.

## Integrate work branches

Maintainer tools, Linux only (they need `xvfb-run` and `cmake`):

- `bun run gate <plan.json>` takes each branch of the plan in order: it merges the integration branch into it in the
  branch's worktree and runs the checks there. Only when they are green it builds the merge commit, pushes it, confirms
  that `origin` holds it, and then fast-forwards the integration worktree; a refused push leaves that worktree as it was.
  The first failed step stops the run. An entry with a `p3` exception also installs, builds and runs that journey in the
  integration worktree. The plan format is at the top of `tools/ci/gate.ts`.
- `bun run pass:uxv --worktree <integration worktree> --review <folder>` runs the capture pass into a new folder and
  stops at the first step that fails. The review folder must be inside a `.cache` folder. Run it alone on the machine.

## Make a change

1. Branch from `master` and keep the change to one purpose.
2. Write the test first and watch it fail for the right reason. Test behaviour:
   compile a program, load it into the VM, render the screen. Do not assert on
   source text: `bun run check:test-sources` fails on a test that reads the text
   of product source, and the list of old offenders can only shrink.
3. Make the change, then run the command of each layer you touched.
4. Update the English and Spanish documentation together when a claim, a
   workflow or a limitation changes.
5. Commit with [Conventional Commits](https://www.conventionalcommits.org), one
   work unit per commit with its tests and docs.
6. Open the pull request with its template: the commands you ran, what they
   printed, and the evidence level behind each claim.

Things that need a reason on the pull request: a new dependency (a concrete need
and a recorded decision), a change to the binary contract (raise the draft
counter, see
[Changing the binary contract](docs/docs/contributing/index.md#changing-the-binary-contract)),
and anything that changes an output's safe or off default.

## How a change is reviewed

Every pull request goes through automated checks in `.github/workflows/ci.yml`
and a human review against the [engineering principles](docs/docs/contributing/principles.md):

1. **Automated CI checks.** GitHub Actions runs:
   - `typescript`: CI, documentation, AI-eval (dry mode) and history tooling tests,
     requirement index and coverage checks, version and release-helper checks,
     compiler build and tests, `lint`, `typecheck`, `build:ide` and the
     journeys.
   - `ide-tests`: the application, CLI, MCP and conformance suites across eight shards.
   - `format`: `bun run format:check` (Prettier, `clang-format` 23.1.3 and the
     140-column line-length guard).
   - `host-core` and `host-core-sanitized`: C99 core, loader and host runtime
     tests, including AddressSanitizer and UndefinedBehaviorSanitizer.
   - `freertos-port`: the FreeRTOS POSIX simulator port.
   - `zephyr-twister` and `zephyr-cross-build`: Zephyr `native_sim` suites and
     cross-builds with size budgets for all seven boards.
   - `docs-and-truth`: the repository hygiene and spec-scope audits, the release
     evidence and board manifest validators, the HAL contract check, the page
     validator and the generated-reference checks, `check_doc_claims`, the test
     inventory and source guard, the workflow lint, the binary contract check and
     the runnable documentation samples, then the docs generate, validate and
     build. It does not run `check_capability_claims`, `check_plant_claims`,
     `check-docs-config` or the screenshot check, so `bun run check:docs` locally
     checks more than this job.
2. **Pull request template and evidence.** Fill in `.github/PULL_REQUEST_TEMPLATE.md`
   with the exact commands you ran, what they printed, and the evidence level
   (host, QEMU, target build, bench or manual) behind each claim.
3. **Human review.** A reviewer checks that:
   - the change stays to one purpose with Conventional Commits and keeps tests
     and docs with code;
   - behaviour changes have a test that fails without the change and asserts
     behaviour rather than product source text (`bun run check:test-sources`);
   - layer, safety and trust boundaries hold (C99/HAL separation, safe/off
     defaults, narrow validated Electron IPC, and human-only physical operations);
   - user-visible changes update `docs/docs/` and `docs/i18n/es/` together;
   - any new dependency, binary contract change or safe-default change has an
     explicit justification in the pull request description.

## Rules that do not bend

- Outputs default to a documented safe state, and a reboot, timeout, fault or
  invalid program never resumes control by itself.
- Build firmware, flash, deploy a program and run or debug are separate
  operations, each with its own evidence, and a person starts each physical one.
  Do not publish, flash hardware, deploy a PLC program or actuate equipment
  without explicit authorization.
- The renderer is unprivileged and every IPC request is validated.
- AI and MCP must not flash, deploy to hardware, force I/O, change RUN or STOP,
  access raw serial or invoke a shell. Over MCP, an agent may set inputs and step
  a simulator that is private to it.

## Reporting a problem

Open an issue from a template:

- **Bug report** for something that does not behave as documented.
- **Board report** for what happened when you built, flashed or ran ZPLC on a
  board, working or not. Name the exact board and firmware; one bench is a lead,
  not a qualification.

Questions and ideas are welcome in Discussions. Do not put credentials, tokens or
device identifiers in anything public.

## Roadmap

No dates: a gate closes when its checks pass. The full page is
[Roadmap](docs/docs/contributing/roadmap.md).

- **Done:** five IEC 61131-3 languages with all standard compiler functions
  available in FBD and Ladder; bundled native simulator with 3D plant simulation
  and scripted scenarios; the built-in course (113 lessons in 20 modules, 14 of
  them in two languages, English and Spanish); built-in AI assistant and bundled
  `zplc-mcp` server for simulation-only write, test and debug; seven Zephyr board
  profiles at `cross-build` level; Linux firmware test method (`native_sim` and
  QEMU); generated binary contract with draft counter; release pipeline with
  rehearsal mode; bilingual documentation checks.
- **Next:** human bench records on the Raspberry Pi Pico and
  ESP32-S3-DevKitC-1, final visual verification, and candidate sign-off on the
  packaged installers before 2.1.0 ships.
- **Later:** Windows host simulator communication blocks (Modbus, MQTT, loopback
  and device link), signed distribution channels, and further board bench
  records; safety certification, board production qualification and timing
  guarantees are not planned for 2.1.

## Where things are

| You are looking for                         | It is in                                                     |
| ------------------------------------------- | ------------------------------------------------------------ |
| PLC example projects to open in ZPLC        | [`packages/zplc-ide/projects/`](packages/zplc-ide/projects/) |
| VM assembly fixtures used by the C tests    | [`examples/`](examples/README.md)                            |
| Language conformance programs               | [`conformance/`](conformance/)                               |
| The documentation site, English and Spanish | `docs/docs/` and `docs/i18n/es/`                             |
| Versioning rules                            | [VERSIONING.md](VERSIONING.md)                               |
| What changed                                | [CHANGELOG.md](CHANGELOG.md)                                 |
