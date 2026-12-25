"""A line of the shell that names an address or a value runs only when the board has it whole.

The text shell has no checksum: a lost or changed digit of `zplc dbg force set 0x1000 01` is another force, and the answer is OK too.
But the shell echoes what it takes, before Enter. So the line is typed without Enter, its echo is compared whole, and only then Enter
is sent; a line that arrived damaged is cleared and typed again. It needs nothing of the firmware. packages/zplc-hil/src/checkedLine.ts
is the same rule in TypeScript.

Every tool of this directory sends through `send_line`. Two kinds of lines go out at once: the ones with no address, value or name, such
as `zplc stop`, which must not wait for anything, and the frames of `zplc link`, which carry a CRC of their own.
"""
from __future__ import annotations

import re
import time
from contextlib import suppress

from hil_devices import DeviceError

TRIES = 3
ECHO_S = 1.0  # for the echo of a line; a longer one has more time
ECHO_S_PER_CHARACTER = 0.002
SYNC_S = 2.0
CLEAR = "\x15"  # Ctrl+U: what somebody left on the line is not part of the command
# What stands on the line never runs. With its echo off the shell takes no Ctrl+U: the letters and the open quote make it refuse the line.
SPOIL = f'{CLEAR}zzz"\r\n'
ANSI = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")
NAMES_SOMETHING = re.compile(r"[^a-z_ -]|\b(?:set|connect|load|data)\b")


class LineError(DeviceError):
    """A line that did not reach the board whole. The message says whether anything ran."""


def _told(command: str) -> str:
    """The command as an error may show it: a password stays out of the terminal and of the record."""
    return repr(command if not re.search(r"pass| -p |key|secret", command) else " ".join(command.split()[:3]) + " ...")


def is_checked(command: str) -> bool:
    return not command.startswith("zplc link ") and NAMES_SOMETHING.search(command) is not None


class _Reader:
    """What the board sends from now on, without colours and cursor moves."""

    def __init__(self, ser):
        self.ser, self.raw = ser, b""
        while ser.in_waiting:
            ser.read(ser.in_waiting)

    def text(self) -> str:
        return ANSI.sub("", self.raw.decode("utf-8", errors="ignore"))

    def shown(self) -> str:
        """The same without the breaks that the shell puts in a long line."""
        return re.sub(r"[\r\n]", "", self.text())

    def until(self, seconds: float, seen) -> bool:
        end = time.monotonic() + seconds
        while True:
            while self.ser.in_waiting:
                self.raw += self.ser.read(self.ser.in_waiting)
            if seen():
                return True
            if time.monotonic() > end:
                return False
            time.sleep(0.001)


_marks = 0


def start_over(ser) -> bool:
    """Leave an empty line and the echo on, and wait until the board says so: an echo that comes later is of what is typed later."""
    global _marks
    _marks += 1
    mark = f'zz{_marks}"'  # an open quote: the shell never runs it
    reader = _Reader(ser)
    ser.write(f"{SPOIL}shell echo on\r\n{mark}\r\n".encode())
    return reader.until(SYNC_S, lambda: mark in reader.shown())


def type_line(ser, command: str, synced: bool = True) -> None:
    """Put `command` on the line of the shell, whole and without its Enter, or raise LineError."""
    try:
        for _ in range(TRIES):
            if not synced and not start_over(ser):
                continue
            synced = False
            reader = _Reader(ser)
            ser.write((CLEAR + command).encode())
            if reader.until(ECHO_S + len(command) * ECHO_S_PER_CHARACTER, lambda: reader.shown().endswith(command)):
                return
            if re.search(r"(?:^|[\r\n])(?:OK|WARN|ERROR):", reader.text()):
                raise LineError(f"{_told(command)} arrived damaged, and a part of it ran: what it did is not known")
        raise LineError(f"the board did not echo {_told(command)} whole in {TRIES} tries: nothing was run")
    except BaseException:  # Ctrl+C too: what is on the line now must not wait for the Enter of the next command
        with suppress(Exception):
            ser.write(SPOIL.encode())
        raise


def send_line(ser, command: str, synced: bool = True) -> None:
    """Send `command` and its Enter. `synced` is False when an answer to an earlier line can still come."""
    if is_checked(command):
        type_line(ser, command, synced)
        ser.write(b"\r\n")
    else:
        ser.write(f"{'' if command.startswith('zplc link ') else CLEAR}{command}\r\n".encode())
