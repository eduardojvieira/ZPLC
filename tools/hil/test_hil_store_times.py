"""store_times.py on a Python fake of the board: no port, no hardware. Its times mean nothing about a board."""

import io
import json
import os
import signal
import struct
import tempfile
import unittest
import zlib
from contextlib import redirect_stderr
from pathlib import Path

os.environ["ZPLC_HIL_FORBID_SERIAL"] = "1"  # nothing in this test run may open a port

import store_times  # noqa: E402
from hil_devices import ShellDevice  # noqa: E402
from hil_record import IDENTITY_KEYS  # noqa: E402
from plant_io_bench import CAP_PROGRAM_IDENTITY, DEFINITION, ERR, MSG, proto  # noqa: E402
from test_plant_io_bench import container  # noqa: E402
from zplc_tester import ZPLCTester  # noqa: E402

NAMES = {number: name for name, number in MSG.items()}
STATUS = {name: number for number, name in ERR.items()}
SESSION_S = 30  # the firmware ends a session this long after its last request (idle_timeout_s)


class Board(ShellDevice):
    """Takes a program as the firmware does, and ends the session as it does. `slow` gives the seconds of the answers of a message, in turn."""

    def __init__(self, slow=None, corrupt=False, board="rpi_pico/rp2040", act=None, capabilities=CAP_PROGRAM_IDENTITY):
        super().__init__()
        self.slow, self.corrupt, self.board, self.act = {k: list(v) for k, v in (slow or {}).items()}, corrupt, board, act
        self.capabilities = capabilities
        self.now, self.asked, self.running, self.stored = 0.0, [], False, b""
        self.session, self.received = False, None
        self.back = None  # what opening the port once more does

    def clock(self):
        return self.now

    def sleep(self, seconds):
        self.now += seconds
        if self.act and self.running:
            self.act(self)

    def handle(self, line):
        if line == "zplc sys build --json":
            return json.dumps({**dict.fromkeys(IDENTITY_KEYS, 0), "board": self.board}) + "\r\n"
        if line == "zplc stop":
            self.asked.append("STOP")
            self.running = False
            return "OK: Scheduler stopped\r\n"
        if line == "zplc status --json":
            return '{"state":"%s"}\r\n' % ("running" if self.running else "idle")
        if not line.startswith("zplc link "):
            return "ERROR: unknown\r\n"
        decoder = proto.Decoder(DEFINITION, 512)
        decoder.push(bytes.fromhex(line.split()[2]))
        frame = decoder.frames[0]
        name = NAMES[frame["message"]]
        self.asked.append(name)
        took = self.slow[name].pop(0) if self.slow.get(name) else 0.001
        self.now += took
        status, body = self.answer(name, frame["payload"])
        if took >= SESSION_S:
            self.session, self.received = False, None
        return f"ZF:{proto.encode_frame(DEFINITION, 1, frame['message'], frame['sequence'], bytes([status]) + body).hex()}\r\n"

    def answer(self, name, payload):
        if name == "HELLO":
            return 0, struct.pack("<BBHI", 1, 1, 512, self.capabilities)
        if name == "SESSION_OPEN":  # one that is open on this link ends, and its transfer with it
            self.session, self.received = True, None
            return 0, bytes(16)
        if not self.session:
            return STATUS["NO_SESSION"], b""
        if name == "PROGRAM_BEGIN":
            if self.running:
                return STATUS["STATE"], b""
            self.received = b""
            return 0, struct.pack("<H", 100)
        if name in ("PROGRAM_CHUNK", "PROGRAM_COMMIT") and self.received is None:
            return STATUS["STATE"], b""
        if name == "PROGRAM_CHUNK":
            self.received += payload[4:]
            return 0, struct.pack("<I", len(self.received))
        if name == "PROGRAM_COMMIT":
            self.stored, self.received = b"another" if self.corrupt else self.received, None
            return 0, struct.pack("<III", len(self.stored), zlib.crc32(self.stored), 1)
        if name in ("RUN", "STOP"):
            self.running = name == "RUN"
        return 0, bytes(16)


class StoreTimesTest(unittest.TestCase):
    def run_on(self, board, deploys=3, typed="rpi_pico", is_tty=True, keep=None, identity_first=True):
        said = []
        with tempfile.TemporaryDirectory() as folder, redirect_stderr(io.StringIO()) as errors:
            paths = [Path(folder) / name for name in ("a", "b")]
            for path in paths:
                path.write_bytes(container(path.name.encode() * 200, identity_first))
            out = Path(folder) / "times.txt"
            if keep is not None:
                out.write_text(keep)
            self.opened = 0

            def open_tester():
                self.opened += 1
                if self.opened > 1 and board.back:
                    board.back()
                return ZPLCTester(transport=board)

            code = store_times.main(
                ["--board", "rpi_pico", "--deploys", str(deploys), "--out", str(out), "--programs", *map(str, paths)],
                is_tty=is_tty, ask=lambda _: typed, open_tester=open_tester, clock=board.clock,
                sleep=board.sleep, say=lambda text, end="\n": said.append(text + end),
            )
            self.file = out.read_text() if out.exists() else None
            self.errors = errors.getvalue()
        return code, "".join(said)

    def test_it_times_each_deploy_and_stop_and_leaves_the_program_stopped(self):
        board = Board(slow={"PROGRAM_BEGIN": [0.7] * 3, "PROGRAM_COMMIT": [2.0] * 3, "STOP": [1.5] * 4})
        code, said = self.run_on(board)
        self.assertEqual(code, 0, said)
        self.assertEqual([board.asked.count(name) for name in ("PROGRAM_BEGIN", "PROGRAM_CHUNK", "PROGRAM_COMMIT", "RUN")], [3, 9, 3, 3])
        self.assertEqual((board.running, board.stored), (False, container(b"a" * 200)))
        self.assertIn("longest: first command 700 ms, store 2000 ms", said)
        self.assertIn("stop 1500 ms", said)
        self.assertIn("The program is stopped", said)
        self.assertTrue(self.file and said.endswith(self.file), "the file holds what the person saw")

    def test_a_slow_answer_is_printed_and_judged_although_the_board_ended_the_session(self):
        for name, label in (("PROGRAM_BEGIN", "first command"), ("PROGRAM_COMMIT", "store"), ("STOP", "stop")):
            with self.subTest(slow=name):
                board = Board(slow={name: [0.001, 35.0]})
                code, said = self.run_on(board)
                self.assertEqual(code, 1, said)
                self.assertIn("35000", said.split("longest:")[0], "printed when it was measured")
                self.assertIn(f"NOT enough for: {label}", said)
                self.assertGreaterEqual(board.asked.count("PROGRAM_COMMIT"), 3, "the run went on to its end")
                self.assertFalse(board.running)

    def test_a_deploy_that_can_never_begin_in_time_ends_the_run_with_its_verdict(self):
        code, said = self.run_on(Board(slow={"PROGRAM_BEGIN": [35.0, 36.0]}))
        self.assertEqual(code, 1)
        self.assertIn("36000", said.split("longest:")[0])
        self.assertIn("NOT enough for: first command", said)
        self.assertIn("nothing was proven", said.lower(), "a run that ended early proves nothing")

    def test_a_refused_store_is_not_counted_and_the_verdict_says_nothing_was_proven(self):
        class Refuses(Board):
            def answer(self, name, payload):
                return (STATUS["PROGRAM_INVALID"], b"") if name == "PROGRAM_COMMIT" else super().answer(name, payload)

        code, said = self.run_on(Refuses())
        self.assertEqual(code, 1)
        self.assertIn("The run ended early", said)
        longest = said.split("longest:")[1].splitlines()[0] if "longest:" in said else ""
        self.assertNotIn("store", longest)
        self.assertNotIn("enough for all that was measured", said)
        self.assertIn("nothing was proven", said.lower())

    def test_no_answer_at_all_is_a_time_too(self):
        code, said = self.run_on(Board(slow={"PROGRAM_COMMIT": [store_times.WAIT_S + 5.0]}))
        self.assertEqual(code, 1)
        self.assertIn("NOT enough for: store", said)

    def test_more_than_the_longest_calculated_time_is_a_finding_although_zplc_would_wait(self):
        code, said = self.run_on(Board(slow={"STOP": [0.001, 16.0]}))
        self.assertEqual(code, 1)
        self.assertIn("FINDING: more than 15 s for: stop", said)
        self.assertNotIn("NOT enough", said)

    def test_a_program_that_was_stored_wrong_stops_the_run(self):
        code, said = self.run_on(Board(corrupt=True))
        self.assertEqual(code, 1)
        self.assertIn("the board read back a program that is not the one that was sent", said)
        self.assertIn("longest:", said)

    def test_a_firmware_without_program_identity_is_refused_before_the_session(self):
        board = Board(capabilities=0)
        code, said = self.run_on(board)
        self.assertEqual(code, 1)
        self.assertIn("PROGRAM_IDENTITY", said)
        self.assertNotIn("SESSION_OPEN", board.asked)
        self.assertNotIn("PROGRAM_BEGIN", board.asked)
        self.assertFalse(board.running)

    def test_ctrl_c_stops_the_program_and_says_so_in_one_line(self):
        def interrupt(board):
            board.act = None
            raise KeyboardInterrupt

        board = Board(act=interrupt)
        code, said = self.run_on(board)
        self.assertEqual((code, board.asked[-1], board.running), (1, "STOP", False))
        self.assertIn("Interrupted. The program is stopped. Look at the outputs: they must be off.", said)

    def test_a_closed_terminal_and_a_kill_stop_the_program_too(self):
        for number in (signal.SIGHUP, signal.SIGTERM):
            self.addCleanup(signal.signal, number, signal.signal(number, signal.SIG_IGN))
            with self.subTest(signal=number.name):
                def end(board, number=number):
                    board.act = None
                    os.kill(os.getpid(), number)

                board = Board(act=end)
                code, _ = self.run_on(board)
                self.assertEqual((code, board.asked[-1], board.running), (1, "STOP", False))
                self.assertIn("The program is stopped", self.file)

    def test_an_interrupted_wait_is_told_in_seconds_and_never_judged_enough(self):
        for waited, verdict in ((12.0, "NOT KNOWN for: store"), (40.0, "NOT enough for: store")):
            with self.subTest(waited=waited):
                board = Board()
                plain = board.answer

                def answer(name, payload, board=board, plain=plain, waited=waited):
                    if name == "PROGRAM_COMMIT":
                        board.now += waited
                        raise KeyboardInterrupt
                    return plain(name, payload)

                board.answer = answer
                code, said = self.run_on(board)
                self.assertEqual(code, 1)
                self.assertIn(f"no answer to PROGRAM_COMMIT in the {waited:.0f} s", said)
                self.assertIn(verdict, said)
                self.assertNotIn("enough for all", said)
                self.assertNotIn(", store", said.split("longest:")[1].splitlines()[0], "a wait is no measured time")
                self.assertEqual(board.asked[-1], "STOP")

    def test_a_program_that_cannot_be_stopped_sends_the_person_to_the_power(self):
        def gone(board):
            def dead(_line):
                raise OSError("the port is gone")

            board.handle = dead

        code, said = self.run_on(Board(act=gone))
        self.assertEqual(code, 1)
        self.assertIn("THE PROGRAM MAY BE RUNNING", said)
        self.assertIn("take its power away", said)
        self.assertGreater(self.opened, 2, "the port was opened again and again")

    def test_a_port_that_comes_back_is_opened_again_for_the_stop(self):
        def gone(board):
            plain = board.handle

            def dead(_line):
                raise OSError("the port is gone")

            def back():
                board.handle = plain

            board.act, board.handle, board.back = None, dead, back

        board = Board(act=gone)
        code, said = self.run_on(board)
        self.assertEqual((code, board.running, board.asked[-1]), (1, False, "STOP"))
        self.assertIn("The program is stopped", said)

    def test_only_a_person_who_types_the_board_id_starts_it(self):
        for options in ({"typed": "yes"}, {"is_tty": False}):
            board = Board()
            self.assertEqual(self.run_on(board, **options)[0], 2)
            self.assertEqual(board.asked, [])

    def test_another_board_or_one_that_does_not_say_which_it_is_gets_nothing(self):
        for name in ("esp32s3_devkitc/esp32s3/procpu", ""):
            board = Board(board=name)
            self.assertEqual(self.run_on(board)[0], 2)
            self.assertEqual(board.asked, [])
            self.assertIn("rpi_pico/rp2040", self.errors)

    def test_a_file_that_does_not_start_with_its_identity_is_not_deployed(self):
        board = Board()
        self.assertEqual(self.run_on(board, identity_first=False)[0], 2)
        self.assertEqual(board.asked, [])
        self.assertIn("does not start with its identity", self.errors)

    def test_the_file_of_an_earlier_try_is_never_written_over(self):
        board = Board()
        self.assertEqual(self.run_on(board, keep="the first try")[0], 2)
        self.assertEqual((self.file, board.asked), ("the first try", []))


if __name__ == "__main__":
    unittest.main()
