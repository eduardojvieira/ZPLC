#!/usr/bin/env python3
"""How long a board takes to store: the first command of a deploy, its last one, and a stop, while its store fills up.

A PERSON runs this at the bench (AGENTS.md rule 8): it deploys, runs and stops programs on the board. It refuses to start
unless stdin is a terminal, the person types the board id, and the board says that it is that one. It never flashes. However it
ends, also with Ctrl+C or a closed terminal, it stops the program and says whether it could.

    python3 tools/hil/store_times.py --board rpi_pico --programs a.zplc b.zplc --deploys 40 --out times-1.txt

ZPLC waits 30 s for these answers (STORING_TIMEOUT_MS of deviceLink.ts), a limit that was calculated and never measured.
The programs are deployed in turn with the messages that ZPLC sends, so that every deploy writes. A program with a RETAIN
variable that changes makes each stop write too. Each time is printed as it is measured, and what is printed goes to --out,
which is never written over. Exit status: 0 every answer came within 15 s, 1 one did not or the run ended early, 2 it did
not start.
"""
from __future__ import annotations

import argparse
import json
import struct
import sys
import time
import zlib
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from inspect_zplc import proof_problem  # noqa: E402
from plant_io_bench import ERR, MAX_PAYLOAD, BenchError, Link, require_program_identity  # noqa: E402
from zplc_tester import MAY_BE_RUNNING, end_like_ctrl_c, leave_stopped  # noqa: E402

BOARDS = HERE.parents[1] / "firmware" / "app" / "boards" / "boards.json"
LIMIT_MS = 30_000  # what ZPLC waits; the firmware ends the session after the same time
CALCULATED_MS = 15_000  # the longest answer calculated for the Pico is 14.8 s
WAIT_S = 90  # longer than both: a slow answer is measured and not lost
COLUMNS = {"first command": 16, "store": 8, "whole deploy": 15, "stop": 8}
JUDGED = ("first command", "store", "stop")


class SessionEnded(BenchError):
    """The board ended the session, and with it the transfer."""


class Times:
    def __init__(self, link: Link, say):
        self.link, self.say = link, say
        self.longest: dict[str, float] = {}
        self.waited: dict[str, float] = {}  # waits that were cut before the answer: at least this long

    def open(self) -> None:
        self.link.call("SESSION_OPEN", bytes([0]) + bytes(32) + b"store-times".ljust(16, b"\0"))

    def note(self, column: str, ms: float) -> None:
        self.longest[column] = max(self.longest.get(column, 0.0), ms)
        self.say(f"{ms:{COLUMNS[column]}.0f}", end="")

    def ask(self, name: str, payload: bytes = b"", column: str | None = None) -> bytes:
        """The answer without its status byte. With a column its time is told, whatever the answer is, also when none comes."""
        start = self.link.clock()
        try:
            answer, _ = self.link.request(name, payload)
        except (KeyboardInterrupt, OSError):
            ms = (self.link.clock() - start) * 1000
            if column:
                self.waited[column] = ms
            self.say(f"\nno answer to {name} in the {ms / 1000:.0f} s until the wait was cut")
            raise
        ms = (self.link.clock() - start) * 1000
        if answer is None:
            if column:
                self.waited[column] = ms
            raise BenchError(f"the board did not answer {name} in {ms / 1000:.0f} s")
        status = answer["payload"][0]
        if ERR.get(status) == "NO_SESSION":
            self.open()
            if name.startswith("PROGRAM_"):
                raise SessionEnded(f"the board ended the session before {name}")
            return self.ask(name, payload)
        if status != 0:
            raise BenchError(f"the board refused {name}: {ERR.get(status, status)}")
        if column:
            self.note(column, ms)
        return answer["payload"][1:]

    def deploy(self, program: bytes) -> None:
        """One deploy, as ZPLC sends it."""
        start = self.link.clock()
        size = max(1, struct.unpack_from("<H", self.ask("PROGRAM_BEGIN", struct.pack("<II", len(program), zlib.crc32(program)), "first command"))[0])
        for offset in range(0, len(program), size):
            self.ask("PROGRAM_CHUNK", struct.pack("<I", offset) + program[offset : offset + size])
        answer = self.ask("PROGRAM_COMMIT", column="store")
        if struct.unpack_from("<II", answer) != (len(program), zlib.crc32(program)):
            raise BenchError("the board read back a program that is not the one that was sent")
        self.note("whole deploy", (self.link.clock() - start) * 1000)

    def run(self, programs: list[bytes], deploys: int, run_s: float) -> None:
        hello = self.link.call("HELLO", bytes([1]) + struct.pack("<H", MAX_PAYLOAD))
        require_program_identity(struct.unpack_from("<BBHI", hello, 0)[3])
        self.open()
        self.ask("STOP")
        self.say("times in ms\n deploy" + "".join(name.rjust(width) for name, width in COLUMNS.items()))
        for index in range(deploys):
            program = programs[index % len(programs)]
            self.say(f"{index + 1:7}", end="")
            try:
                self.deploy(program)
            except SessionEnded as ended:  # an answer came too late for the session: the time is told, and the deploy is made once more
                self.say(f"   {ended}: once more\n{index + 1:7}", end="")
                self.deploy(program)
            self.ask("RUN")
            self.link.sleep(run_s)
            self.ask("STOP", column="stop")
            self.say("")

    def verdict(self, ended: bool = False) -> bool:
        """Says the longest times and what they mean. True when there is no finding."""
        tail = "nothing was proven by this run, which ended early" if ended else ""
        if not self.longest and not self.waited:
            self.say("No time was measured." + (f" {tail.capitalize()}." if tail else ""))
            return False
        if self.longest:
            self.say("longest: " + ", ".join(f"{name} {self.longest[name]:.0f} ms" for name in COLUMNS if name in self.longest))
        at_least = {name: max(self.longest.get(name, 0), self.waited.get(name, 0)) for name in JUDGED}
        over = {limit: [name for name in JUDGED if at_least[name] > limit] for limit in (CALCULATED_MS, LIMIT_MS)}
        unknown = [name for name in self.waited if name not in over[LIMIT_MS]]
        if over[CALCULATED_MS]:
            self.say(f"FINDING: more than {CALCULATED_MS / 1000:.0f} s for: {', '.join(over[CALCULATED_MS])}. The longest calculated for the Pico is 14.8 s.")
        judged = [f"NOT enough for: {', '.join(over[LIMIT_MS])}"] if over[LIMIT_MS] else []
        if unknown:
            judged.append(f"NOT KNOWN for: {', '.join(unknown)}, because the wait was cut")
        if ended:
            judged.append(tail)
        self.say(f"ZPLC waits {LIMIT_MS / 1000:.0f} s for each answer: " + ("; ".join(judged) or "enough for all that was measured"))
        return not over[CALCULATED_MS] and not unknown and not ended


def main(argv=None, *, is_tty=None, ask=input, open_tester=None, clock=time.monotonic, sleep=time.sleep, say=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    boards = {entry["ide_id"]: entry["zephyr_board"] for entry in json.loads(BOARDS.read_text(encoding="utf-8"))}
    parser.add_argument("--board", required=True, choices=sorted(boards), help="the IDE board id")
    parser.add_argument("--programs", required=True, nargs="+", type=Path, help="two compiled programs (.zplc) that differ")
    parser.add_argument("--deploys", type=int, default=40)
    parser.add_argument("--run-s", type=float, default=1.0, help="seconds that each program runs before its stop")
    parser.add_argument("--out", required=True, type=Path, help="the file for what is printed; it must not exist")
    parser.add_argument("--port", help="the serial port; else ZPLC_SERIAL_PORT, else found from the USB identifiers of the board")
    args = parser.parse_args(argv)
    say = say or (lambda text, end="\n": print(text, end=end, flush=True))
    fail = lambda message: (print(f"error: {message}", file=sys.stderr), 2)[1]  # noqa: E731
    end_like_ctrl_c()
    if args.deploys < 1:
        return fail("--deploys must be positive")
    if missing := [str(path) for path in args.programs if not path.is_file()]:
        return fail(f"not a file: {', '.join(missing)}")
    if problem := next(filter(None, map(proof_problem, args.programs)), None):
        return fail(f"{problem}. Nothing was started")
    if args.out.exists():
        return fail(f"{args.out} exists: give this try a name of its own")
    if not (sys.stdin.isatty() if is_tty is None else is_tty):
        return fail("this script is run by a person at the bench: stdin is not a terminal")
    say(f"This run replaces the program of the board '{args.board}' {args.deploys} times, and starts and stops it each time.\n"
        "Nothing dangerous may be connected to its outputs.")
    if ask(f"Type the board id ({args.board}) to start: ").strip() != args.board:
        return fail("the typed board id differs: nothing was started")
    if open_tester is None:
        from zplc_tester import ZPLCTester  # noqa: PLC0415

        open_tester = lambda: ZPLCTester(port=args.port, board=args.board)  # noqa: E731
    tester = open_tester()
    found = tester.build_identity().get("board") or "nothing"
    if found != boards[args.board]:
        return fail(f"the board says that it is {found}, and {args.board} is {boards[args.board]}: nothing was started")

    with args.out.open("x", encoding="utf-8") as file:
        def tell(text: str, end: str = "\n") -> None:
            file.write(text + end)
            file.flush()
            say(text, end=end)

        times = Times(Link(tester, WAIT_S, clock, sleep), tell)
        ended = ""
        try:
            times.run([path.read_bytes() for path in args.programs], args.deploys, args.run_s)
        except KeyboardInterrupt:
            ended = "Interrupted."
        except (BenchError, OSError) as error:
            ended = f"The run ended early: {error}."
        # The stop first and the words after it: the program may be running.
        confirmed = leave_stopped(tester, open_tester, WAIT_S, clock, sleep)
        stopped = "The program is stopped. Look at the outputs: they must be off." if confirmed else MAY_BE_RUNNING
        tell(("\n" if ended else "") + f"{ended} {stopped}".strip())
        good = times.verdict(ended=bool(ended))
    return 0 if good and not ended and confirmed else 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        print("\nInterrupted before the start: nothing was sent to the board.", file=sys.stderr)
        sys.exit(2)
    except Exception as error:  # a port that would not open, no port chosen
        print(f"error: {error}", file=sys.stderr)
        sys.exit(2)
