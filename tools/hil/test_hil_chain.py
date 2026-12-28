#!/usr/bin/env python3
"""HIL-003 and HIL-012: the chain command for a board needs a person at a terminal, prompts for each physical step, and writes a record.

No serial port is opened here. The chain runs against fake devices (`--dry-run --device null|host`) and scripted people.
"""
# ---- HIL-003: the hardware chain exits with an error without an interactive terminal and needs the board identity typed for each physical step ----
# ---- HIL-012: one command per board runs the whole chain, prompting for each physical step, and writes a record ----
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest import mock

os.environ["ZPLC_HIL_FORBID_SERIAL"] = "1"

import hil_ports  # noqa: E402

hil_ports.list_serial_ports = lambda: []

import hil_devices  # noqa: E402
import hil_guard  # noqa: E402
import hil_record  # noqa: E402
import run_chain  # noqa: E402

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
RUNTIME = os.environ.get("ZPLC_NATIVE_SIM_BIN", "")
needs_runtime = unittest.skipUnless(RUNTIME and Path(RUNTIME).is_file(), "ZPLC_NATIVE_SIM_BIN does not name the native runtime binary")


class ScriptedPerson:
    """A terminal that answers the questions in order, and says it is interactive."""

    interactive = True

    def __init__(self, *answers):
        self.answers, self.said = list(answers), []

    def say(self, text):
        self.said.append(text)

    def ask(self, prompt):
        self.said.append(prompt)
        return self.answers.pop(0) if self.answers else ""


class QuietCase(unittest.TestCase):
    """A test case that swallows what the scripts under test print: their PASS and FAIL lines are not this run's output."""

    def run(self, result=None):
        with redirect_stdout(io.StringIO()):
            return super().run(result)


class PreflightTests(QuietCase):
    """The fixtures are compiled for the board under test, as the step programs are: a single-file compile assumes 8 KB
    of work memory, and the ESP32-S3's loader refuses such a program (ZPLC_LOADER_ERR_MEMORY, -13) with its 2 KB."""

    def test_each_fixture_is_compiled_for_the_board_under_test(self):
        import hil_steps  # noqa: PLC0415

        calls = []
        saved = getattr(hil_steps, "compile_file", None)
        hil_steps.compile_file = lambda source, board: calls.append((Path(source).name, board)) or [0x5A]
        try:
            for board in ("esp32s3_devkitc", "rpi_pico"):
                calls.clear()
                args = run_chain.parse([board, "--dry-run", "--operator", "CI", "--only", "il.minimal,st.master_blinky"])
                chain = run_chain.Chain(args, hil_guard.PipedIo(), run_chain.find_board(board))
                chain.preflight()
                self.assertEqual(sorted(calls), [("master_blinky.st", board), ("minimal.il", board)])
                self.assertEqual(chain.compiled["il.minimal"], [0x5A])
        finally:
            if saved is None:
                del hil_steps.compile_file
            else:
                hil_steps.compile_file = saved


class GuardTests(QuietCase):
    def test_a_terminal_that_is_not_interactive_is_refused(self):
        with self.assertRaises(hil_guard.NotInteractive):
            hil_guard.require_interactive(hil_guard.PipedIo(), "the chain")

    def test_a_physical_step_needs_the_identity_the_device_reports_typed_by_the_person(self):
        person = ScriptedPerson("rpi_pico")
        confirmation = hil_guard.confirm_physical(person, {"id": "flash", "instruction": "Flash the board."}, "rpi_pico")
        self.assertEqual(confirmation["confirmed_identity"], "rpi_pico")
        self.assertRegex(confirmation["confirmed_at"], r"^\d{4}-\d{2}-\d{2}T")
        self.assertTrue(any("Flash the board." in line for line in person.said))

    def test_enter_alone_does_not_confirm_a_physical_step(self):
        with self.assertRaises(hil_guard.IdentityMismatch):
            hil_guard.confirm_physical(ScriptedPerson("", ""), {"id": "flash", "instruction": "x"}, "rpi_pico")

    def test_the_identity_of_another_board_does_not_confirm_it(self):
        with self.assertRaises(hil_guard.IdentityMismatch):
            hil_guard.confirm_physical(ScriptedPerson("esp32s3", "esp32s3"), {"id": "flash", "instruction": "x"}, "rpi_pico")


class StartTests(QuietCase):
    def run_script(self, *args):
        env = {k: v for k, v in os.environ.items() if k not in ("ZPLC_SERIAL_PORT", "ZPLC_HIL_DEVICE")}
        env["ZPLC_HIL_FORBID_SERIAL"] = "1"
        return subprocess.run([sys.executable, "-B", str(HERE / "run_chain.py"), *args], capture_output=True, text=True, cwd=ROOT, env=env, stdin=subprocess.DEVNULL)

    def test_started_without_an_interactive_terminal_it_exits_with_an_error_before_touching_a_port(self):
        done = self.run_script("rpi_pico")
        self.assertEqual(done.returncode, 2, done.stdout + done.stderr)
        self.assertIn("interactive terminal", done.stderr)

    def test_an_unknown_board_is_refused(self):
        done = self.run_script("no_such_board", "--dry-run", "--device", "null")
        self.assertEqual(done.returncode, 2, done.stdout + done.stderr)
        self.assertIn("no_such_board", done.stderr)


class EmulatedRehearsalTests(QuietCase):
    """HIL-012.06: on an emulator that cannot sample the shell fast enough the blink-count fixtures are not emulable, and
    --keep-going lets an emulated rehearsal report every step; a hardware run keeps stop-on-failure."""

    class Bench:
        level = "emulated"
        emulator = {"name": "stub", "version": "0", "patch_sha256": None}

        def __init__(self, blink_sampling):
            self.blink_sampling = blink_sampling

    class Tester:
        def __init__(self):
            self.ran = []

        def run_fixture(self, fixture, bytecode=None):
            self.ran.append(fixture["id"])
            return []

    def chain(self, blink_sampling=False, *extra, bench=None):
        args = run_chain.parse(["rpi_pico", "--dry-run", "--operator", "CI", *extra])
        chain = run_chain.Chain(args, hil_guard.PipedIo(), run_chain.find_board("rpi_pico"), bench=bench or self.Bench(blink_sampling))
        chain.tester = self.Tester()
        return chain

    def test_blink_count_fixtures_are_not_emulable_when_the_emulator_cannot_sample_them(self):
        chain = self.chain(False, "--only", "st.master_blinky,il.minimal")
        chain.compiled = {"st.master_blinky": [1], "il.minimal": [1]}
        chain.fixture_step()
        by_id = {t["id"]: t for t in chain.record["tests"]}
        self.assertEqual(chain.tester.ran, ["il.minimal"], "only the fixture that does not count changes runs")
        self.assertEqual(by_id["st.master_blinky"]["result"], "skipped")
        self.assertIn("not-emulable", by_id["st.master_blinky"]["detail"])

    def test_when_every_fixture_is_a_blink_count_the_step_is_not_emulable_and_the_chain_goes_on(self):
        chain = self.chain(False, "--only", "st.master_blinky")
        chain.compiled = {"st.master_blinky": [1]}
        chain.step("fixtures", "fixtures", "automatic", chain.fixture_step)
        chain.step("after", "after", "automatic", lambda: None)
        self.assertEqual([s["result"] for s in chain.record["steps"]], ["not-emulable", "pass"])
        self.assertEqual(chain.tester.ran, [])

    def test_an_emulator_that_samples_fast_enough_runs_the_blink_fixtures(self):
        chain = self.chain(True, "--only", "st.master_blinky")
        chain.compiled = {"st.master_blinky": [1]}
        chain.fixture_step()
        self.assertEqual(chain.tester.ran, ["st.master_blinky"])

    def failing(self):
        raise AssertionError("boom")

    def test_keep_going_reports_every_step_of_an_emulated_run_and_stops_without_it(self):
        for keep, expected in ((True, ["fail", "pass"]), (False, ["fail", "skipped"])):
            chain = self.chain(True, *(["--keep-going"] if keep else []))
            chain.step("one", "one", "automatic", self.failing)
            chain.step("two", "two", "automatic", lambda: None)
            self.assertEqual([s["result"] for s in chain.record["steps"]], expected, keep)

    def test_keep_going_never_skips_past_a_failed_setup_step(self):
        chain = self.chain(True, "--keep-going")
        chain.step("open", "open", "automatic", self.failing)
        chain.step("deploy", "deploy", "automatic", lambda: None)
        self.assertEqual([s["result"] for s in chain.record["steps"]], ["fail", "skipped"])

    def test_keep_going_is_refused_on_a_hardware_bench(self):
        hardware = type("Hardware", (), {"level": "hardware"})()
        with tempfile.TemporaryDirectory() as directory:
            code = run_chain.main(["rpi_pico", "--keep-going", "--out", directory, "--operator", "CI"], io=ScriptedPerson(), bench=hardware, stdout=io.StringIO())
        self.assertEqual(code, 2)
        self.assertEqual(list(Path(directory).glob("*.json")), [])


class ReconnectTests(QuietCase):
    def test_reconnect_closes_each_try_before_it_opens_the_port_again(self):
        import fcntl  # noqa: PLC0415
        import types  # noqa: PLC0415
        import hil_steps  # noqa: PLC0415
        from hil_devices import SerialTransport  # noqa: PLC0415

        master, slave = os.openpty()
        self.addCleanup(os.close, master)
        self.addCleanup(os.close, slave)
        port = os.ttyname(slave)
        opened = []

        class LockedSerial:
            def __init__(self, path, baud, timeout=1.0, exclusive=False, write_timeout=None):
                self.fd = os.open(path, os.O_RDWR | os.O_NOCTTY | os.O_NONBLOCK)
                try:
                    if exclusive:
                        fcntl.flock(self.fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
                except OSError:
                    os.close(self.fd)
                    raise
                opened.append(self)

            def write(self, data):
                return len(data)

            def close(self):
                if self.fd is not None:
                    os.close(self.fd)
                    self.fd = None

            @property
            def in_waiting(self):
                return 0

            def read(self, size=1):
                return b""

            def reset_input_buffer(self):
                pass

        asked = []
        steps = types.SimpleNamespace(tester=types.SimpleNamespace(ser=None), bench=types.SimpleNamespace(port=lambda: port))
        steps.status = lambda: (asked.append(1), {} if len(asked) == 1 else {"state": "idle"})[1]
        module = types.SimpleNamespace(Serial=LockedSerial, SerialTimeoutException=OSError)
        with mock.patch.dict(os.environ), mock.patch.dict(sys.modules, {"serial": module}):
            os.environ.pop("ZPLC_HIL_FORBID_SERIAL", None)
            steps.tester.ser = SerialTransport(port)
            self.addCleanup(steps.tester.ser.close)
            with mock.patch.object(hil_steps.time, "sleep"):
                hil_steps.BenchSteps.reconnect(steps, 0.2)
        self.assertEqual(len(asked), 2)
        self.assertEqual(len(opened), 3)
        self.assertEqual([serial.fd is None for serial in opened], [True, True, False], "each try closed before the next opened")


class WaitBoardTests(unittest.TestCase):
    def test_wait_board_follows_the_uptime_of_the_board(self):
        import hil_steps  # noqa: PLC0415

        class Steps(hil_steps.BenchSteps):
            def __init__(self):
                self.uptime, self.host = 0.0, 0.0

            def status(self):
                return {"uptime_ms": int(self.uptime)}

            def wait(self, seconds):
                self.host += seconds * 1000
                self.uptime += seconds * 250  # the board clock runs at a quarter of the host

        steps = Steps()
        steps.wait_board(1.0)
        self.assertGreaterEqual(steps.uptime, 1000)
        self.assertGreaterEqual(steps.host, 4000)

    def test_the_link_loss_step_waits_on_the_board_clock(self):
        import types  # noqa: PLC0415
        import hil_steps  # noqa: PLC0415

        class Steps(hil_steps.BenchSteps):
            def __init__(self):
                self.uptime, self.forced, self.running, self.sends = 0.0, True, False, []
                self.record = {"steps": [{}]}
                self.tester = types.SimpleNamespace(send=self.send)

            def send(self, command, **_):
                self.sends.append(command)
                if command == "zplc start":
                    self.running = True
                elif command == "zplc stop":
                    self.running = False
                return "OK: done\r\n"

            def deploy_program(self, name, **values):
                return {}

            def wait(self, seconds):
                self.uptime += seconds * 250  # the board clock runs at a quarter of the host

            def status(self):
                return {"uptime_ms": int(self.uptime)}

            def outputs(self):
                return 0x0F if self.running and self.forced else 0

            def forces_on(self):
                if self.forced and self.uptime >= 30000:
                    self.forced = False
                return self.forced

            def drop_link(self):
                pass

            def now(self):
                return self.uptime

            def stop_and_clear(self):
                pass

        steps = Steps()
        with mock.patch.object(hil_steps, "ShellLink", lambda _tester: types.SimpleNamespace(idle_seconds=lambda: 30)):
            detail = hil_steps.BenchSteps.stop_and_link_loss(steps)
        self.assertIn("released by the idle time", detail)
        self.assertGreaterEqual(steps.uptime, 30000)


class LeftStoppedTests(QuietCase):
    """The chain leaves the board stopped whatever ends it, and says when it could not."""

    class Board(hil_devices.NullDevice):
        def __init__(self, ends=None, stops=True):
            super().__init__()
            self.ends, self.stops, self.running, self.cycles = ends, stops, False, 0

        def write(self, data):
            count = super().write(data)
            if self.ends and b'"force" "set"' in data:
                raise self.ends
            return count

        def handle(self, line):
            self.cycles += 1
            if line == "zplc start" or (line == "zplc stop" and self.stops):
                self.running = line == "zplc start"
            if line == "zplc status --json":
                return '{"state":"%s","stats":{"cycles":%d}}\r\n' % ("running" if self.running else "idle", self.cycles)
            return super().handle(line)

    def ended(self, board):
        now = iter(range(0, 100_000, 10))
        with (
            tempfile.TemporaryDirectory() as directory,
            mock.patch.object(run_chain.hil_steps, "compile_file", lambda *_: [1, 2, 3]),
            mock.patch.object(run_chain.Chain, "fixture_step", lambda _: None),
            mock.patch("zplc_tester.time.sleep"),
            mock.patch("zplc_tester.time.monotonic", lambda: next(now)),
            redirect_stderr(io.StringIO()) as errors,
        ):
            try:
                code = run_chain.main(["rpi_pico", "--dry-run", "--device", "null", "--out", directory, "--operator", "CI", "--only", "il.minimal"],
                                      stdout=io.StringIO(), opener=lambda _: board)
            except ValueError:
                code = None
            return code, [json.loads(path.read_text()) for path in Path(directory).glob("*.json")], errors.getvalue()

    def test_ctrl_c_in_a_step_stops_the_program_and_writes_the_record(self):
        board = self.Board(KeyboardInterrupt())
        code, records, _ = self.ended(board)
        self.assertEqual((code, board.running, len(records)), (1, False, 1))
        self.assertIn("interrupted", next(s for s in records[0]["steps"] if s["id"] == "force")["detail"])

    def test_an_error_that_no_step_expects_stops_the_program_too(self):
        board = self.Board(ValueError("not expected"))
        self.ended(board)
        self.assertFalse(board.running)

    def test_a_stop_that_is_not_confirmed_is_said_and_fails_the_record(self):
        code, records, errors = self.ended(self.Board(stops=False))
        self.assertEqual(code, 1)
        self.assertIn("THE PROGRAM MAY BE RUNNING", errors)
        self.assertIn("THE PROGRAM MAY BE RUNNING", records[0]["steps"][-1]["detail"])


class DryRunTests(QuietCase):
    def chain(self, *extra):
        with tempfile.TemporaryDirectory() as directory:
            code = run_chain.main(["rpi_pico", "--dry-run", "--out", directory, "--operator", "CI", *extra], stdout=io.StringIO())
            records = sorted(Path(directory).glob("*.json"))
            return code, [json.loads(p.read_text()) for p in records]

    def test_a_device_that_shows_nothing_fails_the_chain_and_the_record_says_so(self):
        code, records = self.chain("--device", "null", "--only", "il.minimal")
        self.assertEqual(code, 1)
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["result"], "fail")
        self.assertEqual(records[0]["evidence"], "fake")
        self.assertEqual(hil_record.validate(records[0]), [])

    @needs_runtime
    def test_on_the_host_runtime_the_flow_passes_and_the_record_is_never_hardware_evidence(self):
        os.environ["ZPLC_NATIVE_SIM_BIN"] = RUNTIME
        code, records = self.chain("--device", "host", "--only", "il.minimal,ld.basic_coil")
        self.assertEqual(code, 0)
        record = records[0]
        self.assertEqual(record["evidence"], "host-runtime")
        self.assertEqual(record["result"], "pass")
        self.assertEqual(hil_record.validate(record), [])
        ids = [step["id"] for step in record["steps"]]
        for expected in ("preflight", "flash", "handshake", "confirm-identity", "deploy", "run", "force", "stop"):
            self.assertIn(expected, ids)
        self.assertEqual({t["id"]: t["result"] for t in record["tests"]}, {"il.minimal": "pass", "ld.basic_coil": "pass"})
        self.assertEqual(record["device"]["reported_board"], "native_posix")
        self.assertTrue(record["coverage"]["pending"], "the HIL-010 items the chain cannot run yet are listed, not hidden")

    @needs_runtime
    def test_the_chain_runs_for_every_board_that_has_an_io_description(self):
        """HIL-011: nothing in the harness is written for one board. Each board of the manifest, named by its IDE id or its
        manifest id, gets its own record, its own build command and its own I/O description in the loopback step."""
        os.environ["ZPLC_NATIVE_SIM_BIN"] = RUNTIME
        manifest = json.loads((ROOT / "firmware/app/boards/boards.json").read_text())
        self.assertGreaterEqual(len(manifest), 7)
        for board in manifest:
            self.assertTrue(board["io"]["channels"], f"{board['board_id']} has no I/O description")
            for name in (board["ide_id"], board["board_id"]):
                with self.subTest(name), tempfile.TemporaryDirectory() as directory:
                    code = run_chain.main([name, "--dry-run", "--device", "host", "--out", directory, "--operator", "CI", "--only", "il.minimal"], stdout=io.StringIO())
                    (path,) = Path(directory).glob("*.json")
                    record = json.loads(path.read_text())
                    self.assertEqual(code, 0)
                    self.assertEqual(record["board"]["board_id"], board["board_id"])
                    self.assertEqual(record["evidence"], "host-runtime", "a stand-in is never evidence of a board")
                    flash = next(step for step in record["steps"] if step["id"] == "flash")
                    self.assertIn(board["build_command"], flash.get("detail", ""))
                    loopback = next(step for step in record["steps"] if step["id"] == "digital-loopback")
                    for channel in (c["id"] for c in board["io"]["channels"] if c["kind"] == "digital"):
                        self.assertIn(channel, loopback["detail"])

    def test_physical_steps_in_a_dry_run_are_not_confirmed_by_anyone(self):
        code, records = self.chain("--device", "null", "--only", "il.minimal")
        physical = [step for step in records[0]["steps"] if step["kind"] == "physical"]
        self.assertTrue(physical)
        self.assertTrue(all("confirmed_at" not in step and "dry run" in step.get("detail", "") for step in physical))


class BuildCommandAndTraceTests(QuietCase):
    """HIL-013: the chain says how to build the image under test, and the record says whether that image has the trace on."""

    def chain(self, *extra, options=None):
        def opener(name):
            device = hil_devices.open_fake(name)
            if options is not None:
                device.hello["build"]["options"] = options
            return device

        with tempfile.TemporaryDirectory() as directory:
            out = io.StringIO()
            code = run_chain.main(["rpi_pico", "--dry-run", "--out", directory, "--operator", "CI", "--only", "il.minimal", *extra], stdout=out, opener=opener)
            record = json.loads(next(Path(directory).glob("*.json")).read_text())
            return code, record, out.getvalue()

    @needs_runtime
    def test_the_record_carries_the_exact_build_command_and_the_identity_the_image_reports(self):
        os.environ["ZPLC_NATIVE_SIM_BIN"] = RUNTIME
        code, record, _ = self.chain()
        self.assertEqual(code, 0)
        manifest = json.loads((ROOT / "firmware/app/boards/boards.json").read_text())
        wanted = next(b["build_command"] for b in manifest if b["ide_id"] == "rpi_pico")
        self.assertEqual(record["firmware"]["build_command"], f"{wanted} -- -DCONFIG_ZPLC_HIL_IMAGE=y", "the HIL image variant, which has the watchdog on (RT-020)")
        self.assertNotIn("EXTRA_CONF_FILE", record["firmware"]["build_command"])
        _, plain, _ = self.chain("--no-watchdog-build")
        self.assertEqual(plain["firmware"]["build_command"], wanted)
        self.assertRegex(record["firmware"]["commit"], r"^[0-9a-f]{40}$")
        self.assertRegex(record["firmware"]["options_hash"], r"^[0-9a-f]{8}$")
        self.assertNotIn("hil_trace", record["firmware"], "a host runtime has no such option, so the record does not say")
        self.assertIn(wanted, [step.get("detail", "") for step in record["steps"] if step["id"] == "flash"][0])

    def test_with_the_trace_asked_for_the_command_names_the_overlay_and_the_overlay_turns_the_option_on(self):
        command = run_chain.build_command({"build_command": "west build -b rpi_pico/rp2040 firmware/app --pristine"}, with_trace=True)
        self.assertTrue(command.startswith("west build -b rpi_pico/rp2040 firmware/app --pristine -- -DEXTRA_CONF_FILE="))
        overlay = Path(command.split("-DEXTRA_CONF_FILE=")[1])
        self.assertTrue(overlay.is_file())
        self.assertEqual([l for l in overlay.read_text().splitlines() if l and not l.startswith("#")], ["CONFIG_ZPLC_HIL_DEBUG=y"])

    @needs_runtime
    def test_an_image_with_the_trace_on_in_a_run_that_did_not_ask_for_it_fails_the_chain(self):
        os.environ["ZPLC_NATIVE_SIM_BIN"] = RUNTIME
        code, record, _ = self.chain(options="HIL_DEBUG=y,SCHEDULER=y")
        self.assertEqual(code, 1)
        self.assertIs(record["firmware"]["hil_trace"], True)
        trace = next(step for step in record["steps"] if step["id"] == "trace-option")
        self.assertEqual(trace["result"], "fail")

    @needs_runtime
    def test_an_image_without_the_trace_in_a_run_that_asked_for_it_fails_the_chain(self):
        os.environ["ZPLC_NATIVE_SIM_BIN"] = RUNTIME
        code, record, _ = self.chain("--hil-trace", options="SCHEDULER=y")
        self.assertEqual(code, 1)
        self.assertIs(record["firmware"]["hil_trace"], False)
        self.assertIn("EXTRA_CONF_FILE", record["firmware"]["build_command"])

    @needs_runtime
    def test_an_image_with_the_trace_in_a_run_that_asked_for_it_passes_the_option_check(self):
        os.environ["ZPLC_NATIVE_SIM_BIN"] = RUNTIME
        code, record, _ = self.chain("--hil-trace", options="HIL_DEBUG=y,SCHEDULER=y")
        trace = next(step for step in record["steps"] if step["id"] == "trace-option")
        self.assertEqual(trace["result"], "pass")
        self.assertEqual(code, 0)

    def test_a_device_that_reports_no_identity_leaves_the_firmware_fields_out_and_the_option_unchecked(self):
        code, record, _ = self.chain("--device", "null")
        self.assertEqual(code, 1)  # nothing it shows passes a fixture
        self.assertNotIn("commit", record["firmware"])
        self.assertEqual(next(s for s in record["steps"] if s["id"] == "trace-option")["result"], "skipped")


def pico():
    boards = json.loads((ROOT / "firmware/app/boards/boards.json").read_text())
    return next(b for b in boards if b["ide_id"] == "rpi_pico")


def boards_library():
    import importlib.util

    spec = importlib.util.spec_from_file_location("zplc_boards_under_test", ROOT / "firmware/zephyr/scripts/zplc_boards.py")
    library = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(library)
    return library


class IoDescriptionDevice(hil_devices.HostRuntimeDevice):
    """The native runtime that also answers `zplc sys io` with the identity it is given: what a board whose image carries an I/O description says.

    Given `kind="serial"` it only pretends to be a flashed board, with a clean 40-digit commit: no port is opened.
    """

    def __init__(self, io_identity=None, kind="host-runtime"):
        super().__init__(RUNTIME)
        self.io_identity, self.kind = io_identity, kind
        if kind == "serial":
            self.hello["build"] = {**self.hello["build"], "commit": "ab" * 20, "dirty": False}

    def handle(self, line):
        if line.startswith("zplc sys io"):
            if self.io_identity is None:
                return "zplc: command not found\r\n"
            if "--json" in line:
                return json.dumps({"schema": 1, **self.io_identity}, separators=(",", ":")) + "\r\n"
            i = self.io_identity
            return f"I/O description: {i['board_id']}, {i['channels']} channels, hash {i['hash']}, {i['input_bytes']} B in, {i['output_bytes']} B out\r\n"
        return super().handle(line)


@needs_runtime
class IoDescriptionTests(QuietCase):
    """IO-004 as the chain uses it: the image's description must be the one boards.json has for the board, and nothing about wiring is invented."""

    def setUp(self):
        self.library = boards_library()
        self.board = pico()
        inputs, outputs = self.library.image_extent(self.board)
        self.good = {
            "board_id": self.board["board_id"], "hash": self.library.description_hash(self.board),
            "channels": len(self.board["io"]["channels"]), "input_bytes": inputs, "output_bytes": outputs,
        }

    def chain(self, identity, *extra, kind="host-runtime"):
        """Returns the exit code, the run records and the flat evidence records the chain wrote."""
        with tempfile.TemporaryDirectory() as directory:
            code = run_chain.main(
                ["rpi_pico", "--dry-run", "--out", directory, "--operator", "CI", "--only", "il.minimal", *extra],
                stdout=io.StringIO(), opener=lambda name: IoDescriptionDevice(identity, kind), check_serial=lambda kind, path: None,
            )
            names = sorted(p.name for p in Path(directory).glob("*.json"))
            load = lambda name: json.loads((Path(directory) / name).read_text())  # noqa: E731
            return (
                code,
                [load(n) for n in names if not n.endswith(".evidence.json")],
                {n: load(n) for n in names if n.endswith(".evidence.json")},
            )

    def step(self, record, step_id="io-description"):
        return next(s for s in record["steps"] if s["id"] == step_id)

    def test_an_image_built_from_the_description_of_the_board_passes_and_both_sides_are_recorded(self):
        code, (record,), _ = self.chain(self.good)
        self.assertEqual(code, 0)
        self.assertEqual(self.step(record)["result"], "pass")
        self.assertEqual(record["device"]["io"], self.good)
        self.assertEqual(record["board"]["board_id"], "rpi-pico-rp2040")
        self.assertEqual(record["board"]["io"]["hash"], self.good["hash"])
        self.assertEqual(record["board"]["io"]["channels"], len(self.board["io"]["channels"]))
        self.assertEqual(hil_record.validate(record), [])

    def test_an_image_of_another_boards_description_fails_the_chain(self):
        code, (record,), _ = self.chain({**self.good, "board_id": "nucleo-h743zi"})
        self.assertEqual(code, 1)
        self.assertEqual(self.step(record)["result"], "fail")
        self.assertIn("nucleo-h743zi", self.step(record)["detail"])

    def test_an_image_with_another_hash_or_size_fails_the_chain(self):
        for changed in ({"hash": "00000000"}, {"channels": self.good["channels"] + 1}, {"input_bytes": self.good["input_bytes"] + 1}):
            with self.subTest(changed=changed):
                code, (record,), _ = self.chain({**self.good, **changed})
                self.assertEqual((code, self.step(record)["result"]), (1, "fail"))

    def test_an_image_that_reports_no_description_is_skipped_not_passed(self):
        code, (record,), _ = self.chain(None)
        self.assertEqual(self.step(record)["result"], "skipped")
        self.assertNotIn("io", record["device"])
        self.assertEqual(code, 0)

    def test_a_dry_run_lists_the_measuring_steps_it_did_not_run_and_names_the_channels_of_the_description(self):
        _, (record,), _ = self.chain(self.good)
        item = self.step(record, "digital-loopback")
        channels = self.board["io"]["channels"]
        digital = [c["id"] for c in channels if c["kind"] == "digital"]
        self.assertEqual(item["result"], "skipped", "a dry run runs a measuring step only when --steps names it")
        for channel_id in digital:
            self.assertIn(channel_id, item["detail"])
        self.assertIn("digital-loopback", record["coverage"]["pending"])
        analog = self.step(record, "analog-read")
        for channel_id in (c["id"] for c in channels if c["kind"] == "analog"):
            self.assertIn(channel_id, analog["detail"])

    def test_a_hardware_run_writes_the_evidence_record_the_manifest_derives_its_support_level_from(self):
        with tempfile.TemporaryDirectory() as scratch:
            image = Path(scratch) / "zephyr.uf2"
            image.write_bytes(b"an image that was flashed")
            code, (full,), written = self.chain(self.good, "--firmware-image", str(image), kind="serial")
        self.assertEqual(full["evidence"], "hardware")
        (name, evidence), = written.items()
        self.assertEqual(evidence["schema"], "zplc.hil-record/1")
        self.assertEqual(evidence["board_id"], "rpi-pico-rp2040")
        self.assertEqual(evidence["firmware_version"], full["firmware"]["version"])
        self.assertEqual(evidence["commit"], "ab" * 20)
        self.assertEqual(evidence["image_sha256"], hil_record.sha256_hex(b"an image that was flashed"))
        self.assertEqual(evidence["result"], full["result"])
        self.assertEqual(evidence["run_id"], full["run_id"])
        self.assertTrue(name.startswith(evidence["run_record"].removesuffix(".json")))
        self.assertTrue(evidence["coverage"]["pending"], "a record says what it did not run")
        # the manifest's consumer takes it: schema, board id, version, 40-digit commit, 64-digit image hash and a result
        derived = boards_library().support_level_from_records("rpi-pico-rp2040", [(name, evidence)])
        self.assertEqual([r["result"] for r in derived["records"]], [evidence["result"]])
        self.assertEqual(derived["level"], "human-hil" if evidence["result"] == "pass" else "cross-build")
        why = next(log for log in full["logs"] if log["name"] == "evidence-record")
        self.assertIn(name, why["text"])

    def test_a_run_on_a_stand_in_writes_no_evidence_record_and_says_so(self):
        _, (record,), written = self.chain(self.good)
        self.assertEqual(written, {})
        why = next(log for log in record["logs"] if log["name"] == "evidence-record")
        self.assertIn("not written", why["text"])
        self.assertIn("host-runtime", why["text"])

    def test_a_hardware_run_that_cannot_name_its_image_writes_no_evidence_record_and_says_why(self):
        _, (record,), written = self.chain(self.good, kind="serial")
        self.assertEqual(written, {})
        why = next(log for log in record["logs"] if log["name"] == "evidence-record")
        self.assertIn("--firmware-image", why["text"])

    def test_an_image_from_an_uncommitted_tree_is_not_evidence_of_a_commit(self):
        class Dirty(IoDescriptionDevice):
            def __init__(self, *a, **k):
                super().__init__(*a, **k)
                self.hello["build"] = {**self.hello["build"], "dirty": True}

        with tempfile.TemporaryDirectory() as scratch:
            image = Path(scratch) / "zephyr.uf2"
            image.write_bytes(b"x")
            with tempfile.TemporaryDirectory() as directory:
                run_chain.main(
                    ["rpi_pico", "--dry-run", "--out", directory, "--operator", "CI", "--only", "il.minimal", "--firmware-image", str(image)],
                    stdout=io.StringIO(), opener=lambda name: Dirty(self.good, "serial"), check_serial=lambda kind, path: None,
                )
                self.assertEqual(list(Path(directory).glob("*.evidence.json")), [])
                record = json.loads(next(Path(directory).glob("*.json")).read_text())
        self.assertIn("uncommitted", next(log for log in record["logs"] if log["name"] == "evidence-record")["text"])


class InteractiveRunTests(QuietCase):
    @needs_runtime
    def test_a_person_confirms_each_physical_step_by_typing_what_the_device_reports(self):
        os.environ["ZPLC_NATIVE_SIM_BIN"] = RUNTIME
        person = ScriptedPerson("", "native_posix", "native_posix", "native_posix")  # Enter after the flash, then the identity of each physical step
        with tempfile.TemporaryDirectory() as directory:
            code = run_chain.run(
                run_chain.parse(["rpi_pico", "--out", directory, "--operator", "A. Person", "--device", "host", "--only", "il.minimal"]),
                person,
            )
            record = json.loads(next(Path(directory).glob("*.json")).read_text())
        self.assertEqual(code, 0)
        confirmed = [s for s in record["steps"] if s["kind"] == "physical" and s.get("confirmed_identity")]
        self.assertEqual([s["id"] for s in confirmed], ["confirm-identity", "safe-to-drive"])
        self.assertTrue(all(s["confirmed_identity"] == "native_posix" and s["confirmed_at"] for s in confirmed))
        self.assertEqual(person.answers, ["native_posix"], "the flash step asks for Enter, and the person is asked for each identity")
        self.assertEqual(record["evidence"], "host-runtime")


if __name__ == "__main__":
    unittest.main()
