# Plant I/O bench for ZPLC 2.1 (Task H8 of `specs/012-zplc-2-1-plant-simulation/plan-m6.md`)

The run sheet for the HIL evidence of plant I/O mode on the two learner boards (decision D-17): the
ESP32-S3-DevKitC-1 and the Raspberry Pi Pico. Until these runs exist, no board has hardware evidence for plant I/O
mode (P6), and `plant-io-qualification.json` offers no scene.

Who does what. The owner, a person, types every command at the bench, in the tmux session `bench`
(`tmux attach -t bench`): building firmware, flashing, deploying, running the bench scripts and making the hardware
record. The owner, 2026-11-25: "Banco HIL: escribo yo, con tmux attach -t bench. Vos preparás la sesión y no tipeás
respuestas ni iniciás un flasheo: el registro de hardware lo hace una persona (regla 8)." This is AGENTS.md rule 8
(physical operations, and the hardware record, are a person's). The earlier exception (2026-11-13 and 2026-11-24) was
withdrawn on 2026-11-25. Every step below is marked:

- **[agent]**: the agent's only step, preparing the session with `tools/hil/bench-session.sh`. Studio's AI and MCP still
  never start plant I/O mode (LNK-009).
- **[person]**: the owner types it or does it: a command, a button, a cable, a wire, or looking at an LED.

**[agent]** Prepare the session. It creates a detached tmux session `bench` with the windows `esp32s3`, `pico` and
`record`, each in `REPO` with `TMPDIR` set. It types nothing in them; if the session exists it only names it
(`--print` shows the tmux commands and runs nothing):

```bash
REPO=<the clean checkout under test> tools/hil/bench-session.sh
```

## Before the bench (person, once)

The native-simulator rehearsal must pass first (it did: L192, and again on 2026-11-24 at 20, 10 and 50 ms, all
`ok` under `validate_plant_io_evidence.py --level native-sim`). Then, from a clean checkout of the commit under test
(`REPO`), so that the evidence names a clean commit:

```bash
export TMPDIR=$HOME/.cache/zplc-tmp
REPO=<the clean checkout under test>; BENCH=$TMPDIR/bench; EV=specs/012-zplc-2-1-plant-simulation/evidence
mkdir -p "$BENCH" && cd "$REPO" && . tools/firmware-test/env.sh
ln -sfn "$REPO" "$ZPLC_FW_WS/zplc"   # what run.sh does; the workspace is shared state (rule G9): one build at a time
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
bun packages/zplc-ide/src/cli/index.ts compile "$BENCH/echo.st" --output "$BENCH/echo.zplc"
```

At `18868df8` it is 136 bytes with CRC-32 `e3ab27e9`, the same as the rehearsal record.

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

## ESP32-S3-DevKitC-1

1. **[person]** Wire the two LEDs, plug the power cable into the port marked **UART** and the data cable into the port
   marked **USB** (see the checklist at the end).
2. **[person]** Build:

   ```bash
   (cd "$ZPLC_FW_WS" && west build -p always -b esp32s3_devkitc/esp32s3/procpu zplc/firmware/app -d "$ZPLC_FW_WS/out/bench/esp32s3_devkitc")
   ```

   This is the `build_command` of `firmware/app/boards/boards.json` in the workspace form `run.sh` uses.

3. **[person]** Flash (the port is the `303A:1001` device; `eza -l /dev/serial/by-id/` names it):

   ```bash
   "$ZPLC_FW_WS/.venv/bin/esptool" --chip esp32s3 --port /dev/ttyACM<n> write-flash 0x0 "$ZPLC_FW_WS/out/bench/esp32s3_devkitc/zephyr/zephyr.bin"
   ```

   Only if esptool cannot connect: hold BOOT, press and release RST, release BOOT, and run it again. If the console stays silent afterwards, press RST.

4. **[person]** Deploy the echo program (it is stored in flash and survives a reset, which restores it stopped):

   ```bash
   python3 -B -c 'import sys; sys.path.insert(0, "tools/hil"); from zplc_tester import ZPLCTester; t = ZPLCTester(board=sys.argv[1]); t.upload_bytecode(open(sys.argv[2], "rb").read()); print(t.send("zplc version")); t.close()' esp32s3_devkitc "$BENCH/echo.zplc"
   ```

5. **[person]** The three runs (see "How a run goes" for the prompts):

   ```bash
   python3 tools/hil/plant_io_bench.py --board esp32s3_devkitc --transport usb-serial --program "$BENCH/echo.zplc" \
     --frames 5000 --frame-ms 20 --out $EV/plant-io-esp32s3-usb-serial.json
   python3 tools/hil/plant_io_bench.py --board esp32s3_devkitc --transport usb-serial --program "$BENCH/echo.zplc" \
     --frames 5000 --frame-ms 10 --out $EV/plant-io-esp32s3-usb-serial-10ms.json
   python3 tools/hil/plant_io_bench.py --board esp32s3_devkitc --transport usb-serial --program "$BENCH/echo.zplc" \
     --frames 5000 --frame-ms 50 --out $EV/plant-io-esp32s3-usb-serial-50ms.json
   ```

On this board the chip's USB port reports no line state, so link loss is detected only by the plant timeout (500 ms,
the bench default `--timeout-ms`): the mode ends with `TIMEOUT` (Findings 3 of the plan).

## Raspberry Pi Pico

1. **[person]** Wire the two LEDs (and, preferably, the second power path of the checklist).
2. **[person]** Build:

   ```bash
   (cd "$ZPLC_FW_WS" && west build -p always -b rpi_pico/rp2040 zplc/firmware/app -d "$ZPLC_FW_WS/out/bench/rpi_pico")
   ```

3. **[person]** Unplug the Pico, hold BOOTSEL, plug the USB cable in with it held, release it. A drive named `RPI-RP2`
   appears.
4. **[person]** Flash by copying the image (there is no picotool here; the boot ROM takes the file):

   ```bash
   udisksctl mount -b /dev/disk/by-label/RPI-RP2   # only if the desktop did not mount it
   cp "$ZPLC_FW_WS/out/bench/rpi_pico/zephyr/zephyr.uf2" "/run/media/$USER/RPI-RP2/" && sync
   ```

   The board writes it, restarts by itself and comes back as `/dev/ttyACM<n>`.

5. **[person]** Deploy, as for the ESP32-S3 with `rpi_pico` for the board.
6. **[person]** The three runs:

   ```bash
   python3 tools/hil/plant_io_bench.py --board rpi_pico --transport usb-serial --program "$BENCH/echo.zplc" \
     --frames 5000 --frame-ms 20 --out $EV/plant-io-pico-usb-serial.json
   python3 tools/hil/plant_io_bench.py --board rpi_pico --transport usb-serial --program "$BENCH/echo.zplc" \
     --frames 5000 --frame-ms 10 --out $EV/plant-io-pico-usb-serial-10ms.json
   python3 tools/hil/plant_io_bench.py --board rpi_pico --transport usb-serial --program "$BENCH/echo.zplc" \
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
the board id is typed. The owner types in the `bench` window (`tmux attach -t bench`), after checking that the board is
connected and its outputs are safe to drive. The agent types no board id and no answer.

| Prompt of the bench                                              | Who answers                                     | What the person sees or does                                                                                                                                                                                                                                                                                                                            |
| ---------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Type the board id (...) to start`                               | **[person]** says go; **[person]** types the id | Nothing yet. The bench sends RUN if the program is stopped, enters the mode and streams for about 5000 frame periods (100 s at 20 ms, 250 s at 50 ms; at 10 ms it goes as fast as the link answers). The LEDs stay off.                                                                                                                                 |
| `1. MIRROR OFF ... Did the LED stay off?`                        | **[person]**                                    | For 5 s the program's outputs toggle in the image, but both LEDs stay **off**: the pins are held at their safe level. Answer `yes` only if they stayed off.                                                                                                                                                                                             |
| `2. MIRROR ON ... Did the LED follow the outputs?`               | **[person]**                                    | For 5 s both LEDs **light and flicker**: DO0 toggles every frame and DO1 every second frame (at 10 and 20 ms DO0 looks dimmed rather than blinking; at 50 ms both visibly blink).                                                                                                                                                                       |
| `3. LINK LOSS ... Ready to pull the cable?`                      | **[person]**                                    | The LEDs still flicker (mirroring is on). Answer `yes`, then **pull the data cable** (ESP32-S3: the one in the port marked USB; Pico: its USB cable). Watch the LEDs: they must go **off** as the board leaves the mode (on the Pico when it sees the line drop, on the ESP32-S3 within the 500 ms timeout). The bench notices the pull and waits 10 s. |
| `Plug the cable back, then press Enter`                          | **[person]** plugs it; **[person]** sends Enter | The bench opens the port again and reads `zplc sched status --json` (must be `idle`, that is STOPPED), the output image (must be all zero) and the uptime (must have counted on).                                                                                                                                                                       |
| `Did the LED go off when the cable came out, and is it off now?` | **[person]**                                    | Answer `yes` only if both LEDs went off when the cable came out and are still off.                                                                                                                                                                                                                                                                      |

The run ends with `PASSED: <file>` or `FAILED: <file>` and the reasons. A failed file is evidence too: never edit it,
never run over it (the bench refuses an existing `--out`), and report it. A run that stops before it streams (for
example `the board did not answer HELLO`, if the board was still starting: the ESP32-S3 may restart when its port
opens, and the tester waits 1 s) leaves a file that says so. Keep it, give the next attempt its own `--out`
(`...-retry1.json`), and validate the files of the runs that count by name.

## The evidence each run writes

Only the `--out` file, `$EV/plant-io-<board>-usb-serial[-10ms|-50ms].json`, in the format of
`specs/012-zplc-2-1-plant-simulation/evidence/plant-io.schema.json`: `level: "hil"`, the board id, the transport, the
commit and dirty state of the checkout, the firmware identity and its `zplc version` output, the date, the tool
versions, the program size and CRC-32, `rtt_ms` and `gap_ms` (count, p50, p95, p99, max), `late`, `rejected`, the
bench's own counts, the exit (`closed`) or the board's own exit events, the gap limit, and the three physical
sequences with `confirmed_by: "person"`. The link-loss sequence also holds the mirror flag when the cable went out and
the uptime marker: `uptime_before_ms`, `uptime_after_ms`, `host_elapsed_ms` and `read_slack_ms`. Then, **[person]**:

```bash
python3 tools/hil/validate_plant_io_evidence.py --level hil $EV/plant-io-*-usb-serial*.json
(cd packages/zplc-ide && ZPLC_UPDATE_GOLDEN=1 bun test src/plant/board/qualify.test.ts)   # the qualification table from the 20 ms runs
```

and the measured worst gap per board goes into `docs/docs/plant/io-mode.md` (both languages) and `tools/hil/README.md`
(LNK-014: "the worst case per transport MUST be published as evidence").

## ZPLC's plant I/O mode (Task P8, the owner's session)

The same session also tries the Studio action that drives the link, on one board at a time. **[agent]**: nothing. The
agent never opens Studio against a board, never presses the action and never records the result (rule 8). Studio's tests
(`plantIoAdapter.test.ts`, `PlantIoMode.test.tsx`, `OperationalStatusBar.dom.test.tsx`) use the fake board; this is the
only run against a real one. Windows and macOS stay "not measured" unless the owner runs these steps there.

**[person]** What to connect: the board of the run flashed with the echo program as in the bench above, its USB data
cable to the computer, the LEDs on DO0 and DO1, nothing on the inputs, and no bench script holding the port (free
ports, above). These steps are the short pass with the echo program; the section after this one is the full session with
a shipped scene. Then:

1. Open Studio on the project of the echo program and a scene whose plant map binds `%IX0.0` to `%IX0.3`. Choose
   hardware mode and **Connect**. Open the plant document.
2. Look before you press anything: the button **Feed the board from the plant** of the plant document is enabled only
   now (connected, hardware mode, PLANT capability, a compiled program). In simulation mode or with a disconnected board
   it is absent; with a board that lacks the capability it is disabled and says why. The Online menu entry never looks
   disabled (the application menu does not grey items): in those cases pressing it must open nothing. The LEDs are off
   and the status bar says Board.
3. Press **Feed the board from the plant**. Read the dialog: it says that the inputs that the plant map binds take their values
   from the simulated plant, and names the ones that keep reading their terminals, if any; that the pins of the outputs stay at
   their safe level until mirroring is on; and that the board stops its program when the mode ends. The focus is on
   **Cancel**. Press **Cancel**: nothing changes on the board (LEDs off, status bar still Board).
4. Press the action again and **Feed the board** (confirm). Watch the status bar: **Plant I/O mode starting**, then **Plant I/O mode**
   (running), a different text, icon and colour from Board. Open its details and read the **last** and **worst**
   response time. The LEDs stay **off**: mirroring is off by default.
5. Tick **Mirror the outputs on the board**: the status bar shows the mirroring mark and the LEDs follow the outputs.
   Untick it: the mark goes and the LEDs go off.
6. Press **Stop feeding the board**: the status bar returns to Board, the action is offered again. Read the board:
   `zplc sched status --json` must be `idle` (the program is stopped) and the output image all zero. Run the program
   again by hand if you want it back.
7. Repeat 4, with mirroring on, and end the mode four other ways, one each time: **pull the data cable**, press
   **Disconnect**, **minimise** the window, and **close** ZPLC. After each, the LEDs must be **off** and the board stopped
   as in step 6, and ZPLC must say why the mode ended.
   - Cable pulled, and **Disconnect**: the exit cannot go out, so the board ends the mode by its own timeout (`TIMEOUT`,
     500 ms; LNK-011). The LEDs go off within about half a second, not at once. Record how long they took.
   - Minimise: ZPLC sends the exit, and the notification says that the window was minimised or hidden.
   - Close: ZPLC asks **Stop feeding the board?** first. **Keep the window open** is the default and changes nothing. With
     **Stop feeding the board** ZPLC sends the exit and the window closes when the board has left the mode.

**Record** (the owner, by hand): the board id, the transport, the date, the commit of the Studio and firmware builds, the
operating system, and for every step yes or no. For steps 4 and 7 also the last and worst response time of the status bar
and how each ending was shown. A "no" or a missing step means no hardware evidence; do not round it up. Until this record
exists, `docs/docs/plant/io-mode.md` says the proof on a board is pending, and the page cites no time.

## The full session with a shipped scene

One board at a time, after the echo runs. **[agent]**: nothing. **[person]**: every step. For each step write yes or no and
what was seen. If something moves that should not, pull the power first and write it down afterwards.

### Prepare it (person)

- **Wiring.** Three LEDs, each with a 330 Ω resistor in series, from the output to GND. Nothing else on the outputs: no
  relay, no motor, no lamp. Nothing on the inputs.

  | Output        | Signal of the program | ESP32-S3-DevKitC-1 | Raspberry Pi Pico  |
  | ------------- | --------------------- | ------------------ | ------------------ |
  | DO0, `%QX0.0` | `Run` (belt)          | GPIO15 (J1 pin 8)  | GP0 (header pin 1) |
  | DO1, `%QX0.1` | `Emit` (emitter)      | GPIO16 (J1 pin 9)  | GP1 (header pin 2) |
  | DO2, `%QX0.2` | `Done` (light)        | GPIO17 (J1 pin 10) | GP2 (header pin 4) |

- **Second power source.** Needed, so that the data cable does not switch the board off (see the checklist at the end).
  Check it first: with a program running and an LED on, pull the data cable. The LED must stay on.
- **The project.** A copy, never the shipped folder. Its scene asks for a pulse of 20 ms, because no shipped project shows
  the pulse warning on a board: the shortest pulse of the ones that build for a board is 200 ms, and this one declares 800.

  ```bash
  cp -r "$REPO/packages/zplc-ide/projects/plant_counted_queue_ladder" "$BENCH/queue"
  sd '"shortestPulseMs": 800' '"shortestPulseMs": 20' "$BENCH/queue/scene.json"
  rg shortestPulseMs "$BENCH/queue/scene.json"   # must print 20
  ```

- **ZPLC.** Open `$BENCH/queue`, choose the board in **Project settings**, **Target**, and save. Then, one at a time,
  **Build**, **Connect**, **Deploy** and **Run**. Open the plant. If ZPLC refuses the pulse of the scene, stop and report it.

### The mode (person)

| #   | Do                                                                                                                | Must be seen                                                                                                                                                                                                                                                                                    |
| --- | ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Press **Feed the board from the plant**, read the question, press **Cancel**                                      | It says that the inputs that the map binds come from the plant and names none that stays on its terminal (this map binds the three), that the pins stay at their safe level, and that the board stops its program at the end. It does not speak of Modbus or MQTT. After Cancel nothing changed |
| 2   | Feed again and confirm with **Feed the board**                                                                    | The status bar goes to **Plant I/O mode**. The three LEDs stay **off**                                                                                                                                                                                                                          |
| 3   | Press the start button of the plant                                                                               | The belt and the boxes move on the screen. The LEDs stay **off**: the pins are held                                                                                                                                                                                                             |
| 4   | Read the plant document and the details of the status bar                                                         | **The program can miss a short pulse**, with 20 ms for the scene and at least 30 ms needed. Write down the four times. The mode goes on                                                                                                                                                         |
| 5   | Tick **Mirror the outputs on the board** and start a batch again                                                  | **Mirroring on** in the status bar. DO0 is on while the belt runs, DO1 lights as each box is asked for, DO2 is on when the third box is out                                                                                                                                                     |
| 6   | With DO0 on, open the Learn home and a lesson with **Read** (do not start it), then come back                     | The mode goes on, the LEDs still follow, and the status bar keeps its mark, **Show the plant** and **Stop feeding the board** on the reading page                                                                                                                                               |
| 7   | Press **Stop feeding the board**                                                                                  | The LEDs go off at once. `zplc sched status --json` says `idle`. ZPLC says that you closed the mode                                                                                                                                                                                             |
| 8   | Run, feed, mirror, start a batch. With DO0 on, **pull the data cable**                                            | DO0 goes off within about half a second. ZPLC says that the board was disconnected or that the connection was lost. Write down the time and the text. Plug the cable, connect: the program is stopped                                                                                           |
| 9   | The same as 8, but **minimise** the window instead                                                                | The LEDs go off. When you restore the window, a notification says that it was minimised or hidden                                                                                                                                                                                               |
| 10  | The same as 8, but press **Stop feeding the board**, pull the cable at once and close the window                  | The LEDs go off within about half a second. The window closes and does not hang. If ZPLC says something before it closes, write it down                                                                                                                                                         |
| 11  | The same as 8, but **close the window**. Answer **Keep the window open**. Close again: **Stop feeding the board** | The first answer changes nothing: the LEDs still follow. With the second, the LEDs go off and the window closes                                                                                                                                                                                 |

Steps 8 to 10 need the program running again before each one: every end of the mode stops it. Mirroring is off at every
start, also when it was on the last time: check it each time.

If you make the window narrow (from 1440 to 1024 pixels wide, for example) while the question of step 1 is open, the
question closes and nothing starts. That is expected: ask again.

### Leaving a board, forces and faults (person)

Not plant I/O mode: four corrections of ZPLC that only a board can confirm. They need the ZPLC build that has them (unit B
of review 4, `fix/r4-b-running`). Keep the three LEDs. Save this program as `$BENCH/b.st` and put it in a project for the
board, with a task of 10 ms:

```text
PROGRAM BenchB

VAR
    Wait : INT := 1000;
    Scans : INT;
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
```

It turns DO0 on and divides by zero after 1000 scans, about 10 s. For checks 1, 2 and 4 give yourself time: `Wait : INT := 30000`
(about 5 minutes).

1. **Disconnect with an output on.** Run, wait for DO0, press **Disconnect**. ZPLC asks first and says that the program goes
   on running with its outputs on. Cancel: still connected. Again, and accept: DO0 **stays on**. Connect: the program is running.
2. **Disconnect with a force.** Run, force `Out1` to TRUE from the Watch table: DO1 goes on. Press **Disconnect**. The question
   says also that every forced value is released and that an output can change at once. Accept: DO1 goes **off** and DO0 stays on.
3. **Division by zero.** With `Wait` at 1000: build, deploy, run and wait. DO0 goes off, and ZPLC says that the program
   faulted, which fault and where. **Run** starts it again. Then the first scan: `Wait : INT := 0`, build, deploy, run. ZPLC must
   say the same fault, although it comes before the answer to Run, and DO0 must not stay on.
4. **Empty list of forces.** Force `Out1`, then press **Stop**: the list of forces is empty and DO1 is off. Repeat with
   **Reset**, and with a **Deploy** of the same program. In the three cases run again: `Out1` is FALSE and DO1 stays off.

**The RETAIN question.** Does **Reset** keep a `RETAIN` variable on a board? The pages say yes, from reading the firmware:
no test runs a reset on Zephyr. In the simulation it erases them. Program, with a task of 100 ms:

```text
PROGRAM BenchRetain

VAR RETAIN
    Kept : DINT;
END_VAR

VAR
    Lost : DINT;
END_VAR

Kept := Kept + 1;
Lost := Lost + 1;

END_PROGRAM
```

Run it for a minute, press **Stop** and write down both values. Press **Reset**, read what the question of ZPLC says, accept,
and run. Expected: `Kept` goes on from the value written down and `Lost` starts from 0. Write down what the question said
and both values: if they disagree with each other or with the pages, that is the finding.

## What the owner must have ready

- [ ] **Boards.** An ESP32-S3-DevKitC-1 **N8R8** (module ESP32-S3-WROOM-1-N8R8: the image needs the 8 MB octal PSRAM
      and does not start on the N8 or N8R2) and a Raspberry Pi Pico (RP2040; not a Pico W or a Pico 2).
- [ ] **Cables.** USB data cables, not charge-only: two for the DevKitC-1 (USB-C or micro-USB by revision; one into
      **USB** for the shell, one into **UART** for power only), one micro-USB for the Pico.
- [ ] **LEDs, no loopback.** Per board three LEDs, each with a 330 Ω resistor in series, to a GND pin (about 4 mA each):
      ESP32-S3: DO0 = GPIO15 (header J1 pin 8), DO1 = GPIO16 (J1 pin 9) and DO2 = GPIO17 (J1 pin 10), GND on J1 pin 22.
      Pico: DO0 = GP0 (header pin 1), DO1 = GP1 (header pin 2) and DO2 = GP2 (header pin 4), GND on pin 38.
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
- [ ] **Free ports.** No Studio connected to the board, no serial monitor (screen, minicom, picocom, the monitor of
      west), no other HIL script on the port. One learner board on USB at a time is simplest.
- [ ] **Time.** About 20 minutes per board after the wiring: flash and deploy about 5, the three runs about 2, 2 and 5
      minutes of streaming plus the sequences, and three cable pulls per board. About 45 minutes for both. The full session
      with a scene, the four checks and the RETAIN question: not measured, count on another hour per board.
