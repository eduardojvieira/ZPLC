#!/usr/bin/env python3
"""The bench by serial port: one real board, a program that runs it and nobody watching (level `serial-hil`).

    python3 tools/hil/serial_bench.py pack --out FOLDER
        In the repository, from a clean tree: builds the HIL images and makes the one folder that another computer needs.
    python3 tools/hil/serial_bench.py flash esp32s3_devkitc --by WHO --order WHICH --date DAY
        In that folder, with esptool too: writes the image of the folder on the one ESP32-S3 that is connected. No run does it.
    python3 tools/hil/serial_bench.py run rpi_pico --by WHO --order WHICH --date DAY
        In that folder, with Python 3 and pyserial and nothing else: runs one board from start to end and writes its record.

A board is run by a person (AGENTS.md rule 8). This command is for the run that the owner allowed by an exception: --by, --order
and --date are its text, they go in the record, and nothing starts without them. It never prompts and never looks for a
terminal, so it does not pass by the guard of hil_guard.py and changes nothing of it.

What it asks before it opens a port: a folder made by `pack` with every file as it was made (so the commit is one, and its
tree was clean), and exactly one port with the USB identifiers of the board. What it asks before it sends anything that
changes the board: that the board says it runs an image of this folder.

The level of a pin is the one that the chip reads at its own pin (`zplc pin levels` of the HIL image). "Off" is that level, not
the image of the program. Nobody measures the pin from outside, so a record made here is never `human-hil`.

What needs hands is a pause that --hands names: `power` (the cable out and in), `bootsel` (copy the image to a Pico) and
`button` (the button of the board). A pause that was not named, or that nobody did in time, is a step that was not run.

However it ends, also with Ctrl+C, a closed terminal or an error, it stops the program, releases the forces, gives the inputs
back the resistor of their profile, reads the pins, and says in one line how the board was left. Only a `kill -9`, or a computer
that loses its power, gets past that: then the program of the step goes on, with no force, until somebody stops it. Exit
status: 0 every step passed that the board can do and was asked for, 1 one failed or did not run, 2 nothing was started.

--rehearse runs the same steps on an emulator (`emulated`) or on a pseudo-terminal of the firmware application on native_sim.
A rehearsal says `emulated` in its record and never writes a record for the evidence of a board.
"""
from __future__ import annotations

import sys

sys.dont_write_bytecode = True  # the folder of a run holds the files that `pack` put there, and its records

import argparse  # noqa: E402
import hashlib  # noqa: E402
import importlib.util  # noqa: E402
import json  # noqa: E402
import os  # noqa: E402
import re  # noqa: E402
import shutil  # noqa: E402
import statistics  # noqa: E402
import subprocess  # noqa: E402
import tempfile  # noqa: E402
import time  # noqa: E402
from contextlib import contextmanager, suppress  # noqa: E402
from pathlib import Path  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bench as benches  # noqa: E402
import hil_guard  # noqa: E402
import hil_record  # noqa: E402
import hil_steps  # noqa: E402
import inspect_zplc  # noqa: E402
import plant_io_bench  # noqa: E402
import run_chain  # noqa: E402
import store_times  # noqa: E402
import validate_plant_io_evidence  # noqa: E402
import zplc_boards  # noqa: E402  (hil_steps puts its folder on the path)
from hil_devices import DeviceError  # noqa: E402
from hil_ports import DeviceRefused, PortError, require_board_serial_port  # noqa: E402
from language_tester import fixtures_of  # noqa: E402
from checked_line import LineError  # noqa: E402
from zplc_tester import (  # noqa: E402
    MAY_BE_RUNNING, STOPPED_STATES, CompileError, UploadError, end_like_ctrl_c, ended_once, leave_stopped, stopping,
)

ROOT = Path(__file__).resolve().parents[2]
MANIFEST_NAME = "bench-folder.json"
RECORDS = "records"
IMAGES = (  # name, board (ide_id), what its build has beside the options of the HIL image
    ("rpi_pico", "rpi_pico", ()),
    ("rpi_pico-usb-next", "rpi_pico", (f"-DEXTRA_CONF_FILE={ROOT / 'tools/hil/pico_usb_next.conf'}",)),
    ("esp32s3_devkitc", "esp32s3_devkitc", ()),
)
MODULES = (
    "bench", "checked_line", "hil_devices", "hil_endpoints", "hil_guard", "hil_ports", "hil_record", "hil_steps", "inspect_zplc", "language_tester",
    "plant_io_bench", "run_chain", "serial_bench", "store_times", "validate_plant_io_evidence", "zplc_tester",
)
FILES = (
    *(f"tools/hil/{name}.py" for name in MODULES), "tools/hil/README.md", "tools/hil/fixtures.json", "tools/hil/run-record.schema.json", "tools/hil/usb-ids.json",
    "tools/contract/ed25519_ref.py", "tools/contract/generate_protocol.py", "tools/contract/protocol.json", "tools/contract/zplc_contract.py",
    "firmware/app/boards/boards.json", "firmware/zephyr/scripts/zplc_boards.py", "specs/012-zplc-2-1-plant-simulation/evidence/plant-io.schema.json",
)

IPI, OPI = hil_steps.IPI, hil_steps.OPI
SETTLE_S = 0.15  # from a force or a resistor to the pin: some scans of 10 ms
CLOSED_S = 0.5  # how long the port stays closed when the link is lost on purpose
BIG_LINES = {"rpi_pico": 2400, "esp32s3_devkitc": 780}  # additions that bring the "big" program near the largest of the board
FORCES_MAX = 8  # ZPLC_FORCE_MAX_ENTRIES
SPARE = 0x2100  # work memory that no program of this bench uses
FLOOD = 20  # answers asked for and not read before the stop: about 20 KB
STOP_WITHIN_MS = 5000
WHO_S = 1.5  # for each of the two commands that ask a board who it is, when its program may be running: the stop waits for them
RELEASE_S = 30.0  # how long the end of a run asks a board to stop, with its port opened again as often as it takes
ESP_CHIP = {"esp32s3_devkitc": "esp32s3"}  # what `flash` writes, and the chip that esptool must find there
POWER_CUT = ("power_on", "brown_out")
RESTARTS = {
    "power-cycle-retain": POWER_CUT, "watchdog-reset-time": ("watchdog",),
    "overrun-fault-outputs-off": ("watchdog",), "fatal-fault-outputs-off": ("watchdog",),
}
"""The steps in which a board may restart, and by what cause. The watchdog of the HIL image restarts it a second after a fault that
nobody answers with a stop; "fault" is a firmware that crashed, and no step takes that."""
WITH_HANDS = {"flash", "power-cycle-retain", "input-on-board"}
"""The steps that nobody may be there for. Not run, they are said as not run; any other one that did not run leaves the run incomplete."""
MASKS = ("image", "level", "raw", "unread", "pull_up", "pull_down", "switched")
# What a chip on a desk, fed by USB, can say: the formula is the one of boards.json, from the datasheet of the RP2040.
# Its sensor is not calibrated, and 1 % of the reference is 4 degrees. USB gives 4.4 V to 5.25 V, less the diode of the board.
CREDIBLE = {"degC": (5.0, 65.0), "V": (4.0, 5.3)}
FULL = {"jitter_s": hil_steps.JITTER_S, "frames": 5000, "deploys": 40}
REAL_ERRORS = (benches.Unsupported, hil_guard.IdentityMismatch, hil_guard.NotInteractive, AssertionError, DeviceError, PortError, CompileError, UploadError, OSError, RuntimeError)


def big_values(board: str) -> list[dict]:
    """The bodies of two large programs that differ, so that each deploy writes."""
    return [{"body": f"x := x + {step};\n" * BIG_LINES[board]} for step in (200, 201)]


def programs_of(board: str, options: dict) -> list[tuple[str, dict | None]]:
    """Every step program that a run of this board deploys, with the values that go in its source."""
    plain = ("idle", "hold", "timer", "fault", "hang", "retain", "deploy-a", "echo", "atomic")
    return [*((name, None) for name in plain), ("overrun", hil_steps.overrun_values(options)), *(("big", values) for values in big_values(board))]


def internal_formula(channel: dict):
    """(what the channel measures, its unit, the function of its voltage) from the `scaling` text of boards.json; None when it has no such text."""
    text = channel.get("scaling") or ""
    if found := re.search(r"T \[degC\] = ([\d.]+) - \(V - ([\d.]+)\) / ([\d.]+)", text):
        at, volts, slope = map(float, found.groups())
        return "temperature of the chip", "degC", lambda v: at - (v - volts) / slope
    if found := re.search(r"VSYS = (\d+) x the input voltage", text):
        times = int(found.group(1))
        return "supply of the board", "V", lambda v: times * v
    return None


class PtyBench:
    """A rehearsal on a pseudo-terminal of the firmware application (native_sim): no pins of a board, no power to cut."""

    level = "emulated"
    emulator = {"name": "zephyr native_sim", "version": "the application of this commit", "patch_sha256": None}

    def __init__(self, path: str):
        if not os.path.realpath(path).startswith("/dev/pts/"):
            raise benches.BenchRefused(f"--rehearse takes `emulated` or a pseudo-terminal, and {path} is neither. A real board is never a rehearsal")
        self.path, self.identity = path, ""

    def port(self) -> str:
        return self.path

    def flash(self, image) -> None:
        raise benches.Unsupported("the application was started with its image")

    def set_analog(self, channel: str, fraction: float) -> None:
        return None  # whoever started the application gave its inputs a voltage, or the step says that they have none

    def power_cycle(self) -> None:
        raise benches.Unsupported("a pseudo-terminal has no power to cut")

    def now_ms(self) -> float:
        return time.monotonic() * 1000.0


class Folder:
    """The folder that `pack` makes: this script and what it imports, the programs compiled, the images, and a list of all of it."""

    def __init__(self, root: Path = ROOT):
        self.root = Path(root)
        path = self.root / MANIFEST_NAME
        self.manifest = json.loads(path.read_text()) if path.is_file() else None

    def problems(self) -> list[str]:
        if self.manifest is None:
            return ["this is not a folder made by `serial_bench.py pack`: a run on a board needs its commit, its images and a tree with no other change"]
        listed = self.manifest["files"]
        there = {
            path.relative_to(self.root).as_posix() for path in self.root.rglob("*")
            if path.is_file() and path.name != MANIFEST_NAME and "__pycache__" not in path.parts and path.relative_to(self.root).parts[0] != RECORDS
        }
        changed = [name for name in sorted(there & set(listed)) if hashlib.sha256((self.root / name).read_bytes()).hexdigest() != listed[name]]
        return [f"{what}: {', '.join(names)}. Make the folder again" for what, names in (
            ("files of the folder that changed", changed), ("files that are missing", sorted(set(listed) - there)), ("files that `pack` did not put there", sorted(there - set(listed))),
        ) if names]

    def images(self, board: str) -> list[dict]:
        return [image for image in (self.manifest or {}).get("images", []) if image["board"] == board]

    def use_programs(self) -> None:
        """From here on the steps take the compiled programs of the folder: there is no compiler here."""
        found = json.loads((self.root / "programs.json").read_text())
        hil_steps.PREBUILT = {board: {key: (list(bytes.fromhex(item["code"])), item["symbols"]) for key, item in programs.items()} for board, programs in found.items()}


class PlantRun(plant_io_bench.Bench):
    """The plant mode bench with nobody there: in place of a person who looks at LEDs, the chip reads its own pins."""

    def __init__(self, chain, args):
        self.chain, first = chain, [chain.tester]
        super().__init__(args, lambda: first.pop() if first else chain.tester.again(), ask=None, say=chain.say, check_device=chain.check_serial)

    def unattended(self, link, plant_id, evidence) -> bool:
        chain, pins = self.chain, {}
        for name, value in (("mirror_off", 0), ("mirror_on", 1)):
            link.call("PLANT_MIRROR", bytes([value]))
            reads = []
            for _ in range(8):  # two turns of the four combinations of the echo program
                self.exchange(link, plant_id, False)
                self.sleep(max(self.args.frame_ms / 1000, 0.03))
                found = chain.pins()
                reads.append({key: found[source] & chain.output_mask for key, source in (("image", "image"), ("pins", "level"))})
            pins[name] = {"mirror_flag": self.mirror_flag, "reads": reads}
        uptime, before = chain.status().get("uptime_ms", 0), 0
        for _ in range(8):
            self.exchange(link, plant_id, False)
            self.sleep(max(self.args.frame_ms / 1000, 0.03))
            before = chain.pins()["level"] & chain.output_mask
            if before:
                break
        closed = self.clock()
        chain.drop_link()
        after, status = chain.pins(), chain.status()
        evidence["pins"] = {**pins, "link_closed": {
            "pins_before": before, "state": status.get("state") or "unknown", "image": after["image"] & chain.output_mask, "pins": after["level"] & chain.output_mask,
            "after_ms": round((self.clock() - closed) * 1000), "uptime_before_ms": uptime, "uptime_after_ms": status.get("uptime_ms", 0),
        }}
        if status.get("state") in STOPPED_STATES:
            self.program = "stopped"
        return True


class SerialChain(run_chain.Chain):
    """The chain of run_chain.py with nobody there: the same steps, with every output read at its pin, and the ones of this bench."""

    STEPS = [
        # with hands first, so that whoever agreed to help can leave
        ("power-cycle-retain", "STOP, program and RETAIN restored after a power cut", "power_cycle_retain", "RT-022"),
        ("input-on-board", "The input that the board has on itself", "input_on_board", "IO-009"),
        ("output-pins", "Each output alone, on and off, at its pin", "output_pins", "IO-009"),
        ("input-pins", "Each input by its own resistor, with nothing wired", "input_pins", "IO-009"),
        ("internal-analogs", "The analog channels that the chip measures by itself", "internal_analogs", "IO-009"),
        ("timer-accuracy", "Timer accuracy", "timer_accuracy", "HIL-010"),
        ("overrun-fault-outputs-off", "Outputs off after an overrun fault", "overrun_fault", "RT-019"),
        ("fatal-fault-outputs-off", "Outputs off after a forced fatal fault", "fatal_fault", "RT-019"),
        ("watchdog-reset-time", "Watchdog reset time", "watchdog_reset_time", "RT-020"),
        ("stop-and-link-loss-safe", "Outputs safe after STOP and after loss of the link with forces active", "stop_and_link_loss", "COM-020"),
        ("ninth-force", "The ninth force is refused, and a force after a STOP has an owner", "ninth_force", "COM-020"),
        ("stop-with-much-output", "STOP with the shell full of answers that nobody reads", "stop_with_much_output", "RT-022"),
        ("atomic-write", "Atomic multi-byte write", "atomic_write", "COM-019"),
        ("plant-mode", "Plant mode: frames, mirror at the pins and the link closed", "plant_mode", "LNK-014"),
        ("store-times", "Times of the store, and its wear", "store_times", "RT-023"),
        ("scan-jitter-10min", "Scan jitter over ten minutes", "scan_jitter", "HIL-010"),
    ]
    SECONDS = {
        "power-cycle-retain": 60, "input-on-board": 20, "output-pins": 15, "input-pins": 30, "internal-analogs": 5, "timer-accuracy": 10,
        "overrun-fault-outputs-off": 10, "fatal-fault-outputs-off": 10, "watchdog-reset-time": 20, "stop-and-link-loss-safe": 50, "ninth-force": 50,
        "stop-with-much-output": 10, "atomic-write": 20, "plant-mode": 130, "store-times": 360, "scan-jitter-10min": 610,
    }
    NOT_HERE = (  # what HIL-010 asks and this bench does not have; the record says so
        ("digital-loopback", "Digital loopback", "nothing is wired to the pins: output-pins and input-pins read them from inside"),
        ("analog-read", "Analog read at 0, 50 and 100 %", "there is no known voltage at an analog input"),
        ("deploy-power-interruption-x20", "No partial program after 20 power interruptions during deploy", "it takes twenty power cuts by hand"),
        ("fieldbus-exchange", "One fieldbus exchange per board", "it takes an adapter or a network"),
    )

    def __init__(self, args, bench, board, folder: Folder, say=print, **kw):
        base = run_chain.parse([board["ide_id"]])
        base.steps, base.operator, base.keep_going = args.steps, "a program, with nobody watching", args.keep_going
        super().__init__(base, _Say(say), board, bench=bench, **kw)
        self.run_args, self.folder, self.say, self.keep_going = args, folder, say, args.keep_going
        self.rehearsal = bench.level == "emulated"
        self.jitter_seconds = args.jitter_s
        self.channel = {c["id"]: zplc_boards.hal_numbering(board)[c["id"]] for c in board["io"]["channels"] if c["kind"] == "digital"}
        self.output_mask = sum(1 << self.channel[c["id"]] for c in self.digital("output"))
        self.known = False  # the board said that it runs an image of this folder: before that nothing is sent that changes it
        self.me: dict = {}  # and what it said, to know it again when its port was opened once more
        self.named = True  # False from the moment its port is opened again until what answers there says which image it is
        self.uptime, self.restarts = 0, []  # the last one that it reported, and the causes of the restarts since the step began
        self.at = ""  # the step that runs
        self.left = ""
        self.image: dict | None = None
        self.last_pins: dict = {}
        self.plant_evidence: dict | None = None

    # the pins ------------------------------------------------------------------------------------------
    def digital(self, direction: str) -> list[dict]:
        return [c for c in self.board["io"]["channels"] if c["kind"] == "digital" and c["direction"] == direction]

    def names(self, mask: int) -> list[str]:
        return [name for name, channel in self.channel.items() if mask >> channel & 1]

    def pins(self) -> dict:
        """`zplc pin levels`: the bit of the image and the level of the pin of every digital channel, all of one instant."""
        for _ in range(3):
            match = re.search(r'\{"t":"pins".*?\}', self.tester.send("zplc pin levels --json"), re.DOTALL)
            try:
                found = json.loads(match.group(0)) if match else {}
                self.last_pins = {key: int(value, 16) if key in MASKS else value for key, value in found.items()}
            except ValueError:
                continue
            if all(key in self.last_pins for key in MASKS):
                return self.last_pins
        raise AssertionError("the board does not answer `zplc pin levels`: only the HIL image of this bench has it")

    def outputs(self) -> int:
        """The outputs of the first byte as the chip reads them at its pins. Every step that asks for the outputs gets these. The
        image must say the same: a difference that is still there on a second look is a pin that does not follow its program."""
        for last in (False, True):
            found = self.pins()
            apart = ((found["image"] ^ found["level"]) | found["unread"]) & self.output_mask
            if not apart:
                break
            if last:
                raise AssertionError(f"the image and the pin differ at {', '.join(self.names(apart))}: image 0x{found['image'] & self.output_mask:x}, pins 0x{found['level'] & self.output_mask:x}")
            self.wait(0.02)
        value = 0
        for channel in self.digital("output"):
            at = zplc_boards.parse_address(channel["address"])
            if at.byte == 0 and found["level"] >> self.channel[channel["id"]] & 1:
                value |= 1 << at.bit
        return value

    def measure(self, **values) -> None:
        super().measure(**values, **({"outputs_read_at": "pins"} if any("outputs" in key for key in values) else {}))

    # helpers -------------------------------------------------------------------------------------------
    @contextmanager
    def running(self, program: str, **values):
        """Deploy a program and run it for the body; however the body ends, it is stopped and the forces are cleared."""
        symbols = self.deploy_program(program, **values)
        try:
            self.tester.send("zplc start", wait_for="OK:")
            self.wait(SETTLE_S)
            yield symbols
        finally:
            self.stop_and_clear()

    def force(self, address: int, value: int) -> None:
        self.tester.send(f"zplc dbg force set 0x{address:04x} {value:02x}", wait_for="OK:")

    def forces(self) -> int:
        match = re.search(r'"count"\s*:\s*(\d+)', self.tester.send("zplc dbg force list --json"))
        if not match:
            raise AssertionError("the board does not list its forces")
        return int(match.group(1))

    def status(self) -> dict:
        found = super().status()
        uptime = found.get("uptime_ms")
        if isinstance(uptime, int):
            if uptime < self.uptime:
                self.restarts.append(found.get("reset_cause") or "it does not say what")
                told = self.record.setdefault("measurements", {}).setdefault("restarts", [])
                told.append({"step": self.at, "cause": self.restarts[-1]})
            self.uptime = uptime
        return found

    def who(self, tester) -> dict:
        """The image that answers at the port, or {} when none says what it is in time."""
        found = tester.build_identity(WHO_S * max(1.0, self.tester.pace))
        return {key: found.get(key) for key in ("commit", "dirty", "board", "options_hash")} if found else {}

    def same_board(self, tester) -> bool:
        """True when the image of this run answers, False when nothing says what it is. Another one gets nothing: its port is closed,
        because a closed port takes no command, not even a stop, and this raises. It is another one when it says so twice: one damaged
        line does not cost our board its stop."""
        found = self.who(tester)
        if found not in ({}, self.me):
            found = self.who(tester)
        if found in ({}, self.me):
            self.named = bool(found)
            return self.named
        tester.ser.close()
        raise DeviceError(f"another board answers at the port now (commit {found['commit']}, for {found['board']}): "
                          "nothing was sent that changes it")

    def open_device(self):
        super().open_device()
        opened = self.tester.again

        def again():
            """The port once more, for `leave_stopped`, which says there what each answer means."""
            tester = opened()
            with suppress(OSError, LineError):  # a port that takes no question may still take a stop
                self.same_board(tester)
            return tester

        if opened is not None:
            self.tester.again = again

    def reconnect(self, seconds: float = 30.0) -> None:
        """The port once more, for a step that goes on: only with the image of this run. A board that does not say what it is fails the
        step, and its port stays open for the stop that ends it."""
        self.named = False  # until what answers there says it, however late
        super().reconnect(seconds)
        if self.known and not any(self.same_board(self.tester) for _ in range(3)):
            raise AssertionError("the board does not say which image it runs, now that its port was opened again")

    def awake(self) -> None:
        """The board answers. One that restarted took its port with it: it is opened again."""
        try:
            if self.status():
                return
        except (DeviceError, OSError):
            pass
        self.reconnect()
        self.status()

    def drop_link(self) -> None:
        """Keep the port closed for a moment: a board that looks at the line sees that nobody is there."""
        if getattr(self.tester.ser, "kind", "") == "serial":
            self.tester.ser.close()
            self.wait(CLOSED_S)
            self.reconnect()
            return
        super().drop_link()

    def step(self, step_id, title, kind, function, requirement=None):
        def told():
            self.say(f"{step_id}: {title}")
            self.at, self.restarts = step_id, []
            try:
                detail = function()
                if self.known:
                    self.awake()
                    if wrong := [cause for cause in self.restarts if cause not in RESTARTS.get(step_id, ())]:
                        raise AssertionError(f"the board restarted by itself in this step ({', '.join(wrong)}), "
                                             f"so what was measured is not what it says. It said: {detail}")
                return detail
            except DeviceRefused as error:  # two boards at the port. Before the first one was known, that ends the run with nothing done
                if not self.known:
                    raise
                raise RuntimeError(str(error)) from error
            except REAL_ERRORS:
                raise
            except Exception as error:  # an answer that nobody expected ends the step, not the run without its record
                raise RuntimeError(f"{type(error).__name__}: {error}") from error

        super().step(step_id, title, kind, told, requirement)
        entry = self.record["steps"][-1]
        self.say(f"  {step_id} {entry['result']}{': ' + entry['detail'] if entry.get('detail') else ''}")

    def ends_run(self, step_id):
        """The first failure ends the run. With --keep-going the others still run, as long as the board is left as at the end of a run."""
        if super().ends_run(step_id):
            return True
        try:
            self.awake()
            return bool(self.not_as_left())
        except REAL_ERRORS:
            return True

    # who is there --------------------------------------------------------------------------------------
    def handshake(self):
        detail = super().handshake()
        firmware, asked = self.record["firmware"], getattr(self.run_args, "image", None)
        found = re.search(r"(?m)^USB:\s+(.+?)\s*$", self.tester.send("zplc version"))
        usb = found.group(1) if found else "not said"
        options = firmware.get("build_options") or {}
        problems = []
        if firmware.get("board_target") != self.board["zephyr_board"]:
            problems.append(f"it runs firmware for {firmware.get('board_target')}, and this run is for {self.board['zephyr_board']}")
        if options.get("HIL_IMAGE") != "y" or options.get("HIL_PINS") != "y":
            problems.append("it does not run the HIL image")
        images = [image for image in self.folder.images(self.board["ide_id"]) if asked in (None, image["name"])]
        self.image = next((image for image in images if image["usb"] == usb and all(image[key] == firmware.get(key) for key in ("commit", "dirty", "board_target", "options_hash"))), None)
        if self.image is None:
            problems.append(f"it runs commit {firmware.get('commit')}{' with changes' if firmware.get('dirty') else ''}, options {firmware.get('options_hash')}, USB: {usb}, "
                            f"and that is not {' or '.join(image['name'] for image in images) or 'any image'} of this folder")
        if problems and not self.rehearsal:
            raise AssertionError("the board is not the one of this run: " + "; ".join(problems) + ". Nothing was sent that changes it")
        self.me = {"commit": firmware.get("commit"), "dirty": firmware.get("dirty"), "board": firmware.get("board_target"), "options_hash": firmware.get("options_hash")}
        self.known = True
        if self.image:
            firmware["image_sha256"] = self.image["sha256"]
            detail += f"; it is {self.image['name']} of this folder (USB: {usb})"
        return detail + (f"; a rehearsal: {'; '.join(problems)}" if problems else "")

    def stop_step(self):
        super().stop_step()
        if on := self.outputs():
            raise AssertionError(f"the pins are 0x{on:02x} after STOP, not off")
        return "stopped, the image is zero and every output is off at its pin"

    # the pins, one by one ------------------------------------------------------------------------------
    def output_pins(self):
        results, problems = {}, []
        with self.running("idle"):
            rest = self.pins()
            if on := rest["level"] & self.output_mask:
                raise AssertionError(f"{', '.join(self.names(on))}: on before anything switched it on")
            for channel in self.digital("output"):
                name, at, bit = channel["id"], zplc_boards.parse_address(channel["address"]), 1 << self.channel[channel["id"]]
                seen = []
                for value in (1 << at.bit, 0):
                    self.force(OPI + at.byte, value)
                    self.wait(SETTLE_S)
                    seen.append(self.pins())
                on, off = seen
                others = self.names(((on["raw"] ^ rest["raw"]) | (off["raw"] ^ rest["raw"])) & ~bit)
                results[name] = {"pin": channel["pin"], "on": bool(on["level"] & bit), "off": not off["level"] & bit, "high_when_on": bool(on["raw"] & bit), "others_moved": others}
                if not on["level"] & bit or on["unread"] & bit:
                    problems.append(f"{name} was switched on and its pin did not go on")
                if off["level"] & bit:
                    problems.append(f"{name} was switched off and its pin stayed on")
                if others:
                    problems.append(f"switching {name} also moved {', '.join(others)}")
                self.tester.send("zplc dbg force clear_all", wait_for="OK:")
        self.measure(outputs=results)
        if problems:
            raise AssertionError("; ".join(problems))
        return f"{len(results)} outputs: each one went on and off at its pin, and no other channel moved"

    def pull(self, name: str, side: str) -> str:
        return self.tester.send(f"zplc pin pull {name} {side}", wait_for="OK:")

    def input_read(self, channel: dict) -> tuple[dict, int]:
        """The pins, and the bit of %IX that the program sees."""
        at, found = zplc_boards.parse_address(channel["address"]), self.pins()
        read = self.tester.peek(IPI + at.byte, 1)
        if not read:
            raise AssertionError("the input image cannot be read")
        return found, read[0] >> at.bit & 1

    def turn(self, channel: dict) -> dict:
        """Switch the resistor of an input to the other side and give it back: what moved, and whether all is as before."""
        name, bit = channel["id"], 1 << self.channel[channel["id"]]
        rest, rest_bit = self.input_read(channel)
        side = "down" if rest["pull_up"] & bit else "up" if rest["pull_down"] & bit else None
        if side is None:
            raise AssertionError(f"the profile gives {name} no resistor, so nothing here can move it")
        self.pull(name, side)
        self.wait(SETTLE_S)
        there, there_bit = self.input_read(channel)
        self.pull(name, "profile")
        self.wait(SETTLE_S)
        back, back_bit = self.input_read(channel)
        return {
            "pin": channel["pin"], "resistor": "pull-up" if side == "down" else "pull-down", "switched_to": f"pull-{side}",
            "pin_moved": bool((there["raw"] ^ rest["raw"]) & bit), "program_saw_it": there_bit != rest_bit,
            "agree": all(bool(found["level"] & bit) == bool(read) for found, read in ((rest, rest_bit), (there, there_bit), (back, back_bit))),
            "active": "low" if bool(there["raw"] & bit) != bool(there_bit) else "high",
            "others_moved": self.names((there["raw"] ^ rest["raw"]) & ~bit), "back": not back["switched"] and back["raw"] == rest["raw"] and back_bit == rest_bit,
        }

    def on_header(self, channel: dict) -> bool:
        return not channel.get("location", "").startswith("on-board")

    def input_pins(self):
        channels = [c for c in self.digital("input") if self.on_header(c)]
        with self.running("idle"):
            results = {channel["id"]: self.turn(channel) for channel in channels}
            ends = self.resistor_ends(channels[0], results[channels[0]["id"]]["switched_to"].removeprefix("pull-"))
        self.measure(inputs=results, resistor_ends=ends)
        problems = []
        for name, found in results.items():
            for wrong, words in (
                (not found["pin_moved"], "its pin did not follow the resistor"), (not found["program_saw_it"], "%IX did not change"),
                (not found["agree"], "%IX is not the level of the pin"), (found["others_moved"], f"{', '.join(found['others_moved'])} moved with it"),
                (not found["back"], "it did not come back to its profile"),
            ):
                problems += [f"{name}: {words}"] if wrong else []
        problems += [f"the resistor was still switched {when}" for when, over in (("after its time", ends["time"]), ("after STOP", ends["stop"]), ("after the link was lost", ends["link"])) if not over]
        if problems:
            raise AssertionError("; ".join(problems))
        return (f"{len(results)} inputs: the program saw each one change with its resistor, alone, and it came back; a switched resistor also ends "
                f"by its time ({ends['bound_ms']} ms), on STOP, and with the link (by the {ends['link_ended_by']})")

    def resistor_ends(self, channel: dict, side: str) -> dict:
        """The three ends of a switched resistor: its time, a STOP and the loss of the link."""
        name = channel["id"]
        bound = int(re.search(r"(\d+) ms", self.pull(name, side)).group(1))
        self.wait_board(bound / 1000 + 0.5)
        by_time = not self.pins()["switched"]
        self.pull(name, side)
        self.tester.send("zplc stop", wait_for="OK:")
        by_stop = not self.pins()["switched"]
        self.tester.send("zplc start", wait_for="OK:")
        self.pull(name, side)
        self.drop_link()
        by_link, ended_by = not self.pins()["switched"], "line"
        if not by_link:  # a console that reports no line: the time is what ends it
            self.wait_board(bound / 1000 + 0.5)
            by_link, ended_by = not self.pins()["switched"], "time"
        return {"bound_ms": bound, "time": by_time, "stop": by_stop, "link": by_link, "link_ended_by": ended_by}

    def input_on_board(self):
        channels = [c for c in self.digital("input") if not self.on_header(c)]
        if not channels:
            raise benches.Unsupported("this board has no digital input on itself")
        with self.running("idle"):
            results = {}
            for channel in channels:
                name, bit = channel["id"], 1 << self.channel[channel["id"]]
                results[name] = found = self.turn(channel)
                self.measure(inputs=results)
                if found["pin_moved"]:
                    found["moved_by"] = "resistor"
                    if not (found["program_saw_it"] and found["agree"] and found["back"]) or found["others_moved"]:
                        raise AssertionError(f"{name} does not follow its resistor: {found}")
                    continue
                if not hasattr(self.bench, "pause"):
                    raise benches.Unsupported(f"a part of the board holds {name}, so its resistor does not move it")
                self.bench.pause("button", f"press the button of {name} ({channel['pin']}) for two seconds and let it go. Do not hold it while the board restarts.")
                if not self.bench.within(lambda: self.pins()["level"] & bit):
                    raise benches.Unsupported(f"nobody pressed the button of {name} in time")
                seen = self.input_read(channel)
                if not self.bench.within(lambda: not self.pins()["level"] & bit):
                    raise AssertionError(f"{name} went on and did not go off again")
                found["moved_by"] = "a person's finger, seen by the chip"
                if not seen[0]["image"] & bit:
                    raise AssertionError(f"the pin of {name} went on and %IX did not")
        return "; ".join(f"{name} moved by {found['moved_by']}" for name, found in results.items())

    def internal_analogs(self):
        channels = [c for c in self.board["io"]["channels"] if c["kind"] == "analog" and c["direction"] == "input"]
        inside = {c["id"]: internal_formula(c) for c in channels if c.get("location") == "internal"}
        if not inside:
            raise benches.Unsupported("this board has no analog channel inside the chip")
        if unread := [name for name, formula in inside.items() if formula is None]:
            raise AssertionError(f"boards.json has no formula that this bench can read for {', '.join(unread)}")
        reads = {c["id"]: [] for c in channels}
        with self.running("idle"):
            if self.rehearsal:
                for name, fraction in (("AI3", 5.0 / 3 / 3.3), ("AI4", 0.706 / 3.3)):
                    self.bench.set_analog(name, fraction)
                self.wait(SETTLE_S)
            for _ in range(10):
                for channel in channels:
                    raw = self.tester.peek(IPI + zplc_boards.parse_address(channel["address"]).byte, 2)
                    if len(raw) == 2:
                        reads[channel["id"]].append(raw[0] | raw[1] << 8)
                self.wait(0.05)
        results, problems = {}, []
        for channel in channels:
            name, raw = channel["id"], reads[channel["id"]]
            results[name] = {"raw": raw, "judged": name in inside}
            if name not in inside:
                continue
            what, unit, formula = inside[name]
            scale = channel["range"]
            value = formula(statistics.median(raw) * scale["eng_max"] / scale["raw_max"]) if raw else None
            low, high = CREDIBLE[unit]
            results[name].update(what=what, unit=unit, value=None if value is None else round(value, 2), credible=[low, high], formula=channel["scaling"])
            if value is None or not low <= value <= high:
                problems.append(f"{name}, the {what}, is {'not read' if value is None else f'{value:.1f} {unit}'}: not between {low:g} and {high:g}")
        self.measure(analogs=results)
        if problems:
            raise AssertionError("; ".join(problems))
        told = ", ".join(f"{name} {found['value']} {found['unit']} ({found['what']})" for name, found in results.items() if found["judged"])
        return f"{told}; the others are only read, with nothing wired and no known voltage"

    def scan_jitter(self):
        """Ten minutes in which the scan is the only work, with the Wi-Fi as whoever set up the board left it: the record says which."""
        before = (self.status().get("wifi") or {}).get("state")
        detail = super().scan_jitter()
        after = (self.status().get("wifi") or {}).get("state")
        self.measure(wifi_before=before, wifi_after=after)
        return f"{detail}; Wi-Fi {before} before and {after} after"

    # the safe state, and the forces --------------------------------------------------------------------
    def overrun_fault(self):
        if isinstance(self.bench, PtyBench):
            raise benches.Unsupported("the clock of native_sim stands still while a program computes, so no scan overruns there")
        return super().overrun_fault()

    def watchdog_reset_time(self):
        if self.rehearsal and (self.record["firmware"].get("build_options") or {}).get("HIL_IMAGE") != "y":
            raise benches.Unsupported("the application on native_sim has no hardware watchdog")
        detail = super().watchdog_reset_time()
        at = self.last_pins.get("uptime_ms")
        self.measure(pins_first_read_at_uptime_ms=at)
        return f"{detail}. The pins were first read {at} ms after the board started: what they did before that, nothing here can see"

    def power_cycle_retain(self):
        detail = super().power_cycle_retain()
        cause = self.record["steps"][-1]["measurements"].get("reset_cause")
        if cause not in POWER_CUT:
            raise AssertionError(f"the board says that it restarted by {cause or 'nothing that it names'}: that is not a power cut")
        return f"{detail}; the board says that it restarted by {cause}"

    def ninth_force(self):
        """Eight forces fill the table and the ninth is refused. A STOP clears them; the next force has an owner again, so it goes with the link."""
        with self.running("hold"):
            for index in range(FORCES_MAX):
                self.force(SPARE + index, 1)
            refused = "Force table full" in self.tester.send(f"zplc dbg force set 0x{OPI:04x} 01")
            held, on_refused = self.forces(), self.outputs()
            self.tester.send("zplc stop", wait_for="OK:")
            after_stop = self.forces()
            self.tester.send("zplc start", wait_for="OK:")
            self.force(OPI, 1)
            self.wait(SETTLE_S)
            forced = self.outputs()
            released_by, released_ms, left = self.lose_link(hil_steps.ShellLink(self.tester).idle_seconds())
            after = self.outputs()
        self.measure(forces_held=held, ninth_refused=refused, outputs_with_the_ninth_refused=on_refused, forces_after_stop=after_stop, forced_outputs=forced,
                     released_by=released_by, released_within_ms=released_ms, forces_left=left, outputs_after_link_loss=after)
        problems = [words for wrong, words in (
            (held != FORCES_MAX or not refused, f"the ninth force was not refused ({held} forces are held)"), (on_refused, "the force that was refused reached the pin"),
            (after_stop, f"{after_stop} forces are left after STOP"), (forced != 1, "the force after the STOP did not reach the pin"),
            (left or after, "the force after the STOP stayed when the link was lost"),
        ) if wrong]
        if problems:
            raise AssertionError("; ".join(problems))
        return f"the ninth force was refused, STOP cleared the eight, and the next one went with the link (by the {released_by}, within {released_ms} ms)"

    def stop_with_much_output(self):
        """The shell is busy with answers that nobody reads, and STOP still gets through. It is sent again until it is confirmed, as ZPLC does."""
        with self.running("deploy-a"):
            before, uptime = self.outputs(), self.status().get("uptime_ms", 0)
            self.tester.ser.write(b"zplc status --json\r\n" * FLOOD)
            self.wait(0.3)
            sent, started = sum(line == ("tx", "zplc stop") for line in self.tester.log), self.now()
            confirmed = leave_stopped(self.tester, None, 30)
            took = round(self.now() - started)
            tries = sum(line == ("tx", "zplc stop") for line in self.tester.log) - sent
            after, last = self.outputs(), self.status()
        self.measure(outputs_before=before, answers_not_read=FLOOD, stop_answered=confirmed, stopped_within_ms=took, stops_sent=tries, outputs_after=after, state=last.get("state"))
        problems = [words for wrong, words in (
            (not before, "the program had no output on, so its going off shows nothing"), (not confirmed, "the board did not confirm the STOP"),
            (took > STOP_WITHIN_MS, f"the STOP took {took} ms"), (after, f"the pins are 0x{after:02x} after the STOP"),
            (last.get("uptime_ms", 0) < uptime, "the board restarted"),
        ) if wrong]
        if problems:
            raise AssertionError("; ".join(problems))
        return f"STOP confirmed after {took} ms ({tries} sent) with {FLOOD} answers not read, and the pins off"

    # plant mode and the store --------------------------------------------------------------------------
    def repository(self) -> dict:
        return {"commit": self.folder.manifest["commit"], "dirty": False} if self.folder.manifest else hil_record.repository_state()

    def plant_mode(self):
        self.deploy_program("echo")
        args, out = self.run_args, records_of(self.run_args, self.folder)
        out.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix="echo-", dir=out) as directory:  # a run writes in that folder and nowhere else
            program = Path(directory) / "echo.zplc"
            program.write_bytes(bytes(hil_steps.compile_program("echo", self.board["ide_id"])[0]))
            if problem := inspect_zplc.proof_problem(program):
                raise AssertionError(problem)
            level = hil_record.SERIAL_LEVEL if not self.rehearsal else "native-sim" if isinstance(self.bench, PtyBench) else "qemu"
            run = argparse.Namespace(board=self.board["ide_id"], transport="usb-serial", program=str(program), frames=args.frames, frame_ms=20, timeout_ms=500,
                                     response_timeout_ms=1000, phase_s=0.24, level=level, max_gap_ms=250)
            plant = PlantRun(self, run)
            evidence = plant_io_bench.new_evidence(run, self.repository())
            if self.rehearsal:
                evidence["comment"] = f"a rehearsal on {self.bench.emulator['name']}: it says nothing about a board"
            plant_io_bench.complete(plant, evidence)
        self.plant_evidence = evidence
        left = evidence["run"]["left"]
        if getattr(self.tester.ser, "kind", "") == "serial" and not getattr(self.tester.ser, "is_open", True):
            self.reconnect()  # the port was closed to look for the board once more
        self.measure(**{key: evidence["measurements"][key] for key in ("rtt_ms", "gap_ms", "frames_sent", "frames_ok", "late", "rejected", "timeouts", "refused")}, pins=evidence.get("pins"), left=left)
        if evidence["run"].get("stopped_by") == plant_io_bench.INTERRUPTED:
            raise KeyboardInterrupt
        if problems := validate_plant_io_evidence.problems_of(evidence, level):
            raise AssertionError("; ".join(problems))
        m, closed = evidence["measurements"], evidence["pins"]["link_closed"]
        return (f"{m['frames_ok']} frames: round trip {m['rtt_ms']['p50']:.1f} ms at the middle and {m['rtt_ms']['max']:.1f} ms at worst, worst gap {m['gap_ms']['max']:.1f} ms, {m['late']} late, "
                f"{m['rejected']} rejected; the pins stayed off without the mirror, followed with it, and were off when they were read again, {closed['after_ms']} ms after the port was closed")

    def store_times(self):
        board, lines = self.board["ide_id"], []

        def tell(text: str, end: str = "\n") -> None:
            lines.append(text + end)

        programs = [bytes(hil_steps.compile_program("big", board, values)[0]) for values in big_values(board)]
        times = store_times.Times(plant_io_bench.Link(self.tester, store_times.WAIT_S, time.monotonic, time.sleep), tell)
        ended = True
        try:
            times.run(programs, self.run_args.deploys, 1.0)
            ended = False
        finally:
            stopped = leave_stopped(self.tester, None, 30)
            good = times.verdict(ended=ended)
            self.record["logs"].append({"name": "store-times", "text": "".join(lines)})
            self.measure(deploys=self.run_args.deploys, program_bytes=[len(p) for p in programs], longest_ms={k: round(v, 1) for k, v in times.longest.items()}, wear=self.wear(len(programs[0])))
        if not stopped:
            raise AssertionError(MAY_BE_RUNNING)
        if not good:
            raise AssertionError(lines[-1].strip() if lines else "no time was measured")
        wear = self.record["steps"][-1]["measurements"]["wear"]
        return (", ".join(f"{name} {ms:.0f} ms" for name, ms in times.longest.items()) + f" at worst over {self.run_args.deploys} deploys"
                + (f"; they took about {wear['part_of_life']:.3%} of the life of the store, by calculation" if wear else ""))

    def wear(self, size: int) -> dict | None:
        """The part of the life of the storage flash that this step took: a calculation with the numbers that the image was built with, not a measurement."""
        options = self.record["firmware"].get("build_options") or {}
        try:
            chunk, over, retain, bytes_a_cycle, cycles = (int(options[key]) for key in ("RETAIN_CHUNK_SIZE", "RETAIN_ENTRY_OVERHEAD", "RETAIN_MEMORY_SIZE", "RETAIN_FLASH_WEAR_BYTES", "RETAIN_FLASH_ENDURANCE_CYCLES"))
        except (KeyError, ValueError):
            return None
        entry = lambda length: length + -(-length // chunk) * over  # noqa: E731
        written = entry(size) + entry(retain) + 2 * over  # the program and the retained values, each with the entry that names them
        used = written * self.run_args.deploys / bytes_a_cycle / cycles
        return {"bytes_a_deploy_and_stop": written, "erase_cycles": round(written * self.run_args.deploys / bytes_a_cycle, 2), "rated_cycles": cycles, "part_of_life": used, "deploys_in_a_life": round(self.run_args.deploys / used)}

    # the whole run -------------------------------------------------------------------------------------
    def estimate_seconds(self) -> int:
        steps = self.args.steps.split(",") if self.args.steps else list(self.SECONDS)
        jitter = self.jitter_seconds - hil_steps.JITTER_S if "scan-jitter-10min" in steps else 0
        return round(60 + 8 * len(self.fixtures()) + sum(self.SECONDS[name] for name in steps) + jitter)

    def all_steps(self) -> None:
        try:
            self.every_step()
        except KeyboardInterrupt:  # in a step it is caught there; between two of them, here: the record is written in every end
            self.record["steps"].append({"id": "interrupted", "title": "The run was cut", "kind": "automatic", "result": "error", "detail": "interrupted between two steps"})

    def every_step(self) -> None:
        self.step("preflight", "The programs of the run are there", "automatic", self.preflight, "HIL-005")
        self.step("flash", "The port goes away and comes back: a pause to copy an image", "physical", self.image_pause, "HIL-010")
        self.step("open", "Open the one port of the board", "automatic", self.open_device, "HIL-007")
        self.step("handshake", "The board runs an image of this folder", "automatic", self.handshake, "HIL-010")
        self.step("io-description", "The image's I/O description is the one of boards.json", "automatic", self.io_step, "IO-004")
        self.step("deploy", "Deploy a program", "automatic", self.deploy, "HIL-010")
        self.step("run", "Run it and watch the scan counter", "automatic", self.run_step, "HIL-010")
        self.step("fixtures", "Run the five languages", "automatic", self.fixture_step, "HIL-005")
        self.step("force", "Force set and release", "automatic", self.force_step, "HIL-010")
        self.step("stop", "Stop: not running, outputs off at the pins", "automatic", self.stop_step, "HIL-010")
        selected = set(self.args.steps.split(",")) if self.args.steps else {name for name, *_ in self.STEPS}
        for step_id, title, method, requirement in self.STEPS:
            if step_id in selected:
                self.step(step_id, title, "automatic", getattr(self, method), requirement)
            else:
                self.not_run(step_id, title, "--steps named others", requirement)
        for step_id, title, why in self.NOT_HERE:
            self.not_run(step_id, title, why)

    def not_run(self, step_id: str, title: str, why: str, requirement: str | None = None) -> None:
        self.record["steps"].append({"id": step_id, "title": title, "kind": "automatic", "result": "skipped", "detail": f"not run: {why}", **({"requirement": requirement} if requirement else {})})

    def image_pause(self):
        """With `--hands bootsel` somebody copies the image to the drive of the Pico. A cable out and in looks the same."""
        images = [image for image in self.folder.images(self.board["ide_id"]) if getattr(self.run_args, "image", None) in (None, image["name"])]
        seen = self.bench.flash(self.folder.root / images[0]["file"] if images else None) or "the emulator started again"
        return f"{seen}. Nothing here sees what is copied: the handshake says which image runs"

    def undone(self) -> list[str]:
        """The steps that were asked for and did not run, but for the ones that need hands and the ones that this board has nothing for."""
        asked = set(self.args.steps.split(",")) if self.args.steps else {step["id"] for step in self.record["steps"]} - {name for name, *_ in self.NOT_HERE}
        if not any(c.get("location") == "internal" for c in self.board["io"]["channels"]):
            asked.discard("internal-analogs")
        not_run = [step["id"] for step in self.record["steps"] if step["id"] in asked and step["result"] not in ("pass", "fail", "error")]
        ran = any(step["id"] in asked and step["result"] == "pass" for step in self.record["steps"])
        return [name for name in not_run if name not in WITH_HANDS or not ran]

    def not_as_left(self) -> list[str]:
        """Stop the program and clear the forces, and then ask the board for each thing that is not as a run must leave it."""
        for command in ("zplc stop", "zplc dbg force clear_all"):
            self.tester.send(command)
        found, state, forces = self.pins(), self.status().get("state"), self.forces()
        on = found["level"] & self.output_mask
        return [words for wrong, words in (
            (state not in STOPPED_STATES, f"the board says that it is {state}"), (forces, f"{forces} forces are left"),
            (found["switched"], f"{', '.join(self.names(found['switched']))}: the resistor is not the one of the profile"),
            (on, f"{', '.join(self.names(on))}: on at the pin"), (found["unread"] & self.output_mask, "the pin of an output cannot be read"),
        ) if wrong]

    def release(self) -> None:
        """The last thing of every end, and nothing cuts it. It is over when the board says that all is as it must be left, or when
        its time is: then it says what is not. A board that did not say who it is was not started, so it is not stopped either.

        The clock is looked at before the port is opened again, never after: a port that came back always gets one more stop. And
        a board that did not answer gets its port opened again once at least, however long the first try took."""
        try:
            self.let_go()
        except KeyboardInterrupt:  # it came before `stopping`
            if not self.left:
                self.let_go()

    def let_go(self) -> None:
        with stopping():
            problems, end, opened = [], self.clock() + RELEASE_S, False
            self.at = "release"
            while self.known:
                lost = False
                try:
                    problems = self.not_as_left()
                    if not problems and not self.named and not self.same_board(self.tester):
                        problems = ["what answers at the port now does not say which image it is, so it may be another board"]
                except (Exception, KeyboardInterrupt) as error:  # noqa: BLE001  (whatever it is, the program is still to be stopped)
                    problems, lost = [f"the board could not be asked how it was left ({type(error).__name__}: {error})"], True
                if not problems or self.clock() >= end and (opened or not lost):
                    break
                if lost:
                    opened = True
                    with suppress(Exception, KeyboardInterrupt):
                        self.reconnect(5)
                self.sleep(1)
            if not self.known:
                self.left = "Nothing was started, and nothing was sent that changes the board."
            else:
                self.left = f"{MAY_BE_RUNNING} {'; '.join(problems)}" if problems else (
                    "The board is stopped, with no force left, every input on the resistor of its profile and every output off at its pin.")
                self.record["steps"].append({"id": "release", "title": "How the board was left", "kind": "automatic",
                                             "result": "fail" if problems else "pass", "detail": self.left})
            with suppress(KeyboardInterrupt):  # the record is still to be written
                self.say(self.left)


class _Say:
    """The chain says things and asks nothing."""

    interactive = False

    def __init__(self, say):
        self.say = say

    def ask(self, prompt: str) -> str:
        raise hil_guard.NotInteractive("the bench by serial port asks nobody anything")


def shortened(args) -> list[str]:
    """Why this run is not the whole bench, and so no evidence of a board however it ends."""
    found = [f"--{name.replace('_', '-')} is {getattr(args, name)} and the bench takes {full}" for name, full in FULL.items() if getattr(args, name) < full]
    return found + (["--steps left some of them out"] if args.steps else [])


def teller(say):
    """`say` without names, for a terminal that can go away: over SSH its pipe closes and no signal comes. The first line that cannot
    be printed ends the run as Ctrl+C does, and nothing after it is printed."""
    def tell(text) -> None:
        nonlocal say
        try:
            say(hil_record.without_names(str(text)))
        except (OSError, ValueError):
            say = lambda _: None  # noqa: E731
            sys.stdout = sys.stderr = open(os.devnull, "w")  # noqa: SIM115
            raise ended_once() from None

    return tell


def on_the_board(args, board: dict, folder: Folder, tell, hands=()) -> tuple:
    """(the bench, the images of the folder for the board), for a run or a write on a real board. BenchRefused, or a bench that finds no
    single port, when it may not start."""
    if problems := folder.problems():
        raise benches.BenchRefused("; ".join(problems))
    images = [image for image in folder.images(board["ide_id"]) if args.image in (None, image["name"])]
    if not images:
        raise benches.BenchRefused(f"this folder has no image {args.image or 'for ' + board['ide_id']}: it has {', '.join(i['name'] for i in folder.images(board['ide_id'])) or 'none'}")
    return benches.SerialBench(board, {"by": args.by, "order": args.order, "date": args.date}, tell, hands, getattr(args, "pause_s", 0)), images


def flash(args, say=print, folder: Folder | None = None, launch=subprocess.run, check_serial=require_board_serial_port) -> int:
    """Write the image of the folder on the one board that matches. Exit status 0 when esptool wrote it and read it back, 1 when not, 2 when nothing was written."""
    tell, folder = teller(say), folder or Folder()
    try:
        board = run_chain.find_board(args.board)
        if board["ide_id"] not in ESP_CHIP:
            raise benches.BenchRefused(f"the image of {board['ide_id']} goes on its BOOTSEL drive: `run {board['ide_id']} --hands bootsel` waits for it")
        bench, images = on_the_board(args, board, folder, tell)
        if importlib.util.find_spec("esptool") is None:
            raise benches.BenchRefused("esptool 5 is not installed for this Python")
        port = bench.port()  # exactly one, and the last thing before the write
        check_serial("serial", port)
    except (KeyError, PortError, benches.BenchRefused) as error:
        print(f"error: {hil_record.without_names(str(error))}. Nothing was started", file=sys.stderr)
        return 2
    image = images[0]
    tell(f"writing {image['name']} of commit {image['commit']} through {port}")
    try:
        ended = launch([sys.executable, "-m", "esptool", "--chip", ESP_CHIP[board["ide_id"]], "--port", port, "write-flash", "0x0", str(folder.root / image["file"])]).returncode
    except KeyboardInterrupt:
        ended = "an interruption"
    tell("written: `run` asks the board which image it runs" if ended == 0 else f"NOT WRITTEN: esptool ended with {ended}. The board may have half an image: write it again")
    return 0 if ended == 0 else 1


def run(args, say=print, bench=None, folder: Folder | None = None, chain_class=SerialChain, **kw) -> int:
    """One board from start to end. Exit status 2 when nothing was started."""
    tell = teller(say)
    folder = folder or Folder()
    try:
        board = run_chain.find_board(args.board)
        if board["ide_id"] not in BIG_LINES:
            raise benches.BenchRefused(f"this bench has the programs of {' and '.join(BIG_LINES)}, not of {board['ide_id']}")
        steps = {name for name, *_ in chain_class.STEPS}
        if unknown := sorted(set((args.steps or "").split(",")) - steps - {""}):
            raise benches.BenchRefused(f"no step is called {', '.join(unknown)}: they are {', '.join(name for name, *_ in chain_class.STEPS)}")
        hands = [name for name in (args.hands or "").split(",") if name]
        if unknown := sorted(set(hands) - set(benches.SerialBench.HANDS)):
            raise benches.BenchRefused(f"no pause is called {', '.join(unknown)}: they are {', '.join(benches.SerialBench.HANDS)}")
        if min(args.frames, args.deploys, args.jitter_s, args.pause_s) < 1:
            raise benches.BenchRefused("--frames, --deploys, --jitter-s and --pause-s are at least 1: a step with nothing in it proves nothing")
        if args.rehearse:
            bench = bench or (benches.load_emulator_bench(board) if args.rehearse == "emulated" else PtyBench(args.rehearse))
        else:
            bench, images = on_the_board(args, board, folder, tell, hands)
            if "bootsel" in hands and len(images) > 1:
                raise benches.BenchRefused(f"say with --image which one goes on the board: {' or '.join(image['name'] for image in images)}")
            if "bootsel" not in hands:
                bench.port()  # exactly one, before anything is opened
    except (KeyError, PortError, benches.BenchRefused, benches.BenchMissing) as error:
        print(f"error: {hil_record.without_names(str(error))}. Nothing was started", file=sys.stderr)
        return 2
    if folder.manifest:
        folder.use_programs()
    chain = chain_class(args, bench, board, folder, tell, **kw)
    try:
        code = chain.run()
    except DeviceRefused as error:
        print(f"error: {hil_record.without_names(str(error))}", file=sys.stderr)
        return 2
    return write(chain, args, folder, code, tell)


def records_of(args, folder: Folder) -> Path:
    return Path(args.out) if args.out else folder.root / (RECORDS if folder.manifest else "build/hil-records")


def write(chain: SerialChain, args, folder: Folder, code: int, say) -> int:
    """The record, the file of the plant mode beside it, and the flat record for boards.json when the run is the whole bench on a real board."""
    record = chain.record
    record["repository"] = chain.repository()
    stem = hil_record.record_stem(record)
    short, undone = shortened(args), chain.undone()
    if undone and record["result"] == "pass" and not chain.rehearsal:
        record["result"], code = "incomplete", 1
    if chain.rehearsal:
        summary, reason = None, "a rehearsal is no evidence of a board"
    elif record["result"] == "incomplete":
        summary, reason = None, f"these steps had to run and did not: {', '.join(undone)}"
    elif short:
        summary, reason = None, "; ".join(short)
    else:
        summary, reason = hil_record.evidence_summary(record, f"{stem}.json")
    record["logs"].append({"name": "evidence-record", "text": f"written: {stem}.evidence.json" if summary else f"not written: {reason}"})
    out = records_of(args, folder)
    try:
        path = hil_record.write_record(hil_record.without_names(record), out)
    except ValueError as error:  # what a run saw is never lost, but a record that does not fit is evidence of nothing
        summary, reason, code = None, str(error), 1
        out.mkdir(parents=True, exist_ok=True)
        path = out / f"{stem}.refused.json"
        path.write_text(json.dumps(hil_record.without_names(record), indent=2) + "\n")
    for kind, found in (("plant-io", chain.plant_evidence), ("evidence", summary)):  # every file first: the terminal may be gone
        if found:
            path.with_name(f"{stem}.{kind}.json").write_text(json.dumps(hil_record.without_names(found), indent=2) + "\n")
    not_run = [step["id"] for step in record["steps"] if step["result"] in ("skipped", "not-emulable", "pending")]
    say(f"{record['result'].upper()}: {path.name}{'; not run: ' + ', '.join(not_run) if not_run else ''}")
    if chain.plant_evidence:
        say(f"plant mode: {stem}.plant-io.json")
    say(f"evidence: {stem}.evidence.json ({run_chain.evidence_hint(record, chain.board['board_id'])})" if summary else f"no evidence record: {reason}")
    return code


# the folder ------------------------------------------------------------------------------------------------
def build(name: str, board: dict, extra: tuple, work: Path) -> Path:
    """The HIL image of a board, from the workspace of ZPLC_FW_WS, as the build command of its manifest makes it."""
    workspace = os.environ.get("ZPLC_FW_WS")
    if not workspace or not (Path(workspace) / "zplc").is_dir() or not (Path(workspace) / "zplc").samefile(ROOT):
        raise benches.BenchRefused("pack builds in the west workspace that ZPLC_FW_WS names, whose `zplc` is this checkout (tools/firmware-test/env.sh), or takes builds with --build")
    target = work / name
    command = ["west", "build", "-p", "always", "-b", board["zephyr_board"], "zplc/firmware/app", "-d", str(target), "--", run_chain.WATCHDOG_OPTION, *extra]
    print(f"building {name} ...", flush=True)
    done = subprocess.run(command, cwd=workspace, capture_output=True, text=True)
    if done.returncode != 0:
        raise benches.BenchRefused(f"{name} did not build: {(done.stderr or done.stdout)[-800:]}")
    return target


def image_of(name: str, board: dict, directory: Path) -> dict:
    """What the image of a build directory is, as the build wrote it and as the image will say it."""
    header = (directory / "modules/zplc/zplc_generated/zplc_fw_identity.h").read_text()
    say = lambda key: re.search(rf'(?m)^#define ZPLC_FW_{key} "?([^"\n]*)"?$', header).group(1)  # noqa: E731
    config = (directory / "zephyr/.config").read_text()
    version = re.search(r'KERNEL_VERSION_STRING\s+"([^"]+)"', (directory / "zephyr/include/generated/zephyr/version.h").read_text())
    file = directory / "zephyr" / ("zephyr.uf2" if board["ide_id"] == "rpi_pico" else "zephyr.bin")
    return {
        "name": name, "board": board["ide_id"], "file": f"images/{name}{file.suffix}", "sha256": hashlib.sha256(file.read_bytes()).hexdigest(), "source": file,
        "commit": say("COMMIT"), "dirty": say("DIRTY") != "0", "options_hash": say("OPTIONS_HASH"), "options": say("OPTIONS"),
        "board_target": re.search(r'(?m)^CONFIG_BOARD_TARGET="(.*)"$', config).group(1), "zephyr_version": version.group(1) if version else None,
        "usb": "new device stack" if "\nCONFIG_USB_DEVICE_STACK_NEXT=y\n" in config else "old device stack" if "\nCONFIG_USB_DEVICE_STACK=y\n" in config else "no device stack in this image",
    }


def compiled(board: str, options: dict) -> dict:
    """Every program that a run of this board deploys, compiled now: {key: {"code": hexadecimal, "symbols": {name: address}}}."""
    found = {}
    for name, values in programs_of(board, options):
        code, symbols = hil_steps.compile_program(name, board, values)
        found[hil_steps.program_key(name, values)] = {"code": bytes(code).hex(), "symbols": symbols}
    for fixture in fixtures_of(ids=run_chain.BLINK_FIXTURES):
        source = Path(__file__).resolve().parent / fixture["source"]
        found[hil_steps.program_key(source.name)] = {"code": bytes(hil_steps.compile_file(source, board)).hex(), "symbols": {}}
    return found


def pack(args, say=print, state=hil_record.repository_state) -> int:
    """Make the folder of a run. Exit status 2 when it was not made. It is made whole in a temporary place, the tree is looked at once
    more, and then it goes to its name: the builds take minutes, and all that is in it is of one commit."""
    out, now = Path(args.out).resolve(), state()
    try:
        if now["commit"] is None or now["dirty"] is not False:
            raise benches.BenchRefused("the tree has changes, or there is no commit: a record names the commit of all that ran")
        if out.exists():
            raise benches.BenchRefused(f"{args.out} exists: give the folder a name of its own")
        given = dict(item.partition("=")[::2] for item in args.build or [])
        if unknown := sorted(set(given) - {name for name, *_ in IMAGES}):
            raise benches.BenchRefused(f"no image is called {', '.join(unknown)}: they are {', '.join(name for name, *_ in IMAGES)}")
        with tempfile.TemporaryDirectory(prefix="zplc-bench-") as work:
            images = []
            for name, ide_id, extra in IMAGES:
                if args.boards and ide_id not in args.boards or given and name not in given:
                    continue
                board = run_chain.find_board(ide_id)
                image = image_of(name, board, Path(given[name]) if name in given else build(name, board, extra, Path(work)))
                if image["commit"] != now["commit"] or image["dirty"]:
                    raise benches.BenchRefused(f"{name} was built from {image['commit']}{' with changes' if image['dirty'] else ''}, and this tree is {now['commit']}")
                if "HIL_PINS=y" not in image["options"].split(","):
                    raise benches.BenchRefused(f"{name} is not the HIL image")
                images.append(image)
            if not images:
                raise benches.BenchRefused("no image was asked for")
            programs = {board: compiled(board, hil_record.parse_options(next(i for i in images if i["board"] == board)["options"])) for board in dict.fromkeys(i["board"] for i in images)}
            made = Path(work) / "folder"
            for name in FILES:
                (made / name).parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(ROOT / name, made / name)
            (made / "images").mkdir()
            for image in images:
                shutil.copyfile(image.pop("source"), made / image["file"])
            (made / "programs.json").write_text(json.dumps(programs) + "\n")
            files = {
                path.relative_to(made).as_posix(): hashlib.sha256(path.read_bytes()).hexdigest()
                for path in sorted(made.rglob("*")) if path.is_file()
            }
            manifest = {"schema": 1, "commit": now["commit"], "images": images, "files": files}
            (made / MANIFEST_NAME).write_text(json.dumps(manifest, indent=2) + "\n")
            if (then := state()) != now:
                raise benches.BenchRefused(f"the tree changed while the folder was made: it was {now['commit']}, clean, and it is "
                                           f"{then['commit']}{', with changes' if then['dirty'] else ''}")
            out.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(made, out)
    except (benches.BenchRefused, RuntimeError, OSError) as error:
        print(f"error: {error}. The folder was not made", file=sys.stderr)
        return 2
    say(f"{args.out}: {len(files)} files of commit {now['commit']}, with {', '.join(image['name'] for image in images)}. Copy it whole, and run there:")
    for board in programs:
        for command in ("flash", "run") if board in ESP_CHIP else ("run",):
            say(f"  python3 tools/hil/serial_bench.py {command} {board} --by WHO --order WHICH --date DAY")
    return 0


def parse(argv=None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest="command", required=True)
    one = commands.add_parser("run", help="run one board from start to end")
    one.add_argument("board", help=f"the board: {' or '.join(BIG_LINES)}")
    one.add_argument("--by", help="who runs it, as a role and not a name; it goes in the record")
    one.add_argument("--order", help="by which order of the owner; it goes in the record")
    one.add_argument("--date", help="the date of that order, as 2026-12-28")
    one.add_argument("--hands", help=f"the pauses that somebody at the board agreed to do, with commas: {', '.join(benches.SerialBench.HANDS)}")
    one.add_argument("--pause-s", type=float, default=180.0, help="how long a pause waits")
    one.add_argument("--image", help="the image of the folder that the board must run (default: any of its images for this board)")
    one.add_argument("--steps", help="run only these steps, with commas; then there is no evidence record")
    one.add_argument("--keep-going", action="store_true", help="after a failed step run the others, as long as the board confirms that it is stopped")
    one.add_argument("--jitter-s", type=int, default=FULL["jitter_s"], help="seconds of the jitter step; fewer than the default is no evidence")
    one.add_argument("--frames", type=int, default=FULL["frames"], help="frames of the plant mode, one every 20 ms; the same")
    one.add_argument("--deploys", type=int, default=FULL["deploys"], help="deploys of the store times; the same")
    one.add_argument("--out", help="the folder of the records (default: records, in this folder)")
    one.add_argument("--rehearse", metavar="emulated|PTY", help="no board: the emulator of tools/hil/emulator, or a pseudo-terminal of the application on native_sim")
    writer = commands.add_parser("flash", help="write the image of the folder on the one ESP32-S3 that is connected")
    writer.add_argument("board", help=" or ".join(ESP_CHIP))
    for option, words in (("--by", "who writes it, as a role and not a name"), ("--order", "by which order of the owner"), ("--date", "the date of that order, as 2026-12-28")):
        writer.add_argument(option, help=words)
    writer.set_defaults(image=None)
    folder = commands.add_parser("pack", help="make the folder that another computer needs")
    folder.add_argument("boards", nargs="*", help="only these boards (default: both)")
    folder.add_argument("--out", required=True, help="the folder to make; it must not exist")
    folder.add_argument("--build", action="append", metavar="IMAGE=DIR", help="take this west build directory and build nothing; once for each image")
    return parser.parse_args(argv)


def main(argv=None) -> int:
    args = parse(argv)
    return pack(args) if args.command == "pack" else (flash if args.command == "flash" else run)(args, lambda text: print(text, flush=True))


if __name__ == "__main__":
    end_like_ctrl_c()
    try:
        sys.exit(main())
    except KeyboardInterrupt:  # between two steps; the chain left the board stopped and said so
        print("interrupted", file=sys.stderr)
        sys.exit(130)
