#!/usr/bin/env python3
"""How long a board takes to store: the first command of a deploy, its last one, and a stop, while its store fills up.

A PERSON runs this at the bench (AGENTS.md rule 8): it deploys, runs and stops programs on the board. It refuses to start
unless stdin is a terminal and the person types the board id. It never flashes, and it leaves the last program stopped.

    python3 tools/hil/store_times.py --board rpi_pico --programs a.zplc b.zplc --deploys 40

ZPLC waits 30 s for these answers (STORING_TIMEOUT_MS of deviceLink.ts), a limit that was calculated and never measured.
The programs are deployed in turn with the messages that ZPLC sends, so that every deploy writes. A program with a RETAIN
variable that changes makes each stop write too. Exit status: 0 every answer came within the limit, 1 one did not or the
board refused, 2 it did not start.
"""
from __future__ import annotations

import argparse
import struct
import sys
import time
import zlib
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from plant_io_bench import MAX_PAYLOAD, BenchError, Link  # noqa: E402

LIMIT_MS = 30_000
WAIT_S = 90  # longer than the limit: a slow answer is measured and not lost


def timed(link: Link, name: str, payload: bytes = b"") -> tuple[bytes, float]:
    """The answer without its status byte, and the milliseconds that it took."""
    start = link.clock()
    answer = link.call(name, payload)
    return answer, (link.clock() - start) * 1000


def deploy(link: Link, program: bytes) -> dict[str, float]:
    """One deploy, as ZPLC sends it."""
    start = link.clock()
    answer, first = timed(link, "PROGRAM_BEGIN", struct.pack("<II", len(program), zlib.crc32(program)))
    size = max(1, struct.unpack_from("<H", answer)[0])
    for offset in range(0, len(program), size):
        link.call("PROGRAM_CHUNK", struct.pack("<I", offset) + program[offset : offset + size])
    answer, store = timed(link, "PROGRAM_COMMIT")
    if struct.unpack_from("<II", answer) != (len(program), zlib.crc32(program)):
        raise BenchError("the board read back a program that is not the one that was sent")
    return {"first": first, "store": store, "deploy": (link.clock() - start) * 1000}


def measure(link: Link, programs: list[bytes], deploys: int, run_s: float, say=print) -> list[dict[str, float]]:
    link.call("HELLO", bytes([1]) + struct.pack("<H", MAX_PAYLOAD))
    link.call("SESSION_OPEN", bytes([0]) + bytes(32) + b"store-times".ljust(16, b"\0"))
    link.call("STOP")
    say("times in ms\n deploy   first command   store   whole deploy   stop")
    rows: list[dict[str, float]] = []
    for index in range(deploys):
        row = deploy(link, programs[index % len(programs)])
        link.call("RUN")
        link.sleep(run_s)
        row["stop"] = timed(link, "STOP")[1]
        rows.append(row)
        say(f"{index + 1:7}{row['first']:16.0f}{row['store']:8.0f}{row['deploy']:15.0f}{row['stop']:7.0f}")
    return rows


def main(argv=None, *, is_tty=None, ask=input, open_tester=None, clock=time.monotonic, sleep=time.sleep, say=print) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--board", required=True, help="the IDE board id, for example rpi_pico")
    parser.add_argument("--programs", required=True, nargs="+", type=Path, help="two compiled programs (.zplc) that differ")
    parser.add_argument("--deploys", type=int, default=40)
    parser.add_argument("--run-s", type=float, default=1.0, help="seconds that each program runs before its stop")
    parser.add_argument("--port", help="the serial port; else ZPLC_SERIAL_PORT, else found from the USB identifiers of the board")
    args = parser.parse_args(argv)
    fail = lambda message: (print(f"error: {message}", file=sys.stderr), 2)[1]  # noqa: E731
    if args.deploys < 1:
        return fail("--deploys must be positive")
    if missing := [str(path) for path in args.programs if not path.is_file()]:
        return fail(f"not a file: {', '.join(missing)}")
    if not (sys.stdin.isatty() if is_tty is None else is_tty):
        return fail("this script is run by a person at the bench: stdin is not a terminal")
    say(f"This run replaces the program of the board '{args.board}' {args.deploys} times, and starts and stops it each time.\n"
        "Nothing dangerous may be connected to its outputs.")
    if ask(f"Type the board id ({args.board}) to start: ").strip() != args.board:
        return fail("the typed board id differs: nothing was started")
    if open_tester is None:
        from zplc_tester import ZPLCTester  # noqa: PLC0415

        open_tester = lambda: ZPLCTester(port=args.port, board=args.board)  # noqa: E731
    try:
        link = Link(open_tester(), WAIT_S, clock, sleep)
        rows = measure(link, [path.read_bytes() for path in args.programs], args.deploys, args.run_s, say)
    except (BenchError, OSError) as error:
        say(f"STOPPED: {error}. The board may be running: look at its outputs.")
        return 1
    worst = {name: max(row[name] for row in rows) for name in ("first", "store", "deploy", "stop")}
    say(f"longest: first command {worst['first']:.0f} ms, store {worst['store']:.0f} ms, whole deploy {worst['deploy']:.0f} ms, "
        f"stop {worst['stop']:.0f} ms")
    late = [name for name in ("first", "store", "stop") if worst[name] > LIMIT_MS]
    say(f"ZPLC waits {LIMIT_MS / 1000:.0f} s for each answer: " + (f"NOT enough for: {', '.join(late)}" if late else "enough for all of them"))
    return 1 if late else 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as error:  # a port that would not open, no port chosen
        print(f"error: {error}", file=sys.stderr)
        sys.exit(2)
