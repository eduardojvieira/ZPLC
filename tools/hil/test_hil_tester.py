#!/usr/bin/env python3
"""The shell tester keeps each answer with its command while the firmware prints log lines (HIL-012).

A Zephyr log line ("[00:00:01.100,000] <inf> fs_nvs: ...", "--- 3 messages dropped ---") is printed whenever the firmware
logs, and the shell prints its prompt again after it. A tester that takes the first prompt it sees for the end of an
answer then reads the previous command's prompt, or a reprint, as the answer to this one, and every answer after that is
one command late: the flaky fixtures, force results and restart verdicts of the emulated runs.
"""
from __future__ import annotations

import io
import json
import os
import re
import signal
import subprocess
import sys
import time
import unittest
from pathlib import Path
from unittest import mock

os.environ["ZPLC_HIL_FORBID_SERIAL"] = "1"
sys.path.insert(0, str(Path(__file__).resolve().parent))
import checked_line  # noqa: E402
import zplc_tester  # noqa: E402
from hil_devices import ShellDevice  # noqa: E402
from language_tester import LanguageTester  # noqa: E402
from zplc_tester import PROMPT, UploadError, ZPLCTester  # noqa: E402

NVS = "[00:00:01.100,000] <inf> fs_nvs: 8 Sectors of 4096 bytes"
DROPPED = "--- 3 messages dropped ---"


class ChattyBoard(ShellDevice):
    """Answers like the shell, with log lines around the answers: during a command (the shell prints its prompt and the
    line being run again after each), and late, after the prompt, so that they land before the next command's echo."""

    def __init__(self):
        super().__init__()
        self.forces, self.late, self.chunks = 0, "", []

    # the serial port hands over what has arrived so far: here one piece of the shell's output at a time
    @property
    def in_waiting(self):
        return len(self.chunks[0]) if self.chunks else 0

    def read(self, size=1):
        chunk = self.chunks.pop(0) if self.chunks else b""
        if len(chunk) > size:
            self.chunks.insert(0, chunk[size:])
        return chunk[:size]

    def reset_input_buffer(self):
        self.chunks.clear()

    def handle(self, line):
        if line.startswith("zplc dbg force set"):
            self.forces += 1
            return "OK: Forced 1 byte(s) at 0x1000\r\n"
        if line == "zplc dbg force list --json":
            return json.dumps({"count": self.forces, "items": []}) + "\r\n"
        if line.startswith("zplc dbg peek"):
            return self.dump(bytes([0x0F]), 0x1000)
        if line == "zplc status --json":
            return json.dumps({"state": "running", "uptime_ms": 1234}) + "\r\n"
        return ""

    def _echo(self, typed):
        self.chunks += [piece for piece in (self.late.encode(), typed) if piece]
        self.late = ""

    def _answer(self, line):
        pieces = [f"{NVS}\r\n{PROMPT} {line}\r\n", f"{self._reply(line)}{PROMPT} "]
        self.chunks += [piece.encode() for piece in pieces if piece]
        self.late = f"\r\n{DROPPED}\r\n{PROMPT} "  # printed after this prompt: it arrives with the next command


class TesterAndLogLines(unittest.TestCase):
    def setUp(self):
        self.tester = ZPLCTester(transport=ChattyBoard())

    def test_each_answer_belongs_to_its_command(self):
        sequence = [self.tester.send(c) for c in ("zplc status --json", "zplc dbg force list --json", "zplc status --json")]
        self.assertIn('"uptime_ms": 1234', sequence[0])
        self.assertIn('"count": 0', sequence[1])
        self.assertNotIn("uptime_ms", sequence[1])
        self.assertIn('"uptime_ms": 1234', sequence[2])

    def test_log_lines_are_not_part_of_an_answer(self):
        answer = self.tester.send("zplc dbg force set 0x1000 0f", wait_for="OK:")
        self.assertIn("OK: Forced", answer)
        self.assertNotIn("fs_nvs", answer)
        self.assertNotIn("messages dropped", self.tester.send("zplc dbg force list --json"))
        self.assertEqual(json.loads(self.tester.send("zplc dbg force list --json").split(PROMPT)[0])["count"], 1)

    def test_a_read_between_log_lines(self):
        self.tester.send("zplc status --json")
        self.assertEqual(self.tester.peek(0x1000, 1), [0x0F])


class RefusingLoader(ShellDevice):
    """A loader that refuses what it was sent, as the ESP32-S3 refused a program for 8 KB of work memory: the refusal
    ends the load, and every chunk after it is answered with "Not in loading state"."""

    def __init__(self, refuse_load=False):
        super().__init__()
        self.refuse_load, self.loading, self.expected, self.received, self.sent = refuse_load, False, 0, 0, []

    def handle(self, line):
        self.sent.append(line)
        words = line.split()
        if words[:2] == ["zplc", "load"]:
            if self.refuse_load:
                return "ERROR: Runtime faulted; use 'zplc reset' before loading\r\n"
            self.loading, self.expected, self.received = True, int(words[2]), 0
            return f"OK: Ready to receive {self.expected} bytes\r\n"
        if words[:2] == ["zplc", "data"]:
            if not self.loading:
                return "ERROR: Not in loading state (use 'zplc sched load' first)\r\n"
            self.received += len(words[2]) // 2
            if self.received < self.expected:
                return f"OK: Received {len(words[2]) // 2} bytes ({self.received}/{self.expected})\r\n"
            self.loading = False
            return "ERROR: Program validation failed (-13)\r\n"
        return "OK: done\r\n"


class UploadRefusal(unittest.TestCase):
    """A refusal is the device's verdict on the program: sending the chunk again only hides it (the emulated ESP32-S3
    record said "Not in loading state" where the loader had said ZPLC_LOADER_ERR_MEMORY)."""

    def test_a_refused_program_raises_with_the_devices_text_and_is_not_sent_again(self):
        board = RefusingLoader()
        tester = ZPLCTester(transport=board)
        tester.settle_scale = 0
        with self.assertRaises(UploadError) as raised:
            tester.upload_bytecode(list(range(40)))
        self.assertIn("Program validation failed (-13)", str(raised.exception))
        self.assertNotIn("Not in loading state", str(raised.exception))
        self.assertEqual(sum(line.startswith("zplc data") for line in board.sent), 3, "three chunks, the last one once")

    def test_a_refused_load_is_not_asked_again(self):
        board = RefusingLoader(refuse_load=True)
        tester = ZPLCTester(transport=board)
        tester.settle_scale = 0
        with self.assertRaises(UploadError) as raised:
            tester.upload_bytecode(list(range(8)))
        self.assertIn("Runtime faulted", str(raised.exception))
        self.assertEqual(sum(line.startswith("zplc load") for line in board.sent), 1)


class LossyLoader(ShellDevice):
    """Takes a program as the firmware does; the line of one piece loses two characters on its way, or its answer does not come."""

    def __init__(self, lose=None, silent=None):
        super().__init__()
        self.lose, self.silent, self.pieces, self.received, self.expected, self.loaded = lose, silent, 0, 0, 0, False

    def handle(self, line):
        words = [word for word in line.split() if word != "sched"]
        if words[:2] == ["zplc", "load"]:
            self.expected, self.received = int(words[2]), 0
            return f"OK: Ready to receive {self.expected} bytes\r\n"
        if words[:2] == ["zplc", "data"]:
            self.pieces += 1
            count = len(words[2]) // 2 - (self.pieces == self.lose)
            self.received += count
            if self.pieces == self.silent:
                return ""
            if self.received >= self.expected:
                self.loaded = True
                return f"OK: Program loaded ({self.expected} bytes); use 'zplc start' to execute\r\n"
            return f"OK: Received {count} bytes ({self.received}/{self.expected})\r\n"
        return "OK: done\r\n"


class UploadCount(unittest.TestCase):
    """An `OK:` that counts fewer bytes than were sent is not the end of a deploy: the board still holds the program from before."""

    def upload(self, board, prefix="zplc"):
        tester = ZPLCTester(transport=board)
        tester.settle_scale = 0
        tester.upload_bytecode(list(range(40))) if prefix == "zplc" else tester.send_program(list(range(40)), prefix)

    def test_a_whole_upload_is_accepted(self):
        for prefix in ("zplc", "zplc sched"):
            board = LossyLoader()
            self.upload(board, prefix)
            self.assertTrue(board.loaded)

    def test_two_characters_lost_in_any_piece_raise(self):
        for piece in (1, 2, 3):
            with self.subTest(piece=piece):
                board = LossyLoader(lose=piece)
                with self.assertRaises(UploadError) as raised:
                    self.upload(board)
                self.assertIn("OK: Received", str(raised.exception))
                self.assertEqual(board.pieces, piece, "nothing more is sent")

    def test_the_part_of_a_deploy_before_a_power_cut_is_counted_too(self):
        import hil_steps  # noqa: PLC0415

        def part(board, fraction):
            tester = ZPLCTester(transport=board)
            return hil_steps.BenchSteps._upload_part(mock.Mock(tester=tester), list(range(40)), fraction)

        for fraction, sent in ((0.05, 0), (0.7, 32), (1.0, 40)):
            board = LossyLoader()
            self.assertEqual((part(board, fraction), board.received, board.loaded), (sent, sent, sent == 40))
        with self.assertRaises(UploadError):
            part(LossyLoader(lose=2), 0.7)
        with self.assertRaises(UploadError):
            part(LossyLoader(lose=3), 1.0)

    def test_a_piece_that_was_taken_twice_raises(self):
        board = LossyLoader(silent=1)
        tester = ZPLCTester(transport=board)
        tester.settle_scale = 0
        plain = tester.send
        tester.send = lambda command, timeout=5.0, **more: plain(command, timeout=min(timeout, 0.05), **more)
        with self.assertRaises(UploadError):
            tester.upload_bytecode(list(range(40)))


class RunningBoard(ShellDevice):
    """Runs from `zplc start` to `zplc stop`. `at` names a command where Ctrl+C is pressed, or the port goes away for `away` tries."""

    def __init__(self, at=None, what="ctrl-c", away=0):
        super().__init__()
        self.at, self.what, self.away, self.running, self.plugged = at, what, away, False, True

    def write(self, data):
        if not self.plugged:
            raise OSError("the port is gone")
        count = super().write(data)
        if self.at and data.decode().lstrip("\x15").startswith(self.at):
            self.at = None
            if self.what == "ctrl-c":
                raise KeyboardInterrupt
            self.plugged = False
            raise OSError("the port is gone")
        return count

    def handle(self, line):
        if line in ("zplc start", "zplc stop"):
            self.running = line == "zplc start"
        if line == "zplc status --json":
            return '{"state":"%s","stats":{"cycles":1}}\r\n' % ("running" if self.running else "idle")
        return "OK: done\r\n"

    def again(self):
        """What opening the port once more gives."""
        if self.away:
            self.away -= 1
            raise OSError("no such port")
        self.plugged = True
        return ZPLCTester(transport=self)


class LeftStopped(unittest.TestCase):
    """A tool stops the program that it started, whatever ends it."""

    def tool(self, board):
        tester = LanguageTester(transport=board)
        tester.again, tester.settle_scale, tester.pace = board.again, 0, 0.0
        return tester

    def uses(self):
        fixture = {"id": "x", "title": "x", "source": "x", "phases": [{"scans": 1, "inputs": [], "expect": []}]}

        def language(tester):
            tester.upload_bytecode = lambda _: None
            tester.wait_scans = lambda *_: tester.peek(0x1000, 1)
            tester.run_fixture(fixture, scan_ms=1, bytecode=[1])

        return {"start_and_capture": lambda t: t.start_and_capture(0), "start_and_wait": lambda t: t.start_and_wait(0),
                "observe": lambda t: t.observe(0, [(0x1000, 1)]), "run_fixture": language}

    def test_the_program_is_stopped_after_every_use(self):
        for name, use in self.uses().items():
            with self.subTest(use=name):
                board = RunningBoard()
                use(self.tool(board))
                self.assertFalse(board.running)

    def test_ctrl_c_and_a_lost_port_stop_it_too(self):
        with mock.patch.object(zplc_tester.time, "sleep"):
            for name, use in self.uses().items():
                for what, error in (("ctrl-c", KeyboardInterrupt), ("gone", OSError)):
                    with self.subTest(use=name, what=what):
                        board = RunningBoard("zplc start", what, away=2)
                        with self.assertRaises(error):
                            use(self.tool(board))
                        self.assertFalse(board.running)

    def test_a_closed_terminal_and_a_kill_stop_it_too(self):
        for number in (signal.SIGHUP, signal.SIGTERM):
            self.addCleanup(signal.signal, number, signal.signal(number, signal.SIG_IGN))
            with self.subTest(signal=number.name), mock.patch.object(sys, "stdout"), mock.patch.object(sys, "stderr"):
                board = RunningBoard()
                tool = self.tool(board)
                tool.peek = lambda *_, number=number: os.kill(os.getpid(), number)
                with self.assertRaises(SystemExit) as ended:
                    zplc_tester.cli(lambda: tool.observe(0, [(0x1000, 1)]))
                self.assertEqual((ended.exception.code, board.running), (130, False))

    def test_a_second_signal_does_not_cut_the_stop_short(self):
        self.addCleanup(signal.signal, signal.SIGHUP, signal.signal(signal.SIGHUP, signal.default_int_handler))
        board = RunningBoard()
        board.running, plain = True, board.handle

        def handle(line):
            os.kill(os.getpid(), signal.SIGHUP)
            return plain(line)

        board.handle = handle
        self.assertTrue(zplc_tester.leave_stopped(self.tool(board)))

    def test_a_stop_that_is_not_confirmed_is_an_error_that_says_so(self):
        board = RunningBoard()
        plain = board.handle
        board.handle = lambda line: "ERROR: Scheduler stop failed (-1)\r\n" if line == "zplc stop" else plain(line)
        now = iter(range(0, 10_000, 10))
        with mock.patch.object(zplc_tester.time, "sleep"), mock.patch.object(zplc_tester.time, "monotonic", lambda: next(now)):
            with self.assertRaises(zplc_tester.StopError) as raised:
                self.tool(board).start_and_wait(0)
        self.assertIn("THE PROGRAM MAY BE RUNNING", str(raised.exception))


class StopConfirmation(unittest.TestCase):
    """Only a known stopped state of the top-level object confirms the stop; every other word sends Stop again."""

    def attempt(self, answer):
        class Board(RunningBoard):
            kind = "serial"

            def __init__(self):
                super().__init__()
                self.running, self.stops = True, 0

            def handle(self, line):
                if line == "zplc stop":
                    self.stops += 1
                    return "zplc stp: command not found\r\n"
                if line == "zplc status --json":
                    return answer + "\r\n"
                return super().handle(line)

        board, ticks = Board(), iter(range(100))
        stopped = zplc_tester.leave_stopped(ZPLCTester(transport=board), None, 3, lambda: next(ticks), lambda _: None)
        return stopped, board.running, board.stops

    def test_only_idle_error_and_uninit_are_stopped(self):
        for word in ("idle", "error", "uninit"):
            with self.subTest(state=word):
                self.assertEqual(self.attempt('{"state":"%s"}' % word)[:2], (True, True))

    def test_any_other_word_or_none_or_the_wifi_state_is_not_known_and_stop_is_sent_again(self):
        for answer in ('{"state":"running"}', '{"state":"paused"}', '{"state":"runing"}', '{"stae":"running"}',
                       '{"state":"stopped"}', '{"wifi":{"state":"idle"}}', 'not json'):
            with self.subTest(answer=answer):
                stopped, running, stops = self.attempt(answer)
                self.assertEqual((stopped, running), (False, True))
                self.assertGreater(stops, 1, "Stop is sent again while the state is not known")


class SecondCtrlC(unittest.TestCase):
    def test_the_first_ctrl_c_leaves_the_words_on_the_terminal(self):
        # its terminal is still there: the line that says how the board was left has to be seen
        before = {number: signal.getsignal(number) for number in [*zplc_tester.ENDS, signal.SIGINT]}
        for number, handler in before.items():
            self.addCleanup(signal.signal, number, handler)
        out, errors = sys.stdout, sys.stderr
        try:
            zplc_tester.end_like_ctrl_c()
            with self.assertRaises(KeyboardInterrupt):
                os.kill(os.getpid(), signal.SIGINT)
                time.sleep(1)
            seen = sys.stdout is out and sys.stderr is errors
        finally:
            sys.stdout, sys.stderr = out, errors
        self.assertTrue(seen, "the first Ctrl+C sent every later line to /dev/null")

    def test_a_second_ctrl_c_during_stop_says_it_is_in_progress_and_does_not_cut_it(self):
        original = signal.getsignal(signal.SIGINT)
        self.addCleanup(signal.signal, signal.SIGINT, original)
        zplc_tester.end_like_ctrl_c()

        class Board(RunningBoard):
            def __init__(self):
                super().__init__()
                self.running, self.signalled = True, False

            def handle(self, line):
                if line == "zplc stop" and not self.signalled:
                    self.signalled = True
                    os.kill(os.getpid(), signal.SIGINT)
                return super().handle(line)

        board, ticks = Board(), iter(range(100))
        with mock.patch.object(sys, "stderr", io.StringIO()) as errors:
            stopped = zplc_tester.leave_stopped(ZPLCTester(transport=board), None, 3, lambda: next(ticks), lambda _: None)
        self.assertTrue(stopped)
        self.assertFalse(board.running)
        self.assertIn("Stop is in progress", errors.getvalue())


    def test_a_port_that_was_opened_again_gets_the_stop_first(self):
        """Nothing is asked before it: a person is there, and named the port. The bench by serial port asks in its own `again`."""
        board, ticks = RunningBoard(), iter(range(100))
        board.running, whole, sent = True, board.handle, []
        board.handle = lambda line: (sent.append(line), whole(line))[1]
        self.assertTrue(zplc_tester.leave_stopped(None, lambda: ZPLCTester(transport=board), 3, lambda: next(ticks), lambda _: None))
        self.assertEqual(sent[0], "zplc stop")

    def test_only_the_first_end_is_an_interrupt_but_for_ctrl_c(self):
        """The first one is on its way to the stop: a terminal that closes, or a `kill`, does not cut it there."""
        for number in (*zplc_tester.ENDS, signal.SIGINT):
            self.addCleanup(signal.signal, number, signal.getsignal(number))
        out, errors = sys.stdout, sys.stderr
        for first in (signal.SIGHUP, signal.SIGTERM, signal.SIGINT):
            with self.subTest(first=first):
                zplc_tester.end_like_ctrl_c()
                try:
                    with self.assertRaises(KeyboardInterrupt):
                        os.kill(os.getpid(), first)
                        time.sleep(0.01)
                    for later in zplc_tester.ENDS:
                        os.kill(os.getpid(), later)
                        time.sleep(0.01)
                    self.assertNotIn(sys.stdout, (out, sys.__stdout__), "a terminal that closed takes no more lines")
                    with self.assertRaises(KeyboardInterrupt):
                        os.kill(os.getpid(), signal.SIGINT)
                        time.sleep(0.01)
                finally:
                    sys.stdout, sys.stderr = out, errors

    def test_a_ctrl_c_while_the_port_closes_does_not_lose_the_answer(self):
        before = {number: signal.getsignal(number) for number in [*zplc_tester.ENDS, signal.SIGINT]}
        for number, handler in before.items():
            self.addCleanup(signal.signal, number, handler)
        zplc_tester.end_like_ctrl_c()

        class Closing(ZPLCTester):
            def close(self):
                os.kill(os.getpid(), signal.SIGINT)
                time.sleep(0.01)
                super().close()

        board, ticks = RunningBoard(), iter(range(100))
        board.running = True
        with mock.patch.object(sys, "stderr", io.StringIO()):
            stopped = zplc_tester.leave_stopped(None, lambda: Closing(transport=board), 3, lambda: next(ticks), lambda _: None)
        self.assertTrue(stopped)


class RawSerialToolsClearLine(unittest.TestCase):
    def test_each_raw_serial_script_clears_the_line_before_its_first_newline(self):
        import test_comm_security as security  # noqa: PLC0415
        import test_modbus_tcp as modbus  # noqa: PLC0415
        from hil_devices import SPOIL_LINE  # noqa: PLC0415

        for module in (modbus, security):
            with self.subTest(script=module.__name__):
                class Recorder:
                    def __init__(self):
                        self.writes = []

                    def write(self, data):
                        self.writes.append(data)
                        return len(data)

                ser = Recorder()
                with mock.patch.object(module, "send_cmd", lambda *_, **__: ["ZPLC Runtime v1"]):
                    module.wait_for_shell_ready(ser, timeout_s=1)
                self.assertEqual(ser.writes[:1], [SPOIL_LINE], "cleared before the first bare CR")


class ModbusScript(unittest.TestCase):
    def test_a_failure_after_the_start_stops_the_program(self):
        import test_modbus_tcp as script  # noqa: PLC0415

        for end, error in ((ConnectionRefusedError, ConnectionRefusedError), (KeyboardInterrupt, KeyboardInterrupt)):
            with self.subTest(end=end.__name__):
                board = RunningBoard()

                def connect(*_args, end=end, **_more):
                    raise end

                with (
                    mock.patch.object(script, "serial", mock.Mock(Serial=lambda *a, **k: board)),
                    mock.patch.object(script, "resolve_port", lambda *_: "FAKE"),
                    mock.patch.object(script, "ZPLCTester", lambda **_: board.again()),
                    mock.patch.object(script, "wait_for_shell_ready", lambda *a, **k: None),
                    mock.patch.object(script, "collect_logs", lambda *a, **k: []),
                    mock.patch.object(script, "send_cmd", lambda *a, **k: []),
                    mock.patch.object(script, "upload_bytecode", lambda *a: None),
                    mock.patch.object(script, "poke_u16", connect),
                    mock.patch.object(script.time, "sleep"),
                    mock.patch.object(sys, "argv", ["test_modbus_tcp.py", "--skip-wifi", "--board-ip", "127.0.0.1"]),
                ):
                    with self.assertRaises(error):
                        script.main()
                self.assertFalse(board.running)


class Wire(ShellDevice):
    """Keeps every line that ran. `damage` changes what arrives of the nth writes (all of them from 0) that hold a text."""

    def __init__(self, good="", bad="", times=1):
        super().__init__()
        self.good, self.bad, self.times, self.ran = good.encode(), bad.encode(), times, []

    def write(self, data):
        if self.good and self.good in data and self.times:
            self.times -= 1
            return super().write(data.replace(self.good, self.bad))
        return super().write(data)

    def handle(self, line):
        self.ran.append(line)
        return f"OK: {line}\r\n"


class CheckedLines(unittest.TestCase):
    """A lost or changed digit of a force, a write or an address is another command, and the shell answers OK to it too."""

    CASES = [
        ("zplc dbg force set 0x1000 01", "0x1000", "0x100"), ("zplc dbg force set 0x1000 01", "0x1000", "0x1001"), ("zplc dbg force set 0x1000 01", "01", "81"),
        ("zplc dbg poke 0x28 12", "12", "1"), ("zplc dbg force clear 0x1000", "0x1000", "0x100"), ("zplc config set modbus_id 12", "12", "1"),
        ("zplc config set wifi_ssid plant", "plant", "plan"), ("zplc dbg peek 0x1000 4", "0x1000", "0x100"), ("zplc load 136", "136", "13"),
    ]

    def setUp(self):
        patch = mock.patch.multiple(checked_line, ECHO_S=0.02, SYNC_S=0.02)
        patch.start()
        self.addCleanup(patch.stop)

    def test_a_line_that_arrives_damaged_once_runs_whole_and_once(self):
        for command, good, bad in self.CASES:
            with self.subTest(command=command, arrives=bad):
                wire = Wire(good, bad)
                self.assertIn(f"OK: {command}", ZPLCTester(transport=wire).send(command))
                self.assertEqual(wire.ran, [command])

    def test_a_line_that_always_arrives_damaged_never_runs(self):
        for command, good, bad in self.CASES:
            with self.subTest(command=command, arrives=bad):
                wire = Wire(good, bad, times=-1)
                tester = ZPLCTester(transport=wire)
                if "peek" in command:
                    self.assertEqual(tester.send(command), "", "a read that could not be asked has no answer")
                else:
                    with self.assertRaises(checked_line.LineError) as raised:
                        tester.send(command)
                    self.assertIn("nothing was run", str(raised.exception))
                self.assertEqual(wire.ran, [])
                wire.good = b""
                tester.send("zplc stop")
                self.assertEqual(wire.ran, ["zplc stop"], "and what is left on the line does not wait for the next Enter")

    SECRETS = [
        *(f"zplc config set {key} hunter22" for key in ("wifi_pass", "mqtt_username", "mqtt_password", "azure_sas_key")),
        "zplc cert chunk 68756e746572", 'wifi connect -s "net" -k 1 -p "hunter 22"', "wifi connect -s net --psk hunter22 -k 1", "wifi connect -s net --passphrase=hunter22",
    ]
    SECRET = re.compile("hunter|68756e")

    def test_a_secret_stays_out_of_the_errors(self):
        for command in self.SECRETS:
            with self.subTest(command=command):
                with self.assertRaises(checked_line.LineError) as raised:
                    checked_line.send_line(Wire("e", "", times=-1), command)
                self.assertNotRegex(str(raised.exception), self.SECRET)
                self.assertIn(command.split()[1], str(raised.exception))

    def test_a_secret_stays_out_of_the_log_and_of_the_answer(self):
        class Repeats(Wire):
            def _answer(self, line):  # a log line meanwhile: the shell prints the line that runs again, broken at the width of the terminal
                self._rx += f"{NVS}\r\n{PROMPT} {line[:-3]}\r\n{line[-3:]}\r\nERROR: bad value {line.split()[-1]}\r\n{PROMPT}".encode()

        for command in self.SECRETS:
            for damage in (("", "", 0), ("e", "", -1)):
                with self.subTest(command=command, damaged=bool(damage[2])):
                    tester = ZPLCTester(transport=Repeats(*damage))
                    answer = ""
                    try:
                        answer = tester.send(command)
                    except checked_line.LineError:
                        pass
                    text = json.dumps([tester.log, answer])
                    self.assertNotRegex(text, self.SECRET)
                    self.assertNotIn("r22", text)
                    self.assertIn(command.split()[1], text)
        plain = ZPLCTester(transport=Wire())
        plain.send("zplc config set wifi_ssid plant")
        self.assertIn(("tx", "zplc config set wifi_ssid plant"), plain.log)

    def test_the_secret_keys_are_the_same_in_python_and_typescript(self):
        root = Path(__file__).resolve().parents[2]
        done = subprocess.run(
            ["bun", "-e", "import { SECRET_KEYS } from './packages/zplc-hil/src/checkedLine.ts'; console.log(JSON.stringify(SECRET_KEYS))"],
            cwd=root, capture_output=True, text=True, check=True,
        )
        self.assertEqual(json.loads(done.stdout), list(checked_line.SECRET_KEYS), "the Python and TypeScript secret key lists are the same")

    def test_a_secret_verdict_cut_by_a_log_line_stays_hidden(self):
        text = "ERROR: bad hunter\r\n[00:00:01.100,000] <inf> x\r\n22\r\n"
        said = checked_line.told_answer(text, "zplc config set wifi_pass hunter22")
        self.assertIn("ERROR:", said)
        self.assertNotIn("hunter", said)
        self.assertNotIn("22", said)
        self.assertIn("hidden", said)
        self.assertIn("secret", said)

    def test_a_secret_with_a_quote_or_backslash_is_hidden_decoded_too(self):
        for value, raw in (("a\\b", '"a\\b"'), ('"', '"\\""'), ("\\", '"\\x5c"')):
            command = f"zplc config set wifi_pass {raw}"
            with self.subTest(value=value):
                said = checked_line.told_answer(f"ERROR: bad {value} here", command)
                self.assertIn("ERROR:", said)
                self.assertNotIn(value, said)
                self.assertIn("hidden", said)

    def test_a_secret_that_arrives_after_a_timeout_stays_out_of_the_next_answer_and_log(self):
        class Delayed(Wire):
            def __init__(self):
                super().__init__()
                self.delay = False

            def write(self, data):
                if self.delay and b"zplc stop" not in data:
                    return len(data)  # the closing mark is not confirmed while the late echo is still on its way
                return super().write(data)

            def handle(self, line):
                if line == "zplc config set wifi_pass hunter22":
                    self.delay = True
                    return ""
                if self.delay:
                    self.delay = False
                    return "zplc:~$ zplc config set wifi_pass hun\r\n[00:00:01.100,000] <inf> x\r\nter22\r\nOK: done\r\n"
                return super().handle(line)

        tester = ZPLCTester(transport=Delayed())
        with mock.patch.object(checked_line, "SYNC_S", 0.02):
            with self.assertRaises(checked_line.LineError) as raised:
                tester.send("zplc config set wifi_pass hunter22", timeout=0.02)
            self.assertIn("not known", str(raised.exception))
            answer = tester.send("zplc stop", timeout=0.2)
        for text in (answer, json.dumps(tester.log)):
            self.assertNotIn("hunter", text)
            self.assertNotIn("hun", text)
            self.assertNotIn("ter22", text)
            self.assertNotIn("22", text)
        self.assertIn("hidden", answer)

    def test_after_a_confirmed_mark_healthy_reads_are_untouched(self):
        class Healthy(Wire):
            def handle(self, line):
                if line == "zplc config set wifi_pass 0123OK" or line == "zplc config set wifi_pass 0":
                    return "OK: Config updated\r\n"
                if line == "zplc cert chunk 01":
                    return "OK: Cert chunk accepted (1/2)\r\n"
                if line == "zplc status --json":
                    return '{"state":"running","stats":{"cycles":7}}\r\n'
                if line == "zplc dbg peek 0x1000 2":
                    return self.dump(bytes([0x01, 0x14]), 0x1000)
                if line == "zplc dbg force list --json":
                    return '{"count":0,"items":[]}\r\n'
                return super().handle(line)

        for secret in ("zplc config set wifi_pass 0123OK", "zplc config set wifi_pass 0", "zplc cert chunk 01"):
            with self.subTest(secret=secret):
                tester = ZPLCTester(transport=Healthy())
                tester.send(secret)
                status = tester.send("zplc status --json")
                self.assertIn('"cycles":7', status)
                self.assertNotIn("hidden", status)
                self.assertEqual(tester.peek(0x1000, 2), [0x01, 0x14])
                forces = tester.send("zplc dbg force list --json")
                self.assertIn('"count":0', forces)
                from language_tester import LanguageTester  # noqa: PLC0415
                self.assertEqual(LanguageTester(transport=Healthy()).scan_count(), 7)

    def test_a_command_with_a_byte_over_7f_is_refused_before_anything_is_sent(self):
        for command in ('zplc config set hostname "caf\u00e9"', 'zplc config set mqtt_username "Jos\u00e9"'):
            with self.subTest(command=command):
                wire = Wire()
                with self.assertRaises(checked_line.LineError) as raised:
                    checked_line.send_line(wire, command)
                self.assertIn("0x7F", str(raised.exception))
                self.assertEqual(wire.ran, [])
                self.assertEqual(bytes(wire._rx), b"")

    def test_a_checked_command_with_a_swallowed_enter_raises_unknown_outcome(self):
        class SwallowsEnter(Wire):
            def write(self, data):
                if data == b"\r":
                    return super().write(b"\x1b")
                return super().write(data)

        wire = SwallowsEnter()
        with mock.patch.multiple(checked_line, ECHO_S=0.02, SYNC_S=0.02):
            with self.assertRaises(checked_line.LineError) as raised:
                ZPLCTester(transport=wire).send("zplc dbg poke 0x28 12", timeout=0.05)
        self.assertIn("not known", str(raised.exception))
        self.assertEqual(wire.ran, [])

    def test_a_damaged_character_that_is_an_enter_leaves_an_open_quote_and_runs_whole_once(self):
        wire = Wire("0x1000", "0x10\r00")
        self.assertIn("OK: zplc dbg force set 0x1000 01", ZPLCTester(transport=wire).send("zplc dbg force set 0x1000 01"))
        self.assertEqual(wire.ran, ["zplc dbg force set 0x1000 01"])

    def test_a_board_whose_echo_is_off_gets_it_back(self):
        wire = Wire()
        tester = ZPLCTester(transport=wire)
        wire.echo = False
        tester.send("zplc dbg poke 0x28 12")
        self.assertEqual((wire.ran, wire.echo), (["zplc dbg poke 0x28 12"], True))

    def test_a_board_that_never_echoes_is_told(self):
        wire = Wire("shell echo on", "shell echo no", times=-1)
        wire.echo = False
        with self.assertRaises(checked_line.LineError) as raised:
            ZPLCTester(transport=wire).send("zplc dbg poke 0x28 12")
        self.assertIn("echo", str(raised.exception))
        self.assertNotIn("zplc dbg poke 0x28 12", wire.ran)

    def test_ctrl_c_while_a_line_is_typed_leaves_nothing_on_the_line(self):
        wire = Wire()
        plain = wire._echo

        def interrupted(typed):
            wire._echo = plain
            raise KeyboardInterrupt

        wire._echo = interrupted
        with self.assertRaises(KeyboardInterrupt):
            ZPLCTester(transport=wire).send("zplc dbg poke 0x28 12")
        wire.write(b"\r\n")
        self.assertEqual(wire.ran, [])

    def test_a_stop_goes_out_without_waiting_for_an_echo(self):
        wire = Wire()
        wire.echo = False
        ZPLCTester(transport=wire).ser.write(b"zplc dbg poke 0x28 1")
        with mock.patch.object(checked_line, "type_line", side_effect=AssertionError("not for a stop")):
            checked_line.send_line(wire, "zplc stop")
        self.assertEqual(wire.ran, ["zplc stop"])

    def test_the_scripts_with_a_port_of_their_own_use_the_same_rule(self):
        import test_comm_security as security  # noqa: PLC0415
        import test_modbus_tcp as modbus  # noqa: PLC0415

        with mock.patch.object(modbus.time, "sleep"):
            for name, use in (("poke_u16", lambda w: modbus.poke_u16(w, 0x28, 0x0C)), ("modbus send_cmd", lambda w: modbus.send_cmd(w, "zplc dbg poke 0x28 12")),
                              ("security send_cmd", lambda w: security.send_cmd(w, "zplc dbg poke 0x28 12"))):
                with self.subTest(use=name):
                    wire = Wire("0x28", "0x2")
                    use(wire)
                    self.assertEqual([line for line in wire.ran if "0x28" in line or "0x2 " in line], ["zplc dbg poke 0x28 12"])


class CleanupAndMark(unittest.TestCase):
    def test_strip_mark_takes_mark_lines_and_refusal_wherever_they_are(self):
        log = "[00:00:01.100,000] <inf> zplc: a log line"
        pieces = ["zplc stop", "OK: done", 'zplc:~$ zzz"', 'not terminated: "', "zplc:~$ "]
        for at in range(len(pieces) + 1):
            with self.subTest(at=at):
                text = "\r\n".join(pieces[:at] + [log] + pieces[at:]) + "\r\n"
                cleaned = checked_line.strip_mark(text)
                self.assertNotIn('zzz"', cleaned)
                self.assertNotIn('not terminated', cleaned)
                self.assertIn("OK: done", cleaned)
                self.assertIn(log, cleaned)
                raw = [p + "\r\n" for p in pieces]
                raw.insert(at, log + "\r\n")
                answer = zplc_tester.shell_answer(checked_line.strip_mark("".join(raw)), "zplc stop")
                self.assertIn("OK: done", answer or "")
                self.assertNotIn('zzz"', answer or "")
                self.assertNotIn("not terminated", answer or "")
        for log in ("[SCHED] Scheduler stopped", "[00:00:01.100,000] <inf> zplc: a log line"):
            raw = f"{log}\r\nzplc stop\r\n{log}\r\nprompted\r\nOK: Scheduler stopped\r\nzplc:~$ "
            if log.startswith("["):
                answer = zplc_tester.shell_answer(raw, "zplc stop")
                self.assertIn("OK: Scheduler stopped", answer or "")
                if not log.startswith("[00:"):
                    self.assertNotIn("SCHED", answer or "")
        answer = zplc_tester.shell_answer("zplc stop\r\n[SCHED] Scheduler stopped\r\nOK: Scheduler stopped\r\nzplc:~$ ", "zplc stop")
        self.assertEqual(answer, "OK: Scheduler stopped\nzplc:~$")
        command = "zplc config set wifi_ssid plant_" + "x" * 70
        guarded = checked_line.guarded(command)
        wrapped = guarded[:72] + "\r\n" + guarded[72:]
        raw = f"{command}\x1b[80D\x1b[J[SCHED] stopped\r\n\x1b[1;32mzplc:~$ \x1b[m{wrapped}\r\nOK: Config updated\r\nzplc:~$ "
        self.assertEqual(zplc_tester.shell_answer(raw, command, "OK:"), "OK: Config updated")

    def test_stop_and_clear_tries_both_in_order_and_returns_both_errors(self):
        tester = ZPLCTester(transport=Wire())
        calls = []
        errors = []

        def fail(command, **options):
            calls.append(command)
            error = RuntimeError(f"{command} broke")
            errors.append(error)
            raise error

        tester.send = fail
        found = tester.stop_and_clear()
        self.assertEqual(calls, ["zplc stop", "zplc dbg force clear_all"])
        self.assertEqual(found, errors)

    def test_a_body_error_keeps_its_text_and_notes_cleanup_errors(self):
        import hil_steps  # noqa: PLC0415

        class Steps(hil_steps.BenchSteps):
            pass

        tester = ZPLCTester(transport=Wire())
        calls = []

        def fail(command, **options):
            calls.append(command)
            raise RuntimeError(f"{command} broke")

        tester.send = fail
        steps = object.__new__(Steps)
        steps.tester = tester
        try:
            raise ValueError("the body failed")
        except ValueError as body:
            with self.assertRaises(ValueError) as raised:
                try:
                    raise body
                finally:
                    steps.stop_and_clear()
        self.assertIn("the body failed", str(raised.exception))
        self.assertIn("zplc stop broke", str(raised.exception))
        self.assertIn("zplc dbg force clear_all broke", str(raised.exception))
        self.assertEqual(calls, ["zplc stop", "zplc dbg force clear_all"])

    def test_an_end_in_the_cleanup_says_first_that_the_program_may_be_running(self):
        """Who waited 30 s for a board that takes no stop presses Ctrl+C in the cleanup: `cli` then says only that it was interrupted."""
        def body():
            try:
                raise RuntimeError(f"{zplc_tester.MAY_BE_RUNNING}: the board did not confirm the stop")
            except RuntimeError as error:
                zplc_tester.note_cleanup_errors(error, [KeyboardInterrupt()])

        with mock.patch.object(zplc_tester, "end_like_ctrl_c"), mock.patch("sys.stderr", io.StringIO()) as said, mock.patch("sys.stdout", io.StringIO()):
            with self.assertRaises(SystemExit) as ended:
                zplc_tester.cli(body)
        self.assertNotEqual(ended.exception.code, 0)
        self.assertIn(zplc_tester.MAY_BE_RUNNING, said.getvalue())


class FixtureCleanup(unittest.TestCase):
    def test_a_fixture_stops_before_releasing_its_forces(self):
        import language_tester  # noqa: PLC0415

        class Tester(language_tester.LanguageTester):
            def __init__(self):
                super().__init__(transport=Wire())
                self.calls = []

            def upload_bytecode(self, bytecode):
                pass

            def send(self, command, **options):
                self.calls.append(command)
                if command == "zplc status --json":
                    return '{"state":"idle"}'
                return "OK: done"

        tester = Tester()
        fixture = {"id": "x", "title": "x", "source": "x", "phases": []}
        self.assertEqual(tester.run_fixture(fixture, bytecode=[]), [])
        self.assertIn("zplc stop", tester.calls)
        self.assertIn("zplc dbg force clear_all", tester.calls)
        self.assertLess(tester.calls.index("zplc stop"), tester.calls.index("zplc dbg force clear_all"))

    def test_a_failed_stop_still_releases_the_forces_and_raises_the_stop_error(self):
        import language_tester  # noqa: PLC0415
        from contextlib import contextmanager  # noqa: PLC0415

        class Tester(language_tester.LanguageTester):
            def __init__(self):
                super().__init__(transport=Wire())
                self.calls = []

            def upload_bytecode(self, bytecode):
                pass

            @contextmanager
            def left_stopped(self):
                yield

            def send(self, command, **options):
                self.calls.append(command)
                if command == "zplc stop":
                    raise RuntimeError("stop broke")
                return "OK: done"

        tester = Tester()
        fixture = {"id": "x", "title": "x", "source": "x", "phases": []}
        with self.assertRaisesRegex(RuntimeError, "stop broke"):
            tester.run_fixture(fixture, bytecode=[])
        self.assertEqual(tester.calls[-2:], ["zplc stop", "zplc dbg force clear_all"])


class EvidenceHint(unittest.TestCase):
    def test_only_a_hardware_record_is_offered_for_evidence_refs(self):
        import run_chain  # noqa: PLC0415

        self.assertIn("adds it to evidence_refs", run_chain.evidence_hint({"evidence_level": "hardware"}, "rpi-pico"))
        emulated = run_chain.evidence_hint({"evidence_level": "emulated"}, "rpi-pico")
        self.assertNotIn("adds it", emulated)
        self.assertIn("never added to evidence_refs", emulated)


if __name__ == "__main__":
    unittest.main()
