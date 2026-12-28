# Plant I/O bench for ZPLC 2.1 (Task H8 of `specs/012-zplc-2-1-plant-simulation/plan-m6.md`)

> **New firmware.** A changed program no longer takes the retained values of the old one. Build and flash both boards from the commit
> under test, also if you flashed them before. The first start with it discards the retained values once.

The run sheet for the HIL evidence of plant I/O mode on the two learner boards (decision D-17): the
ESP32-S3-DevKitC-1 and the Raspberry Pi Pico. Until these runs exist, no board has hardware evidence for plant I/O
mode (P6), and `plant-io-qualification.json` offers no scene.

## Your safety first

- **Connect nothing dangerous to an output**: only the three LEDs, each with its resistor. No relay, motor, lamp, valve or mains. The
  steps turn outputs on on purpose, and some of them leave an output on with the cable out.
- **Know how to take the power away before you give it.** Each board has **two** sources, and one alone keeps it running: the **UART** and
  the **USB** cable of the DevKitC-1; the **5 V supply** and the **USB** cable of the Pico. Keep both within reach.
- **Change no wire with the power on.** Take both sources away first.

**If an output stays on when it should be off:**

1. **If ZPLC is closed, or a script is running** (the echo runs, S3), go straight to 2. Otherwise press **Stop** in ZPLC, or
   **Stop feeding the board** in Plant I/O mode. The LEDs must go off.
2. If they do not go off in 2 s, or ZPLC says **Not connected** or that something **was not confirmed**: take **both** power sources away. Do
   not wait for the 30 s of ZPLC.
3. Write down the step, which LED it was, and what the status bar and the notice said. Do not repeat the step.
4. Give the power back. The board restores its program **stopped**: the LEDs must stay off. If one comes on, take the power away and end
   the session: that is the finding.

**Secrets stay out of the record:** never write a password, user name, certificate or key chunk, token or `wifi connect` passphrase here or in a
log. The bench scripts show those values as `***`; the command that reaches the board is unchanged. **The Terminal tab of ZPLC, in the `zplc`
window, does not mask them:** it shows `zplc config set wifi_pass "..."` as it is typed, and the board repeats it. Use a password of a test
network for S5, do not leave that text on the screen, and copy nothing from the Terminal into the record.

## If there is little time

Do the steps marked **must**, one board from start to end, and then the other one. They go one after the other: each one begins where the
**must** before it ends, also when you leave the **can** steps out. For a step that you leave out write "not done". The hardware evidence of the
plant mode needs the echo run of 20 ms and the eleven steps of the mode; the other **must** steps are there to know that the board is safe to use.

| Part, for one board                               | What it is for     | Must                                 | Can                   | Must, estimated                 | All, estimated                            |
| ------------------------------------------------- | ------------------ | ------------------------------------ | --------------------- | ------------------------------- | ----------------------------------------- |
| Prepare, build and wire (once for both)           | all                | all                                  |                       | 30 min                          | 30 min                                    |
| Flash, deploy the echo program and the three runs | the evidence       | the run of 20 ms                     | the runs of 10 and 50 | 15 min                          | 25 min                                    |
| The mode                                          | the evidence       | 1 to 11                              |                       | 35 min                          | 35 min                                    |
| Leaving a board, forces and faults                | to know it is safe | B1, B2, B4, B5, B7, B9, and B10 once | B3, B6, B8            | 25 min, and 10 min more for B10 | 35 min, and 10 min more for B10           |
| The retained values                               | to know it is safe | R1, R2, R4                           | R3                    | 10 min                          | 12 min                                    |
| What only a board can settle                      | to know it is safe | S1, S2, S3                           | S4, S5, S6            | 30 min                          | 55 min, and 45 min more for S6 (the GIGA) |

With the must steps: **2 h 25 min for the ESP32-S3 and about 2 h 45 min for the Pico**, which stores less often and waits longer in S1, and 10 minutes more on the board that does B10; **4 h 50 min for both**. The evidence alone, for one board: **1 h 20 min**. With everything but S6: **about 6 h 20 min for both**.
**It is an estimate, not a measurement of a person.** On the simulator a script made the must steps, one after the other, in 7 minutes, and S3 in 2, the two
firmwares took less than 2 minutes to build, and `bun run setup` 11 s with everything already downloaded. The rest is a guess: about four times
that for a person who reads, writes and looks at LEDs, plus the wiring, the cables, and the waits of S1.

## Who does what

The owner, a person, types every command at the bench, in the tmux session `bench`
(`tmux attach -t bench`): building firmware, flashing, deploying, running the bench scripts and making the hardware
record. The owner, 2026-11-25: "Banco HIL: escribo yo, con tmux attach -t bench. Vos preparás la sesión y no tipeás
respuestas ni iniciás un flasheo: el registro de hardware lo hace una persona (regla 8)." This is AGENTS.md rule 8
(physical operations, and the hardware record, are a person's). The earlier exception (2026-11-13 and 2026-11-24) was
withdrawn on 2026-11-25. Every step below is marked:

- **[agent]**: the agent's only step, preparing the session with `tools/hil/bench-session.sh`. ZPLC's AI and MCP still
  never start plant I/O mode (LNK-009).
- **[person]**: the owner types it or does it: a command, a button, a cable, a wire, or looking at an LED.

**[agent]** Prepare the session, from the folder of the checkout under test: a clean checkout, so that the evidence names a clean
commit. The agent says in the chat which folder it is.

```bash
tools/hil/bench-session.sh
```

It creates a detached tmux session `bench` with the windows `esp32s3`, `pico`, `zplc` and `record`, and types nothing in them
(`--print` shows the tmux commands and runs nothing). Every window is **bash**, also when your login shell is fish, and starts in the
checkout, with `REPO`, `BENCH`, `EV`, `TMPDIR` and the environment of the firmware already set. If a session `bench` exists, it says so
and changes nothing. `esp32s3` and `pico` are for the commands of each board, `zplc` for ZPLC, and `record` for the table that you fill in.

**[person]** Go in with `tmux attach -t bench`. `Ctrl+B` and then `N` goes to the next window.

Without the script: go to the folder of the checkout, type `bash`, because fish does not read the blocks of this sheet, and then:

```bash
export REPO=$(git rev-parse --show-toplevel) TMPDIR=$HOME/.cache/zplc-tmp
export BENCH=$TMPDIR/bench EV=specs/012-zplc-2-1-plant-simulation/evidence
mkdir -p "$BENCH" && cd "$REPO" && . tools/firmware-test/env.sh
```

## Before the bench (person, once)

The native-simulator rehearsal must pass first (it did: L192, and again on 2026-11-24 at 20, 10 and 50 ms, all
`ok` under `validate_plant_io_evidence.py --level native-sim`).

**Compile every program of this session again, and build both firmwares, with this checkout.** Use no `.zplc` file and no image from before: a
compiler up to 2.0.1 gives **the same CRC-32 to every program of one size**, and a firmware up to 2.0.1 does not say for sure which program it
runs. The scripts refuse both.

**For a new session, start with an empty `$BENCH`.** The blocks below copy projects into it, and a copy over an old one goes inside it, so
that ZPLC would open the old project. This keeps the old folder, with its records, under another name:

```bash
[ -z "$(ls -A "$BENCH")" ] || { mv "$BENCH" "$BENCH-$(date +%F-%H%M)" && mkdir -p "$BENCH"; }
```

**The workspace of the firmware is shared, and nobody else may build in it from here until your two firmwares are built.** `~/zplc-zephyr-ws/zplc` is a link to
the checkout that is built, and on 2026-12-25 it pointed to another worktree. The `ln -sfn` below changes it to this checkout, and it stays so. Ask first if somebody, a
person or an agent, is building.

Then, in any window:

```bash
echo "$REPO"; git -C "$REPO" log --oneline -1; git -C "$REPO" status --short   # the commit under test, and no file after it
ln -sfn "$REPO" "$ZPLC_FW_WS/zplc"   # what run.sh does; the workspace is shared state (rule G9): one build at a time
readlink "$ZPLC_FW_WS/zplc"          # must print $REPO
bun run setup                        # the dependencies, the compiler and the simulator
```

**[person]** **The record.** The window `record` is for it: one copy of the table for each board, open all the time. The `-n` keeps a copy that you
began before:

```bash
cp -n tools/hil/BENCH-2.1-record.md "$BENCH/record-pico.md"
cp -n tools/hil/BENCH-2.1-record.md "$BENCH/record-esp32s3.md"
"${EDITOR:-nano}" "$BENCH/record-esp32s3.md" "$BENCH/record-pico.md"
```

**[person]** The echo program the bench checks against (the one of `tools/hil/README.md`, step 2):

```bash
cat > "$BENCH/echo.st" <<'EOF'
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
EOF
for board in esp32s3_devkitc rpi_pico; do
  python3 -B -c 'import sys; sys.path.insert(0, "tools/hil"); import hil_steps; open(sys.argv[3], "wb").write(bytes(hil_steps.compile_file(sys.argv[1], sys.argv[2])))' "$BENCH/echo.st" "$board" "$BENCH/echo-$board.zplc"
  python3 tools/hil/inspect_zplc.py "$BENCH/echo-$board.zplc"
done
```

Each `Identity:` line must end with **first in the file**. If it does not, the file is not of this checkout: run `bun run setup` and compile it again.
The program is compiled for each board: a single-file compile lays it out for 8 KB of work memory, and the ESP32-S3 has 2 KB.

**Write down** the `SHA-256` and the `Identity` of each board's file in the record. What each number proves:

- **SHA-256**: which file it is.
- **Identity**: which program it is. It changes with the code and the tasks, and two builds of one program have the same one.
- **CRC-32**, the only one of the three that the board reports. With the identity first, another program has another one. With the
  identity after the program, it proves only the size. The bench reads it again right before it starts the program.

**[person]** Build **both** firmwares now, before the first run, from the commit under test:

```bash
(cd "$ZPLC_FW_WS" && west build -p always -b esp32s3_devkitc/esp32s3/procpu zplc/firmware/app -d "$ZPLC_FW_WS/out/bench/esp32s3_devkitc")
(cd "$ZPLC_FW_WS" && west build -p always -b rpi_pico/rp2040 zplc/firmware/app -d "$ZPLC_FW_WS/out/bench/rpi_pico")
```

These are the `build_command`s of `firmware/app/boards/boards.json` in the workspace form `run.sh` uses.

**The two "dirty" marks.** Each run writes a new evidence file in the checkout, so from the second run on the evidence says
`repository.dirty: true`. That is expected: do not delete or move a file for it. `firmware.dirty` is another thing, and it must be
`false`. The build decides it, once: it is true when a file **that git already tracks** was changed. A new evidence file does not count,
but the qualification table does ("The evidence each run writes"): build no firmware after you update it. After each deploy, compare its `Commit:`, `Dirty:` and `Board:` lines with `git log -1 --format=%H`, `Dirty: no` and the board in your hand; if one differs, it is another firmware: build and flash again. **Commit nothing in this checkout from the build of the firmwares until both boards are done**: after a commit the bench refuses the firmware, because its commit is another one.

## The serial port

The scripts open the port through `ZPLCTester` (`tools/hil/zplc_tester.py`), which takes, in this order: `--port`,
`ZPLC_SERIAL_PORT` (or the older `ZPLC_PORT`), then the one port whose USB identifiers match the board in
`tools/hil/usb-ids.json`. With no match, or more than one, it stops and names what it saw (HIL-007).

| Board              | USB identifiers                            | Linux device     | Shell on                |
| ------------------ | ------------------------------------------ | ---------------- | ----------------------- |
| ESP32-S3-DevKitC-1 | `303A:1001` (USB-Serial/JTAG of the chip)  | `/dev/ttyACM<n>` | the port marked **USB** |
| Raspberry Pi Pico  | `2E8A:000A` (the firmware's CDC ACM shell) | `/dev/ttyACM<n>` | its only USB port       |

Pass no `--port` and set no `ZPLC_SERIAL_PORT` for the bench: the cable pull of sequence 3 can bring the board back
under a new name (`ttyACM1` while the old descriptor is still open), and the bench opens the port again after it. The
lookup by identifiers finds the new name; a fixed path does not. The DevKitC-1's other port (marked UART, a
`10C4:EA60` bridge, `/dev/ttyUSB<n>`) carries no shell and matches nothing. The Waveshare RP2040-Zero has the Pico's
identifiers: do not plug it in during the Pico runs.

**One owner of the port.** Before a deploy or a run, close ZPLC and every other script on that port; `fuser -v /dev/ttyACM*` must print nothing. Run the commands from the root of the checkout: `$EV` is a relative path, and in another folder the run is lost. Only the LEDs with their resistors are on the outputs. **Do not use `zplc-hil`** on this bench: use the Python commands of this sheet.

## ESP32-S3-DevKitC-1

1. **[person]** With no cable plugged in, wire the LEDs. Then plug the power cable into the port marked **UART** and the data cable into the port
   marked **USB** (see the checklist at the end).
2. **[person]** Flash. First find the port, the `303A:1001` device:

   ```bash
   PORT=$(find /dev/serial/by-id -name '*Espressif*'); echo "$PORT"
   ```

   It must print **one** line. If it prints none or more than one, stop here and look at the cables: another Espressif board may be
   plugged in. With one line, flash it, **in the same window**. This writes to that board:

   ```bash
   if [ -e "$PORT" ]; then
     "$ZPLC_FW_WS/.venv/bin/esptool" --chip esp32s3 --port "$PORT" write-flash 0x0 "$ZPLC_FW_WS/out/bench/esp32s3_devkitc/zephyr/zephyr.bin"
   else
     echo "NOTHING WAS FLASHED: there is not exactly one port. Look at the cables and run the first block again in this window."
   fi
   ```

   Only if esptool cannot connect: hold BOOT, press and release RST, release BOOT, and run it again. If the console stays silent afterwards, press RST.

3. **[person]** Deploy the echo program (it is stored in flash and survives a reset, which restores it stopped):

   ```bash
   python3 -B -c 'import sys; sys.path.insert(0, "tools/hil"); from zplc_tester import ZPLCTester; t = ZPLCTester(board=sys.argv[1]); t.upload_bytecode(open(sys.argv[2], "rb").read()); print(t.send("zplc version")); t.close(); print("DEPLOYED with no error:", sys.argv[2])' esp32s3_devkitc "$BENCH/echo-esp32s3_devkitc.zplc"
   ```

   The last line must be **DEPLOYED with no error**. Without it the program was not deployed: do it again. In the same output read `Commit:`, `Dirty:` and `Board:`: the commit under test, `Dirty: no`, and the board in your hand; if not, build and flash again. Deploy nothing else before the runs.

4. **[person]** The three runs (see "How a run goes" for the prompts). The first command, 20 ms, is the **must**:

   ```bash
   python3 tools/hil/plant_io_bench.py --board esp32s3_devkitc --transport usb-serial --program "$BENCH/echo-esp32s3_devkitc.zplc" \
     --frames 5000 --frame-ms 20 --out $EV/plant-io-esp32s3-usb-serial.json
   python3 tools/hil/plant_io_bench.py --board esp32s3_devkitc --transport usb-serial --program "$BENCH/echo-esp32s3_devkitc.zplc" \
     --frames 5000 --frame-ms 10 --out $EV/plant-io-esp32s3-usb-serial-10ms.json
   python3 tools/hil/plant_io_bench.py --board esp32s3_devkitc --transport usb-serial --program "$BENCH/echo-esp32s3_devkitc.zplc" \
     --frames 5000 --frame-ms 50 --out $EV/plant-io-esp32s3-usb-serial-50ms.json
   ```

On this board the chip's USB port reports no line state, so link loss is detected only by the plant timeout (500 ms,
the bench default `--timeout-ms`): the mode ends with `TIMEOUT` (Findings 3 of the plan).

## Raspberry Pi Pico

1. **[person]** With no cable plugged in and the 5 V supply off, wire the LEDs and the second power source of the checklist.
2. **[person]** With the **5 V supply still off**: unplug the Pico, hold BOOTSEL, plug the USB cable in with it held, release it. A drive named `RPI-RP2`
   appears. If it does not, look at the supply: with it on, the board keeps its power and does not start again.
3. **[person]** Flash by copying the image (there is no picotool here; the boot ROM takes the file):

   ```bash
   udisksctl mount -b /dev/disk/by-label/RPI-RP2   # only if the desktop did not mount it
   cp "$ZPLC_FW_WS/out/bench/rpi_pico/zephyr/zephyr.uf2" "/run/media/$USER/RPI-RP2/" && sync
   ```

   The board writes it, restarts by itself and comes back as `/dev/ttyACM<n>`.

4. **[person]** Now **switch on the 5 V supply, and leave it on for all the runs**. Without it the cable pull cuts the power, the board
   restarts and the validator refuses the run. To flash again, switch it off first.

5. **[person]** Deploy, as for the ESP32-S3, with `rpi_pico` for the board and `$BENCH/echo-rpi_pico.zplc` for the file, and compare its `Commit:`, `Dirty:` and `Board:` lines with the checkout and the board.
6. **[person]** The three runs. The first command, 20 ms, is the **must**:

   ```bash
   python3 tools/hil/plant_io_bench.py --board rpi_pico --transport usb-serial --program "$BENCH/echo-rpi_pico.zplc" \
     --frames 5000 --frame-ms 20 --out $EV/plant-io-pico-usb-serial.json
   python3 tools/hil/plant_io_bench.py --board rpi_pico --transport usb-serial --program "$BENCH/echo-rpi_pico.zplc" \
     --frames 5000 --frame-ms 10 --out $EV/plant-io-pico-usb-serial-10ms.json
   python3 tools/hil/plant_io_bench.py --board rpi_pico --transport usb-serial --program "$BENCH/echo-rpi_pico.zplc" \
     --frames 5000 --frame-ms 50 --out $EV/plant-io-pico-usb-serial-50ms.json
   ```

On the Pico the USB CDC ACM shell reports its line, so the pull is expected to end the session at once (DTR drops,
Findings 3 of the plan), with the plant timeout as the fallback. The bench does not record which reason ended the mode
at the pull; it records the state and the output image after it.

## How a run goes

There is no mirror flag: every run streams `--frames` frames with mirroring off, then does the three physical
sequences in order, mirror off, mirror on and link loss. Mirroring stays on from sequence 2 into the cable pull, so the
LEDs follow the outputs until the board leaves the mode. A `hil` file is valid only with all three confirmed.

Just before it enters the mode, the bench reads the board's uptime (`uptime_ms` of `zplc sys info --json`), and it
reads it again after the cable is back. A board that kept its power counts on through the pull; one that restarted
starts again from zero. The validator refuses a run whose uptime grew less than the bench clock did (less the time of
the first read): a power cut is not a link loss.

The bench needs an interactive terminal (rule G7): it refuses when stdin is not a terminal, and it starts only when
the board id is typed. The owner types in the window of that board, `esp32s3` or `pico`, of the session `bench`, after checking that the board is
connected and its outputs are safe to drive. The agent types no board id and no answer.

| Prompt of the bench                                                  | Who answers                                     | What the person sees or does                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Type the board id (...) to start`                                   | **[person]** says go; **[person]** types the id | Nothing yet. Your word to start. The bench compares the size and the CRC-32 that the board reports with the file, and prints the SHA-256: it must be the one in your record. Then it sends RUN if the program is stopped, enters the mode and streams for about 5000 frame periods (100 s at 20 ms, 250 s at 50 ms; at 10 ms it goes as fast as the link answers). The LEDs stay off. |
| `1. MIRROR OFF ... Did the LEDs stay off?`                           | **[person]**                                    | For 5 s, and then for as long as the question is open, the program's outputs toggle in the image, but both LEDs stay **off**: the pins are held at their safe level. Take your time. Answer `yes` only if they stayed off.                                                                                                                                                            |
| `2. MIRROR ON ... Did the LEDs light and blink?`                     | **[person]**                                    | For 5 s, and then for as long as the question is open, both LEDs **light and blink**: the echo task runs every 50 ms, so each LED turns on and off with a task scan, at 10, 20 and 50 ms alike. Answer `yes` if they light and blink.                                                                                                                                                 |
| `3. LINK LOSS ... Ready to pull the cable?`                          | **[person]**                                    | The LEDs still flicker (mirroring is on). Answer `yes`, then **pull the data cable** (ESP32-S3: the one in the port marked USB; Pico: its USB cable). Watch the LEDs: they must go **off** as the board leaves the mode (on the Pico when it sees the line drop, on the ESP32-S3 within the 500 ms timeout). The bench notices the pull and waits 10 s.                               |
| `Plug the cable back, then press Enter`                              | **[person]** plugs it; **[person]** sends Enter | The bench opens the port again, waiting for it for about 30 s, and reads `zplc sched status --json` (must be `idle`, that is STOPPED), the output image (must be all zero) and the uptime (must have counted on). If it cannot connect 30 s after the cable is back, take both power sources away.                                                                                    |
| `Did the LEDs go off when the cable came out, and are they off now?` | **[person]**                                    | Answer `yes` only if both LEDs went off when the cable came out and are still off.                                                                                                                                                                                                                                                                                                    |

**If the bench ends before the first question about the LEDs, the program may be running: look at the LEDs and take both power sources away.**
The bench stops the program itself when a run ends early, also with `Ctrl+C`, and says in one line how it left the board: **The program is stopped**,
or **THE PROGRAM MAY BE RUNNING**. If no line says how the board was left after `Ctrl+C` (within 40 s for the echo runs, 2 min for S3), take both power sources away.
Do not trust the line alone: look at the LEDs. **Do not close the window or the tmux session while a script runs: press `Ctrl+C` once and wait.**
A script stops the board also
when its window closes, but nobody sees if it could. If the board was running **another** program, the bench starts
nothing and does not stop it, and the line says that it still runs.

The run ends with `PASSED: <file>` or `FAILED: <file>` and the reasons. A failed file is evidence too: never edit it,
never run over it (the bench refuses an existing `--out`), and report it. A run that stops before it streams (for
example `the board did not answer HELLO`, if the board was still starting: the ESP32-S3 may restart when its port
opens, and the tester waits 1 s) leaves a file that says so. Keep it, give the next attempt its own `--out`
(`...-retry1.json`), and validate the files of the runs that count by name.

## The evidence each run writes

Only the `--out` file, `$EV/plant-io-<board>-usb-serial[-10ms|-50ms].json`, in the format of
`specs/012-zplc-2-1-plant-simulation/evidence/plant-io.schema.json`: `level: "hil"`, the board id, the transport, the
commit and dirty state of the checkout, the firmware identity and its `zplc version` output, the date, the tool
versions, the program (its size, its CRC-32, the SHA-256 of the file and its identity), `rtt_ms` and `gap_ms` (count, p50, p95, p99, max), `late`, `rejected`, the
bench's own counts, the exit (`closed`) or the board's own exit events, the gap limit, and the three physical
sequences with `confirmed_by: "person"`. The link-loss sequence also holds the mirror flag when the cable went out and
the uptime marker: `uptime_before_ms`, `uptime_after_ms`, `host_elapsed_ms` and `read_slack_ms`. A file with `level: "hil"` that
comes from a simulator is never evidence of a board, also if its level was edited or copied; only a real serial port writes it. Then, **[person]**:

```bash
python3 tools/hil/validate_plant_io_evidence.py --level hil $EV/plant-io-*-usb-serial*.json
(cd packages/zplc-ide && ZPLC_UPDATE_GOLDEN=1 bun test src/plant/board/qualify.test.ts)   # the qualification table from the 20 ms runs
```

and the measured worst gap per board goes into `docs/docs/plant/io-mode.md` (both languages) and `tools/hil/README.md`
(LNK-014: "the worst case per transport MUST be published as evidence").

## The full session with a shipped scene

It is the session of Task P8: the only run of the ZPLC action **Feed the board from the plant** against a real board. It needs the
firmware of the commit under test on the board.

One board at a time, after the echo runs. **[agent]**: nothing. The agent never opens ZPLC against a board, never presses the action
and never records the result (rule 8). **[person]**: every step.

The column "Seen on the simulator" is what a walk of 2026-12-25 saw, from the first step to the last, once with the must steps only and once with
the can steps too (not S5 and S6): ZPLC in its window, and the firmware of this repository in
its simulator (`native_sim`) in the place of the board. It is **not** evidence of a board: it has no USB, no DTR line and no real pin.
"The cable comes out" was the loss of the simulated port, and "minimize" was the window hidden. The simulator has the pins of the
**Pico**: nothing of this was walked for the **ESP32-S3**. Its wiring and its times are new for everybody.

**Record** (the owner, by hand): in the copy of `tools/hil/BENCH-2.1-record.md` that you opened in the window `record`. A "no" or a missing
step of the mode means no hardware evidence; do not round it up. Until this record exists, `docs/docs/plant/io-mode.md` says that the proof on a board is pending, and the
page cites no time. Windows and macOS stay "not measured" unless you run these steps there.

### Prepare it (person)

- **Wiring. Unplug everything first**: the two USB cables of the DevKitC-1; the USB cable and the 5 V supply of the Pico. Three LEDs,
  each with a 330 Ω resistor in series, from the output to GND. Nothing else on the outputs: no relay, no motor, no lamp. Nothing on
  the inputs.

  | Output        | Signal of the program | ESP32-S3-DevKitC-1 | Raspberry Pi Pico  |
  | ------------- | --------------------- | ------------------ | ------------------ |
  | DO0, `%QX0.0` | `Run` (belt)          | GPIO15 (J1 pin 8)  | GP0 (header pin 1) |
  | DO1, `%QX0.1` | `Emit` (emitter)      | GPIO16 (J1 pin 9)  | GP1 (header pin 2) |
  | DO2, `%QX0.2` | `Done` (light)        | GPIO17 (J1 pin 10) | GP2 (header pin 4) |
  | GND           |                       | **G**, J1 pin 22   | GND, header pin 3  |

  On the DevKitC-1, **G is the last pin of J1, and the pin beside it, 21, is 5V**. Read the letters printed on the board, and look again
  before you plug anything: a wire one hole off is on 5 V, and two pins joined there are a short circuit.

- **Second power source.** Needed, so that the data cable does not switch the board off (see the checklist at the end). It is checked
  below, with project 3.

**Start ZPLC from the checkout under test**, not the installed one. Close the installed one first. In the window `zplc`:

```bash
cd "$REPO" && bun run dev
```

It builds the simulator and opens ZPLC. The command stays in that window, and ends when ZPLC closes. **To open ZPLC again**, as steps 10
and 11 ask, type it again.

**Project 1, the queue.** A copy, never the shipped folder, with two changes:

- The scene asks for a pulse of 20 ms, because no shipped project shows the pulse warning on a board: the shortest pulse of
  the ones that build for a board is 200 ms, and this one declares 800.
- The task goes from 10 ms to 100 ms. The program asks for the second and the third box with a pulse of **one scan**, and a pulse
  of 10 ms can fall between two frames (see "A short output pulse" in `docs/docs/plant/io-mode.md`). On the simulator, with 10 ms,
  one batch of two stopped at the first box with the belt running for ever.

```bash
cp -r "$REPO/packages/zplc-ide/projects/plant_counted_queue_ladder" "$BENCH/queue"
sed -i 's/"shortestPulseMs": 800/"shortestPulseMs": 20/' "$BENCH/queue/scene.json"
sed -i 's/"interval_ms": 10,/"interval_ms": 100,/' "$BENCH/queue/zplc.json"
grep -h -e shortestPulseMs -e interval_ms "$BENCH/queue/scene.json" "$BENCH/queue/zplc.json"   # must print 20 and 100
```

It runs **one batch only**, for two reasons. The counters of the program are never set back: after a batch, a new press of the start button
does nothing until **Reset**. **Stop** and **Run** do not set them back either. And the emitter of the scene gives three boxes and no more
until **Reset plant**, in the toolbar of the plant, which works only while the program is stopped. Without it DO0 stays on, the belt
runs for ever and no box comes.

**Project 2, an output that stays on.** The steps with the cable and the window need time, and a batch keeps DO0 on for less than
8 s. This program keeps DO0 and DO2 on from the first press of the start button until the program stops:

```bash
cp -r "$REPO/packages/zplc-ide/projects/plant_counted_queue" "$BENCH/hold"
cat > "$BENCH/hold/src/CountedQueue.st" <<'EOF'
PROGRAM CountedQueue
VAR_INPUT
    Start  AT %I0.0 : BOOL;
    EyeIn  AT %I0.1 : BOOL;
    EyeOut AT %I0.2 : BOOL;
END_VAR
VAR_OUTPUT
    Run  AT %Q0.0 : BOOL;
    Emit AT %Q0.1 : BOOL;
    Done AT %Q0.2 : BOOL;
END_VAR
VAR
    On : BOOL;
END_VAR

IF Start THEN
    On := TRUE;
END_IF;

Run := On;
Emit := FALSE;
Done := On;

END_PROGRAM
EOF
```

**Project 3, an output that is on at once.** DO0 is on while it runs, and it divides by zero after `Wait` scans of 10 ms: 2000000 are
about 5 hours and a half, 1000 about 10 s. It never writes `Out1`, on purpose: the firmware of 2.0.1 left such an
output on after the release of a force, and this one must put it off (B2).

```bash
cp -r "$REPO/packages/zplc-ide/projects/blinky_st" "$BENCH/leave"
cat > "$BENCH/leave/src/main.st" <<'EOF'
PROGRAM BenchB

VAR
    Wait : DINT := 2000000;
    Scans : DINT;
    Zero : INT;
    Result : INT;
END_VAR

VAR_OUTPUT
    Out0 AT %QX0.0 : BOOL;
    Out1 AT %QX0.1 : BOOL;
END_VAR

Out0 := TRUE;
IF Scans < Wait THEN
    Scans := Scans + 1;
ELSE
    Result := 10 / Zero;
END_IF;

END_PROGRAM
EOF
```

**In ZPLC, for each project.** Open the folder. **Project settings**, **Target**: choose the board and save. In the command bar,
open the target selector (it says **Simulation**) and choose the board: **Connect** appears only then. After that, one at a time:
**Build**, **Connect**, **Deploy**. The steps say when to run. Before you open the other project, press **Stop** and **Disconnect**.

**Check the second power source now, with project 3.** Deploy it and run: DO0 is on. Pull the data cable: DO0 must **stay on**. If it goes
off, the board lost its power: correct that first, because steps 8 and 10 would prove nothing. Plug the cable, **Connect** and **Stop**.

### Always, in every step

- **If something moves that should not: power off.** Power off means **both** sources, because either one alone keeps the board running:
  the **UART** and the **USB** cable of the DevKitC-1; the **5 V supply** and the **USB** cable of the Pico. Have both within reach before
  you start. If they are not, press **Stop feeding the board**, which is in the status bar in every view. Write it down afterwards. Only the three LEDs with their resistors are on the outputs.
- **If nothing connects 30 s after the cable is back** (steps 8, 10 and the bench's sequence 3), take both power sources away.
- **Do not type `zplc dbg force list` in the Terminal while a program runs**: a firmware before this version can freeze the program with its outputs on. **Never use a cable to release a force**, also after B9 passes: press **Stop**, or take both power sources away.
- Pulling only the data cable is not a stop: outside this mode the program goes on.
- **After every Connect, read the link in ZPLC.** If it says **text shell link**, press **Disconnect** and **Connect** again, and force nothing over
  that link. After a lost link, if ZPLC still shows a force, press **Release all forces** before you force again.
- **While a force is held, keep the window of ZPLC in sight**, until B10 passed. If the computer slept, look at the LEDs before anything else.
- **Never press Run without Reset in projects 1 and 2.** **Stop** keeps the variables: with **Run** alone the program can turn the LEDs
  on at once, before the mode starts and with the real pins.
- **Start** means these five things, in this order: **Reset** (accept the question), **Run**, **Feed the board from the plant** and
  confirm, tick **Mirror the outputs on the board**, and hold the start button of the plant for about half a second. A short click can
  fall between two frames.
- Every end of the mode stops the program or leaves it paused, and mirroring is off at every start: tick it each time.
- After a new **Connect**, ZPLC compares the program of the board with your build. If it says **Deployed · stopped**, the board holds your build, and you do
  **not** deploy again. **Running** only says that a program runs: it can be another one. To know which, press **Stop** and read the status bar;
  **Running · deploy needed** says already that it is another one. If it says **Connected · deploy needed**, press **Deploy**. If it says
  **Connected · build needed**, press **Build** first: ZPLC forgets the build when it closes, or when you open another project. If it says
  **Connected · rebuild needed**, the sources changed since the last build: press **Build**.
- Opening **Learn** and a lesson, in step 7, keeps ZPLC busy for a moment: 0.2 to 0.3 s on this computer with other work running. The
  board waits 0.5 s. With a very heavy load the mode ended there each time: close other heavy programs before that step.
- **In project 1, press Reset plant before every Start** but the first one.
- If **Stop** takes more than 2 s, or **Reset** more than 3 s, a notice says that the board has not answered yet: it may be saving the retained
  values, and ZPLC waits up to 30 s and keeps trying. A **Stop** whose write to the port does not finish ends after 2 s. Until the board answers,
  do not assume that the program stopped (or that the runtime was reset). The LEDs show the outputs meanwhile: they must be off although the
  answer did not come. During a deploy the notice can say **The board is storing the program**. Write down how long each one took.
- If ZPLC says that the mode ended because the board received no frame in time, the link was slower than half a second for a moment.
  Write it down, and make a **Start**.

### The mode (person)

Steps 1 to 6 with project 1, steps 7 to 11 with project 2. **Each step begins where the one before it ends.** The column "How it stops" is for when
you have to end a step before its time: after that, make a **Start** (in project 1, **Reset plant** first) and go on.

| #       | Do                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Must be seen on the board and in ZPLC                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | How it stops                                      | Seen on the simulator                                                                                                       |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 1 must  | Press **Disconnect** and open project 1: **Build**, **Connect**, **Deploy**. **Reset**, **Run**. Press **Feed the board from the plant**, read the question, press **Cancel**                                                                                                                                                                                                                                                                        | The question says that the inputs that the plant map binds take their values from the simulated plant and not from their terminals, and names none that stays on its terminal (this map binds the three); that the pins of the outputs stay at their safe level, which is not always off, until you turn mirroring on; that minimizing the window ends the mode; another tab does not; and that when the mode ends, for any reason, the board stops its program or leaves it paused. No word about Modbus or MQTT. Nothing changed | **Stop**                                          | Yes                                                                                                                         |
| 2 must  | The program is still running. Press **Feed the board from the plant** again and confirm with **Feed the board**                                                                                                                                                                                                                                                                                                                                      | The status bar says **Plant I/O mode**. The three LEDs are **off**                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | **Stop feeding the board**                        | Yes                                                                                                                         |
| 3 must  | Hold the start button of the plant for about half a second. Do not tick mirroring yet                                                                                                                                                                                                                                                                                                                                                                | Three boxes go along the belt on the screen, in about 8 s. The LEDs stay **off**: the pins are held                                                                                                                                                                                                                                                                                                                                                                                                                                | **Stop feeding the board**                        | Yes, three boxes                                                                                                            |
| 4 must  | Read the note of the plant document and the details of the status bar                                                                                                                                                                                                                                                                                                                                                                                | **The program can miss a short pulse**: 20 ms in the scene, and at least 120 ms needed (one scan of 100 ms and a frame of 20 ms). Write down the four times. If the longest time between two answers reaches **100 ms**, a box can be lost also with this task: when fewer than three boxes came, press **Stop feeding the board**, **Reset plant**, and make a **Start**. The mode goes on                                                                                                                                        | **Stop feeding the board**                        | Yes. The needed time was 181 ms, on a computer with other work running                                                      |
| 5 must  | Tick **Mirror the outputs on the board**. The batch is over, so only DO2 comes on. Then press **Stop feeding the board**, press **Reset plant**, and make a **Start**                                                                                                                                                                                                                                                                                | **Mirroring on** in the status bar. DO0 is on for **about 8 s**, while the belt runs. DO1 is on while you hold the button, and then gives two flashes of a tenth of a second, one for each box: look at it without blinking, and if you miss them the three boxes on the screen are enough. At the end DO0 is off and DO2 is on, and stays on                                                                                                                                                                                      | **Stop feeding the board**                        | Yes: DO0 on for 7.8 s, the two flashes of DO1, and DO2 on at the end. **Without Reset plant no box came** and DO0 stayed on |
| 6 must  | With DO2 still on, press **Stop feeding the board**                                                                                                                                                                                                                                                                                                                                                                                                  | DO2 goes off at once. The status bar goes back to the board, and says that the program is **stopped**. The plant document says that you closed the mode                                                                                                                                                                                                                                                                                                                                                                            | It is stopped                                     | Yes. DO2 off in about 0.2 s; the firmware said `idle`                                                                       |
| 7 must  | Press **Disconnect** and open project 2: **Build**, **Connect**, **Deploy**, **Start**. DO0 and DO2 are on. Open **Learn** in the rail on the left. In the list of the course open the first group, if it is closed, and click its first lesson, **What a PLC is: your first rung**: its reading page opens. Do not press a button that starts or opens the lesson: that asks to stop. Come back with **Show the plant**, and leave the mode running | DO0 and DO2 stay on all the time. In Learn and on the reading page the status bar keeps **Plant I/O mode**, **Mirroring on**, **Show the plant** and **Stop feeding the board**                                                                                                                                                                                                                                                                                                                                                    | **Stop feeding the board**, on any of those pages | Yes, with these clicks, two times. On a computer with a very heavy load the mode ended when Learn or the lesson opened      |
| 8 must  | The mode is still running, with DO0 on: **pull the data cable**                                                                                                                                                                                                                                                                                                                                                                                      | The LEDs go off within about half a second: write down the time. ZPLC says that the mode ended because the board was disconnected. Plug the cable and **Connect**: the status bar says **Deployed · stopped**, and not Running                                                                                                                                                                                                                                                                                                     | Power off if DO0 is still on after 2 s            | Yes. LEDs off after 0.6 s                                                                                                   |
| 9 must  | **Start**, with no Deploy. With DO0 on, **minimize** the window. Wait, and open it again                                                                                                                                                                                                                                                                                                                                                             | The LEDs go off at once, with the window still minimized. A notification says that the window was minimized or hidden                                                                                                                                                                                                                                                                                                                                                                                                              | Power off if DO0 is still on after 2 s            | Yes, with the window hidden: LEDs off after 0.1 s                                                                           |
| 10 must | **Start**. With DO0 on, press **Stop feeding the board**, pull the data cable at once, and close the window                                                                                                                                                                                                                                                                                                                                          | The LEDs go off within about half a second. The window may **stay open**: the mode ended while ZPLC was going to ask, and then it closes nothing. Close it again: it closes at once and does not ask about the board                                                                                                                                                                                                                                                                                                               | Power off if DO0 is still on after 2 s            | Yes. LEDs off in less than 0.1 s. The window closed by itself; in an earlier walk it stayed open the first time             |
| 11 must | Plug the cable. Open ZPLC and project 2, choose the board, **Build**, **Connect**: the board holds this build, so do not deploy. **Start**. With DO0 on, **close the window** and answer **Keep the window open**. Close it again and answer **Stop feeding the board**                                                                                                                                                                              | The question is **Stop feeding the board?** The first answer changes nothing: DO0 stays on. With the second, the LEDs go off and the window closes                                                                                                                                                                                                                                                                                                                                                                                 | Power off if DO0 is still on after the close      | Yes, both answers. LEDs off as the window closed                                                                            |

**Is the program really stopped?** With ZPLC open and connected, the status bar says it: **Deployed · stopped**, or
**Connected · deploy needed** or **Connected · build needed** when your build is not the program of the board, and nothing that begins with **Running**.
After steps 10 and 11 ZPLC is closed. The LEDs off are the first sign; then open ZPLC, with the command above, open project 2, choose the
board, **Connect**, and read the status bar **before** you press anything else. It says **Connected · build needed** if the program is stopped,
because you did not build yet, and **Running an older build** if it runs.
Do not open another terminal on the port while ZPLC is connected: the port has one owner.

If you make the window narrow (from 1440 to 1024 pixels wide, for example) while the question of step 1 is open, the
question closes and nothing starts. That is expected: ask again.

### Leaving a board, forces and faults (person)

Not plant I/O mode: corrections of ZPLC of review 4, unit B, that no board has seen. Keep the three LEDs. In these checks **the
program goes on when ZPLC or the cable goes away**: to stop it, press **Stop** in ZPLC, or power off, both sources.

With project 3. Step 11 closed ZPLC: open it again. **Each step begins where the must before it ends**, also when you leave B3, B6 or B8 out. **To force a variable**: in the **Watch** tab add its name, tick **Force** and accept: it holds the value it has.
Then double-click the value, type `TRUE`, press Enter and accept. **To release it**: tick **Force** again and accept.

| #              | Do                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Must be seen                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | How it stops                                                                                 | Seen on the simulator                                                                                                                                                                                                 |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1 must        | Open project 3: **Build**, **Connect**, **Deploy**, **Run**. With DO0 on, press **Disconnect**. Cancel. Press it again and accept. Then **Connect**                                                                                                                                                                                                                                                                                                                     | The question says that the program goes on running with its outputs on. After Cancel it is still connected. After accepting, DO0 **stays on** and ZPLC is disconnected: **Stop** is not within reach until **Connect**. After Connect the status bar says **Running**                                                                                                                                                                                                                 | **Connect** and **Stop**; or power off if it does not connect                                | Yes                                                                                                                                                                                                                   |
| B2 must        | It is connected and running. Force `Out1` at TRUE. Release it. Force it at TRUE again, press **Disconnect** and accept                                                                                                                                                                                                                                                                                                                                                  | With the force DO1 comes on and DO0 **does not change**. **When you release it DO1 goes off at once and DO0 stays on**, although the program never writes `Out1`: write down how long it took. The question of Disconnect also says that every forced value is released and that an output can change at once. After accepting, DO1 goes off again and DO0 stays on                                                                                                                   | **Connect** and **Stop**; or power off                                                       | Yes, all. DO1 went off in less than 0.2 s, both times                                                                                                                                                                 |
| B3 can         | Connect. Force `Out1`. Put a breakpoint at the line `Result := 10 / Zero;`. Open the **Terminal** tab and press its **Disconnect**. **At the end take the breakpoint away**: **Connect**, click its red dot, and **Disconnect**                                                                                                                                                                                                                                         | The same question, with three things: the program goes on; it pauses with safe outputs if it reaches a breakpoint that is still on the board; the forces are released                                                                                                                                                                                                                                                                                                                 | The same                                                                                     | Yes, the three                                                                                                                                                                                                        |
| B4 must        | **Connect**: the status bar says **Running**. It is the program that you left running in B2, so do not deploy. Force `Out1` at TRUE and press **Stop**. Run, force again and press **Reset**. Run, force again and **Deploy** over the running program. **Run** at the end                                                                                                                                                                                              | After each one: no active force in ZPLC, and DO0 and DO1 off. Run again: DO0 on, DO1 off. The Deploy ends with **Program deployed and stopped**                                                                                                                                                                                                                                                                                                                                       | **Stop**                                                                                     | Yes, all                                                                                                                                                                                                              |
| B5 must        | Press **Stop**. Change `Wait` to 1000. **Build**, **Deploy**, **Run**, and wait 10 s. Then press **Run**; then **Reset** and **Run**; and then **Stop**. If DO0 goes off, no fault comes, and the button **Resume** or **Paused at** a line appears, the breakpoint of B3 is still there: click its red dot, and press **Resume**                                                                                                                                       | DO0 goes off. Within about 3 s a notice gives the cause, **division by zero**, with the program and the line. **Run** alone does not start it: "The program did not start", and it says to press **Reset runtime** first: that is the button **Reset**. This is the board refusing in words. After Reset and Run, DO0 is on again                                                                                                                                                     | It stops by itself; then **Stop**                                                            | Yes, all                                                                                                                                                                                                              |
| B6 can         | Change `Wait` to 0. **Build**, **Deploy**, **Run**                                                                                                                                                                                                                                                                                                                                                                                                                      | The same notice, although the fault comes in the first scan. DO0 is off                                                                                                                                                                                                                                                                                                                                                                                                               | It stops by itself                                                                           | Yes                                                                                                                                                                                                                   |
| B7 must        | `Wait` at 2000000 again. **Build**, **Deploy**, **Run**. Press **Stop**; when the question is open, take the cable in one hand, accept, and pull it at once                                                                                                                                                                                                                                                                                                             | ZPLC must say that Stop was **not confirmed**, or that the board did not answer. **DO0 may stay on: the program may be running.** Plug the cable, **Connect**, read the status bar, and press **Stop**                                                                                                                                                                                                                                                                                | Power off at once if you need it off; or plug, **Connect**, **Stop**                         | Yes: DO0 stayed on, and within about 1 s ZPLC said **Stop was not confirmed**. After **Connect** the status bar said **Running**, and **Stop** put DO0 off                                                            |
| B8 can         | Press **Disconnect**. In **Project settings**, **Target**, choose the **other** board of this bench and save. Build. Choose the target in the command bar, **Connect** the board that you have, and press **Deploy**. At the end choose your board again in **Target** and save; **press Build first**, or the Force box stays disabled: the board has to hold the open build.                                                                                          | **Deploy blocked**: nothing was sent, because the project is for another board. The table marks the board and its profile as **Does not match**. The only button is **Close**. The LEDs do not change                                                                                                                                                                                                                                                                                 | Nothing was started                                                                          | Yes, with a project for the ESP32-S3 and the Pico                                                                                                                                                                     |
| B9 must        | **A force when the cable comes out (ESP32-S3: this step must pass).** With **only the LEDs and their resistors on the outputs**, **Connect** if it is not connected, and **Run**: DO0 is on. Force `Out1` at TRUE: DO1 comes on. Pull the data cable, look at a clock, and touch nothing for 40 s on either board.                                                                                                                                                      | DO1 goes off **by itself** within about 30 s on both boards: the Pico sees a suspend with its second supply, and the ESP32-S3's port does not tell the board that the cable is out. DO0 stays on: the program goes on. **Write down the seconds.** If DO1 is still on after 40 s, that is a finding. **A pass does not prove that a pulled cable always releases a force**: never use the cable to release one, also after this step passes. Plug the cable, **Connect** and **Stop** | Take both power sources away if DO1 is still on after 40 s; else plug, **Connect**, **Stop** | No on the emulated ESP32-S3: the old wait was 33 s of the computer's clock, 3 to 11 s on the board's clock; on the firmware program in real time it went off after 30.2 s. B9 must pass on the board                  |
| B10 must, once | **A force while ZPLC is minimised, on the first board only.** With **only the LEDs and their resistors on the outputs**, **Connect** if it is not connected, and **Run**. Set the computer so that it does not sleep, and stay at the bench. Force `Out1` at TRUE: DO1 comes on. **Minimise** the window of ZPLC, look at a clock, and wait 7 minutes: the browser part of ZPLC slows down after 5. Look at DO1 now and then. Open the window again, and press **Stop** | DO1 **stays on** the whole time, and when the window is back the force is still in **Watch**, with no notice that the board released it. **Stop** puts DO0 and DO1 off as fast as ever. If DO1 goes off before, write down the minute: that is a finding                                                                                                                                                                                                                              | **Stop**; or take both power sources away                                                    | In part: the link code of ZPLC in a hidden tab of a browser, not the application minimised, for 150 s and with the 5 minutes cut to 10 s: the firmware program held the force, with at most 10 s between two messages |

Not for the bench, because a person cannot cause them there: a refused **Pause**, **Stop**, **Step** or **Reset**; a project with no
board (the target selector does not let you choose one); and a program that is too large (the build stops first).

### The RETAIN question (person)

Does **Reset** keep a `RETAIN` variable on a board? In the simulation of ZPLC it erases them. Project 4, with a task of 10 ms:

```bash
cp -r "$REPO/packages/zplc-ide/projects/blinky_st" "$BENCH/retain"
cat > "$BENCH/retain/src/main.st" <<'EOF'
PROGRAM BenchRetain

VAR RETAIN
    Kept : DINT;
    Setpoint : DINT := 50;
END_VAR

VAR
    Lost : DINT;
END_VAR

Kept := Kept + 1;
Lost := Lost + 1;

END_PROGRAM
EOF
```

It moves no output. A variable that you add to the **Watch** tab while the program is stopped shows no value until the next **Run**. No line of the program writes `Setpoint`: it must be 50 in every step.

**To read the reason**: in the **Terminal** tab type `zplc sched status --json`. At the end of the answer, `retain` says the `reason`:
`restored` when the board gave the stored values back, `identity_mismatch` when they belong to another program and it discarded them, and
`none` when it has none. `saves` counts how many times it stored them since it started. The first time that a board starts the new
firmware with values of the old one, the reason is `identity_mismatch`.

| #       | Do                                                                                                                                                                                                                           | Must be seen                                                                                                                                                                              | Seen on the simulator, built to keep them as the shipped boards do         |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| R1 must | Press **Disconnect** and open project 4: **Build**, **Connect**, **Deploy**. **Reset**, **Run**. **While it runs**, add `Kept`, `Lost` and `Setpoint` in the **Watch** tab. After a minute, **Stop**. Write down both values | Both grew. They are the same only on a board that never ran this program: `Kept` goes on from the value of an earlier try. Write down both, and look at how much each one grows from here | Yes: 362 and 360 on a board that had not run it                            |
| R2 must | **Reset**: read the question, accept, **Run**, and **Stop** after a few seconds                                                                                                                                              | The question says that the board keeps the retained variables. `Kept` went on from the value of R1. `Lost` started from 0                                                                 | Yes: `Kept` went on from 362 to 622, and `Lost` was 256. Reason `restored` |
| R3 can  | **Deploy** the same build again, **Run**, **Stop**                                                                                                                                                                           | `Kept` goes on. `Lost` starts from 0                                                                                                                                                      | Yes: `Kept` went on. Reason `restored`                                     |
| R4 must | Change `Lost + 1` to `Lost + 2`. **Build**, **Deploy**, and read the reason **before** you run. Then **Run**, **Stop**                                                                                                       | The reason is `identity_mismatch`. After the Run, `Kept` and `Lost` start from 0: it is another program, and the values of the old one are not for it. `Lost` is about double `Kept`      | Yes: `identity_mismatch`, and then `Kept` 162 and `Lost` 316               |

**How to stop:** **Stop**. If a value does not agree with this table, that is the finding: write it down and do not repeat the step until
it agrees.

### What only a board can settle (person)

The simulator has no flash that takes time, no power to cut and no network. Nobody has measured any of this on a board. **Write down the
numbers, also when all goes well.**

**Project 5, a slow task.** Its task runs every 20 s, so there is time to stop it between a write and the scan that takes it:

```bash
cp -r "$REPO/packages/zplc-ide/projects/blinky_st" "$BENCH/wait"
sed -i 's/"interval_ms": 10,/"interval_ms": 20000,/' "$BENCH/wait/zplc.json"
grep -h interval_ms "$BENCH/wait/zplc.json"   # must print 20000
cat > "$BENCH/wait/src/main.st" <<'EOF'
PROGRAM BenchWait

VAR
    Order : INT {modbus:40001};
    Scans : INT;
END_VAR

Scans := Scans + 1;

END_PROGRAM
EOF
```

**Two large programs for each board, for S3 and S6.** They are close to the largest program that each board takes:

```bash
for entry in rpi_pico:pico:2400 esp32s3_devkitc:esp32s3:780 arduino_giga_r1:giga:4400; do
  target=${entry%%:*}; rest=${entry#*:}; short=${rest%%:*}; count=${rest#*:}
  name=big-$short
  for p in a b; do
    {
      echo "PROGRAM Big_$p"; echo "VAR RETAIN Kept : DINT; END_VAR"; echo "VAR X : DINT; END_VAR"
      echo "Kept := Kept + 1;"; echo "IF X > 0 THEN"
      for i in $(seq "$count"); do echo "X := X + $((i % 100 + 200));"; done
      [ "$p" = b ] && echo "X := 1;"
      echo "END_IF;"; echo "END_PROGRAM"
    } > "$BENCH/$name-$p.st"
    python3 -B -c 'import sys; sys.path.insert(0, "tools/hil"); import hil_steps; open(sys.argv[3], "wb").write(bytes(hil_steps.compile_file(sys.argv[1], sys.argv[2])))' "$BENCH/$name-$p.st" "$target" "$BENCH/$name-$p.zplc"
  done
done
```

| #       | Do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Must be seen, and what to write down                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | How it stops                                                                                                                                                                                                                                                           | Seen on the simulator                                                                                                                                                                                       |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 must | **A power cut with a force.** Project 4, as R4 left it. **Run**, and read `saves`. Force `Setpoint`, and set it to 999. Read `saves` again from time to time until it is **one more**: 1 to 2 min on the ESP32-S3, 5 to 10 min on the Pico. Write down `Kept`. Then take **both** power sources away. Give them back, **Connect**: note the status bar says **Deployed · stopped** and read the reason; then **Run**, with no Deploy                                                                                                                                                                                                         | The reason is `restored`. After the Run **`Setpoint` is 50 and not 999**, and `Kept` goes on from a value that is lower than the one before the cut, but not 0. The Watch table shows no values until you run. **Write down** the reason, both values of `Kept`, and `save_errors`, which must be 0                                                                                                                                                                                                                                                                                              | **Stop**                                                                                                                                                                                                                                                               | Yes, with a store every 60 s as on the ESP32-S3: it took 2 min. `Setpoint` 50; `Kept` was 12494 at the cut and 11798 after the Run                                                                          |
| S2 must | **A write that waits.** Press **Stop** and **Disconnect**, and open project 5: **Build**, **Connect**, **Deploy**, **Run**. While it runs, add `Order` and `Scans` in the **Watch** tab, and wait until `Scans` changes. At once, in the **Terminal** tab, type `zplc dbg poke 0x2000 77` (0x2000 is the address that the Watch table shows for `Order`; use the one that you see), and press **Stop** and accept before the next 20 s are over. **Run**, and wait for a scan. Then **Stop**, **Reset**, **Run**, write and **Stop** in the same way, change `Scans + 1` to `Scans + 2`, **Build**, **Deploy**, **Run**, and wait for a scan | `Order` is still 0 when it stops. If it is 77 already, the scan was faster: do it again. With the **same** program, `Order` is 77 after the first scan. With the **other** program it must stay **0**: the write was not for it. **Write down** both values                                                                                                                                                                                                                                                                                                                                      | **Stop**                                                                                                                                                                                                                                                               | Yes: 77 with the same program and 0 with the other, both after one scan                                                                                                                                     |
| S3 must | **The time to store.** Press **Stop** and close ZPLC; `fuser -v /dev/ttyACM*` must print nothing: the port has one owner. From here on **ZPLC is closed**: if an output stays on, take both power sources away. Run the command under this table and type the board id. If it seems to hang, **wait at least 90 s before `Ctrl+C`**: a slow answer is what this step looks for                                                                                                                                                                                                                                                               | The script fills the store and prints, as it measures them, four times for each of the 40 deploys: the **first command**, the **store**, the whole deploy and the **stop**. ZPLC waits 30 s for each answer, a limit that was calculated and never measured. **Write down the line `longest:` and the lines after it.** **More than 15 s is a finding too**, although ZPLC would wait: the longest time calculated for the Pico is 14.8 s. The script says **FINDING**, and **NOT enough** above 30 s. If its line says **The run ended early**, its `longest:` proves nothing: write "not done" | By itself, with the program stopped. `Ctrl+C` stops the program too, and says so; when the board does not answer, that can take 90 s more. If it says **THE PROGRAM MAY BE RUNNING** or no line says how the board was left within 2 min, take both power sources away | Yes, all 40 deploys of 24 KB, in 2 min: 28 ms, 59 ms, 1.8 s and 173 ms at the longest; and `Ctrl+C` while a program was running. The simulated flash takes no time, so these numbers say nothing of a board |
| S4 can  | **The same with ZPLC**, with the store that S3 left full. Open ZPLC and project 4: **Build**, **Connect**, **Deploy**, **Run**, **Stop**, **Reset**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | No error and no **was not confirmed**. **Write down** which notices came, and for how long                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | **Stop**                                                                                                                                                                                                                                                               | Yes, with answers delayed on purpose for 8 s: the notice of Stop came after 2 s and the one of Reset after 3 s, and both went away with the answer. The one of the store passed too fast to be seen         |
| S5 can  | **The write that waits, by Modbus. ESP32-S3 only**, and only on a test network: see below the table. In project 5, put `Scans + 1` back first                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | As S2, with 1234 in the place of 77. During the deploy, the writer may say `exception 6` (busy): it is correct. **Write down** what it printed and both values of `Order`. The old password stays in the flash after the cleaning: test network only                                                                                                                                                                                                                                                                                                                                             | **Stop**                                                                                                                                                                                                                                                               | No: the simulator has no network. The tests of the firmware hold the busy answer and the write that waits, and the writer was tried against a server on this computer                                       |
| S6 can  | **The GIGA**, if you have one: see below the table                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | As S3, with 200 deploys, because its store is large. **Write down** how the **first command** grows from the first deploy to the last: it is the time that the board needs to look a record up                                                                                                                                                                                                                                                                                                                                                                                                   | As S3                                                                                                                                                                                                                                                                  | No                                                                                                                                                                                                          |

**S3.** In the window of the board. The script asks the board which one it is, and sends nothing to another one. It never writes over a file: for a
second try, change the 1 at the end of the name to 2.

```bash
python3 tools/hil/store_times.py --board rpi_pico --programs "$BENCH/big-pico-a.zplc" "$BENCH/big-pico-b.zplc" --out "$BENCH/store-times-pico-1.txt"
```

```bash
python3 tools/hil/store_times.py --board esp32s3_devkitc --programs "$BENCH/big-esp32s3-a.zplc" "$BENCH/big-esp32s3-b.zplc" --out "$BENCH/store-times-esp32s3-1.txt"
```

**S5.** The board joins your Wi-Fi and opens port 502 with no password, as Modbus is: do not do it on a network that others use, and use a
password of a test network. After the cleaning at the end, the old password is still in the flash of the board (seen in the firmware flash file): use only a test network. In the **Terminal** tab of ZPLC, one line at a time, with your own network name and password between the quotes.
The Terminal shows the password as you type it and the board repeats it (see "Secrets stay out of the record"): do not leave it on the screen
and copy nothing from it into the record.

```text
zplc config set wifi_ssid "your network"
zplc config set wifi_security 1
zplc config set wifi_pass "your password"
zplc config set modbus_id 1
zplc config set modbus_tcp_enabled 1
zplc config set modbus_tcp_port 502
zplc config save
zplc sys reboot
```

**Connect** again and type `zplc net status`: it shows the address of the board. The writer, in the window `esp32s3`:

```bash
cat > "$BENCH/modbus_write.py" <<'EOF'
# modbus_write.py ADDRESS VALUE [SECONDS]: writes holding register 0 of the board, once or again and again for some seconds
import os, socket, struct, sys, time
port = int(os.environ.get("MODBUS_PORT", "502"))
host, value, until = sys.argv[1], int(sys.argv[2]), time.time() + float((sys.argv[3:] or ["0"])[0])
seen = {}
with socket.create_connection((host, port), 5) as link:
    while True:
        link.sendall(struct.pack(">HHHBBHH", 1, 0, 6, 1, 6, 0, value))
        answer = link.recv(64)
        text = "written" if answer[7] == 6 else f"exception {answer[8]}"
        seen[text] = seen.get(text, 0) + 1
        if time.time() >= until:
            break
        time.sleep(0.05)
print(seen)
EOF
```

Then make S2 with `python3 "$BENCH/modbus_write.py" ADDRESS 1234` in the place of `zplc dbg poke`, with the address of the board. To see the busy
answer, start it with a third number, 30, press **Deploy** meanwhile, and write down the counts that it prints. That run writes `Order` in
the new program too, because it goes on after the deploy. At the end, in the Terminal: `zplc config set modbus_tcp_enabled 0`, `zplc config set wifi_ssid ""`,
`zplc config set wifi_pass ""`, `zplc config save` and `zplc sys reboot`. Then clear the Terminal (`clear`) so the password is not left on the
screen.

**S6.** It replaces the sketch of the GIGA and what is stored in its external flash. Unplug the other boards. With nothing on its pins, plug its
USB cable and press **RST** twice, quickly: the green LED fades in and out.

```bash
(cd "$ZPLC_FW_WS" && west build -p always -b arduino_giga_r1/stm32h747xx/m7 zplc/firmware/app -d "$ZPLC_FW_WS/out/bench/arduino_giga_r1")
```

If it built with no error, flash it. This writes to the GIGA:

```bash
(cd "$ZPLC_FW_WS" && west flash --runner dfu-util --build-dir "$ZPLC_FW_WS/out/bench/arduino_giga_r1")
```

Press **RST** once, and then, in the same window:

```bash
PORT=$(find /dev/serial/by-id -name '*Zephyr*'); echo "$PORT"   # must print one line
python3 tools/hil/store_times.py --board arduino_giga_r1 --port "$PORT" --deploys 200 --run-s 0.2 \
  --programs "$BENCH/big-giga-a.zplc" "$BENCH/big-giga-b.zplc" --out "$BENCH/store-times-giga-1.txt"
```

## What the owner must have ready

- [ ] **Boards.** An ESP32-S3-DevKitC-1 **N8R8** (module ESP32-S3-WROOM-1-N8R8: the image needs the 8 MB octal PSRAM
      and does not start on the N8 or N8R2) and a Raspberry Pi Pico (RP2040; not a Pico W or a Pico 2).
- [ ] **Cables.** USB data cables, not charge-only: two for the DevKitC-1 (USB-C or micro-USB by revision; one into
      **USB** for the shell, one into **UART** for power only), one micro-USB for the Pico.
- [ ] **LEDs, no loopback.** Per board three LEDs, each with a 330 Ω resistor in series, to a GND pin (about 4 mA each):
      ESP32-S3: DO0 = GPIO15 (header J1 pin 8), DO1 = GPIO16 (J1 pin 9) and DO2 = GPIO17 (J1 pin 10), GND on J1 pin 22 (**G**),
      with 5V on the pin beside it.
      Pico: DO0 = GP0 (header pin 1), DO1 = GP1 (header pin 2) and DO2 = GP2 (header pin 4), GND on pin 3. Not pin 38: it is beside
      VSYS, where the second supply goes.
      The echo runs use the first two; the session with a scene uses the three.
      Not the on-board LED: the echo program drives `%QX0.0` and `%QX0.1`. Nothing on the inputs: in plant mode the
      plant feeds `%IX0.0` to `%IX0.3`. No jumper or loopback wire is needed.
- [ ] **Power while the cable is out (required).** The DevKitC-1 stays powered from its UART port while the USB cable
      is pulled. The Pico needs VSYS (pin 39) powered from a 5 V supply through a Schottky diode, as the Pico datasheet
      shows, with its GND to the Pico's GND. Without it the pull cuts the power, the board restarts, and the validator
      refuses the run ("the board restarted while the cable was out"). If the ESP32-S3 restarts whenever its port
      opens (not seen yet), every run fails the same way although it kept its power: report that, do not edit the file.
- [ ] **USB permissions.** On this machine the user is in `uucp`, which owns `/dev/ttyACM*` on Arch: no udev rule is
      needed. ModemManager and brltty are inactive (checked 2026-11-24), so nothing probes a new port.
- [ ] **Free ports.** No ZPLC connected to the board, no serial monitor (screen, minicom, picocom, the monitor of
      west), no other HIL script on the port. One learner board on USB at a time is simplest.
- [ ] **Time.** About 20 minutes per board after the wiring: flash and deploy about 5, the three runs about 2, 2 and 5
      minutes of streaming plus the sequences, and three cable pulls per board. For the rest see "If there is little time": it is an
      estimate.
