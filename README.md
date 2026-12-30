<p align="center"><img src="tools/brand/mark.svg" alt="ZPLC mark" width="96" height="96"></p>

# ZPLC

**Open-source IEC 61131-3 PLC runtime and development environment on Zephyr RTOS.**

ZPLC is one free desktop application that takes you from your first rung of Ladder to a real board controlling a machine — joining four legs (**Learn**, **Program**, **Simulate and check**, **Take it to hardware**) for learners, makers, teachers and AI workflows, while stating what is verified at every step.

- **Install ZPLC:** [Windows](docs/docs/getting-started/install.md#windows) · [macOS](docs/docs/getting-started/install.md#macos) · [Linux](docs/docs/getting-started/install.md#linux) ([install guide](docs/docs/getting-started/install.md))
- **First lesson:** [Your first blink in simulation](docs/docs/learn/lessons/first-blink-simulation.md)

> **Status:** ZPLC 2.1. The newest stable release is on [GitHub releases](https://github.com/eduardojvieira/ZPLC/releases), with its `SHA256SUMS`. Limits and evidence: [Safety and limitations](docs/docs/safety-and-limitations.md) · [Hardware support](docs/docs/reference/capabilities-evidence.md). Every board is cross-build only; no physical board run is recorded.

[Download ZPLC](https://github.com/eduardojvieira/ZPLC/releases) · [Documentation](https://eduardojvieira.github.io/ZPLC/) · MIT licence

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Zephyr: pinned in west.yml](https://img.shields.io/badge/Zephyr-pinned%20in%20west.yml-blue.svg)](west.yml)
[![C99](https://img.shields.io/badge/C-C99-green.svg)](https://en.wikipedia.org/wiki/C99)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-blue.svg)](https://www.typescriptlang.org/)

| Leg                     | What you do                                              | What ZPLC gives                                                                                                                                                                                                                                                                            |
| ----------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Learn**               | Understand an idea and practise it                       | The built-in course inside ZPLC, in five IEC 61131-3 languages (English and Spanish)                                                                                                                                                                                                       |
| **Program**             | Write, read and change a program                         | Desktop editors for ST, IL, LD, FBD and SFC, the compiler, the built-in assistant and an MCP server                                                                                                                                                                                        |
| **Simulate and check**  | See the program run a plant and know whether it is right | A 3D plant with physics, scripted scenario tests and deterministic grading, with no hardware needed                                                                                                                                                                                        |
| **Take it to hardware** | Run the same bytecode on a board                         | A small C99 runtime on low-cost Zephyr microcontrollers (seven board profiles, cross-build only) and [plant I/O mode](docs/docs/plant/io-mode.md), which lets a board run your program against the simulated plant (shown on the host, native simulator and QEMU; no board has run it yet) |

## Download

Installers are files of a [GitHub release](https://github.com/eduardojvieira/ZPLC/releases),
the only channel that exists today. The newest stable release is there, with its `SHA256SUMS`. Check the file against `SHA256SUMS`, then open it ([Install ZPLC](docs/docs/getting-started/install.md)):

- **Windows:** the `setup-unsigned.exe` installer or `portable-unsigned.exe` ([Windows install steps](docs/docs/getting-started/install.md#windows)). It is unsigned: choose **More info**, then **Run anyway** when SmartScreen warns; Smart App Control blocks it outright.
- **macOS:** the `.dmg` or `.zip` for your chip (`arm64` or `x64`, [macOS install steps](docs/docs/getting-started/install.md#macos)). The app is signed ad hoc and not notarized: choose **Done**, then **Privacy & Security**, **Open Anyway**.
- **Linux:** the `.deb` or `.rpm`; the AppImage if neither fits ([Linux install steps](docs/docs/getting-started/install.md#linux)). They are unsigned, so the checksum is your check.

## What you can do today

- Write programs in Structured Text, Instruction List, Ladder, FBD or SFC in ZPLC, including every standard function of the compiler in FBD and Ladder.
- Compile them to `.zplc` bytecode and run them in the bundled host simulator, with no hardware.
- Watch programs drive simulated 3D plants with physics, and test them with scripted scenarios from the Tests activity or `zplc-cli`.
- Start from one of 143 example projects, such as a tank level controller, a conveyor, motor start/stop and a pedestrian crossing. They are in [`packages/zplc-ide/projects/`](packages/zplc-ide/projects/) and on the Welcome screen.
- Learn PLC programming from zero with the built-in course: 113 lessons in 20 modules, 14 of them in two languages (Structured Text or Ladder), in English and Spanish, with reading pages and try-it labs.
- Use the built-in assistant for reviewed code proposals, or connect an external AI agent over the bundled `zplc-mcp` server to read, write, build, test and debug in a private simulation; neither ever acts on hardware or on a session a person is running ([AI assistant and MCP](docs/docs/guides/ai-and-mcp.md)).
- Build the runtime for seven Zephyr boards (cross-build only).

## What it runs on

| Part                | Runs on                                                                                                                                                                                                                                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Desktop application | Windows, macOS and Linux. The installers are unsigned. On Windows, the host simulator does not include Modbus, MQTT, loopback or device link ([known limit](docs/docs/getting-started/install.md#known-limit-on-windows-simulator-communication)).                                                                        |
| Simulator           | Your computer, as a host build of the same C runtime. The desktop application bundles it.                                                                                                                                                                                                                                 |
| Boards              | Raspberry Pi Pico (RP2040), Arduino GIGA R1, ESP32-S3 DevKitC, STM32F746G Discovery, STM32 Nucleo-H743ZI, Arduino Opta WiFi and Waveshare RP2040-Zero. All seven cross-build only: the firmware builds in CI and has not been run on a physical board ([Hardware support](docs/docs/reference/capabilities-evidence.md)). |

## Try it

1. Download the installer for your system from [GitHub Releases](https://github.com/eduardojvieira/ZPLC/releases) and [verify it](docs/docs/getting-started/install.md#verify-the-download); first-launch steps: [Windows](docs/docs/getting-started/install.md#windows) · [macOS](docs/docs/getting-started/install.md#macos) · [Linux](docs/docs/getting-started/install.md#linux).
2. Open ZPLC. Windows and macOS warn about unsigned apps; the install page shows how to continue.
3. To start learning from zero, choose **Learn** on the Welcome screen and press **Start the course** ([Your first blink in simulation](docs/docs/learn/lessons/first-blink-simulation.md), or start the Ladder path at [What a PLC is: your first rung](docs/docs/learn/lessons/ld-what-is-a-plc.md)).
4. Or copy the **Blinky (structured text)** example, compile it, check that the target selector says **Simulation**, and press **Run** (a simulation needs no **Connect**). The tutorial [Blink without hardware](docs/docs/tutorials/blink-without-hardware.md) walks through it, ending in a passing scenario test.

## How it compares

Checked on 2026-10-09 against the sources linked in each row. The cells repeat
what each project says about itself; we did not install or test the others.

| Project                                                                              | Licence and cost                                                                                                                                                                  | Languages                                                                       | Where it runs                                                                                                                                                                |
| ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ZPLC                                                                                 | MIT ([LICENSE](LICENSE))                                                                                                                                                          | ST, IL, LD, FBD, SFC                                                            | Desktop application on Windows, macOS, Linux. Runtime on seven Zephyr boards (cross-build only) and as a host simulator.                                                     |
| [OpenPLC](https://github.com/Autonomy-Logic/openplc-runtime) (Editor and Runtime v4) | [Editor](https://github.com/Autonomy-Logic/openplc-editor): GPL-3.0. Runtime: MIT. The v3 runtime repository is [marked end of life](https://github.com/thiagoralves/OpenPLC_v3). | Ladder, Structured Text, Function Block Diagram and other IEC 61131-3 languages | Editor: desktop app for macOS, Windows and Linux. Runtime: Linux on x86_64, ARM64 and ARMv7, or Docker.                                                                      |
| [Beremiz](https://github.com/beremiz/beremiz)                                        | IDE: GPL v2 or later. Python runtime: LGPL v2 or later. C++ runtime: GPL v3 or later.                                                                                             | LD, FBD, SFC, IL, ST ([Beremiz](https://beremiz.org/))                          | Compiles PLC programs to C and then to native code, for a bare-metal microcontroller, an industrial controller or a Linux PC. IDE: Windows installer and Linux Snap package. |
| [CODESYS](https://store.codesys.com/en/codesys.html)                                 | [Development System: free of charge in the CODESYS Store](https://store.codesys.com/en/engineering/ide.html); a licence agreement applies.                                        | FBD, LD, IL, ST, SFC editors (IL is no longer maintained but can be enabled)    | Integrated compilers for many CPU platforms. A web-based CODESYS 4 is available for Windows x64, Linux x64 and Linux ARM64.                                                  |
| [Arduino PLC IDE](https://docs.arduino.cc/software/plc-ide/)                         | Free download, Windows only. Compatible devices need a licence activation.                                                                                                        | IEC 61131-3 languages                                                           | Arduino devices that support it, such as Opta and Portenta Machine Control.                                                                                                  |

ZPLC has no hardware test results yet. Beremiz says on its website that it has
been maintained in the open since 2007.

## Documentation

The full documentation, including the runtime architecture, board references and
language references, is on the **[documentation site](https://eduardojvieira.github.io/ZPLC/)**.

- [Getting started](https://eduardojvieira.github.io/ZPLC/docs/getting-started)
- [Learn (the built-in course)](docs/docs/learn/index.md)
- [Simulated plants](docs/docs/plant/index.md)
- [AI assistant and MCP](docs/docs/guides/ai-and-mcp.md)
- [Platform overview](https://eduardojvieira.github.io/ZPLC/docs/platform-overview)
- [System architecture](https://eduardojvieira.github.io/ZPLC/docs/architecture)
- [Runtime and hardware abstraction layer (HAL)](https://eduardojvieira.github.io/ZPLC/docs/runtime)
- [Languages and Structured Text reference](https://eduardojvieira.github.io/ZPLC/docs/languages)
- [Desktop application](https://eduardojvieira.github.io/ZPLC/docs/ide)
- [Integration and deployment](https://eduardojvieira.github.io/ZPLC/docs/integration)
- [Release notes](docs/docs/release-notes/index.md)

---

## Build from source

### Desktop application (Linux and macOS)

You need Bun 1.3.14, CMake (3.20 or newer) and a C99 compiler. `bun run setup`
installs the locked dependencies, builds the compiler package and builds the
native simulator (`firmware/lib/zplc_core/build/zplc_runtime`):

```bash
git clone https://github.com/eduardojvieira/ZPLC.git
cd ZPLC
bun run setup
bun run dev
```

`bun run --cwd=packages/zplc-ide electron:build` builds the installers. The
simulator needs the Electron app. `bun run --cwd=packages/zplc-ide dev` starts
the renderer dev server that `electron:dev` uses. ZPLC is a desktop application
for Linux, macOS and Windows; there is no hosted browser version.

### Runtime on your computer

From the same clone:

```bash
cmake -S firmware/lib/zplc_core -B firmware/lib/zplc_core/build -DCMAKE_BUILD_TYPE=Release
cmake --build firmware/lib/zplc_core/build --parallel
ctest --test-dir firmware/lib/zplc_core/build --output-on-failure   # run the C tests
ZPLC_PERSIST_ROOT=$(mktemp -d) ./firmware/lib/zplc_core/build/zplc_runtime   # a stdio session host: prints session.ready, then waits for JSON requests, one per line
```

### Firmware for a board

Create a west workspace with `west init -l` on this repository, as the
[Zephyr workspace setup](docs/docs/reference/zephyr-workspace-setup.md) page
describes, then build from the repository root. Each board's command is in
`firmware/app/boards/boards.json`; for the Raspberry Pi Pico:

```bash
west build -b rpi_pico/rp2040 firmware/app --pristine
```

This is a cross-build: ZPLC has not yet flashed or run it on a Pico. Flashing is
a separate step that a person does with the board's own Zephyr procedure.

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Development Host (ZPLC)                   │
│  ┌─────────┐    ┌──────────┐    ┌────────┐    ┌──────────┐ │
│  │ ST/LD/  │───▶│ Compiler │───▶│ Linker │───▶│  .zplc   │ │
│  │ FBD/SFC │    │          │    │        │    │ bytecode │ │
│  └─────────┘    └──────────┘    └────────┘    └────┬─────┘ │
└────────────────────────────────────────────────────│───────┘
                                                     │ Deploy
┌────────────────────────────────────────────────────▼───────┐
│                    Target Runtime                           │
│  ┌──────────────────────────────────────────────────────┐  │
│  │                    ZPLC Core (C99)                    │  │
│  │  ┌──────────┐  ┌─────────────┐  ┌─────────────────┐  │  │
│  │  │ Loader   │  │     VM      │  │ Process Image   │  │  │
│  │  └──────────┘  └─────────────┘  └─────────────────┘  │  │
│  └──────────────────────────┬───────────────────────────┘  │
│                             │ HAL Interface                 │
│  ┌──────────────────────────▼───────────────────────────┐  │
│  │ ┌──────────┐  ┌──────────┐  ┌────────────────────┐   │  │
│  │ │  Zephyr  │  │  POSIX   │  │  WASM (fallback)    │   │  │
│  │ │   HAL    │  │   HAL    │  │        HAL          │   │  │
│  │ └──────────┘  └──────────┘  └────────────────────┘   │  │
│  └──────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

---

## Project structure

```
ZPLC/
├── firmware/                      # Zephyr module root
│   ├── app/                       # Zephyr application (main target)
│   │   ├── src/main.c
│   │   ├── src/shell_cmds.c
│   │   ├── boards/                # Board overlays & configs
│   │   └── prj.conf
│   ├── apps/posix_host/           # POSIX development runtime
│   ├── lib/zplc_core/             # Core library (C99)
│   │   ├── include/               # Public headers
│   │   ├── src/core/              # VM implementation
│   │   ├── src/hal/               # HAL implementations (zephyr, posix, wasm)
│   │   └── tests/                 # C unit tests
│   ├── CMakeLists.txt             # Zephyr module CMake
│   └── zephyr/                    # Kconfig and module.yml
├── packages/                      # Monorepo packages
│   ├── zplc-compiler/             # Compiler & code generator
│   ├── zplc-ide/                  # Desktop application (React + Electron)
│   └── zplc-hil/                  # Hardware-in-the-loop test runner
├── docs/                          # Documentation (Docusaurus)
└── AGENTS.md                      # Guide for AI-assisted contributions
```

---

## Using ZPLC in your Zephyr project

The module root is the `firmware/` directory. Point `ZEPHYR_EXTRA_MODULES` at it:

```bash
west build -b <board> <app> -- -DZEPHYR_EXTRA_MODULES=/path/to/zplc/firmware
```

In your `prj.conf`:

```ini
CONFIG_ZPLC=y
CONFIG_ZPLC_STACK_DEPTH=256
CONFIG_ZPLC_WORK_MEMORY_SIZE=8192
CONFIG_ZPLC_SCHEDULER=y
CONFIG_ZPLC_MAX_TASKS=4
```

---

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for how to build, run the checks for each layer, and have a change reviewed. Contributions that use AI assistants follow [AGENTS.md](AGENTS.md).

```bash
# Install dependencies, build the compiler and build the native runtime
bun run setup

# C runtime with sanitizers
bun run test:core

# Compiler tests (CI check)
bun run test:compiler:ci

# One compiler test file
bun test packages/zplc-compiler/src/compiler/compiler.test.ts
```

---

## Licence

ZPLC source code and course content are licensed under the MIT License. See [LICENSE](LICENSE), [NOTICE.md](NOTICE.md) and [Licences and asset origin records](docs/docs/reference/licences.md) for the licence of every bundled asset family and the origin records of generated assets.

## Acknowledgments

- [Zephyr Project](https://zephyrproject.org/) - The RTOS that makes this possible
- [React Flow](https://reactflow.dev/) - Powering our visual editors
- [Monaco Editor](https://microsoft.github.io/monaco-editor/) - Code editing experience
- [Electron](https://www.electronjs.org/) - Cross-platform desktop framework
- [LLVM](https://llvm.org/) - `clang` and `lld` build the WebAssembly runtime
- [IEC 61131-3](https://en.wikipedia.org/wiki/IEC_61131-3) - The standard we implement
