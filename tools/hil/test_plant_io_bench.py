#!/usr/bin/env python3
"""plant_io_bench.py and validate_plant_io_evidence.py on a Python fake of the board (no port, no hardware).

The fake engine answers the plant messages as the firmware contract says (plan-m6 R-M6-1 to R-M6-7): ENTER is refused
with RANGE when the response cannot fit the negotiated payload, frames from another session answer STATE, an exit raised
in the scan arrives as EVT_PLANT_EXIT, and `late` counts scans that found no new frame. Its bytes are checked against
tools/contract/plant_vectors.json. A fake that claims to be a serial port here is a stand-in for the logic; no evidence
file made on it means anything about a board.
"""
import hashlib
import io
import json
import os
import re
import signal
import socket
import struct
import sys
import tempfile
import threading
import time
import unittest
import zlib
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

os.environ["ZPLC_HIL_FORBID_SERIAL"] = "1"  # a tripwire: nothing in this test run may open a port

import plant_io_bench as bench  # noqa: E402
import validate_plant_io_evidence as validator  # noqa: E402
import hil_record  # noqa: E402
from hil_devices import ShellDevice  # noqa: E402
from hil_ports import DeviceRefused, PortError, require_board_serial_port  # noqa: E402
from hil_record import IDENTITY_KEYS  # noqa: E402
import inspect_zplc  # noqa: E402
import zplc_contract as contract  # noqa: E402
from zplc_tester import ZPLCTester  # noqa: E402

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
BOARDS = {b["ide_id"]: b for b in json.loads((ROOT / "firmware/app/boards/boards.json").read_text())}
COMMIT = hil_record.repository_state()["commit"]
VECTORS = {v["name"]: v for v in json.loads((HERE.parents[0] / "contract" / "plant_vectors.json").read_text())["vectors"]}
proto, DEF, MSG, ERR = bench.proto, bench.DEFINITION, bench.MSG, {v: k for k, v in bench.ERR.items()}


def container(code: bytes, identity_first=True) -> bytes:
    """A .zplc file with one CODE segment and its identity: first as the compiler of 2.1 writes it, last as the one of 2.0.x."""
    build = ("BUILD", struct.pack("<I", zlib.crc32(code) or 1))
    segments = [build, ("CODE", code)] if identity_first else [("CODE", code), build]
    table = b"".join(struct.pack(contract.SEGMENT_ENTRY_STRUCT, contract.SEGMENT_TYPE[name], 0, len(body)) for name, body in segments)
    rest = table + b"".join(body for _, body in segments)
    fields = (len(code), 4, 0, 2, contract.ZPLC_DRAFT_COUNTER)
    header = lambda crc: struct.pack(contract.HEADER_STRUCT, contract.ZPLC_MAGIC, 1, 0, 0, crc, *fields)  # noqa: E731
    sealed = header(0)[: contract.CRC_OFFSET] + header(0)[contract.CRC_OFFSET + contract.CRC_SIZE :] + rest
    return header(zlib.crc32(sealed)) + rest


PROGRAM = container(b"echo-program-bytes")


PLANT_S, SESSION_S = 0.5, 30  # the board leaves the plant mode, and ends the session, this long after the last frame or request


class Clock:
    """Time that only the bench's own pauses and the person move, so a person who takes 40 s takes no real time."""

    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now

    def sleep(self, seconds):
        self.now += seconds
        if threading.current_thread() is not threading.main_thread():
            time.sleep(0)  # frames that go on while a question is open: let the person's thread see the time

    def person_takes(self, seconds):
        end = self.now + seconds
        while threading.active_count() > 1 and self.now < end:
            time.sleep(0.0001)
        self.now = max(self.now, end)  # nobody sends frames: the time passes all the same


class FakeBoard(ShellDevice):
    """A board behind a shell: the framed link in `zplc link` lines, `zplc sched status --json` and a peek of the output image."""

    kind = "serial"

    def __init__(self, program=PROGRAM, enter_status=0, exit_after=None, stale_session=False, powered_by_usb=False):
        super().__init__()
        self.size, self.asked = len(program), []
        self.crc, self.enter_status, self.exit_after, self.stale = zlib.crc32(program) & 0xFFFFFFFF, enter_status, exit_after, stale_session
        self.running, self.active, self.mirror, self.frames, self.applied, self.image = True, False, 0, 0, 0, b"\x00\x00"
        self.plugged, self.pull_in, self.event_sequence = True, None, 0
        self.deaf = False  # answers nothing
        self.clock = Clock()
        self.fails, self.seen = {}, {}  # what happens at the nth message of a name: "gone", "silent", "late" or "ctrl-c"
        self.between = None  # what another connection does between the two reads of the program
        self.away = 0  # how many times the port cannot be opened after it went away
        self.generation, self.last_frame, self.last_request, self.cut = 1, 0.0, 0.0, "port"
        self.capabilities = bench.CAP_PLANT | bench.CAP_PROGRAM_IDENTITY
        # the board's own clock (`uptime_ms` of `zplc sys info --json`); a board powered by the cable restarts when it comes back
        self.powered_by_usb, self.booted, self.mirror_at_pull = powered_by_usb, self.clock() - 120.0, None
        self.echo_mismatch = False
        self.identity = {**dict.fromkeys(IDENTITY_KEYS, 0), "version": "2.1.0-test", "commit": COMMIT, "dirty": False,
                         "board": BOARDS["esp32s3_devkitc"]["zephyr_board"], "options": "none", "options_hash": "x"}

    # the person's hands ---------------------------------------------------------------------------
    def pull_cable(self):
        self.mirror_at_pull = self.mirror
        self.plugged, self.running, self.active, self.image, self.mirror = False, False, False, b"\x00\x00", 0

    def plug(self):
        self.plugged = True
        if self.powered_by_usb:
            self.booted = self.clock()

    def write(self, data):
        if not self.plugged:
            raise OSError("the port is gone")
        if self.pull_in is not None and b"zplc link" in data:
            self.pull_in -= 1
            if self.pull_in <= 0:
                self.pull_cable()
                if self.cut == "silence":
                    self.plugged, self.deaf, self.pull_in = True, True, None
                    return len(data)
                raise OSError("the port is gone")
        name = self.name_of(data)
        self.seen[name] = self.seen.get(name, 0) + 1
        what = self.fails.get((name, self.seen[name]))
        self.clock.now += 1.5 if what == "late" else 0  # the board works before it answers
        count = super().write(data)
        if what == "gone":  # the board took it, and then its port went away
            self.plugged = False
            raise OSError("the port is gone")
        if what == "ctrl-c":
            raise KeyboardInterrupt
        if what == "silent":
            self._rx.clear()
        return count

    @staticmethod
    def name_of(data):
        frame = re.search(rb"zplc link ([0-9a-f]+)", data)
        if not frame:
            return data.decode().splitlines()[0].strip().lstrip("\x15")
        decoder = proto.Decoder(DEF, 512)
        decoder.push(bytes.fromhex(frame.group(1).decode()))
        return {v: k for k, v in MSG.items()}[decoder.frames[0]["message"]]

    # the shell ----------------------------------------------------------------------------------------
    def handle(self, line):
        if self.active and self.clock() - self.last_frame > PLANT_S:  # no frame in time: the mode ends and the program stops
            self.active, self.running, self.image, self.mirror = False, False, b"\x00\x00", 0
        if line.startswith("zplc link "):
            decoder = proto.Decoder(DEF, 512)
            decoder.push(bytes.fromhex(line.split()[2]))
            return "".join(f"ZF:{frame.hex()}\r\n" for frame in self.link(decoder.frames[0])) if not self.deaf else ""
        if line == "zplc version":
            return "ZPLC 2.1.0-test\r\n"
        if line == "zplc sys build --json":
            return json.dumps(self.identity) + "\r\n"
        if line == "zplc sys info --json":
            return '{"uptime_ms":%d}\r\n' % ((self.clock() - self.booted) * 1000)
        if line.startswith("zplc sys"):
            return ""
        if line == "zplc stop":
            self.running = self.active = False
            return "OK: Scheduler stopped\r\n"
        if line in ("zplc sched status --json", "zplc status --json"):
            if self.between:
                happens, self.between = self.between, None
                happens(self)
            return '{"state":"%s"}\r\n' % ("running" if self.running else "idle")
        if line.startswith("zplc dbg peek"):
            return self.dump(self.image, 0x1000)
        return "ERROR: unknown\r\n"

    def reply(self, frame, status, body=b""):
        return proto.encode_frame(DEF, 1, frame["message"], frame["sequence"], bytes([status]) + body)

    def link(self, frame):
        name = {v: k for k, v in MSG.items()}[frame["message"]]
        payload = frame["payload"]
        self.asked.append(name)
        if name not in ("HELLO", "SESSION_OPEN") and self.clock() - self.last_request > SESSION_S:
            return [self.reply(frame, ERR["NO_SESSION"])]
        self.last_request = self.clock()
        if name in ("PLANT_ENTER", "PLANT_FRAME"):
            self.last_frame = self.clock()
        if name == "HELLO":
            return [self.reply(frame, 0, struct.pack("<BBHIBBHB", 1, 1, 512, self.capabilities, 0, 0, 30, 0))]
        if name == "SESSION_OPEN":
            return [self.reply(frame, 0, struct.pack("<IHB", 7, 30, 0))]
        if name == "EVENTS_SET":
            return [self.reply(frame, 0)]
        if name == "PROGRAM_INFO":
            return [self.reply(frame, 0, struct.pack("<BIII", 1, self.size, self.crc, self.generation))]
        if name == "RUN":
            self.running = True
            return [self.reply(frame, 0, b"\x01")]
        if name == "PLANT_ENTER":
            if self.enter_status:
                return [self.reply(frame, self.enter_status)]
            self.active = True
            return [self.reply(frame, 0, struct.pack("<HHHBH", 1, 7, 1, 32, 500))]
        if name == "PLANT_MIRROR":
            if not self.active:
                return [self.reply(frame, ERR["STATE"])]
            self.mirror = payload[0]
            return [self.reply(frame, 0, bytes([self.mirror]))]
        if name == "PLANT_EXIT":
            self.active, self.running, self.image = False, False, b"\x00\x00"
            return [self.reply(frame, 0, struct.pack("<BIHH", 0, self.frames, 0, 0))]
        if name == "PLANT_FRAME":
            if not self.active or self.stale:
                return [self.reply(frame, ERR["STATE"])]
            plant_id, seq = struct.unpack_from("<HI", payload, 0)
            self.frames, self.applied = self.frames + 1, seq
            self.image = bytes([payload[6] & 3, 0])  # the echo program: IPI 0.0 and 0.1 to OPI 0.0 and 0.1
            reported = self.image[0] ^ (1 if self.echo_mismatch else 0)
            out = [self.reply(frame, 0, struct.pack("<IIBHHB", seq, self.frames, self.mirror, 0, 0, reported))]
            if self.exit_after is not None and self.frames >= self.exit_after:
                self.active, self.running = False, False
                self.event_sequence += 1
                out.append(proto.encode_frame(DEF, 2, bench.EVT["EVT_PLANT_EXIT"], self.event_sequence, struct.pack("<BI", 1, self.frames)))
            return out
        return [self.reply(frame, ERR["UNKNOWN_MESSAGE"])]


class Person:
    """A person at the keyboard: types the board id, confirms (or not), pulls and replugs the cable."""

    def __init__(self, board, device, says=("yes", "yes", "yes", "yes"), takes=0.0, meanwhile=None):
        self.board, self.device, self.says, self.prompts = board, device, list(says), []
        self.takes, self.meanwhile = takes, meanwhile or {}  # seconds at every question; what happens while a question is open

    def __call__(self, prompt):
        self.prompts.append(prompt)
        for words, happens in self.meanwhile.items():
            if words in prompt and "board id" in prompt:
                happens(self.device)
        if "board id" in prompt:
            return self.board
        self.device.clock.person_takes(self.takes)
        for words, happens in self.meanwhile.items():
            if words in prompt:
                happens(self.device)
        if "Plug the cable" in prompt:
            self.device.deaf = False
            if self.device.away:
                self.device.plugged = False
            else:
                self.device.plug()
            return ""
        answer = self.says.pop(0)
        if "pull the cable" in prompt and answer == "yes":
            self.device.pull_in = 3  # the cable goes out three frames later
        return answer


class QuietCase(unittest.TestCase):
    def run(self, result=None):
        with redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
            return super().run(result)


class BenchCase(QuietCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.program = Path(self.dir.name) / "echo.zplc"
        self.program.write_bytes(PROGRAM)
        self.out = Path(self.dir.name) / "evidence.json"

    def argv(self, *extra, frames="30"):
        return ["--board", "esp32s3_devkitc", "--transport", "usb-serial", "--program", str(self.program), "--frames", frames,
                "--frame-ms", "1", "--phase-s", "0.01", "--response-timeout-ms", "200", "--out", str(self.out), *extra]

    def run_bench(self, device=None, person=None, tty=True, extra=(), check_device=lambda kind, path: None, **kwargs):
        device = device or FakeBoard()
        opened = []

        def open_tester():
            opened.append(1)
            if not device.plugged:
                if device.away:
                    device.away -= 1
                    raise PortError("no port matches the board")
                device.plugged = True
            return ZPLCTester(transport=device)

        person, self.said = person or Person("esp32s3_devkitc", device), []
        code = bench.main(self.argv(*extra, **kwargs), is_tty=tty, ask=person, open_tester=open_tester, clock=device.clock, sleep=device.clock.sleep,
                          say=lambda text: self.said.append(str(text)), check_device=check_device)
        return code, opened, person

    def evidence(self):
        return json.loads(self.out.read_text())


class StartRulesTests(BenchCase):
    def test_refuses_without_a_tty(self):
        code, opened, _ = self.run_bench(tty=False)
        self.assertEqual((code, opened, self.out.exists()), (2, [], False))

    def test_refuses_when_the_typed_board_id_differs(self):
        device = FakeBoard()
        code, opened, _ = self.run_bench(device, Person("rpi_pico", device))
        self.assertEqual((code, opened, self.out.exists()), (2, [], False))

    def test_a_fake_device_cannot_make_hil_evidence(self):
        device = FakeBoard()
        device.kind = "fake"
        with redirect_stderr(io.StringIO()) as errors:
            code, opened, _ = self.run_bench(device, check_device=require_board_serial_port)
        self.assertEqual((code, len(opened), self.out.exists()), (2, 1, False))
        self.assertIn("fake", errors.getvalue())
        self.assertEqual(device.asked, [])

    def test_the_host_runtime_cannot_make_hil_evidence(self):
        device = FakeBoard()
        device.kind = "host-runtime"
        with redirect_stderr(io.StringIO()) as errors:
            code, _, _ = self.run_bench(device, check_device=require_board_serial_port)
        self.assertEqual((code, self.out.exists()), (2, False))
        self.assertIn("host-runtime", errors.getvalue())

    def test_a_pseudo_terminal_cannot_make_hil_evidence(self):
        master, slave = os.openpty()
        self.addCleanup(os.close, master)
        self.addCleanup(os.close, slave)
        for name, path in (("direct", os.ttyname(slave)), ("link", os.path.join(self.dir.name, "pty-link"))):
            with self.subTest(port=name):
                self.out.unlink(missing_ok=True)
                if name == "link":
                    os.symlink(os.ttyname(slave), path)
                device = FakeBoard()
                device.port = path
                with redirect_stderr(io.StringIO()) as errors:
                    code, _, _ = self.run_bench(device, check_device=require_board_serial_port)
                self.assertEqual((code, self.out.exists()), (2, False))
                self.assertIn("pseudo-terminal", errors.getvalue())
                self.assertEqual((device.asked, device.seen), ([], {}))

    def test_a_socket_cannot_make_hil_evidence(self):
        path = os.path.join(self.dir.name, "port.sock")
        server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.addCleanup(server.close)
        server.bind(path)
        device = FakeBoard()
        device.port = path
        with redirect_stderr(io.StringIO()) as errors:
            code, _, _ = self.run_bench(device, check_device=require_board_serial_port)
        self.assertEqual((code, self.out.exists()), (2, False))
        self.assertIn("socket", errors.getvalue())

    def test_never_overwrites_evidence(self):
        self.out.write_text("{}")
        self.assertEqual(self.run_bench()[0], 2)
        self.assertEqual(self.out.read_text(), "{}")

    def test_the_folder_of_out_is_checked_at_the_start(self):
        self.out = Path(self.dir.name) / "missing-folder" / "evidence.json"
        with redirect_stderr(io.StringIO()) as errors:
            code, opened, _ = self.run_bench()
        self.assertEqual((code, opened, self.out.exists()), (2, [], False))
        self.assertIn("folder", errors.getvalue().lower())

    def test_refuses_another_board_a_dirty_image_or_another_commit_and_writes_no_file(self):
        cases = (
            ("board", {"board": "rp2040_zero/rp2040"}, ("firmware", "flash", "board")),
            ("dirty", {"dirty": True}, ("dirty", "clean")),
            ("commit", {"commit": "f" * 40}, ("commit", "build and flash")),
            ("unknown", {"commit": None, "dirty": None, "board": None}, ("firmware", "flash", "target")),
        )
        for name, changes, words in cases:
            with self.subTest(refusal=name):
                self.out.unlink(missing_ok=True)
                device = FakeBoard()
                device.identity = {**device.identity, **changes}
                with redirect_stderr(io.StringIO()) as errors:
                    code, _, _ = self.run_bench(device)
                self.assertEqual((code, self.out.exists()), (2, False))
                self.assertFalse({"RUN", "PLANT_ENTER"} & set(device.asked))
                text = errors.getvalue().lower()
                for word in words:
                    self.assertIn(word, text)


class MeasureTests(QuietCase):
    def test_computes_percentiles_and_the_worst_gap_on_a_scripted_trace(self):
        self.assertEqual(bench.percentiles(list(range(1, 101))), {"count": 100, "p50": 50, "p95": 95, "p99": 99, "max": 100})
        self.assertEqual(bench.percentiles([])["max"], 0)
        ends = iter([0.000, 0.020, 0.040, 0.090, 0.110])  # the gaps: 20, 20, 50, 20 ms
        rtts = iter([3.0, 4.0, 5.0, 9.0, 4.0])

        class Scripted:
            timeout = 1.0

            def request(self, name, payload):
                seq = struct.unpack_from("<I", payload, 2)[0]
                values = struct.pack("<IIBHHB", seq, seq, 0, 0, 0, bench.expected_outputs(seq))
                return {"payload": b"\x00" + values}, next(rtts)

        run = bench.Bench(type("A", (), {"frame_ms": 20})(), None, None, clock=lambda: next(ends), sleep=lambda s: None)
        for _ in range(5):
            run.exchange(Scripted(), 1, True)
        self.assertAlmostEqual(bench.percentiles(run.stats["gap"])["max"], 50.0)
        self.assertEqual([round(g) for g in run.stats["gap"]], [20, 20, 50, 20])
        self.assertEqual((bench.percentiles(run.stats["rtt"])["p50"], bench.percentiles(run.stats["rtt"])["max"]), (4.0, 9.0))
        self.assertEqual(run.stats["echo_mismatches"], 0)

    def test_the_bytes_are_the_ones_of_plant_vectors(self):
        inputs = [(0, 0, 0), (0, 0, 1), (1, 0, 7), (2, 1, 0), (4, 2, 0)]
        self.assertEqual(bench.encode_enter(inputs, [(0, 0, 0), (0, 0, 3)], 500).hex(), VECTORS["plant_enter_request"]["payload"])
        self.assertEqual(bench.encode_values([True, False, True], -2, 1.5).hex(), VECTORS["plant_frame_request"]["payload"][12:])


class RunTests(BenchCase):
    def test_a_full_run_makes_evidence_that_validates_against_the_schema(self):
        code, _, person = self.run_bench()
        evidence = self.evidence()
        self.assertEqual(code, 0)
        self.assertEqual(validator.hil_record.validate(evidence, json.loads(validator.SCHEMA.read_text())), [])
        self.assertEqual(validator.problems_of(evidence, "hil"), [])
        self.assertEqual((evidence["level"], evidence["measurements"]["frames_ok"], evidence["measurements"]["rtt_ms"]["count"]), ("hil", 30, 30))
        self.assertEqual([s["step"] for s in evidence["physical"]], ["mirror-off", "mirror-on", "link-loss"])
        self.assertEqual(evidence["physical"][2]["device_check"]["state"], "idle")
        self.assertEqual(evidence["physical"][2]["device_check"]["output_image_hex"], "0000")
        self.assertEqual(len(person.prompts), 6)  # the board id, then the four confirmations and the replug
        self.assertTrue(evidence["firmware"]["version_output"] and evidence["repository"]["commit"])
        self.assertEqual(sorted(evidence), sorted({"schema", "level", "board", "transport", "date", "repository", "tools", "run", "device", "firmware",
                                                    "program", "measurements", "limits", "events", "physical"}))

    def test_the_state_after_the_pull_is_asked_and_not_assumed(self):
        class RunningAfterPull(FakeBoard):
            def __init__(self):
                super().__init__()
                self.status_after_pull = 2  # reopen asks once, then the link-loss check asks

            def handle(self, line):
                if line == "zplc sched status --json" and self.mirror_at_pull is not None and self.status_after_pull:
                    self.status_after_pull -= 1
                    return '{"state":"running"}\r\n'
                return super().handle(line)

        code, _, _ = self.run_bench(RunningAfterPull())
        self.assertEqual(code, 1)
        check = self.evidence()["physical"][2]["device_check"]
        self.assertEqual(check["state"], "running")
        self.assertTrue(any("STOPPED" in problem for problem in validator.problems_of(self.evidence(), "hil")))

    def test_the_output_image_after_the_pull_is_read_and_not_assumed_zero(self):
        class ImageAfterPull(FakeBoard):
            def __init__(self):
                super().__init__()
                self.peek_after_pull = True

            def handle(self, line):
                if line.startswith("zplc dbg peek") and self.mirror_at_pull is not None and self.peek_after_pull:
                    self.peek_after_pull = False
                    return self.dump(b"\x01\x00", 0x1000)
                return super().handle(line)

        code, _, _ = self.run_bench(ImageAfterPull())
        self.assertEqual(code, 1)
        check = self.evidence()["physical"][2]["device_check"]
        self.assertEqual(check["output_image_hex"], "0100")
        self.assertTrue(any("output image" in problem for problem in validator.problems_of(self.evidence(), "hil")))

    def test_each_frame_echo_is_compared_with_the_inputs_it_latched(self):
        device = FakeBoard()
        device.echo_mismatch = True
        code, _, _ = self.run_bench(device)
        self.assertEqual(code, 1)
        self.assertEqual(self.evidence()["measurements"]["echo_mismatches"], 30)
        self.assertTrue(any("echo_mismatches is 30" in problem for problem in validator.problems_of(self.evidence(), "hil")))

    def test_mirroring_stays_on_into_the_cable_pull(self):
        device = FakeBoard()
        code, _, person = self.run_bench(device)
        self.assertEqual(code, 0)
        self.assertEqual(device.mirror_at_pull, 1)  # the LED followed the outputs when the cable went out
        self.assertEqual(self.evidence()["physical"][2]["device_check"]["mirror_flag"], 1)
        self.assertTrue(any("LEDs" in prompt and "go off" in prompt for prompt in person.prompts))
        self.assertTrue(any("Did the LEDs light and blink?" in prompt for prompt in person.prompts))

    def test_an_uptime_marker_spans_the_cable_pull(self):
        self.run_bench()
        check = self.evidence()["physical"][2]["device_check"]
        marker = [check.get(key) for key in ("uptime_before_ms", "uptime_after_ms", "host_elapsed_ms", "read_slack_ms")]
        self.assertTrue(all(isinstance(value, int) for value in marker), marker)
        before, after, elapsed, slack = marker
        self.assertGreaterEqual(after - before, elapsed - slack)

    def test_a_board_that_restarted_during_the_pull_is_not_a_link_loss(self):
        code, _, _ = self.run_bench(FakeBoard(powered_by_usb=True))
        self.assertEqual(code, 1)
        self.assertTrue(any("restarted" in problem for problem in validator.problems_of(self.evidence(), "hil")))

    def test_the_three_confirmations_are_required(self):
        for refused in range(3):
            with self.subTest(refused=refused):
                self.out.unlink(missing_ok=True)
                device = FakeBoard()
                says = ["yes", "yes", "yes", "yes"]
                # the confirmations in order: mirror off, mirror on, ready to pull, is the LED off
                says[(0, 1, 3)[refused]] = "no"
                code, _, _ = self.run_bench(device, Person("esp32s3_devkitc", device, says))
                self.assertEqual(code, 1)
                self.assertTrue(any("did not confirm" in p for p in validator.problems_of(self.evidence())) or len(self.evidence()["physical"]) < 3)

    def test_a_missing_sequence_fails_the_validator(self):
        self.run_bench()
        evidence = self.evidence()
        del evidence["physical"][1]
        self.assertTrue(any("three physical sequences" in p for p in validator.problems_of(evidence, "hil")))

    def test_a_refused_entry_is_reported_with_its_status(self):
        code, _, _ = self.run_bench(FakeBoard(enter_status=ERR["RANGE"]))
        self.assertEqual(code, 1)
        self.assertIn("RANGE", self.evidence()["run"]["stopped_by"])

    def test_a_frame_from_another_session_answers_state_and_the_run_fails(self):
        code, _, _ = self.run_bench(FakeBoard(stale_session=True))
        self.assertEqual(code, 1)
        evidence = self.evidence()
        self.assertEqual(evidence["measurements"]["refused"], 1)
        self.assertIn("STATE", evidence["run"]["stopped_by"])

    def test_an_exit_raised_in_the_scan_arrives_as_an_event_and_the_run_fails(self):
        code, _, _ = self.run_bench(FakeBoard(exit_after=5))
        self.assertEqual(code, 1)
        self.assertEqual(self.evidence()["events"], [{"reason": "TIMEOUT", "frames": 5}])

    def test_a_board_that_does_not_answer_is_counted_as_a_timeout(self):
        device = FakeBoard()
        device.exit_after = None
        original = device.link

        def deaf_after_ten(frame):
            if device.frames >= 10 and frame["message"] == MSG["PLANT_FRAME"]:
                return []
            return original(frame)

        device.link = deaf_after_ten
        code, _, _ = self.run_bench(device)
        self.assertEqual(code, 1)
        self.assertEqual(self.evidence()["measurements"]["timeouts"], 1)

    def test_a_firmware_that_does_not_say_which_program_is_loaded_stops_the_run(self):
        device = FakeBoard()
        device.capabilities = bench.CAP_PLANT
        code, _, _ = self.run_bench(device)
        self.assertEqual(code, 1)
        self.assertIn("PROGRAM_IDENTITY", self.evidence()["run"]["stopped_by"])

    def test_a_program_other_than_the_one_given_stops_the_run(self):
        for name, other in (("size", container(b"another program")), ("CRC-32", container(b"Echo-program-bytes"))):
            with self.subTest(differs=name):
                self.out.unlink(missing_ok=True)
                device = FakeBoard(program=other)
                device.running = False
                code, _, _ = self.run_bench(device)
                self.assertEqual(code, 1)
                self.assertIn("different program", self.evidence()["run"]["stopped_by"])
                self.assert_nothing_ran(device)

    def assert_nothing_ran(self, device):
        self.assertFalse({"RUN", "PLANT_ENTER"} & set(device.asked), device.asked)

    def test_a_file_that_does_not_start_with_its_identity_proves_nothing_and_opens_no_port(self):
        old, other = container(b"echo-program-bytes", False), container(b"Echo-program-bytes", False)
        self.assertEqual((len(old), zlib.crc32(old)), (len(other), zlib.crc32(other)), "the defect: two programs, one size and one CRC-32")
        for data, words in ((old, "does not start with its identity"), (b"not a program", "is not a .zplc file"), (PROGRAM[:44], "is not a .zplc file")):
            with self.subTest(words=words):
                self.program.write_bytes(data)
                with redirect_stderr(io.StringIO()) as errors:
                    code, opened, person = self.run_bench()
                self.assertEqual((code, opened, person.prompts, self.out.exists()), (2, [], [], False))
                self.assertIn(words, errors.getvalue())
                self.assertIn("compile", errors.getvalue())

    def test_the_evidence_names_the_file_by_its_sha256_and_its_identity(self):
        self.run_bench()
        evidence = self.evidence()
        self.assertEqual(evidence["program"], {"size": len(PROGRAM), "crc32": f"{zlib.crc32(PROGRAM):08x}", "sha256": hashlib.sha256(PROGRAM).hexdigest(),
                                               "build_id": f"{zlib.crc32(b'echo-program-bytes'):08x}"})
        for key in ("sha256", "build_id"):
            broken = json.loads(json.dumps(evidence))
            del broken["program"][key]
            self.assertTrue(any("SHA-256" in problem for problem in validator.problems_of(broken, "hil")), key)

    def test_inspect_says_the_identity_and_what_the_crc_proves(self):
        for first, words in ((True, "first in the file"), (False, "NOT first in the file")):
            data = container(b"echo-program-bytes", first)
            with redirect_stdout(io.StringIO()) as out:
                self.assertEqual(inspect_zplc.inspect(data), 0)
            for text in (hashlib.sha256(data).hexdigest(), f"{zlib.crc32(b'echo-program-bytes'):08x}, {words}", f"{zlib.crc32(data):08x}"):
                self.assertIn(text, out.getvalue())

    def test_a_slow_person_can_finish_the_run(self):
        for cut in ("port", "silence"):
            for takes in (0.3, 1, 5, 40):
                with self.subTest(cut=cut, takes=takes):
                    self.out.unlink(missing_ok=True)
                    device = FakeBoard()
                    device.running, device.cut = False, cut
                    code, _, person = self.run_bench(device, Person("esp32s3_devkitc", device, takes=takes))
                    self.assertEqual((code, self.evidence()["run"].get("stopped_by")), (0, None))
                    self.assertEqual((len(person.prompts), device.mirror_at_pull), (6, 1))
                    self.assertEqual(self.evidence()["measurements"]["frames_ok"], 30, "the frames of the questions are not measured")

    def test_a_cable_that_comes_out_before_the_yes_counts_too(self):
        device = FakeBoard()

        def pull(board):
            board.pull_in = 1
            while threading.active_count() > 1:
                time.sleep(0.0001)

        code, _, _ = self.run_bench(device, Person("esp32s3_devkitc", device, meanwhile={"pull the cable": pull}))
        self.assertEqual(code, 0)

    def test_a_refusal_is_not_a_cable_that_was_pulled(self):
        for when in ("while the question is open", "after the yes"):
            with self.subTest(when=when):
                self.out.unlink(missing_ok=True)
                device = FakeBoard()

                def leave(board, when=when):
                    board.exit_after = board.frames + (1 if when.startswith("while") else 3)
                    while when.startswith("while") and board.active and threading.active_count() > 1:
                        time.sleep(0.0001)

                person = Person("esp32s3_devkitc", device, meanwhile={"pull the cable": leave})
                plain = person.__call__

                def ask(prompt, person=person, plain=plain, device=device):
                    answer = plain(prompt)
                    device.pull_in = None  # this person leaves the cable in
                    return answer

                code, _, _ = self.run_bench(device, ask)
                self.assertEqual(code, 1)
                self.assertIn("STATE", self.evidence()["run"]["stopped_by"])
                self.assertFalse(any("Plug the cable" in prompt for prompt in person.prompts))

    def test_a_state_hidden_in_the_wifi_object_is_not_the_program_state(self):
        device = FakeBoard()
        plain = device.handle

        def handle(line):
            if line in ("zplc sched status --json", "zplc status --json"):
                return '{"wifi":{"state":"idle","ip":null}}\r\n'
            return plain(line)

        device.handle = handle
        code, _, _ = self.run_bench(device)
        self.assertEqual(code, 1)
        self.assertIn("not stopped", self.evidence()["run"]["stopped_by"])
        self.assertIn("does not say if a program runs", self.evidence()["run"]["left"])

    def test_the_frames_stop_when_the_person_interrupts_a_question(self):
        def interrupt(_board):
            raise KeyboardInterrupt

        for words in ("stay off", "light and blink", "pull the cable", "Plug the cable", "go off when"):
            for running in (False, True):
                with self.subTest(question=words, running=running):
                    self.out.unlink(missing_ok=True)
                    device = FakeBoard()
                    device.running = running
                    code, _, _ = self.run_bench(device, Person("esp32s3_devkitc", device, meanwhile={words: interrupt}))
                    self.assertEqual((code, threading.active_count()), (1, 1))
                    self.assertIn("interrupted", self.evidence()["run"]["stopped_by"])
                    self.assertFalse(device.running)
                    about = [line for line in self.said if line.startswith(("The program is stopped. ", "The program that was", "Nothing was started"))]
                    self.assertEqual(len(about), 1, self.said)
                    self.assertIn("stopped", about[0])

    def test_a_closed_terminal_and_a_kill_stop_the_program_too(self):
        for number in (signal.SIGHUP, signal.SIGTERM):
            self.addCleanup(signal.signal, number, signal.signal(number, signal.SIG_IGN))
            for words in ("stay off", "Plug the cable"):
                with self.subTest(signal=number.name, question=words):
                    self.out.unlink(missing_ok=True)
                    device = FakeBoard()
                    device.running = False
                    person = Person("esp32s3_devkitc", device, meanwhile={words: lambda _, number=number: os.kill(os.getpid(), number)})
                    code, _, _ = self.run_bench(device, person)
                    self.assertEqual((code, device.running, threading.active_count()), (1, False, 1))
                    self.assertEqual(self.evidence()["run"]["stopped_by"], "interrupted by the person")

    def test_the_evidence_is_written_also_when_nobody_can_read_the_last_lines(self):
        def closed(text):
            if text.startswith("The program is stopped. "):
                raise OSError(5, "Input/output error")

        device = FakeBoard()
        with self.assertRaises(OSError):
            bench.main(self.argv(), is_tty=True, ask=Person("esp32s3_devkitc", device), open_tester=lambda: ZPLCTester(transport=device), clock=device.clock,
                       sleep=device.clock.sleep, say=closed, check_device=lambda kind, path: None)
        self.assertIn("left", self.evidence()["run"])

    def test_the_line_that_says_how_the_board_was_left_comes_before_writing_any_file(self):
        folder = Path(self.dir.name) / "evidence-folder"
        folder.mkdir()
        self.out = folder / "evidence.json"
        device = FakeBoard()

        def remove(_board):
            folder.rmdir()

        person = Person("esp32s3_devkitc", device, meanwhile={"stay off": remove})
        with self.assertRaises(FileNotFoundError):
            self.run_bench(device, person)
        self.assertTrue(any(line.startswith("The program is stopped. ") for line in self.said), self.said)

    def test_ctrl_c_at_the_board_id_starts_nothing(self):
        def interrupt(_board):
            raise KeyboardInterrupt

        device = FakeBoard()
        code, opened, _ = self.run_bench(device, Person("esp32s3_devkitc", device, meanwhile={"board id": interrupt}))
        self.assertEqual((code, opened, self.out.exists()), (2, [], False))

    def test_from_run_on_every_end_stops_the_program(self):
        ends = [(name, 1, what) for name in ("RUN", "zplc sys info --json", "PLANT_ENTER") for what in ("gone", "ctrl-c")]
        ends += [("RUN", 1, "silent"), ("PLANT_ENTER", 1, "silent"), ("PLANT_FRAME", 5, "gone"), ("PLANT_FRAME", 5, "ctrl-c"), ("PLANT_MIRROR", 1, "gone"), ("PLANT_MIRROR", 2, "ctrl-c")]
        for name, nth, what in ends:
            for away in (0, 5):
                with self.subTest(at=name, nth=nth, what=what, away=away):
                    self.out.unlink(missing_ok=True)
                    device = FakeBoard()
                    device.running, device.away, device.fails = False, away, {(name, nth): what}
                    code, _, _ = self.run_bench(device)
                    self.assertEqual((code, device.running), (1, False))
                    self.assertTrue(self.evidence()["run"]["stopped_by"])
                    self.assertEqual(sum(line.startswith("The program is stopped. ") for line in self.said), 1, self.said)

    def test_a_refused_entry_stops_the_program_that_the_bench_started(self):
        device = FakeBoard(enter_status=ERR["RANGE"])
        device.running = False
        self.assertEqual(self.run_bench(device)[0], 1)
        self.assertIn("RUN", device.asked)
        self.assertFalse(device.running)

    def test_a_stop_that_is_not_confirmed_is_said(self):
        for why in ("the port never comes back", "the board goes on"):
            with self.subTest(why=why):
                self.out.unlink(missing_ok=True)
                device = FakeBoard()
                device.running = False
                if why.startswith("the port"):
                    device.away, device.fails = 10**6, {("PLANT_ENTER", 1): "gone"}
                else:
                    device.fails, plain = {("RUN", 1): "silent"}, device.handle
                    device.handle = lambda line, plain=plain: "ERROR: Scheduler stop failed (-1)\r\n" if line == "zplc stop" else plain(line)
                self.assertEqual(self.run_bench(device)[0], 1)
                self.assertIn("THE PROGRAM MAY BE RUNNING", self.evidence()["run"]["left"])
                self.assertTrue(any("THE PROGRAM MAY BE RUNNING" in line and "power" in line for line in self.said))

    def test_a_late_answer_to_run_does_not_end_the_run(self):
        device = FakeBoard()
        device.running, device.fails = False, {("RUN", 1): "late", ("PLANT_ENTER", 1): "late"}
        self.assertEqual(self.run_bench(device)[0], 0)

    def test_the_port_that_comes_back_late_is_waited_for(self):
        for away, wanted in ((5, 0), (10**6, 1)):
            with self.subTest(away=away):
                self.out.unlink(missing_ok=True)
                device = FakeBoard()
                device.away = away
                self.assertEqual(self.run_bench(device)[0], wanted)
                self.assertEqual("did not come back" in str(self.evidence()["run"].get("stopped_by")), wanted == 1)

    def test_a_port_that_never_opened_leaves_evidence_too(self):
        device = FakeBoard()
        device.plugged, device.away = False, 10**6
        self.assertEqual(self.run_bench(device)[0], 1)
        self.assertIn("no port matches", self.evidence()["run"]["stopped_by"])

    def test_another_program_that_ran_before_is_left_running_and_said(self):
        for running, words in ((True, "still runs"), (False, "stopped")):
            with self.subTest(running=running):
                self.out.unlink(missing_ok=True)
                device = FakeBoard(program=container(b"another program"))
                device.running = running
                self.run_bench(device)
                self.assertEqual(device.running, running)
                self.assertTrue(any(words in line for line in self.said), self.said)

    def test_the_program_is_read_again_right_before_run(self):
        def other(board):
            board.crc ^= 1

        def again(board):
            board.generation += 1

        for name, happens in (("another program", other), ("one more deploy", again)):
            for running in (False, True):
                with self.subTest(deployed=name, running=running):
                    self.out.unlink(missing_ok=True)
                    device = FakeBoard()
                    device.running, device.between = running, happens
                    code, _, _ = self.run_bench(device)
                    self.assertEqual(code, 1)
                    self.assert_nothing_ran(device)
                    self.assertIn("changed while this run started", self.evidence()["run"]["stopped_by"])
        self.out.unlink()
        device = FakeBoard()
        device.running = False
        self.assertEqual(self.run_bench(device)[0], 0)
        self.assertEqual(device.asked[device.asked.index("RUN") - 1], "PROGRAM_INFO")

    def test_late_is_information_not_an_error(self):
        code, _, _ = self.run_bench()
        evidence = self.evidence()
        evidence["measurements"]["late"] = 500
        self.assertEqual(code, 0)
        self.assertEqual(validator.problems_of(evidence, "hil"), [])


class ValidatorTests(BenchCase):
    def test_a_hil_file_must_name_the_board_and_the_clean_checkout_firmware(self):
        self.run_bench()
        evidence = self.evidence()
        self.assertEqual(evidence["firmware"]["board_target"], BOARDS["esp32s3_devkitc"]["zephyr_board"])
        self.assertEqual((evidence["firmware"]["commit"], evidence["firmware"]["dirty"]), (COMMIT, False))
        self.assertEqual(validator.problems_of(evidence, "hil"), [])
        for key, value, words in (("board_target", "rp2040_zero/rp2040", "another board"),
                                  ("commit", "f" * 40, "another firmware"),
                                  ("dirty", True, "clean tree"), ("dirty", None, "clean tree")):
            with self.subTest(field=key, value=value):
                broken = json.loads(json.dumps(evidence))
                broken["firmware"][key] = value
                problems = validator.problems_of(broken, "hil")
                self.assertTrue(any(words in problem for problem in problems), problems)

    def test_a_trace_with_a_gap_above_the_limit_makes_the_validator_exit_1(self):
        self.run_bench()
        evidence = self.evidence()
        self.assertEqual(validator.main(["--level", "hil", str(self.out)]), 0)
        evidence["measurements"]["gap_ms"]["max"] = evidence["limits"]["max_gap_ms"] + 1
        self.out.write_text(json.dumps(evidence))
        self.assertEqual(validator.main(["--level", "hil", str(self.out)]), 1)
        self.assertEqual(validator.main(["--max-gap-ms", str(evidence["measurements"]["gap_ms"]["max"]), str(self.out)]), 0)

    def test_a_link_loss_without_the_marker_or_without_mirroring_is_refused(self):
        self.run_bench()
        evidence = self.evidence()
        self.assertEqual(validator.problems_of(evidence, "hil"), [])
        for key, value, words in (("uptime_after_ms", None, "uptime marker"), ("mirror_flag", 0, "mirroring was not on")):
            with self.subTest(key=key):
                broken = json.loads(json.dumps(evidence))
                broken["physical"][2]["device_check"][key] = value
                self.assertTrue(any(words in problem for problem in validator.problems_of(broken, "hil")))

    def test_a_file_with_a_level_other_than_hil_is_refused_by_level_hil(self):
        device = FakeBoard()
        device.kind = "fake"
        code, _, _ = self.run_bench(device, Person("x", device), extra=("--level", "native-sim", "--port", "/dev/pts/9"))
        self.assertEqual(code, 0)
        self.assertEqual(self.evidence()["level"], "native-sim")
        self.assertEqual(self.evidence()["physical"], [])
        self.assertEqual(validator.main(["--level", "native-sim", str(self.out)]), 0)
        self.assertEqual(validator.main(["--level", "hil", str(self.out)]), 1)
        self.assertEqual(validator.main([str(self.out)]), 0)

    def test_a_serial_hil_file_holds_the_pins_and_no_person(self):
        """What the bench by serial port writes: the level that the chip read at its pins, where a hil file has a person's word."""
        self.run_bench()
        person = self.evidence()
        reads = lambda pins: [{"image": image, "pins": image if pins else 0} for image in (0, 1, 2, 3)]  # noqa: E731
        serial = {**person, "level": "serial-hil", "physical": [], "pins": {
            "mirror_off": {"mirror_flag": 0, "reads": reads(False)},
            "mirror_on": {"mirror_flag": 1, "reads": reads(True)},
            "link_closed": {"pins_before": 3, "state": "idle", "image": 0, "pins": 0, "after_ms": 700, "uptime_before_ms": 1000, "uptime_after_ms": 2000},
        }}
        self.assertEqual(validator.problems_of(serial, "serial-hil"), [])
        self.assertTrue(validator.problems_of(serial, "hil"), "it is never a file of a person at the bench")
        self.assertTrue(validator.problems_of({**serial, "level": "hil"}))
        self.assertTrue(validator.problems_of({**serial, "physical": person["physical"]}), "nobody confirmed anything")

        def broken(words, change):
            copy = json.loads(json.dumps(serial))
            change(copy)
            with self.subTest(words=words):
                problems = validator.problems_of(copy, "serial-hil")
                self.assertTrue(any(words in problem for problem in problems), problems)

        broken("what the chip read at its pins", lambda e: e.pop("pins"))
        broken("pins.mirror_off", lambda e: e["pins"]["mirror_off"]["reads"][1].update(pins=1))
        broken("pins.mirror_on", lambda e: e["pins"]["mirror_on"]["reads"][3].update(pins=1))
        broken("did not move its outputs", lambda e: e["pins"]["mirror_on"].update(reads=[{"image": 1, "pins": 1}] * 3))
        broken("not stopped with both off", lambda e: e["pins"]["link_closed"].update(pins=2))
        broken("not stopped with both off", lambda e: e["pins"]["link_closed"].update(state="running"))
        broken("shows nothing", lambda e: e["pins"]["link_closed"].update(pins_before=0))
        broken("restarted", lambda e: e["pins"]["link_closed"].update(uptime_after_ms=10))
        broken("another firmware", lambda e: e["firmware"].update(commit="f" * 40))

    def test_native_sim_needs_a_pseudo_terminal(self):
        device = FakeBoard()
        code, opened, _ = self.run_bench(device, extra=("--level", "native-sim", "--port", "/dev/ttyACM0"))
        self.assertEqual((code, opened), (2, []))

    def test_the_example_file_validates_at_its_own_level_only(self):
        example = str(validator.SCHEMA.with_name("plant-io-example.json"))
        self.assertEqual(validator.main(["--level", "native-sim", example]), 0)
        self.assertEqual(validator.main(["--level", "hil", example]), 1)

    def test_an_unreadable_file_fails(self):
        self.assertEqual(validator.main([str(self.out)]), 1)


if __name__ == "__main__":
    unittest.main()
