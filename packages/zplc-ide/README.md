# ZPLC

Open-source IEC 61131-3 PLC runtime and development environment on Zephyr RTOS.

This package is the ZPLC desktop application: the Electron workbench for folder-backed PLC projects.
It shares compiler, test, simulation, evidence, and restricted-tool contracts
with the CLI and local MCP adapter.

## What is available in the candidate

- ST editing plus LD, FBD, and SFC visual-model editing.
- A canonical compile path, temporal tests, and native POSIX simulation.
- Explicit, human-controlled build, flash, deploy, and RUN/STOP boundaries.
- Optional AI candidate changes with review, tool evidence, and human save.
- A degraded WebAssembly runtime (built with the IDE) only where native simulation is unavailable.

Host simulation, a package build, and a board cross-build do not establish HIL,
electrical behavior, target timing, or production qualification. See the
[hardware support page](../../docs/docs/reference/capabilities-evidence.md).

## Development

```bash
bun install --frozen-lockfile
bun run electron:dev
bun run test
bun run lint
bun run build
```

## Boundaries

Examples are copied to a folder selected by the user; ZPLC does not keep a
temporary project mode. AI and MCP cannot open raw serial or invoke a shell,
and cannot flash, deploy, force values, change RUN/STOP or recover on hardware or
on a session a person runs.

The local stdio adapter is invoked with `bun src/mcp/index.ts --workspace <absolute-real-directory>`. Add `--repository <absolute-real-directory>` only for catalogue/build inspection. Add `--user-data <absolute-real-directory>` only to expose the current user's bounded Learn mastery record; without that explicit directory `zplc://course/progress` is unavailable. Runtime trace and snapshot resources are stateless deterministic native POSIX replays, never a live runtime or HIL result.
