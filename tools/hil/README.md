# ZPLC hardware-in-the-loop tools

Scripts that run a program on a board, or on a stand-in for one, and say whether it did what it should.
A board is a physical thing: **a person runs every command here that touches one**. Neither AI tools nor MCP
start a flash, a deploy, a force, a RUN or STOP, or a raw serial session (AGENTS.md rule 8, HIL-003). The one command for
a run that the owner allowed without a person is [`serial_bench.py`](#the-bench-by-serial-port-with-nobody-there-level-serial-hil).

Nothing here is compiled ahead of time and checked in: a run compiles the fixtures with the repository compiler into
a temporary directory that it removes (HIL-006).

## Run

```bash
# one command per board; it prompts you at every physical step and writes a run record (HIL-012)
python3 tools/hil/run_chain.py rpi_pico

# the language suites, or one script
python3 tools/hil/run_all_languages.py --port /dev/ttyACM0
python3 tools/hil/test_loop.py
```

Talking to a real board needs pyserial (`pip install pyserial`); nothing else here does.

The serial port is, in this order: `--port` (a script that takes one), `ZPLC_SERIAL_PORT`, then found by the USB
identifiers of the board in `usb-ids.json`. When two devices match, or none does, the script stops and names what it
saw: it never guesses (HIL-007). No port path is written in any script.

Without a board, a script can run on a fake device with `ZPLC_HIL_DEVICE=null` (shows nothing, every check fails) or
`ZPLC_HIL_DEVICE=host` with `ZPLC_NATIVE_SIM_BIN` naming the native runtime (`zplc_runtime`). A record made on a fake
says so and is never hardware evidence.

## A line that arrives damaged

The text shell has no checksum: when a digit of a force, a write or an address is lost on the cable, the board acts on something else and
still answers `OK`. So every tool sends its lines through `send_line` of `checked_line.py`: it types the line without Enter, compares the
echo of the board, and only then sends Enter. A damaged line is cleared and typed again, three times at most, and then the tool says that
nothing was run. The echo of the shell must be on: no tool here turns it off, and one that finds it off turns it on. A stop goes out at once,
with no such wait.

The values that are secrets stay out of the errors, the log, the run record and a printed answer: the Wi-Fi and MQTT passwords,
`mqtt_username`, the Azure SAS token, certificate and key chunks, and the passphrase or `--psk` of `wifi connect` show `***`. The
config keys are `wifi_pass`, `mqtt_username`, `mqtt_password` and `azure_sas_key`, the ones that `zplc config get` reports only as set
or not set. The command that is really sent to the board is unchanged.

## Exit status (HIL-004)

| Status | Meaning                                                                                                          |
| ------ | ---------------------------------------------------------------------------------------------------------------- |
| 0      | every check held                                                                                                 |
| 1      | a check failed, or the script made no check                                                                      |
| 2      | no device could be used: no port chosen, the port would not open, or the fixture would not compile               |
| 77     | skipped: the firmware image has no HIL trace (`CONFIG_ZPLC_HIL_DEBUG` is off, as in a release image); not a pass |

## Scripts

| Script                                                                                                                         | What it does                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| `run_chain.py`                                                                                                                 | The whole chain for one board, prompting for each physical step; writes a run record (HIL-009, HIL-012).                              |
| `serial_bench.py`                                                                                                              | One real board through its serial port, with nobody there, under an exception of the owner; its evidence is `serial-hil` (see below). |
| `run_all_languages.py`                                                                                                         | The IL, LD, FBD, SFC and ST suites and the reference projects.                                                                        |
| `run_all_hil_tests.py`                                                                                                         | The opcode-level scripts. They need a firmware image with the HIL trace.                                                              |
| `test_il_suite.py`, `test_ld_suite.py`, `test_fbd_suite.py`, `test_sfc_suite.py`, `test_st_suite.py`, `test_examples_suite.py` | A language's fixtures, or the reference projects, on the device.                                                                      |
| `test_*.py` (the others)                                                                                                       | One fixture, or one family of opcodes, on the device. Each exits non-zero when a value differs.                                       |
| `test_modbus_tcp.py`, `test_modbus_rtu_serial.py`, `test_comm_security.py`                                                     | Fieldbus and communication security on a board, against a local endpoint. They take `--port`.                                         |
| `verify_compilation.py`                                                                                                        | Compiles every fixture and reference project (no device). Exits 1 when one does not compile.                                          |
| `run_board_matrix.py`                                                                                                          | The cross-build of every supported board (no device).                                                                                 |
| `audit_*.py`, `validate_*.py`                                                                                                  | Repository truth checks that CI runs.                                                                                                 |

## Bench utilities (HIL-004)

These do not judge a result, so they cannot fail a run. A person runs them to look at a board, and they are
listed with their reason in [`non-gating.json`](non-gating.json), which `test_hil_scripts.py` keeps in step with this
table and with the directory.

| Script              | Purpose                                                                                                                                |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `check_alive.py`    | Wake a board's shell with a CR, ask `help`, and print what comes back.                                                                 |
| `check_hw.py`       | Open the port, wake the shell, ask `help` and print the first bytes of the answer.                                                     |
| `debug_peek.py`     | Write the input and output images with `zplc dbg poke` while the board is stopped, then read them back.                                |
| `inspect_zplc.py`   | Print the SHA-256, the identity, the header and the segment table of a `.zplc` file, and what its CRC-32 proves (no device).           |
| `rescue.py`         | Send a break, then `zplc stop` ten times and `zplc reset`, to bring back a board that is stuck.                                        |
| `rescue_device.py`  | Send Ctrl+C and Enter five times, then `zplc stop`, and say whether the board answered.                                                |
| `plant_io_bench.py` | Plant I/O mode on a board: latency per frame, continuity and three physical checks a person confirms (see below).                      |
| `store_times.py`    | Deploy, run and stop two programs in turn, and print how long the board takes to answer while its store fills up (`BENCH-2.1.md`, S3). |

## Plant I/O mode on a board (LNK-011, LNK-014, LNK-016)

`plant_io_bench.py` feeds a board from a synthetic plant over the framed link (`zplc link <hex>` lines, as Studio does),
records the round trip and the exchange gap of every frame, and asks a person to confirm three physical behaviours.
`validate_plant_io_evidence.py` judges the file it writes against
`specs/012-zplc-2-1-plant-simulation/evidence/plant-io.schema.json`. **A person runs both; no agent does.** The bench
refuses to start unless stdin is a terminal and the person types the board id. It never flashes and never deploys. It
goes on, and sends RUN if the program is stopped, only when three things hold. Otherwise it stops and says what to do:

1. The file given with `--program` **starts with its identity**. The compiler of 2.1 writes it there. Up to 2.0.1 it comes after the
   program, and then every program of one size has the same CRC-32: compile the program again.
2. The firmware has the capability `PROGRAM_IDENTITY`: it names the program that it runs, and not its transfer buffer. Firmware up to 2.0.1 does not.
3. The board reports the **size and the CRC-32** of that file. The bench reads them again right before RUN, with the generation, and stops if
   one changed.

From RUN on, every end that is not the normal one stops the program: an error, a port that goes away, Ctrl+C, a closed terminal, or `kill`. The bench opens the
port again for up to 30 s if it has to, asks the board if it stopped, and says so in one line. If the board does not confirm it, the line is
**THE PROGRAM MAY BE RUNNING**: look at the outputs and take the power away, both sources. A program that was running before, and that
is not the one of `--program`, is **not** stopped, because this run did not start it: the bench says that it still runs, and how to stop it. The evidence file is
written in every end. The other tools here that start a program keep the same rule (`left_stopped` in `zplc_tester.py`).

The evidence and the bench record name the file by its **SHA-256** and its **identity**, which
`python3 tools/hil/inspect_zplc.py echo.zplc` prints. `store_times.py`, which deploys its programs itself, refuses a file that breaks the first rule too.

The synthetic map: inputs are 4 BOOL (IPI 0.0 to 0.3), an INT (IPI 2) and a REAL (IPI 4); outputs are 2 BOOL (OPI 0.0
and OPI 0.1). The echo program copies IPI 0.0 and IPI 0.1 to OPI 0.0 and OPI 0.1, so every response must carry the
two input bits of the frame the scan latched (`applied_seq`). A file with `level: "hil"` that comes from a simulator is
never evidence of a board, also if its level was edited or copied: only a real serial port writes `level: "hil"`.

What the evidence holds: `level` (`hil` only for a real serial port; `native-sim` for the rehearsal), the commit of this
checkout, the firmware identity and `zplc version` output, the program (size, CRC-32, SHA-256 and identity), the date, the tool versions, `rtt_ms` and `gap_ms`
(`count`, `p50`, `p95`, `p99`, `max`), the counts the board reports (`late`, `rejected`) and the bench's own
(`timeouts`, `refused`, `applied_seq` regressions, `echo_mismatches`), and the three physical sequences. `rtt_ms` is the
time from writing a request to reading its response; `gap_ms` is the time between two consecutive responses. `late`
counts every board scan that found no new frame: it is information, not an error. The validator fails a file when a
frame was rejected, refused, unanswered or not an echo, when `applied_seq` went backwards, when the board ended the mode
by itself (an `EVT_PLANT_EXIT` event), when the worst gap is above the limit the file records (the bench's `--max-gap-ms`,
default 250; the validator's own `--max-gap-ms` replaces it), or when a physical sequence is missing or
unconfirmed. Known firmware answers it reports by name: ENTER is refused with `RANGE` when the response cannot fit the
negotiated payload, and a frame from a session that does not own the mode answers `STATE`.

The three sequences (each announced, each confirmed by typing `yes`): **mirror off** (outputs toggle, the LEDs stay
off), **mirror on** (the LEDs light and blink with the echo program), **link loss** (mirroring stays on; the script keeps streaming, you
pull the USB cable, it waits ten seconds, you plug it back; it then reads `zplc sched status --json` and the output image,
which must be `idle` and all zero, and you confirm the LEDs went off when the cable came out and are off now). The frames go on while the first three questions are
open, because the board leaves the mode half a second after the last one. The script
reads `uptime_ms` from `zplc sys info --json` before the mode and after the replug, and the validator refuses the run if
the board restarted while the cable was out. [BENCH-2.1.md](BENCH-2.1.md) has the full run sheet for the two learner boards.

### The Owner's commands (Task H8 of specs/012-zplc-2-1-plant-simulation/plan-m6.md)

[`BENCH-2.1.md`](BENCH-2.1.md) is the run sheet for the two learner boards: the build, flash and deploy commands, the
port, the six runs, what the person sees at each prompt, the evidence files and what to have ready on the bench.

1. Build the HIL firmware for the board with the command `firmware/app/boards/boards.json` gives in `build_command`
   (`west build -b rpi_pico/rp2040 firmware/app --pristine` for the Pico; read the entry of `esp32s3_devkitc`, whose
   N8R8 PSRAM requirement is in its `note`), and flash it as `docs/docs/development/firmware-testing.md` and the board's
   page say. No tool of this repository flashes a board for you.
2. Compile the echo program and deploy that file to the board (Studio: Connect, Deploy; or the shell's `zplc load` and
   `zplc data`). Save this as `echo.st`:

   ```
   PROGRAM Echo

   VAR_INPUT
       In0 AT %IX0.0 : BOOL;
       In1 AT %IX0.1 : BOOL;
   END_VAR

   VAR_OUTPUT
       Out0 AT %QX0.0 : BOOL;
       Out1 AT %QX0.1 : BOOL;
   END_VAR

   Out0 := In0;
   Out1 := In1;

   END_PROGRAM
   ```

   ```bash
   for board in esp32s3_devkitc rpi_pico; do
     python3 -B -c 'import sys; sys.path.insert(0, "tools/hil"); import hil_steps; open(sys.argv[3], "wb").write(bytes(hil_steps.compile_file(sys.argv[1], sys.argv[2])))' echo.st "$board" "echo-$board.zplc"
     python3 tools/hil/inspect_zplc.py "echo-$board.zplc"   # the identity must be "first in the file"
   done
   ```

3. Run the bench once per board and frame period (20 ms, then 10 ms and 50 ms: the latency evidence at three frame
   periods). It needs pyserial (the Python of the firmware workspace has it) and finds the port from the USB
   identifiers of the board, or from `--port`:

   ```bash
   python3 tools/hil/plant_io_bench.py --board esp32s3_devkitc --transport usb-serial --program echo-esp32s3_devkitc.zplc \
     --frames 5000 --frame-ms 20 --out specs/012-zplc-2-1-plant-simulation/evidence/plant-io-esp32s3-usb-serial.json
   python3 tools/hil/plant_io_bench.py --board rpi_pico --transport usb-serial --program echo-rpi_pico.zplc \
     --frames 5000 --frame-ms 20 --out specs/012-zplc-2-1-plant-simulation/evidence/plant-io-pico-usb-serial.json
   ```

   Give the 10 ms and 50 ms runs their own `--out` (for example `...-usb-serial-10ms.json`); the bench never overwrites
   a file.

4. Validate: `python3 tools/hil/validate_plant_io_evidence.py --level hil specs/012-zplc-2-1-plant-simulation/evidence/plant-io-*-usb-serial*.json`.
   A file that fails is still evidence of what happened: do not edit it, and report it.

### The rehearsal against the native simulator

The rehearsal shows that the script, the schema and the firmware agree; it says nothing about hardware, and its file
says `level: "native-sim"`. Build `firmware/app` for `native_sim/native` (`tools/firmware-test/run.sh app-native` builds
it), start `zephyr.exe` with `tools/hil/emulator/native_sim.py`'s `NativeSim` (it prints its pseudo-terminal, `/dev/pts/N`),
deploy the echo program with the shell's `zplc load` and `zplc data`, then:

```bash
python3 tools/hil/plant_io_bench.py --level native-sim --port /dev/pts/N --board rpi_pico --transport usb-serial \
  --program echo.zplc --frames 500 --frame-ms 20 --out specs/012-zplc-2-1-plant-simulation/evidence/plant-io-native-sim-rehearsal.json
python3 tools/hil/validate_plant_io_evidence.py --level native-sim specs/012-zplc-2-1-plant-simulation/evidence/plant-io-native-sim-rehearsal.json
```

`--level native-sim` accepts only a `/dev/pts/` port (or a fake device), asks nobody and holds no physical sequence.
`test_plant_io_bench.py` runs the bench and the validator on a Python fake of the board, with no port and no hardware.

## The bench by serial port, with nobody there (level `serial-hil`)

`serial_bench.py` runs one real board from start to end through its serial port, with nothing wired to its pins and nobody watching. It is for the
coordinator of a release, under **an exception that the owner wrote** to the rule that a person runs a board (AGENTS.md rule 8): `--by`, `--order` and
`--date` are the text of that exception, they go in the record, and nothing starts without them. ZPLC's assistant and its MCP still never touch a board.
It asks nothing and looks for no terminal, so it does not pass by the guard of `hil_guard.py`, which is as it was for a person.

It works because **the HIL image reads the level of its own pins** (`zplc pin levels`) and switches the internal resistor of an input (`zplc pin pull`). No
shipped image has either command. Here "off" is the level of the pin, not the image of the program.

```bash
# 1. In a clean checkout of the merged commit, with ZPLC_FW_WS set: builds the HIL images and makes the folder
python3 tools/hil/serial_bench.py pack --out ../bench-folder

# 2. Copy the folder whole to the computer of the boards, which needs Python 3.11 or newer and pyserial, and esptool 5 for the ESP32-S3. In the folder:
python3 tools/hil/serial_bench.py flash esp32s3_devkitc --by "the coordinator" --order "NAME OF THE ORDER" --date 2026-12-28
python3 tools/hil/serial_bench.py run esp32s3_devkitc --by "the coordinator" --order "NAME OF THE ORDER" --date 2026-12-28
python3 tools/hil/serial_bench.py run rpi_pico --image rpi_pico --hands bootsel,power --by "the coordinator" --order "NAME OF THE ORDER" --date 2026-12-28
```

**The folder** holds this script and the modules that it imports (`MODULES` in the script), `fixtures.json`, `usb-ids.json`, `run-record.schema.json` and this
file, `tools/contract` (the device link), `boards.json` and `zplc_boards.py`, the schema of the plant evidence, `images/` (the ESP32-S3, and the Pico with the
old and with the new USB stack), `programs.json` (every program, compiled) and `bench-folder.json`: the commit, and the SHA-256 of each file. A file that
changed, that is missing or that `pack` did not put there stops `flash` and `run`: make a virtual environment beside the folder, not in it. The records go in `records/`.

**One board at a time.** `flash` and `run` go on only when exactly one port has the USB identifiers of the board; no option and no variable names another
port. The RP2040-Zero has the identifiers of the Pico. Then the board must say that it runs an image of the folder (commit, clean tree, options, target and USB stack):
before that, `run` sends nothing that changes it. When the port was opened again, the board is asked once more. One that names another
image gets nothing, not even a stop, and the run fails. One that says nothing of itself, or says it late, fails the step and still gets its
stop, because silence is no proof of another board. Two boards with the same image cannot be told apart: do not change them during a run.

**What needs hands is a pause.** `--hands` names the pauses that somebody at the board agreed to do: `power` (the cable out and in), `bootsel` (write the
image on the Pico, by copying it to its drive) and `button` (the BOOT button of the ESP32-S3, used only if a part of the board holds its pin). Each one is printed as
`PAUSE` and waits `--pause-s`. Nobody is asked if it was done: the port shows that it went away and came back, and no more than that. So
the step `flash` says nothing of an image, because a cable out and in looks the same: the handshake says which image runs. And a power cut
counts only when the board says that its power restarted it. A pause that was not named, or that nobody did, is a step that **was not run**.

| Step                                                                          | What it proves                                                                                                                        | What it cannot                                                    |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `handshake`, `io-description`                                                 | Which image runs, by what it says of itself, and that its channels are the ones of `boards.json`                                      | That the flash holds the bytes of the file: `esptool` checks that |
| `deploy`, `run`, `fixtures`, `force`, `stop`                                  | The five languages, a force, and STOP with every output off at its pin                                                                | What a load at an output sees                                     |
| `output-pins`                                                                 | Each output alone goes on and off at its pin, and no other channel moves                                                              | That the pin of the chip is the one of the label on the board     |
| `input-pins`, `input-on-board`                                                | The program sees each input change with its resistor; the resistor goes back after its time, on STOP and with the link                | A real signal, its voltage and its noise                          |
| `internal-analogs`                                                            | The Pico reads the temperature of its chip and its supply, credible by the formula of `boards.json`                                   | The value at an analog pin: AI0 is only read                      |
| `timer-accuracy`, `scan-jitter-10min`                                         | A timer of 3 s; the period of every scan of ten minutes, with the state of the Wi-Fi told                                             | Jitter at the pin: these are the numbers of the runtime           |
| `overrun-fault-outputs-off`, `fatal-fault-outputs-off`, `watchdog-reset-time` | The pins are off after each fault, and after the reset the board is in STOP                                                           | The pin between the reset and the first answer of the shell       |
| `stop-and-link-loss-safe`, `ninth-force`                                      | Forces go with STOP and with the link, the ninth one is refused, and one that was set after a STOP has an owner too                   | A cable pulled from a board that keeps its power                  |
| `stop-with-much-output`, `atomic-write`                                       | STOP gets through with the shell full; a value of four bytes is never seen half written                                               | Every way in which a shell can be busy                            |
| `plant-mode`                                                                  | 5,000 frames at 20 ms: round trip, worst gap, late, rejected; the pins with the mirror off, with it on, and after the port was closed | The LEDs that a person would see                                  |
| `store-times`                                                                 | The longest answers over 40 deploys, and by calculation the part of the life of the store that they took                              | The real wear of the flash                                        |
| `power-cycle-retain`                                                          | With `--hands power`: STOP, the program and its RETAIN values after a real power cut                                                  | A power cut in the middle of a deploy                             |

After a reset the pins are in the reset state of the chip until the firmware sets them, and nothing here can look at that time: `watchdog-reset-time` says how many
milliseconds of the board went by before the first look. A step in which the board restarted by itself fails, whatever it measured. After a
fault only the watchdog may restart it, and only `power_on` or `brown_out` is a power cut. The record keeps the cause of every restart
(`measurements.restarts`).

**However it ends** (a failed step, an error, Ctrl+C, `kill`, a terminal or an SSH connection that closes, a port that goes away) the program is stopped, the forces are
cleared, every input has the resistor of its profile and every output is off at its pin. The board is asked for each of those, for about
30 s, and one line says how it was left. When it does not answer, its port is opened again, and a port that came back always gets one more stop,
so a silent board takes about a minute. **THE PROGRAM MAY BE RUNNING** in that line means that the board did not confirm it: take its power
away. Only a `kill -9`, or a computer that loses its power, gets past this: then the program of that step goes on, and its forces end with the link.

The first failure ends the run. `--keep-going` runs the other steps as long as the board confirms each time that it was left as above, and `--steps` runs some of them. A run
with steps left out, or with a shorter `--jitter-s`, `--frames` or `--deploys`, writes its record and no evidence of the board. A step that was asked for and did not run
leaves the run `INCOMPLETE`, with exit status 1.

In `records/`, `<run>.json` is the run record, `<run>.plant-io.json` the plant mode, which `validate_plant_io_evidence.py --level serial-hil` judges, and `<run>.evidence.json` the
flat record for `evidence_refs`. Their level is `serial-hil`: they never give a board `human-hil`, and nothing in them says that a person saw anything. Names of the user and of
the computer, home folders and addresses are taken out of all three.

`--rehearse emulated` runs the same steps on the emulated board (`ZPLC_EMU_IMAGE` names the HIL image), and `--rehearse /dev/pts/N` on the firmware application on
native_sim. Both records say `emulated`. `test_hil_serial_bench.py` makes the folder and runs it whole on that application.

The two images of the Pico differ only in the USB stack (`pico_usb_next.conf` builds the new one; it is not a shipped profile). Run the bench once with each, with `--image`.

## Fixtures

`il_tests/`, `ld_tests/`, `fbd_tests/`, `sfc_tests/`, `st_tests/` and `blinky_ld_gen.st` hold the language fixtures,
and [`fixtures.json`](fixtures.json) holds the expected value of each (HIL-005). The host test
`packages/zplc-ide/src/cli/hilFixtures.test.ts` compiles every fixture and runs its phases on the native runtime in
CI, and the suites run the same phases on a board, waiting for the device's own scan counter. Values are read while
the program runs: STOP puts the outputs in their safe state, so they read zero after it.

The opcode scripts (`test_system.py` and the ones like it) read the HIL trace frames that only a firmware image built
with `CONFIG_ZPLC_HIL_DEBUG=y` prints. No shipped board profile sets it (HIL-013): the image for these scripts is
built with `hil_debug.conf` of this directory on top of the profile, `west build -b <board> firmware/app --pristine --
-DEXTRA_CONF_FILE=<path of hil_debug.conf>`, and `run_chain.py <board> --hil-trace` prints that command with the path
filled in and records it. The identity the image reports (`zplc sys build --json`, `options`) says whether the trace is
on, and the record keeps it. On a release image those scripts exit 77.

## Run records (HIL-009)

Every hardware run writes a machine-readable record, `run-record.schema.json` in this directory, to
`build/hil-records/` (or `--out`). It carries the board and what the device reported about itself, the firmware
commit, version, ABI and build options as the image reports them (`zplc sys build --json`, REL-023; a field the image
does not report is absent, not guessed), the I/O description it reports (`zplc sys io --json`, IO-004) next to the one
`firmware/app/boards/boards.json` has for the board, the SHA-256 of every program and of the image the person says was flashed, each step with its
result and the time a person confirmed it by typing the identity the device reported, the tests with their results,
the tool versions, the operator and the raw shell log. `evidence` says how it was made: `hardware` only for a serial
link to a board, `emulated` for the emulated bench, never `hardware` for the host runtime or a fake; `evidence_level`
is the level of the HIL contract (only `hardware` raises a support level, and an emulated record names its emulator).
A record is bound to the image it tested and is committed afterwards, never in the commit the image was built from:
`test_hil_record.py` checks that the image commit of every record the manifest references is a strict ancestor of the
commit that added it. The measuring steps of HIL-010 (`hil_steps.py`) write their measurements and verdicts in it; a
step the bench cannot do is `skipped` or `not-emulable`, never passed. `bench.py` is the bench (a person, the
emulator, or a stand-in), `hil_endpoints.py` the local fieldbus endpoints, and `compare_sim.py` compares the
reference projects in native simulation and on a bench (HIL-015).

A hardware run that ends in pass or fail, of an image named with `--firmware-image` whose device reports a 40-digit
commit and a clean tree, also writes `<run>.evidence.json`: the flat `zplc.hil-record/1` record that
`firmware/zephyr/scripts/zplc_boards.py` reads for the support level of a board. The run record's `evidence-record`
log says when it was not written and why. Adding it to `evidence_refs` of the board is a person's edit.

### Open: the forces after 30 s of silence on the ESP32-S3

On 2026-12-25 the chain ran on the emulated ESP32-S3 (QEMU), and its step `stop-and-link-loss-safe` looked like it failed: the forces of the console were still on
after the link was lost and "30 s of silence". That was the host's wait: QEMU's clock ran at a tenth to a third of the host's, so the 33 s the old step waited
were 3 to 11 s on the board. The step now waits on the board's own uptime (`wait_board`); on the firmware program in real time the force was released after 30.2 s.
No board has run it yet: step **B9** of [`BENCH-2.1.md`](BENCH-2.1.md) must pass for the ESP32-S3, with a force of ZPLC and only the LEDs on the outputs. B9 waits
40 s on both boards, and a pass does not prove that a pulled cable always releases a force: never use the cable to release one. The step of the chain on the real
board looks at it with a force of the console.

## What a person must do

| Step                                                          | Who                                                                                                               |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Flash the image                                               | a person; only `serial_bench.py flash` writes one, under an exception                                             |
| Name the port when more than one device matches               | a person (`--port`)                                                                                               |
| Type the identity the device reports at each physical step    | a person; `run_chain.py` and `zplc-hil run` refuse without an interactive terminal and have no flag that skips it |
| Wiring for the loopback, analog and fieldbus items of HIL-010 | a person, by the bench guide (HIL-014, docs/docs/development/hardware-in-the-loop.md)                             |
| Turn the potentiometer, cut the power, plug the board back in | a person, at the prompt of the chain, typing the identity the device reports                                      |
