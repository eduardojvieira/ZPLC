#!/usr/bin/env python3
"""The bench by serial port: a run that a program starts and that nobody watches (bench.SerialBench, serial_bench.py).

What it must never do is tested first: go through a prompt, count a step that nobody did, take one port of two, start
without the text of the exception, a clean tree or the image of its folder, leave a program running, or make a record that
says more than `serial-hil`. Then each step runs on a fake board that behaves, and on one with the fault that the step is
there to find. No serial port is opened, and nothing here is hardware evidence.

    ZPLC_FIRMWARE_HIL_SIM=<out>/app-native-hil/zephyr/zephyr.exe python3 -B -m unittest test_hil_serial_bench

adds the whole run against the firmware application on native_sim, from a folder made by `serial_bench.py pack`.
"""
from __future__ import annotations

import hashlib
import io
import json
import os
import re
import signal
import subprocess
import sys
import tempfile
import time
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest import mock

os.environ["ZPLC_HIL_FORBID_SERIAL"] = "1"  # a tripwire: nothing in this process may open a port

import bench as benches  # noqa: E402
import hil_devices  # noqa: E402
import hil_record  # noqa: E402
import hil_steps  # noqa: E402
import run_chain  # noqa: E402
import serial_bench  # noqa: E402
import validate_plant_io_evidence  # noqa: E402
import zplc_boards  # noqa: E402  (hil_steps puts its folder on the path)
from hil_ports import DeviceRefused, PortError  # noqa: E402
from test_hil_bench import Clock, FakeBoard, fake_compile  # noqa: E402
from zplc_tester import ENDS, end_like_ctrl_c, leave_stopped  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parent / "emulator"))
from native_sim import NativeSim  # noqa: E402
from serial_bench import PtyBench  # noqa: E402

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
BOARDS = {b["ide_id"]: b for b in json.loads((ROOT / "firmware/app/boards/boards.json").read_text())}
HIL_SIM = os.environ.get("ZPLC_FIRMWARE_HIL_SIM")
EXCEPTION = {"by": "the coordinator of the release", "order": "the bench by serial port, version 2, section 2", "date": "2026-12-28"}
PICO, OTHER = ("/dev/ttyACM0", 0x2E8A, 0x000A, "ZPLC Runtime"), ("/dev/ttyUSB3", 0x10C4, 0xEA60, "a bridge")


class Quiet(unittest.TestCase):
    def run(self, result=None):
        self.out, self.err = io.StringIO(), io.StringIO()
        with redirect_stdout(self.out), redirect_stderr(self.err):
            return super().run(result)


class Hands:
    """What is plugged in, as time goes by: [(from this second on, the list of ports)]."""

    def __init__(self, *plan):
        self.plan, self.now = plan, 0.0

    def ports(self):
        return [ports for at, ports in self.plan if at <= self.now][-1]

    def clock(self):
        return self.now

    def sleep(self, seconds):
        self.now += seconds


class SerialBenchTests(Quiet):
    def bench(self, hands=(), plan=((0, [PICO, OTHER]),), exception=EXCEPTION, board="rpi_pico", **kw):
        self.said, self.time = [], Hands(*plan)
        return benches.SerialBench(BOARDS[board], exception, say=self.said.append, hands=hands, lister=self.time.ports,
                                   clock=self.time.clock, sleep=self.time.sleep, **kw)

    def test_its_level_is_serial_hil_and_nothing_else(self):
        self.assertEqual(self.bench().level, "serial-hil")
        self.assertEqual(self.bench().exception, EXCEPTION)
        self.assertIsNone(getattr(self.bench(), "last_confirmation", None), "nobody confirms anything")

    def test_it_does_not_start_without_who_which_order_and_the_date(self):
        for broken, words in (
            (None, "who runs it"), ({}, "who runs it"), ({**EXCEPTION, "by": " "}, "who runs it"), ({**EXCEPTION, "order": ""}, "order"),
            ({**EXCEPTION, "date": "28/12/2026"}, "date"), ({**EXCEPTION, "date": "2026-13-41"}, "date"),
        ):
            with self.subTest(exception=broken), self.assertRaises(benches.BenchRefused) as refused:
                self.bench(exception=broken)
            self.assertIn(words, str(refused.exception))

    def test_the_exception_names_nobody_and_no_place(self):
        """It goes in a record that is published: a role and an order, not a name, an address or a folder."""
        for text in ("someone@example.org", "the agent at 192.0.2.20", "see /home/someone/order.md", r"see C:\Users\someone", "~/order.md"):
            with self.subTest(text=text), self.assertRaises(benches.BenchRefused):
                self.bench(exception={**EXCEPTION, "order": text})

    def test_exactly_one_port_or_nothing(self):
        self.assertEqual(self.bench().port(), "/dev/ttyACM0")
        with self.assertRaises(PortError) as none:
            self.bench(plan=((0, [OTHER]),)).port()
        self.assertIn("no port", str(none.exception))
        two = self.bench(plan=((0, [PICO, ("/dev/ttyACM1", *PICO[1:])]),))
        with self.assertRaises(DeviceRefused) as many:  # DeviceRefused ends the run at once: waiting does not make it one board
            two.port()
        self.assertIn("/dev/ttyACM0, /dev/ttyACM1", str(many.exception))

    def test_no_environment_and_no_option_names_the_port(self):
        os.environ["ZPLC_SERIAL_PORT"] = "/dev/ttyACM7"
        self.addCleanup(os.environ.pop, "ZPLC_SERIAL_PORT")
        self.assertEqual(self.bench().port(), "/dev/ttyACM0")

    def test_what_needs_a_bench_with_wires_is_not_done(self):
        bench = self.bench(hands=("power", "button", "bootsel"))
        for call in (lambda: bench.confirm_wiring("digital-loopback"), lambda: bench.set_analog("AI0", 0.5), lambda: bench.cut_power_during_deploy(1, 20)):
            with self.assertRaises(benches.Unsupported):
                call()

    def test_a_pause_that_was_not_asked_for_is_not_made(self):
        for call in (self.bench().power_cycle, lambda: self.bench().flash(None)):
            with self.assertRaises(benches.Unsupported):
                call()
        self.assertEqual(self.said, [])

    def test_a_power_cut_is_the_port_that_goes_and_comes_back(self):
        bench = self.bench(hands=("power",), plan=((0, [PICO]), (20, []), (25, [("/dev/ttyACM1", *PICO[1:])])))
        bench.power_cycle()
        self.assertGreaterEqual(self.time.now, 25)
        self.assertIn("PAUSE", self.said[0])
        self.assertIn("nplug", self.said[0])
        self.assertEqual(bench.port(), "/dev/ttyACM1", "a new name is the same board")

    def test_a_pause_that_nobody_answers_is_not_a_step(self):
        bench = self.bench(hands=("power",), pause_s=60)
        with self.assertRaises(benches.Unsupported) as nobody:
            bench.power_cycle()
        self.assertIn("nobody", str(nobody.exception))
        self.assertGreaterEqual(self.time.now, 60)

    def test_a_board_that_does_not_come_back_is_an_error_and_not_a_step_that_was_not_run(self):
        bench = self.bench(hands=("power",), plan=((0, [PICO]), (5, [])), pause_s=60)
        with self.assertRaises(PortError):
            bench.power_cycle()

    def test_the_bootsel_pause_waits_for_the_board_that_was_written(self):
        """The Pico has no port in BOOTSEL: the pause ends when the board is there, whether it had a port before or not."""
        for plan, seen in (
            (((0, [PICO]), (10, []), (30, [PICO])), "the port went away and came back"),
            (((0, []), (30, [PICO])), "a port appeared where there was none"),
        ):
            bench = self.bench(hands=("bootsel",), plan=plan)
            self.assertEqual(bench.flash(Path("rpi_pico.uf2")), seen)
            self.assertGreaterEqual(self.time.now, 30)
            self.assertIn("rpi_pico.uf2", self.said[0])
        two = self.bench(hands=("bootsel",), plan=((0, [PICO, ("/dev/ttyACM1", *PICO[1:])]),))
        with self.assertRaises(DeviceRefused):  # with two boards nobody can say which one is written
            two.flash(Path("rpi_pico.uf2"))
        self.assertEqual(self.said, [])
        with self.assertRaises(benches.Unsupported):  # the ESP32-S3 has no BOOTSEL: it is written before the run
            self.bench(hands=("bootsel",), board="esp32s3_devkitc").flash(Path("esp32s3_devkitc.bin"))


class PinBoard(FakeBoard):
    """The fake board of test_hil_bench.py with the HIL image on it: it knows its commit and its I/O description, it reads the
    level of its own pins, and it switches the resistor of an input. `defects` names what is wrong with it."""

    kind = "serial"

    def __init__(self, clock, board="rpi_pico", defects=(), **identity):
        super().__init__(clock, defects)
        self.board, self.port = BOARDS[board], "/dev/ttyACM0"
        self.numbers = {c["id"]: zplc_boards.hal_numbering(self.board)[c["id"]] for c in self.board["io"]["channels"] if c["kind"] == "digital"}
        self.usb = identity.pop("usb", "old device stack")
        self.identity = {"version": "2.1.0", "commit": COMMIT, "dirty": False, "board": self.board["zephyr_board"], "abi_major": 2, "abi_minor": 0,
                         "draft_counter": 1, "options_hash": "126d7c2b", "options": OPTIONS, **identity}
        self.is_open, self.there, self.commands = False, True, []
        self.pulled, self.pulled_at, self.pressed = None, 0.0, False
        self.unread: list[str] = []  # the pins that the driver cannot read

    # the port --------------------------------------------------------------------------------------
    def open(self, port):
        if not self.there:
            raise PortError("no port")
        self.port, self.is_open = port, True
        self._rx.clear()
        return self

    def close(self):
        self.is_open = False
        self.drop_line()

    def write(self, data):
        if not (self.is_open and self.there):
            raise OSError("the port is gone")
        return super().write(data)

    def drop_line(self):
        super().drop_line()
        if not {"no-line-state", "resistor-stays"} & self.defects:
            self.pulled = None

    def power_cycle(self, cause="power_on"):
        super().power_cycle(cause)
        self.pulled = None

    # the pins --------------------------------------------------------------------------------------
    def tick(self):
        super().tick()
        if self.pulled and self.now() - self.pulled_at >= 5000 and "resistor-stays" not in self.defects:
            self.pulled = None

    def high(self, name):
        """The level that the chip reads at the pin of a channel."""
        if name.startswith("DO"):
            on = self.outputs() >> int(name[2:]) & 1
            if "do2-moves-do3" in self.defects and name == "DO3":
                on |= self.outputs() >> 2 & 1
            if "pin-stays-on" in self.defects and name == "DO0" and self.state != "running":
                on = 1
            return bool(on) and not ("do1-dead" in self.defects and name == "DO1")
        held = {"di2-dead": "DI2", "di4-held": "DI4"}
        if self.pulled and self.pulled[0] == name and not any(held[defect] == name for defect in self.defects & set(held)):
            return self.pulled[1] == "up"
        return not (self.pressed and name == "DI4")

    def inputs(self):
        bits = sum(1 << int(name[2:]) for name in self.numbers if name.startswith("DI") and not self.high(name))
        if "input-image-frozen" in self.defects:
            bits = 0
        found = bytearray(32)
        found[0] = bits
        volts = {"AI3": 5.1 / 3, "AI4": 0.706 if "hot-chip" not in self.defects else 0.6}
        for channel in self.board["io"]["channels"]:
            if channel["kind"] == "analog":
                at = zplc_boards.parse_address(channel["address"]).byte
                found[at : at + 2] = round(volts.get(channel["id"], 0.2) / 3.3 * 4095).to_bytes(2, "little")
        return bytes(found)

    def levels(self):
        mask = lambda names: f"{sum(1 << self.numbers[name] for name in names):08x}"  # noqa: E731
        outputs, inputs = ([name for name in self.numbers if name.startswith(kind)] for kind in ("DO", "DI"))
        raw = [name for name in self.numbers if self.high(name)]
        image = [n for n in outputs if self.outputs() >> int(n[2:]) & 1] + [n for n in inputs if self.inputs()[0] >> int(n[2:]) & 1]
        up = [n for n in inputs if not (self.pulled and self.pulled[0] == n and self.pulled[1] == "down")]
        return json.dumps({
            "t": "pins", "one_instant": True, "uptime_ms": int(self.now() - self.boot), "outputs": len(outputs), "channels": len(self.numbers), "image": mask(image),
            "level": mask([n for n in outputs if n in raw] + [n for n in inputs if n not in raw]), "raw": mask(raw),
            "unread": mask(self.unread), "pull_up": mask(up),
            "pull_down": mask([n for n in inputs if n not in up]), "switched": mask([self.pulled[0]] if self.pulled else []),
        }, separators=(",", ":")) + "\r\n"

    # the shell -------------------------------------------------------------------------------------
    def answer(self, line):
        self.commands.append(line)
        words = line.split()
        if words[:3] == ["zplc", "pin", "levels"]:
            self.tick()
            return self.levels()
        if words[:3] == ["zplc", "pin", "pull"]:
            self.tick()
            if self.state != "running":
                return "ERROR: no program is running, and only a scan reads an input\r\n"
            self.pulled, self.pulled_at = None if words[4] == "profile" else (words[3], words[4]), self.now()
            self.session, self.last_frame = True, self.now()
            return f"OK: {words[3]} pull-{words[4]} for 5000 ms at most, or until a stop or the end of the session\r\n"
        if words[:2] == ["zplc", "version"]:
            return f"ZPLC Runtime v2.1.0\r\nImage:   HIL image\r\nUSB:     {self.usb}\r\n"
        if words[:3] == ["zplc", "sys", "build"]:
            return json.dumps(self.identity) + "\r\n"
        if words[:3] == ["zplc", "sys", "io"]:
            said = run_chain.board_io(self.board)
            return json.dumps({"schema": 1, "board_id": self.board["board_id"], **{k: said[k] for k in ("hash", "channels", "input_bytes", "output_bytes")}}) + "\r\n"
        if words[:3] == ["zplc", "sys", "info"]:
            return json.dumps({"board": self.board["ide_id"], "board_profile": self.board["ide_id"], "zephyr_version": "4.5.1", "wifi_ip": "192.0.2.50"}) + "\r\n"
        if words[:4] == ["zplc", "dbg", "force", "set"] and len(self.forces) >= 8 and int(words[4], 0) not in self.forces and "ninth-force-taken" not in self.defects:
            return "ERROR: Force table full\r\n"
        if words[:2] == ["zplc", "stop"]:
            if "stop-is-deaf" in self.defects:
                return "OK: Scheduler stopped\r\n"
            if "stop-keeps-forces" not in self.defects:
                self.forces.clear()
            if "resistor-stays" not in self.defects:
                self.pulled = None
        if words[:4] == ["zplc", "dbg", "force", "clear_all"] and "force-stuck" in self.defects:
            return "OK: Cleared all force entries\r\n"
        said = super().answer(line)
        if words[:2] == ["zplc", "stop"] and "force-stuck" in self.defects:
            self.forces = {0x2100: b"\x01"}
        return said


class Owner:
    """Somebody who may be at the board: does the pauses in `does` some seconds after they are announced."""

    def __init__(self, clock, device, does=()):
        self.clock, self.device, self.does, self.plan, self.said = clock, device, does, [], []
        self.others: list = []

    def say(self, text):
        self.said.append(text)
        now = self.clock.ms / 1000
        if text.startswith("PAUSE power") and "power" in self.does:
            self.plan = [(now + 4, "out"), (now + 9, "in")]
        if text.startswith("PAUSE bootsel") and "bootsel" in self.does:
            self.plan = [(now + 4, "out"), (now + 9, "in")]
        if text.startswith("PAUSE button") and "button" in self.does:
            self.plan = [(now + 3, "press"), (now + 5, "let go")]

    def act(self):
        while self.plan and self.clock.ms / 1000 >= self.plan[0][0]:
            what = self.plan.pop(0)[1]
            if what == "out":
                self.device.there = self.device.is_open = False
            if what == "in":
                self.device.there = True
                self.device.power_cycle()
            if what in ("press", "let go"):
                self.device.pressed = what == "press"

    def lister(self):
        self.act()
        return ([(self.device.port, *USB[self.device.board["ide_id"]], "")] if self.device.there else []) + self.others


CHANGES = re.compile(r"zplc (start|stop|reset|load|data|pin pull|link|dbg force|config)")  # what changes a board
COMMIT = "0123456789abcdef0123456789abcdef01234567"
OPTIONS = "HARDWARE_WATCHDOG=y,HARDWARE_WATCHDOG_TIMEOUT_MS=1000,HIL_IMAGE=y,HIL_PINS=y,RETAIN_PERSIST=y"
USB = {"rpi_pico": (0x2E8A, 0x000A), "esp32s3_devkitc": (0x303A, 0x1001)}


class MadeFolder(serial_bench.Folder):
    """A folder as `pack` makes it, with the compiled programs of the fake board in place of real ones."""

    def __init__(self, root, usb=("old device stack", "new device stack")):
        (root / "images").mkdir(parents=True, exist_ok=True)
        images = []
        for ide_id, suffix in (("rpi_pico", "uf2"), ("esp32s3_devkitc", "bin")):
            for stack in usb if ide_id == "rpi_pico" else ("no device stack in this image",):
                name = ide_id + ("-usb-next" if stack.startswith("new") else "")
                (root / f"images/{name}.{suffix}").write_bytes(name.encode())
                images.append({"name": name, "board": ide_id, "file": f"images/{name}.{suffix}", "sha256": hashlib.sha256(name.encode()).hexdigest(), "commit": COMMIT,
                               "dirty": False, "options_hash": "126d7c2b", "options": OPTIONS, "board_target": BOARDS[ide_id]["zephyr_board"], "usb": stack})
        files = {f.relative_to(root).as_posix(): hashlib.sha256(f.read_bytes()).hexdigest() for f in root.rglob("*") if f.is_file() and f.name != serial_bench.MANIFEST_NAME}
        (root / serial_bench.MANIFEST_NAME).write_text(json.dumps({"schema": 1, "commit": COMMIT, "images": images, "files": files}))
        super().__init__(root)

    def use_programs(self):
        return None


class ShortChain(serial_bench.SerialChain):
    """The whole run, but for the steps that need a compiler or the plant protocol: the native simulator runs those for real below."""

    def fixture_step(self):
        return "stand-in"

    def plant_mode(self):
        return "stand-in"

    def store_times(self):
        return "stand-in"


class RunCase(Quiet):
    """A run on a fake board, with a clock that only the waits move, and no terminal to ask."""

    def setUp(self):
        self.clock = Clock()
        at = lambda: self.clock.ms / 1000  # noqa: E731

        def sleep(seconds):
            self.clock.ms += max(seconds, 0.001) * 1000
            self.owner.act()
            self.slept(self.clock.ms / 1000)

        self.slept = lambda now: None
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.root, self.records = Path(work.name) / "folder", Path(work.name) / "records"
        no_prompt = mock.Mock(side_effect=AssertionError("the bench asked something"))
        for patch in (
            mock.patch("time.sleep", sleep), mock.patch("time.monotonic", at), mock.patch("time.time", at), mock.patch("builtins.input", no_prompt),
            mock.patch.object(hil_steps, "compile_program", fake_compile), mock.patch.object(hil_steps, "compile_file", lambda *_: list(b"PROG:idle:{}")),
            mock.patch.object(hil_devices, "SerialTransport", lambda port, *_: self.device.open(port)),
            mock.patch.object(run_chain, "SerialTransport", lambda port, *_: self.device.open(port)),
        ):
            patch.start()
            self.addCleanup(patch.stop)

    def bench_run(self, *argv, board="rpi_pico", defects=(), does=(), device=None, folder=None, chain_class=ShortChain, say=None,
                  exception=EXCEPTION, others=(), bench=None):
        self.device = device or PinBoard(self.clock, board, defects)
        self.owner = Owner(self.clock, self.device, does)
        self.owner.others = list(others)
        for path in self.records.glob("*"):  # of the run before
            path.unlink()
        args = serial_bench.parse(["run", board, *(f"--{key}={value}" for key, value in (exception or {}).items()), "--out", str(self.records), *argv])
        made = benches.SerialBench

        def serial(*given, **kw):  # the same bench, on the ports and the clock of the fake
            return made(*given, **kw, lister=self.owner.lister, clock=time.monotonic, sleep=time.sleep)

        serial.HANDS = made.HANDS
        with mock.patch.object(benches, "SerialBench", serial):
            code = serial_bench.run(args, say=say or self.owner.say, bench=bench, folder=folder or MadeFolder(self.root),
                                    chain_class=chain_class, check_serial=lambda *_: None)
        written = [path for path in self.records.glob("*.json") if path.name.count(".") == 1] if self.records.is_dir() else []
        self.record = json.loads(written[0].read_text()) if written else None
        self.steps = {s["id"]: s for s in self.record["steps"]} if self.record else {}
        return code

    def result(self, step):
        return self.steps[step]["result"], self.steps[step].get("detail", "")

    def evidence(self):
        found = list(self.records.glob("*.evidence.json"))
        return json.loads(found[0].read_text()) if found else None

    def assertLeftSafe(self):
        self.assertNotEqual(self.device.state, "running")
        self.assertEqual((self.device.forces, self.device.pulled), ({}, None))
        self.assertTrue(any(line.startswith("The board is stopped, with no force left") for line in self.owner.said), self.owner.said[-6:])


class WholeRunTests(RunCase):
    def test_a_sound_pico_passes_and_its_record_is_serial_hil(self):
        self.assertEqual(self.bench_run("--hands", "power", does=("power",)), 0, self.owner.said[-12:])
        self.assertEqual(self.record["result"], "pass")
        self.assertEqual((self.record["evidence"], self.record["evidence_level"], self.record["exception"]), ("serial-hil", "serial-hil", EXCEPTION))
        self.assertEqual(hil_record.validate(self.record), [])
        self.assertEqual(self.record["firmware"]["image_sha256"], hashlib.sha256(b"rpi_pico").hexdigest())
        for step in ("output-pins", "input-pins", "internal-analogs", "ninth-force", "stop-with-much-output", "watchdog-reset-time", "power-cycle-retain", "scan-jitter-10min"):
            self.assertEqual(self.steps[step]["result"], "pass", self.steps[step])
        flat = self.evidence()
        self.assertEqual((flat["evidence_level"], flat["result"], flat["zephyr_version"]), ("serial-hil", "pass", "4.5.1"))
        level = zplc_boards.support_level_from_records("rpi-pico-rp2040", [("r.json", flat)])["level"]
        self.assertEqual(level, "serial-hil")
        self.assertLeftSafe()

    def test_nothing_of_it_says_that_a_person_did_or_saw_anything(self):
        self.bench_run()
        for text in (json.dumps(self.record["steps"]), json.dumps(self.evidence())):
            for word in ("human-hil", '"confirmed', '"person"', '"hardware"'):
                self.assertNotIn(word, text)

    def test_a_sound_esp32s3_passes_with_what_its_board_does_not_have_said_as_not_run(self):
        device = PinBoard(self.clock, "esp32s3_devkitc", ("no-line-state",), usb="no device stack in this image")
        self.assertEqual(self.bench_run(board="esp32s3_devkitc", device=device), 0, self.owner.said[-12:])
        self.assertEqual(self.result("internal-analogs")[0], "skipped")
        self.assertEqual(self.result("input-on-board")[0], "pass")
        self.assertEqual(self.steps["stop-and-link-loss-safe"]["measurements"]["released_by"], "idle time")
        self.assertEqual(self.steps["input-pins"]["measurements"]["resistor_ends"]["link_ended_by"], "time")
        self.assertIsNotNone(self.evidence())
        self.assertLeftSafe()

    def test_a_run_writes_in_its_records_folder_and_nowhere_else(self):
        """The order gives it one folder of the computer of the boards. The plant mode needs its program as a file."""
        written, whole = [], Path.write_bytes

        def told(path, data):
            written.append(path)
            return whole(path, data)

        class Plant(ShortChain):
            plant_mode = serial_bench.SerialChain.plant_mode

        folder = MadeFolder(self.root)
        with mock.patch.object(Path, "write_bytes", told):
            self.bench_run("--steps", "plant-mode", chain_class=Plant, folder=folder)
        self.assertEqual([path.name for path in written], ["echo.zplc"])
        self.assertTrue(written[0].is_relative_to(self.records), written)
        self.assertEqual({path.suffix for path in self.records.iterdir()}, {".json"}, "and it does not stay there")

    def test_no_name_no_address_and_no_folder_of_anybody_is_written(self):
        with mock.patch.dict(os.environ, {"USER": "someoneelse"}):
            self.device = PinBoard(self.clock)
            self.device.identity["version"] = "2.1.0"
            whole = self.device.answer
            self.device.answer = lambda line: "[00:00:01.000,000] <inf> net: 192.0.2.50 for someoneelse in /home/someoneelse/x\r\n" + whole(line)
            self.bench_run("--steps", "output-pins", device=self.device)
        text = "".join(path.read_text() for path in self.records.iterdir())
        for word in ("192.0.2.50", "someoneelse", "/home/"):
            self.assertNotIn(word, text)


class StartTests(RunCase):
    """What stops a run before anything is opened: exit status 2, no record, and not one byte sent."""

    def refused(self, words, *argv, **kw):
        self.assertEqual(self.bench_run(*argv, **kw), 2)
        self.assertIn(words, self.err.getvalue())
        self.assertIn("Nothing was started", self.err.getvalue())
        self.assertEqual((self.device.commands, self.device.is_open, self.record), ([], False, None))
        self.err.seek(0)
        self.err.truncate()

    def test_without_the_text_of_the_exception(self):
        self.refused("who runs it", exception=None)
        self.refused("date", exception={**EXCEPTION, "date": "today"})

    def test_with_no_port_or_with_two(self):
        self.refused("more than one port", others=[("/dev/ttyACM1", *USB["rpi_pico"], "")])
        device = PinBoard(self.clock)
        device.there = False
        self.refused("no port", device=device)

    def test_with_a_folder_that_is_not_as_pack_made_it(self):
        (self.root / "tools").mkdir(parents=True)
        (self.root / "tools/a.py").write_text("1")
        folder = MadeFolder(self.root)
        (self.root / "tools/a.py").write_text("2")
        self.refused("changed: tools/a.py", folder=folder)
        (self.root / "tools/a.py").write_text("1")
        (self.root / "extra.py").write_text("")
        self.refused("extra.py", folder=folder)
        (self.root / "extra.py").unlink()
        (self.root / "images/rpi_pico.uf2").unlink()
        self.refused("missing: images/rpi_pico.uf2", folder=folder)
        self.refused("not a folder made by", folder=serial_bench.Folder(self.root / "images"))

    def test_with_words_or_numbers_that_mean_nothing(self):
        self.refused("no step is called", "--steps", "output-pins,everything")
        self.refused("no pause is called", "--hands", "power,feet")
        self.refused("has no image", "--image", "esp32s3_devkitc")
        for option in ("--frames", "--deploys", "--jitter-s", "--pause-s"):
            self.refused("at least 1", option, "0")
        self.refused("--image", "--hands", "bootsel")

    def test_a_board_that_does_not_run_an_image_of_the_folder_gets_nothing_that_changes_it(self):
        for changes, words in (
            ({"commit": "f" * 40}, "f" * 40), ({"dirty": True}, "with changes"), ({"options_hash": "00000000"}, "00000000"), ({"usb": "no device stack in this image"}, "no device stack"),
            ({"board": "rp2040_zero/rp2040"}, "rp2040_zero"), ({"options": "RETAIN_PERSIST=y"}, "does not run the HIL image"),
        ):
            with self.subTest(changes=changes):
                device = PinBoard(self.clock, usb=changes.pop("usb", "old device stack"))
                device.identity.update(changes)
                self.assertEqual(self.bench_run(device=device), 1)
                self.assertIn(words, self.result("handshake")[1])
                self.assertEqual([c for c in device.commands if CHANGES.match(c)], [])
                self.assertIn("nothing was sent that changes the board", self.owner.said[-3])
                self.assertIsNone(self.evidence())

    def test_the_image_that_was_asked_for_is_the_one_that_must_run(self):
        self.assertEqual(self.bench_run("--image", "rpi_pico-usb-next"), 1)
        self.assertIn("USB: old device stack", self.result("handshake")[1])


class StepsFindTheirFaultTests(RunCase):
    """Each step on a board that has the fault it is there to find: it fails, says which, and the board is left stopped."""

    def fails(self, step, defect, words, board="rpi_pico"):
        self.assertEqual(self.bench_run("--steps", step, board=board, defects=(defect,)), 1)
        result, detail = self.result(step)
        self.assertEqual(result, "fail", detail)
        self.assertRegex(detail, words)
        self.assertIsNone(self.evidence())

    def test_an_output_that_does_not_go_on(self):
        self.fails("output-pins", "do1-dead", "DO1.*did not go on")

    def test_an_output_that_moves_another(self):
        self.fails("output-pins", "do2-moves-do3", "switching DO2 also moved DO3")

    def test_an_input_that_does_not_follow_its_resistor(self):
        self.fails("input-pins", "di2-dead", "DI2: its pin did not follow")

    def test_an_input_that_the_program_does_not_see(self):
        self.fails("input-pins", "input-image-frozen", r"DI0: %IX did not change")

    def test_a_resistor_that_does_not_come_back(self):
        self.fails("input-pins", "resistor-stays", "still switched after its time")

    def test_a_chip_that_measures_nonsense(self):
        self.fails("internal-analogs", "hot-chip", "AI4, the temperature of the chip")

    def test_a_ninth_force_that_is_taken(self):
        self.fails("ninth-force", "ninth-force-taken", "ninth force was not refused")

    def test_forces_that_outlive_their_link(self):
        self.fails("ninth-force", "link-loss-keeps-forces", "stayed when the link was lost")

    def test_a_pin_that_stays_on_when_the_image_is_off(self):
        """The image says off and the pin is on: this is what the bench exists to see."""
        self.assertEqual(self.bench_run(defects=("pin-stays-on",)), 1)
        self.assertRegex(self.result("stop")[1], "the image and the pin differ at DO0")
        self.assertEqual(self.steps["output-pins"]["result"], "skipped", "the first failure ends the run")
        self.assertRegex(self.owner.said[-3], "MAY BE RUNNING.*DO0: on at the pin")

    def test_a_board_that_restarts_by_itself_fails_the_step_whatever_it_measured(self):
        class Restarts(ShortChain):
            def atomic_write(self):
                self.tester.ser.power_cycle("brown_out")
                return "all good"

        self.assertEqual(self.bench_run(chain_class=Restarts), 1)
        self.assertEqual(self.result("atomic-write")[0], "fail")
        self.assertIn("restarted by itself in this step (brown_out)", self.result("atomic-write")[1])
        self.assertEqual(self.result("watchdog-reset-time")[0], "pass", "a restart that the step is about is no fault")
        told = [{"step": "watchdog-reset-time", "cause": "watchdog"}, {"step": "atomic-write", "cause": "brown_out"}]
        self.assertEqual(self.record["measurements"]["restarts"], told, "the record keeps the cause of every restart")

    def test_after_a_fault_only_the_watchdog_may_restart_the_board(self):
        """The HIL image restarts by its watchdog when nobody answers a fault with a stop. A firmware that crashes says "fault"."""
        for step, method in (("overrun-fault-outputs-off", "overrun_fault"), ("fatal-fault-outputs-off", "fatal_fault")):
            for cause, expected in (("watchdog", "pass"), ("fault", "fail"), ("software", "fail"), (None, "fail")):
                with self.subTest(step=step, cause=cause):
                    whole = getattr(ShortChain, method)

                    def restarts(chain, whole=whole, cause=cause):
                        detail = whole(chain)
                        chain.tester.ser.power_cycle(cause)
                        return detail

                    self.bench_run("--steps", step, chain_class=type("Restarts", (ShortChain,), {method: restarts}))
                    result, detail = self.result(step)
                    self.assertEqual(result, expected, detail)
                    told = cause or "it does not say what"
                    self.assertEqual(self.record["measurements"]["restarts"], [{"step": step, "cause": told}])
                    if expected == "fail":
                        self.assertIn(f"restarted by itself in this step ({told})", detail)

    def test_a_restart_while_the_board_is_released_is_in_the_record_too(self):
        class Late(ShortChain):
            def release(self):
                self.tester.ser.power_cycle("fault")
                super().release()

        self.bench_run("--steps", "output-pins", chain_class=Late)
        self.assertEqual(self.record["measurements"]["restarts"], [{"step": "release", "cause": "fault"}])

    def test_only_the_power_makes_a_power_cut(self):
        for cause in ("power_on", "brown_out", "pin", "software", "watchdog", "fault", "unknown", None):
            with self.subTest(cause=cause):
                board = PinBoard(self.clock)
                board.power_cycle = lambda _="power_on", board=board, cause=cause: PinBoard.power_cycle(board, cause)
                code = self.bench_run("--steps", "power-cycle-retain", "--hands", "power", does=("power",), device=board)
                result, detail = self.result("power-cycle-retain")
                self.assertEqual((code, result), (0, "pass") if cause in ("power_on", "brown_out") else (1, "fail"), detail)
                if result == "fail":
                    self.assertIn("not a power cut", detail)


class PauseTests(RunCase):
    def test_a_pause_that_nobody_was_asked_for_is_a_step_that_was_not_run(self):
        self.assertEqual(self.bench_run("--steps", "power-cycle-retain,output-pins"), 0)
        self.assertEqual(self.result("power-cycle-retain")[0], "skipped")
        self.assertNotIn("PAUSE", " ".join(self.owner.said))

    def test_a_pause_that_nobody_did_is_a_step_that_was_not_run(self):
        self.assertEqual(self.bench_run("--steps", "power-cycle-retain", "--hands", "power", "--pause-s", "30"), 1, "nothing that was asked for ran")
        self.assertEqual(self.result("power-cycle-retain")[0], "skipped")
        self.assertIn("nobody did it", self.result("power-cycle-retain")[1])
        self.assertNotIn("power-cycle-retain", self.record["coverage"]["done"])
        self.assertLeftSafe()

    def test_the_bootsel_pause_says_that_the_port_came_back_and_not_that_an_image_was_written(self):
        """Nobody copied anything: the Pico, which has this image from the run before, was unplugged and plugged in again."""
        argv = ("--steps", "output-pins", "--hands", "bootsel", "--image", "rpi_pico")
        for there, seen in ((True, "the port went away and came back"), (False, "a port appeared where there was none")):
            with self.subTest(there=there):
                device = PinBoard(self.clock)
                device.there = there
                self.assertEqual(self.bench_run(*argv, does=("bootsel",), device=device), 0)
                step = self.steps["flash"]
                self.assertEqual(step["result"], "pass")
                self.assertEqual(step["detail"], f"{seen}. Nothing here sees what is copied: the handshake says which image runs")
                self.assertNotRegex(json.dumps(step), r"(?i)writ|flashed")
                self.assertIn("it is rpi_pico of this folder", self.result("handshake")[1])

    def test_the_button_of_the_board_when_its_resistor_cannot_move_it(self):
        kw = {"board": "esp32s3_devkitc", "device": None, "defects": ("di4-held",)}
        for does, hands, expected in (((), (), "skipped"), (("button",), ("--hands", "button"), "pass"), ((), ("--hands", "button"), "skipped")):
            with self.subTest(does=does, hands=hands):
                kw["device"] = PinBoard(self.clock, "esp32s3_devkitc", ("di4-held",), usb="no device stack in this image")
                self.bench_run("--steps", "input-on-board", *hands, does=does, **kw)
                self.assertEqual(self.result("input-on-board")[0], expected, self.result("input-on-board")[1])


class NoEvidenceTests(RunCase):
    def test_a_run_that_is_not_the_whole_bench_writes_no_evidence(self):
        for argv in (("--steps", "output-pins"), ("--jitter-s", "60"), ("--frames", "500"), ("--deploys", "4")):
            with self.subTest(argv=argv):
                self.assertEqual(self.bench_run(*argv), 0, self.owner.said[-4:])
                self.assertIsNone(self.evidence())
                self.assertIn("no evidence record", self.owner.said[-1])

    def test_a_rehearsal_that_ran_whole_and_passed_writes_no_evidence(self):
        """Nothing else would hold it back: the emulated board has an image of the folder, and nothing was made shorter."""
        class Emulated(PtyBench):
            level = "emulated"
            port = lambda bench: self.owner.lister()[0][0]  # noqa: E731
            now_ms = lambda bench: self.clock.ms  # noqa: E731
            power_cycle = lambda bench: self.device.power_cycle()  # noqa: E731

        class Whole(ShortChain):
            overrun_fault = run_chain.Chain.overrun_fault  # the fake board has a clock that moves

        code = self.bench_run("--rehearse", "/dev/pts/1", chain_class=Whole, bench=Emulated("/dev/pts/1"))
        self.assertEqual(code, 0, self.owner.said[-6:])
        self.assertEqual((self.record["result"], self.record["evidence"], self.record["evidence_level"]), ("pass", "emulated", "emulated"))
        self.assertEqual(self.record["firmware"]["image_sha256"], hashlib.sha256(b"rpi_pico").hexdigest())
        self.assertEqual(list(self.records.glob("*.evidence.json")), [])
        self.assertIn("a rehearsal is no evidence of a board", self.owner.said[-1])

    def test_a_step_that_was_asked_for_and_did_not_run_is_never_a_pass(self):
        class Without(ShortChain):
            def atomic_write(self):
                raise benches.Unsupported("the device does not carry the device link")

        self.assertEqual(self.bench_run(chain_class=Without), 1)
        self.assertEqual(self.record["result"], "incomplete")
        self.assertIsNone(self.evidence())
        self.assertIn("atomic-write", " ".join(self.owner.said[-2:]))


    def test_a_record_that_does_not_fit_is_kept_and_is_evidence_of_nothing(self):
        class Wrong(ShortChain):
            def atomic_write(self):
                self.measure(confirmed_by="person")

        self.assertEqual(self.bench_run(chain_class=Wrong), 1)
        self.assertEqual(len(list(self.records.glob("*.refused.json"))), 1)
        self.assertEqual((self.record, self.evidence()), (None, None))


class HoweverItEndsTests(RunCase):
    """The board is left stopped, with no force and every resistor as its profile says, or the run says that it may not be."""

    def signals(self):
        """The signals of this process do what they do in a run, until the test ends."""
        for number in (*ENDS, signal.SIGINT):
            self.addCleanup(signal.signal, number, signal.getsignal(number))
        self.addCleanup(setattr, sys, "stdout", sys.stdout)
        self.addCleanup(setattr, sys, "stderr", sys.stderr)
        end_like_ctrl_c()

    def test_a_second_signal_before_the_release_does_not_skip_it(self):
        """bash sends SIGHUP to its jobs again, and an SSH connection that ends can close the pipe and send one too."""
        class Twice(ShortChain):
            def output_pins(self):
                self.deploy_program("hold")
                self.tester.send("zplc start", wait_for="OK:")
                self.force(0x1000, 1)
                if first is None:
                    self.io.say("a line for a pipe that closed")
                os.kill(os.getpid(), first)
                time.sleep(0)

            def release(self):
                os.kill(os.getpid(), second)
                super().release()

        def say(text):
            self.owner.said.append(text)
            if "a pipe that closed" in text:
                raise BrokenPipeError

        out, err = sys.stdout, sys.stderr
        hangup, kill = signal.SIGHUP, signal.SIGTERM
        for first, second in ((hangup, hangup), (hangup, kill), (kill, hangup), (signal.SIGINT, hangup), (None, hangup)):
            with self.subTest(first=first, second=second):
                self.signals()
                self.assertEqual(self.bench_run("--steps", "output-pins", chain_class=Twice, say=say), 1)
                sys.stdout, sys.stderr = out, err
                self.assertEqual((self.device.state, self.device.forces), ("idle", {}))
                self.assertEqual(self.result("output-pins")[0], "error")
                self.assertEqual(self.result("release")[0], "pass")
                self.assertIn("The board is stopped", self.result("release")[1])

    def test_no_signal_cuts_the_release(self):
        """The run ended by itself, and the board takes a stop only the fourth time: a signal comes in each wait before it."""
        class Release(ShortChain):
            def output_pins(self):
                self.deploy_program("hold")
                self.tester.send("zplc start", wait_for="OK:")
                board, whole = self.tester.ser, self.sleep
                board.defects.add("stop-is-deaf")

                def ring(seconds):
                    whole(seconds)
                    sent.append(number)
                    if len(sent) == 3:
                        board.defects.clear()
                    os.kill(os.getpid(), number)

                self.sleep = ring

        out, err = sys.stdout, sys.stderr
        for number in (signal.SIGHUP, signal.SIGTERM, signal.SIGINT):
            with self.subTest(number=number):
                sent = []
                self.signals()
                self.assertEqual(self.bench_run("--steps", "output-pins", chain_class=Release), 0)
                sys.stdout, sys.stderr = out, err
                self.assertEqual((len(sent), self.result("release")[0]), (3, "pass"))
                self.assertLeftSafe()
        self.assertEqual(self.err.getvalue().count("Stop is in progress"), 3, "and Ctrl+C is told so")

    def test_a_kill_that_comes_while_a_step_stops_its_program_ends_the_run(self):
        """`--keep-going` goes on after a step that failed, but not after a `kill`: no later one would be listened to."""
        class Killed(ShortChain):
            def output_pins(self):
                with self.running("hold"):
                    whole = self.tester.send

                    def send(command, *args, **kw):
                        self.tester.send = whole
                        os.kill(os.getpid(), signal.SIGTERM)
                        return whole(command, *args, **kw)

                    self.tester.send = send
                    raise AssertionError("an output did not go on")

        out, err = sys.stdout, sys.stderr
        self.signals()
        self.assertEqual(self.bench_run("--keep-going", chain_class=Killed), 1)
        sys.stdout, sys.stderr = out, err
        ids = [step["id"] for step in self.record["steps"] if step["result"] in ("pass", "fail")]
        self.assertEqual((ids[-1], self.result("output-pins")[0]), ("release", "error"))
        self.assertIn("an output did not go on", self.result("output-pins")[1])
        self.assertNotIn("internal-analogs", ids, "a step ran after the kill")
        self.assertLeftSafe()

    def test_one_damaged_line_does_not_make_our_board_another_one(self):
        """The shell is silent at first. It comes back with the port, and the first line that says who it is lost some characters."""
        class Damaged(PinBoard):
            mute, hurt = False, False

            def open(self, port):
                self.mute = False
                return super().open(port)

            def write(self, data):
                return len(data) if self.mute and self.is_open and self.there else super().write(data)

            def answer(self, line):
                if self.hurt and line.startswith("zplc sys build"):
                    self.hurt = False
                    return json.dumps({**self.identity, "commit": self.identity["commit"][5:]}) + "\r\n"
                return super().answer(line)

        class Step(ShortChain):
            def output_pins(self):
                self.deploy_program("hold")
                self.tester.send("zplc start", wait_for="OK:")
                self.tester.ser.mute = self.tester.ser.hurt = True
                raise AssertionError("whatever ended the step")

            def not_as_left(self):
                if self.tester.ser.mute:
                    self.sleep(serial_bench.RELEASE_S)  # the try that comes next is the last one
                return super().not_as_left()

        self.assertEqual(self.bench_run("--steps", "output-pins", chain_class=Step, device=Damaged(self.clock)), 1)
        self.assertFalse(self.device.hurt)
        self.assertLeftSafe()

    def test_a_board_that_does_not_say_who_it_is_does_not_answer_for_ours(self):
        """Ours went away with its program running, and another board is at the port now, which never says which image it runs."""
        class Shy(PinBoard):
            def answer(self, line):
                return "" if line.startswith(("zplc sys build", "zplc version")) else super().answer(line)

        class Step(ShortChain):
            def output_pins(chain):  # noqa: N805
                chain.deploy_program("hold")
                chain.tester.send("zplc start", wait_for="OK:")
                self.ours, self.device.there, self.device.is_open = self.device, False, False
                self.device = self.owner.device = Shy(self.clock, commit="e" * 40)
                chain.tester.send("zplc status --json")

        self.assertEqual(self.bench_run("--steps", "output-pins", chain_class=Step), 1)
        self.assertEqual((self.ours.state, self.result("release")[0]), ("running", "fail"))
        self.assertIn("MAY BE RUNNING", self.result("release")[1])
        self.assertIn("does not say which image it is", self.result("release")[1])

    def test_an_end_that_comes_in_the_first_line_of_the_release_does_not_skip_it(self):
        class Early(ShortChain):
            tries = 0

            def output_pins(self):
                self.deploy_program("hold")
                self.tester.send("zplc start", wait_for="OK:")
                raise AssertionError("whatever ended the step")

            def let_go(self):
                self.tries += 1
                if self.tries == 1:
                    raise KeyboardInterrupt
                super().let_go()

        self.bench_run("--steps", "output-pins", chain_class=Early)
        self.assertLeftSafe()
        self.assertEqual([step["id"] for step in self.record["steps"]].count("release"), 1)

    def interrupt_at(self, seconds):
        start, armed = self.clock.ms / 1000, [True]

        def slept(now):
            if armed and now - start >= seconds:
                armed.clear()
                raise KeyboardInterrupt

        self.slept = slept

    def test_ctrl_c_in_the_middle_of_a_step(self):
        self.interrupt_at(120)
        self.assertEqual(self.bench_run("--steps", "scan-jitter-10min"), 1)
        self.assertEqual(self.result("scan-jitter-10min")[0], "error")
        self.assertLeftSafe()

    def test_ctrl_c_with_a_force_and_a_resistor_on(self):
        class Cut(ShortChain):
            def output_pins(self):
                self.deploy_program("hold")
                self.tester.send("zplc start", wait_for="OK:")
                self.force(0x1000, 1)
                self.pull("DI0", "down")
                assert self.tester.ser.forces and self.tester.ser.pulled
                raise KeyboardInterrupt

        self.bench_run(chain_class=Cut)
        self.assertEqual(self.steps["input-pins"]["result"], "skipped")
        self.assertLeftSafe()

    def test_ctrl_c_between_two_steps_still_writes_the_record(self):
        class Cut(ShortChain):
            def not_run(self, *args):
                raise KeyboardInterrupt

        self.assertEqual(self.bench_run("--steps", "output-pins", chain_class=Cut), 1)
        self.assertEqual(self.record["result"], "fail")
        self.assertLeftSafe()

    def test_a_port_that_does_not_close_does_not_lose_the_record(self):
        class Stuck(ShortChain):
            def scan_jitter(self):
                self.tester.close = mock.Mock(side_effect=OSError("gone"))

        self.assertEqual(self.bench_run("--steps", "scan-jitter-10min", chain_class=Stuck), 0)
        self.assertEqual(self.record["result"], "pass")

    def test_an_error_that_nobody_expected(self):
        class Broken(ShortChain):
            def output_pins(self):
                self.deploy_program("hold")
                self.tester.send("zplc start", wait_for="OK:")
                return {}["nothing"]

        self.assertEqual(self.bench_run(chain_class=Broken), 1)
        self.assertEqual(self.result("output-pins")[0], "error")
        self.assertLeftSafe()

    def test_a_terminal_that_goes_away(self):
        """Over SSH the pipe of the output closes with the connection, and no signal comes: the next line that is printed fails."""
        def say(text):
            self.owner.said.append(text)
            if "output-pins" in text:
                raise BrokenPipeError

        out, err = sys.stdout, sys.stderr
        try:
            self.assertEqual(self.bench_run(say=say), 1)
        finally:
            sys.stdout, sys.stderr = out, err
        self.assertEqual(self.record["result"], "fail")
        self.assertEqual((self.device.state, self.device.forces), ("idle", {}))

    def test_a_port_that_goes_away_and_comes_back(self):
        class Lost(ShortChain):
            def output_pins(self):
                self.deploy_program("hold")
                self.tester.send("zplc start", wait_for="OK:")
                self.force(0x1000, 1)
                self.tester.ser.is_open = False
                self.tester.send("zplc status --json")

        self.assertEqual(self.bench_run(chain_class=Lost), 1)
        self.assertLeftSafe()

    def test_a_shell_that_answers_again_when_its_port_was_opened_once_more_is_stopped(self):
        """A print that is stuck: nothing answers until the port is opened again, and then only after some seconds. The first try
        takes 25 s of the 30, and more when `slow`: the port that came back still gets its stop."""
        class Stuck(PinBoard):
            mute, late = False, 0.0

            def open(self, port):
                if self.mute:
                    self.mute, self.late = False, self.now() + back_after * 1000
                return super().open(port)

            def write(self, data):
                gone = not (self.is_open and self.there)
                return len(data) if not gone and (self.mute or self.now() < self.late) else super().write(data)

        class Step(ShortChain):
            def output_pins(self):
                self.deploy_program("hold")
                self.tester.send("zplc start", wait_for="OK:")
                self.tester.ser.mute = True
                raise AssertionError("whatever ended the step")

            def not_as_left(self):
                if self.tester.ser.mute and slow:
                    self.sleep(slow)
                return super().not_as_left()

        for back_after, slow in ((0, 0), (1.5, 0), (3, 0), (4.5, 0), (4.5, 20)):
            with self.subTest(back_after=back_after, slow=slow):
                self.assertEqual(self.bench_run("--steps", "output-pins", chain_class=Step, device=Stuck(self.clock)), 1)
                self.assertLeftSafe()
                self.assertEqual(self.result("release")[0], "pass")

    def test_a_port_that_never_comes_back_says_that_the_program_may_be_running(self):
        class Lost(ShortChain):
            def output_pins(self):
                self.tester.ser.there = False
                self.tester.send("zplc status --json")

        self.assertEqual(self.bench_run(chain_class=Lost), 1)
        self.assertEqual(self.result("release")[0], "fail")
        self.assertIn("THE PROGRAM MAY BE RUNNING", self.result("release")[1])

    def test_a_board_that_is_not_as_it_must_be_left_is_told(self):
        for defect, words in (("force-stuck", "1 forces are left"), ("stop-is-deaf", "the board says that it is running")):
            with self.subTest(defect=defect):
                self.device = None
                self.bench_run("--steps", "output-pins", "--keep-going", defects=(defect,))
                self.assertEqual(self.record["result"], "fail")
                self.assertEqual(self.result("release")[0], "fail")
                self.assertIn(words, self.result("release")[1])

    def test_an_input_or_a_pin_that_is_not_as_it_must_be_left_is_told(self):
        for defect, unread, words in (
            ("resistor-stays", [], "DI0: the resistor is not the one of the profile"),
            ("none", ["DO0"], "the pin of an output cannot be read"),
        ):
            with self.subTest(words=words):
                class Left(ShortChain):
                    def output_pins(self):
                        with self.running("hold"):
                            self.pull("DI0", "down") if defect == "resistor-stays" else None
                        self.tester.ser.unread = unread

                self.assertEqual(self.bench_run("--steps", "output-pins", chain_class=Left, defects=(defect,)), 1)
                self.assertEqual(self.result("output-pins")[0], "pass")
                self.assertEqual(self.result("release"), ("fail", self.owner.said[-3]))
                self.assertIn(words, self.owner.said[-3])
                self.assertIn("MAY BE RUNNING", self.owner.said[-3])

    def test_another_board_at_the_port_is_not_touched(self):
        """The one that ran is gone, and another one with the same identifiers was connected: not one command that changes it."""
        case = self

        class Swapped(ShortChain):
            def output_pins(self):
                case.other = PinBoard(case.clock, commit="e" * 40)
                case.device = case.owner.device = case.other
                self.reconnect()

        self.assertEqual(self.bench_run(chain_class=Swapped), 1)
        self.assertIn("another board", self.result("output-pins")[1])
        self.assertEqual([c for c in self.other.commands if CHANGES.match(c)], [])
        self.assertIn("MAY BE RUNNING", self.result("release")[1])

    def test_another_board_gets_no_stop_from_a_step_that_opens_the_port_again(self):
        """What the fixtures and the plant mode do when they end: a first try that fails, and then the port once more."""
        case = self

        class Swapped(ShortChain):
            def fixture_step(self):
                self.deploy_program("hold")
                self.tester.send("zplc start", wait_for="OK:")
                case.device.there = case.device.is_open = False
                case.other = PinBoard(case.clock, commit="e" * 40)
                case.device = case.owner.device = case.other
                case.stopped = leave_stopped(self.tester, self.tester.again)

        self.bench_run(chain_class=Swapped)
        self.assertFalse(self.stopped, "nobody confirmed that the program of this run is stopped")
        self.assertIn("zplc sys build --json", self.other.commands)
        self.assertEqual([c for c in self.other.commands if CHANGES.match(c)], [])

    def test_the_board_of_the_run_gets_its_stop_also_when_it_does_not_say_who_it_is(self):
        """Silence is not another board. Its shell takes what was typed only `late` seconds after the port was opened, or it
        answers all but who it is (None): the stop goes, and soon."""
        class Shy(PinBoard):
            shy, busy = False, 0.0

            def open(self, port):
                if self.shy and not self.busy:
                    self.busy = self.now() + (late or 0) * 1000
                return super().open(port)

            def write(self, data):
                self.typed.append(data)
                if not self.is_open or self.now() >= self.busy:
                    self.take()
                return len(data)

            def take(self):
                while self.typed:
                    super().write(self.typed.pop(0))

            @property
            def in_waiting(self):
                if self.is_open and self.now() >= self.busy:
                    self.take()
                return super().in_waiting

            def answer(self, line):
                return "" if self.shy and late is None and re.search(r"sys build|version", line) else super().answer(line)

        class Step(ShortChain):
            def output_pins(self):
                self.deploy_program("hold")
                self.tester.send("zplc start", wait_for="OK:")
                board, self.tester.ser.shy, self.tester.ser.is_open = self.tester.ser, True, False
                if through == "again":
                    began = board.now()
                    assert leave_stopped(self.tester, self.tester.again)
                    assert board.state != "running" and board.now() - began < 10_000, board.now() - began
                self.tester.send("zplc status --json")  # through the port that was closed: the step ends here

        for through in ("again", "release"):
            for late in (None, 0.5, 4, 8):
                with self.subTest(through=through, late=late):
                    device = Shy(self.clock)
                    device.typed = []
                    self.bench_run("--steps", "output-pins", chain_class=Step, device=device)
                    self.assertIn("the port is gone", self.result("output-pins")[1])
                    if late is not None:
                        self.assertLeftSafe()
                        continue
                    self.assertEqual((self.device.state, self.device.forces, self.device.pulled), ("idle", {}, None))
                    self.assertEqual(self.result("release")[0], "fail", "it is stopped, and nobody can say that it is ours")
                    self.assertIn("does not say which image it is", self.result("release")[1])

    def test_another_board_that_is_slow_to_start_does_not_answer_for_ours(self):
        """Ours went away with its program running. The other one says well who it is, but only 7 s after its port was opened."""
        class Slow(PinBoard):
            ready = None

            def open(self, port):
                self.ready = self.ready or self.now() + 7000
                return super().open(port)

            def write(self, data):
                return super().write(data) if self.now() >= self.ready else len(data)

        class Step(ShortChain):
            def output_pins(chain):  # noqa: N805
                chain.deploy_program("hold")
                chain.tester.send("zplc start", wait_for="OK:")
                self.ours, self.device.there, self.device.is_open = self.device, False, False
                self.device = self.owner.device = Slow(self.clock, commit="e" * 40)
                chain.tester.send("zplc status --json")

            def ends_run(self, step_id):
                return True

        self.assertEqual(self.bench_run("--steps", "output-pins", chain_class=Step), 1)
        self.assertEqual((self.ours.state, self.result("release")[0]), ("running", "fail"))
        self.assertIn("MAY BE RUNNING", self.result("release")[1])


class FlashTests(RunCase):
    """The one command that writes an image: on the one board that matches, and it is no part of a run."""

    def flash(self, board="esp32s3_devkitc", others=(), code=0, exception=EXCEPTION, esptool=object(), folder=None):
        self.device = PinBoard(self.clock, board)
        self.owner, self.launched = Owner(self.clock, self.device), []
        self.owner.others = list(others)
        made = benches.SerialBench
        bench = lambda *given, **kw: made(*given, **kw, lister=self.owner.lister)  # noqa: E731
        bench.HANDS = made.HANDS

        def launch(command, **_):
            self.launched.append(command)
            if isinstance(code, BaseException):
                raise code
            return mock.Mock(returncode=code)

        args = serial_bench.parse(["flash", board, *(f"--{key}={value}" for key, value in (exception or {}).items())])
        with mock.patch.object(benches, "SerialBench", bench), mock.patch("importlib.util.find_spec", lambda name: esptool):
            return serial_bench.flash(args, self.owner.say, folder or MadeFolder(self.root), launch=launch, check_serial=lambda *_: None)

    def test_it_writes_the_image_of_the_folder_on_the_one_port(self):
        self.assertEqual(self.flash(), 0)
        (command,) = self.launched
        self.assertEqual(command[1:-1], ["-m", "esptool", "--chip", "esp32s3", "--port", "/dev/ttyACM0", "write-flash", "0x0"])
        self.assertEqual(Path(command[-1]).name, "esp32s3_devkitc.bin")

    def test_with_two_ports_or_none_it_writes_nothing(self):
        for others, words in (([("/dev/ttyACM1", *USB["esp32s3_devkitc"], "")], "more than one port"), (None, "no port")):
            with self.subTest(words=words):
                if others is None:
                    with mock.patch.object(Owner, "lister", lambda _: []):
                        self.assertEqual(self.flash(), 2)
                else:
                    self.assertEqual(self.flash(others=others), 2)
                self.assertEqual(self.launched, [])
                self.assertIn(words, self.err.getvalue())

    def test_what_else_it_refuses(self):
        self.assertEqual(self.flash(exception=None), 2)
        self.assertEqual(self.launched, [])
        self.assertEqual(self.flash(esptool=None), 2)
        self.assertIn("esptool", self.err.getvalue())
        self.assertEqual(self.flash(board="rpi_pico"), 2)
        self.assertIn("BOOTSEL", self.err.getvalue())
        folder = MadeFolder(self.root)
        (self.root / "images/esp32s3_devkitc.bin").write_bytes(b"another image")
        self.assertEqual(self.flash(folder=folder), 2)
        self.assertEqual(self.launched, [])

    def test_a_write_that_failed_is_not_a_board_that_was_written(self):
        self.assertEqual(self.flash(code=2), 1)
        self.assertIn("NOT WRITTEN", self.owner.said[-1])
        self.assertEqual(self.flash(code=KeyboardInterrupt()), 1)
        self.assertIn("NOT WRITTEN", self.owner.said[-1])


def built(directory: Path, board: str, **identity) -> Path:
    """A west build directory, as far as `pack` looks into one."""
    says = {"COMMIT": COMMIT, "DIRTY": "0", "OPTIONS_HASH": "126d7c2b", "OPTIONS": OPTIONS, **identity}
    for name, text in (
        ("modules/zplc/zplc_generated/zplc_fw_identity.h", "".join(f'#define ZPLC_FW_{key} {value if key == "DIRTY" else json.dumps(value)}\n' for key, value in says.items())),
        ("zephyr/.config", f'CONFIG_BOARD_TARGET="{BOARDS[board]["zephyr_board"]}"\nCONFIG_USB_DEVICE_STACK=y\n'),
        ("zephyr/include/generated/zephyr/version.h", '#define KERNEL_VERSION_STRING "4.5.1"\n'), ("zephyr/zephyr.uf2", "an image"), ("zephyr/zephyr.bin", "an image"),
    ):
        (directory / name).parent.mkdir(parents=True, exist_ok=True)
        (directory / name).write_text(text)
    return directory


class PackCase(Quiet):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.work = Path(work.name)

    def pack(self, *argv, state=None):
        args = serial_bench.parse(["pack", "--out", str(self.work / "folder"), *argv])
        looks = iter(state if isinstance(state, list) else [state or {"commit": COMMIT, "dirty": False}] * 2)
        return serial_bench.pack(args, say=lambda _: None, state=lambda: next(looks))


class PackTests(PackCase):
    def test_it_is_made_only_of_one_clean_commit(self):
        good = f"rpi_pico={built(self.work / 'good', 'rpi_pico')}"
        for argv, state, words in (
            ((good,), {"commit": COMMIT, "dirty": True}, "the tree has changes"), ((good,), {"commit": None, "dirty": None}, "the tree has changes"), ((good,), {"commit": "e" * 40, "dirty": False}, "was built from"),
            ((f"rpi_pico={built(self.work / 'dirty', 'rpi_pico', DIRTY='1')}",), None, "with changes"),
            ((f"rpi_pico={built(self.work / 'shipped', 'rpi_pico', OPTIONS='RETAIN_PERSIST=y')}",), None, "not the HIL image"),
            ((f"another={self.work}",), None, "no image is called another"),
        ):
            with self.subTest(words=words):
                self.assertEqual(self.pack(*(f"--build={item}" for item in argv), state=state), 2)
                self.assertIn(words, self.err.getvalue())
                self.assertFalse((self.work / "folder").exists(), "a folder that was refused is not left half made")


    def test_a_tree_that_changed_while_it_was_made_is_refused(self):
        """The builds take minutes, and the scripts are copied after them: what is in the folder is of one commit, or there is none."""
        clean, good = {"commit": COMMIT, "dirty": False}, f"--build=rpi_pico={built(self.work / 'good', 'rpi_pico')}"
        with mock.patch.object(hil_steps, "compile_program", fake_compile), mock.patch.object(hil_steps, "compile_file", lambda *_: [1]):
            for after in ({"commit": COMMIT, "dirty": True}, {"commit": "e" * 40, "dirty": False}, {"commit": None, "dirty": None}):
                with self.subTest(after=after):
                    self.assertEqual(self.pack(good, state=[clean, after]), 2)
                    self.assertIn("changed while the folder was made", self.err.getvalue())
                    self.assertFalse((self.work / "folder").exists())
            self.assertEqual(self.pack(good, state=[clean, clean]), 0, self.err.getvalue())
        self.assertEqual(serial_bench.Folder(self.work / "folder").problems(), [])

    def test_a_folder_that_could_not_be_made_whole_is_not_there(self):
        good = f"--build=rpi_pico={built(self.work / 'good', 'rpi_pico')}"
        with (mock.patch.object(hil_steps, "compile_program", fake_compile), mock.patch.object(hil_steps, "compile_file", lambda *_: [1]),
              mock.patch.object(serial_bench, "FILES", (*serial_bench.FILES, "tools/hil/a_file_that_is_gone.py"))):
            self.assertEqual(self.pack(good), 2)
        self.assertFalse((self.work / "folder").exists())


@unittest.skipUnless(HIL_SIM, "needs ZPLC_FIRMWARE_HIL_SIM: the application with CONFIG_ZPLC_HIL_PINS (run.sh app-native), and the compiler")
class WholeRunOnTheApplicationTests(PackCase):
    """The folder alone, on a computer with Python and pyserial and nothing else, against the firmware application itself."""

    def command(self, sim, *argv) -> dict:
        """What starts a run of the folder, with neither the compiler nor git on its path."""
        script = str(self.work / "folder/tools/hil/serial_bench.py")
        return {"args": [sys.executable, script, "run", "rpi_pico", "--rehearse", os.ttyname(sim.fd), *argv], "text": True, "cwd": "/", "env": {"PATH": str(self.work), "HOME": str(self.work)}}

    def test_the_folder_runs_every_step_and_its_record_is_no_evidence_of_a_board(self):
        self.assertEqual(self.pack(f"--build=rpi_pico={built(self.work / 'build', 'rpi_pico')}"), 0, self.err.getvalue())
        folder = self.work / "folder"
        self.assertEqual(serial_bench.Folder(folder).problems(), [])
        text = "".join(path.read_text(errors="replace") for path in folder.rglob("*") if path.is_file())
        self.assertNotIn(str(Path.home()), text)
        before = {path for path in folder.rglob("*")}
        sim = NativeSim(Path(HIL_SIM), self.work / "flash.bin")
        sim.start()
        try:
            sim.adc(3, 2068)  # 5.0 V of supply, and 28 degrees
            sim.adc(4, 876)
            done = subprocess.run(**self.command(sim, "--jitter-s", "3", "--frames", "200", "--deploys", "2"), capture_output=True, timeout=900)
            self.assertEqual(sim.outputs(), 0, "and every emulated pin is off")
        finally:
            sim.stop()
        self.assertEqual(done.returncode, 0, done.stdout[-3000:] + done.stderr[-2000:])
        self.assertIn("The board is stopped, with no force left", done.stdout)
        after = {path for path in folder.rglob("*")} - before
        self.assertEqual({path.relative_to(folder).parts[0] for path in after}, {"records"}, "a run leaves its records in the folder and nothing else")
        self.assertEqual(serial_bench.Folder(folder).problems(), [], "and the folder can run another board")

        (path,) = [path for path in (folder / "records").glob("*.json") if path.name.count(".") == 1]
        record = json.loads(path.read_text())
        self.assertEqual((record["result"], record["evidence"], record["evidence_level"], record["emulator"]["name"]), ("pass", "emulated", "emulated", "zephyr native_sim"))
        self.assertEqual(hil_record.validate(record), [])
        results = {step["id"]: step["result"] for step in record["steps"]}
        not_here = {"flash", "power-cycle-retain", "input-on-board", "overrun-fault-outputs-off", "watchdog-reset-time", *(name for name, *_ in serial_bench.SerialChain.NOT_HERE)}
        self.assertEqual({name for name, result in results.items() if result != "pass"}, not_here)

        self.assertEqual(list((folder / "records").glob("*.evidence.json")), [])
        self.assertTrue(hil_record.validate({**record, "evidence": "serial-hil", "evidence_level": "serial-hil"}), "with its level edited it is refused")
        (plant,) = (folder / "records").glob("*.plant-io.json")
        plant = json.loads(plant.read_text())
        self.assertEqual((plant["level"], validate_plant_io_evidence.problems_of(plant, "native-sim")), ("native-sim", []))
        for level in ("serial-hil", "hil"):
            self.assertTrue(validate_plant_io_evidence.problems_of(plant, level))
            self.assertTrue(validate_plant_io_evidence.problems_of({**plant, "level": level}, level))

    def test_whatever_ends_the_process_the_board_is_left_stopped(self):
        """With a program running and a force on an output: a `kill`, a terminal that closes, Ctrl+C, and an output pipe that goes away with its SSH connection."""
        self.assertEqual(self.pack(f"--build=rpi_pico={built(self.work / 'build', 'rpi_pico')}"), 0, self.err.getvalue())
        ends = (signal.SIGTERM, signal.SIGHUP, signal.SIGINT, None)
        runs = []
        for number in range(len(ends)):  # side by side, each on a simulator of its own
            sim = NativeSim(Path(HIL_SIM), self.work / f"flash{number}.bin")
            sim.start()
            self.addCleanup(sim.stop)
            argv = self.command(sim, "--steps", "ninth-force,atomic-write", "--out", str(self.work / f"records{number}"))
            runs.append((sim, subprocess.Popen(**argv, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)))
        for _, run in runs:
            for line in run.stdout:
                if line.startswith("ninth-force:"):
                    break
        time.sleep(5)  # the force of DO0 is set, and the step waits for the end of its session
        for (_, run), end in zip(runs, ends):
            self.assertIsNone(run.poll())
            run.stdout.close() if end is None else run.send_signal(end)
            if end == signal.SIGHUP:
                run.send_signal(end)  # bash sends it to its jobs again
        for number, ((sim, run), end) in enumerate(zip(runs, ends)):
            with self.subTest(end=end):
                run.wait(90)
                run.stdout.close()
                self.assertNotEqual(run.returncode, 0)
                self.assertEqual(sim.outputs(), 0)
                self.assertIn('"state":"idle"', sim.command("zplc status --json", "stats"))
                self.assertIn('"count":0', sim.command("zplc dbg force list --json", "count").replace(" ", ""))
                (path,) = (self.work / f"records{number}").glob("*.json")
                record = json.loads(path.read_text())
                steps = {step["id"]: step for step in record["steps"]}
                self.assertIn("force set 0x1000", next(log["text"] for log in record["logs"] if log["name"] == "shell").replace('"', ""))
                self.assertEqual((record["result"], steps["release"]["result"]), ("fail", "pass"))
                # a pipe that went away is noticed at the next line, which is the one that ends the step
                self.assertEqual(steps["ninth-force"]["result"], "error" if end else "pass", steps["ninth-force"])
                self.assertNotEqual(steps.get("atomic-write", {}).get("result"), "pass", "and nothing ran after it")


if __name__ == "__main__":
    unittest.main()
