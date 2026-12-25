"""store_times.py on a Python fake of the board: no port, no hardware. Its times mean nothing about a board."""

import io
import os
import struct
import tempfile
import unittest
import zlib
from contextlib import redirect_stderr
from pathlib import Path

os.environ["ZPLC_HIL_FORBID_SERIAL"] = "1"  # nothing in this test run may open a port

import store_times  # noqa: E402
from hil_devices import ShellDevice  # noqa: E402
from plant_io_bench import DEFINITION, ERR, MSG, proto  # noqa: E402
from zplc_tester import ZPLCTester  # noqa: E402

NAMES = {number: name for name, number in MSG.items()}
STATE = next(number for number, name in ERR.items() if name == "STATE")


class Board(ShellDevice):
    """Takes a program as the firmware does. `slow` adds seconds to the clock of the test for a message."""

    def __init__(self, slow=None, corrupt=False):
        super().__init__()
        self.slow, self.corrupt = slow or {}, corrupt
        self.now, self.asked, self.running, self.received, self.stored = 0.0, [], False, b"", b""

    def clock(self):
        return self.now

    def sleep(self, seconds):
        self.now += seconds

    def handle(self, line):
        decoder = proto.Decoder(DEFINITION, 512)
        decoder.push(bytes.fromhex(line.split()[2]))
        frame = decoder.frames[0]
        name = NAMES[frame["message"]]
        self.asked.append(name)
        self.now += self.slow.get(name, 0.001)
        status, body = self.answer(name, frame["payload"])
        return f"ZF:{proto.encode_frame(DEFINITION, 1, frame['message'], frame['sequence'], bytes([status]) + body).hex()}\r\n"

    def answer(self, name, payload):
        if name == "PROGRAM_BEGIN":
            if self.running:
                return STATE, b""
            self.received = b""
            return 0, struct.pack("<H", 100)
        if name == "PROGRAM_CHUNK":
            self.received += payload[4:]
            return 0, struct.pack("<I", len(self.received))
        if name == "PROGRAM_COMMIT":
            self.stored = b"another" if self.corrupt else self.received
            return 0, struct.pack("<III", len(self.stored), zlib.crc32(self.stored), 1)
        if name in ("RUN", "STOP"):
            self.running = name == "RUN"
        return 0, bytes(16)


class StoreTimesTest(unittest.TestCase):
    def run_on(self, board, deploys=3, typed="rpi_pico", is_tty=True):
        said = []
        with tempfile.TemporaryDirectory() as folder, redirect_stderr(io.StringIO()):
            paths = [Path(folder) / name for name in ("a", "b")]
            for path in paths:
                path.write_bytes(path.name.encode() * 250)
            code = store_times.main(
                ["--board", "rpi_pico", "--deploys", str(deploys), "--programs", *map(str, paths)],
                is_tty=is_tty, ask=lambda _: typed, open_tester=lambda: ZPLCTester(transport=board), clock=board.clock,
                sleep=board.sleep, say=said.append,
            )
        return code, "\n".join(said)

    def test_it_times_each_deploy_and_stop_and_leaves_the_program_stopped(self):
        board = Board(slow={"PROGRAM_BEGIN": 0.7, "PROGRAM_COMMIT": 2.0, "STOP": 1.5})
        code, said = self.run_on(board)
        self.assertEqual(code, 0, said)
        self.assertEqual([board.asked.count(name) for name in ("PROGRAM_BEGIN", "PROGRAM_CHUNK", "PROGRAM_COMMIT", "RUN")], [3, 9, 3, 3])
        self.assertEqual((board.asked[-1], board.running, board.stored), ("STOP", False, b"a" * 250))
        self.assertIn("longest: first command 700 ms, store 2000 ms", said)
        self.assertIn("stop 1500 ms", said)
        self.assertIn("enough for all of them", said)

    def test_an_answer_after_the_limit_of_zplc_is_measured_and_fails(self):
        code, said = self.run_on(Board(slow={"STOP": 31.0}))
        self.assertEqual(code, 1)
        self.assertIn("NOT enough for: stop", said)

    def test_a_program_that_was_stored_wrong_stops_the_run(self):
        code, said = self.run_on(Board(corrupt=True))
        self.assertEqual(code, 1)
        self.assertIn("STOPPED: the board read back a program that is not the one that was sent", said)

    def test_only_a_person_who_types_the_board_id_starts_it(self):
        for options in ({"typed": "yes"}, {"is_tty": False}):
            board = Board()
            self.assertEqual(self.run_on(board, **options)[0], 2)
            self.assertEqual(board.asked, [])


if __name__ == "__main__":
    unittest.main()
