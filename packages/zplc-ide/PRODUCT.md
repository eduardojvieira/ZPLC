# Product

<!-- impeccable:product-schema 1 -->

## Platform

desktop

## Users

The primary user is a controls engineer or PLC programmer working locally at a
desktop workstation to build, test, simulate, commission, and debug control
logic. A learner uses the same product to understand those workflows. Educators,
maintainers, and local coding agents are secondary users where the relevant
workflow explicitly supports them.

## Product Purpose

ZPLC is a desktop environment for programming, testing,
simulating, learning, building, deploying, and debugging PLC projects against
the same runtime semantics and evidence model. Success is a user completing a
verified PLC task without needing a terminal for the main path of the ZPLC application.

## Positioning

ZPLC shares one project model, PLC semantics, Tool API, and evidence spine
across the ZPLC application, CLI, AI, MCP, the plant, Learn, and supported hardware workflows.
AI can explain and prepare locally verifiable changes, but it is structurally
prevented from initiating physical operations.

## Operating Context

ZPLC runs as a React web interface inside an Electron desktop application on
Windows, Linux, and macOS. It keeps project work in a user-selected folder and
can work without AI. Its programming surfaces include ST, IL, LD, FBD,
and SFC; POSIX provides simulation evidence, while Zephyr hardware workflows stay
human-controlled.

## Capabilities and Constraints

- The ZPLC application supports project work, compilation, temporal tests, simulation,
  evidence, and staged hardware workflows through shared contracts.
- Build runtime firmware, flash runtime firmware, deploy a `.zplc` program,
  and run/debug are separate operations.
- The main path is one action. In simulation, Run saves what is unsaved, builds
  what is stale and starts the program on the native runtime; there is no Connect
  because the session is implicit. A board keeps Connect and Deploy as separate,
  explicit steps. The target is chosen in one selector, the plant opens as a document
  next to the program, and the status line shows one line of what is true now.
- The workbench has six regions with one job each: the command bar, the activity
  rail with its primary sidebar (Project, Search, Tests, Plant, Learn), the editor
  area, the secondary sidebar (Inspector, Guide, Assistant), the results panel and
  the status rail. A lesson is the Guide beside the program, with Check in its
  action bar; the plant has its own activity, a plant map editor and an editable
  Inspector section for the selected part.
- Plant I/O mode, where the plant feeds a connected board, is an action a person
  confirms every session; the status rail shows it as a third state, apart from
  Simulation and Board. AI and MCP cannot start it.
- AI and MCP can inspect, validate, compile, test, simulate, and retrieve
  evidence inside a workspace. They cannot initiate physical operations,
  expose a shell, or use raw serial.
- Evidence gates every timing, hardware, support, and release claim. POSIX is
  not HIL evidence and WASM is a declared degraded fallback.
- ZPLC is not a certified safety PLC. It does not claim universal OTA,
  remote MCP, cloud collaboration, external PLC control, or public extension
  marketplaces in the 2.0 GA scope.

## Brand Commitments

The product is named ZPLC; its version is shown apart from the name. Its voice is direct, calm, and aware of
industrial evidence. The user requires a “calma industrial” character; the
visual language is the Wiring Ledger direction, described as shipped in
`DESIGN.md`: its tokens, signal vocabulary and component kit are the single
source of the interface's colours, type and controls.

## Evidence on Hand

Repository evidence includes the product overview in `README.md`, the approved
2.0 foundation RFC in `specs/010-zplc-2-0-foundation/spec.md`, the C99 runtime
under `firmware/lib/zplc_core`, the current IDE in `packages/zplc-ide`, and
published documentation under `docs/`. The repository explicitly distinguishes
host, QEMU, target-build, HIL, and manual evidence. There are no customer
testimonials, certifications, or production-qualification evidence to present
as proof.

## Product Principles

1. One project model and one PLC semantics across every experience.
2. Evidence over claims; a visible result must identify what verified it.
3. Useful workflows remain available without AI.
4. Human authority over hardware and explicit separation of physical actions.
5. Progressive migration preserves valuable working assets without freezing
   unsafe or duplicate implementations.

## Accessibility & Inclusion

The golden path of the ZPLC application must be operable by keyboard and meet WCAG AA. Status
cannot rely on color alone. Light, dark, high-contrast, and reduced-motion
experiences are required for published workflows.

What is enforced today: CI computes the WCAG 2.2 contrast ratio of every
declared foreground and background pair from the design tokens in the light,
dark and high-contrast themes; the kit guard fails on a form control without a
label, an icon-only button without an accessible name, a focus indicator other
than the global one, and text under 11 pixels outside the visual editors that
are listed. A screen-reader check of the main path on Windows and macOS is a
manual release step and is not yet recorded.
