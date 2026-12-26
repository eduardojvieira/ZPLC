"""A line of the shell that names an address or a value runs only when the board has it whole.

The text shell has no checksum: a lost or changed digit of `zplc dbg force set 0x1000 01` is another force, and the answer is OK too.
But the shell echoes what it takes, before Enter. So the line is typed without Enter, its raw echo is compared with the echo of the
line typed without damage (including the breaks of a long line at the width of the terminal), and only then is Enter sent; a line
that arrived damaged is cleared and typed again. It needs nothing of the firmware. packages/zplc-hil/src/checkedLine.ts is the same
rule in TypeScript.

Every token is quoted and the line ends with a space: an early Enter before the last token leaves a missing argument or an open
quote, and a character added before Enter is one more argument that the firmware refuses by count. Every checked line starts by
leaving a harmless refused mark in the shell history, so a Ctrl+P added before Enter recalls nothing that can run.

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
# Two Ctrl+U: if the last byte arrived as ESC, the shell's ESC state swallows the first one.
SPOIL = f'{CLEAR}{CLEAR}zzz"\r\n'
ANSI = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")
NAMES_SOMETHING = re.compile(r"[^a-z_ -]|\b(?:set|connect|load|data|chunk)\b")
PROMPT_WIDTH = len("zplc:~$ ")
TERMINAL_WIDTH = 80


class LineError(DeviceError):
    """A line that did not reach the board whole. The message says whether anything ran."""


# The keys that `zplc config get` never shows (secret_state of firmware/app/src/shell_cmds.c); a test compares the two lists.
SECRET_KEYS = ("wifi_pass", "mqtt_username", "mqtt_password", "azure_sas_key")
SECRET = re.compile(rf"^(zplc config set (?:{'|'.join(SECRET_KEYS)}) |zplc cert chunk |wifi connect\b.*?\s(?:-p|--passphrase|--psk)[ =]?)(.+)$")


def told(command: str) -> str:
    """The command as an error, a log or a record may show it: without its secret."""
    return SECRET.sub(r"\1***", command)


def told_answer(text: str, command: str) -> str:
    """The same for what the shell printed. It prints the line again after each log line, in pieces, so only the verdicts stay."""
    secret = SECRET.match(command)
    if not secret:
        return text
    verdicts = [line.strip() for line in ANSI.sub("", text).splitlines() if re.match(r"\s*(?:OK|WARN|ERROR):", line)]
    for piece in sorted({secret[2], secret[2].strip("\"'"), *re.split(r"[\s\"']+", secret[2])}, key=len, reverse=True):
        verdicts = [line.replace(piece, "***") if piece else line for line in verdicts]
    return "\n".join(verdicts)


def _shell_tokens(line: str) -> tuple[list[str], str]:
    """The tokens and open quote that z_shell_make_argv and make_argv see."""
    tokens: list[str] = []
    index, length = 0, len(line)
    while index < length:
        while index < length and line[index].isspace():
            index += 1
        if index >= length:
            break
        out: list[str] = []
        quote = ""
        while index < length:
            char = line[index]
            if not quote:
                if char.isspace():
                    break
                if char == "\\":
                    index += 1
                    if index < length:
                        out.append(line[index])
                        index += 1
                    continue
                if char in "'\"":
                    quote = char
                    index += 1
                    continue
                out.append(char)
                index += 1
                continue
            if char == quote:
                quote = ""
                index += 1
                continue
            if char == "\\":
                nxt = line[index + 1] if index + 1 < length else ""
                if nxt == quote:
                    out.append(quote)
                    index += 2
                    continue
                if nxt == "0":
                    digits, end, value = 0, index + 2, 0
                    while end < length and digits < 3 and line[end] in "01234567":
                        value = (value << 3) | int(line[end])
                        end += 1
                        digits += 1
                    if digits:
                        out.append(chr(value))
                        index = end
                        continue
                if nxt == "x":
                    digits, end, value = 0, index + 2, 0
                    while end < length and digits < 2 and line[end] in "0123456789abcdefABCDEF":
                        value = (value << 4) | int(line[end], 16)
                        end += 1
                        digits += 1
                    if digits:
                        out.append(chr(value))
                        index = end
                        continue
                out.append("\\")
                index += 1
                continue
            out.append(char)
            index += 1
        tokens.append("".join(out))
    return tokens, quote


def _quote_token(token: str) -> str:
    out = ['"']
    for char in token:
        if char == '"':
            out.append("\\x22")
        elif char == "\\":
            out.append("\\x5c")
        elif ord(char) < 0x20 or ord(char) == 0x7F:
            out.append(f"\\x{ord(char):02x}")
        else:
            out.append(char)
    out.append('"')
    return "".join(out)


def guarded(command: str) -> str:
    """The line as it is typed: every token quoted and a space at the end, so a byte added before Enter is one more argument."""
    tokens, quote = _shell_tokens(command)
    if quote:
        raise ValueError(f"the command has an open quote: {told(command)!r}")
    if not tokens:
        return ""
    return " ".join(_quote_token(token) for token in tokens) + " "


def expected_echo(line: str) -> bytes:
    """What the shell echoes for `line` typed without damage: its bytes and the breaks at the width of the terminal."""
    data = line.encode("utf-8")
    out = bytearray()
    for index, byte in enumerate(data):
        out.append(byte)
        if (PROMPT_WIDTH + index + 1) % TERMINAL_WIDTH == 0:
            out += b"\r\n"
    return bytes(out)


# What a log line and the prompt the shell prints after it look like before the echo of the next line arrives.
_NOISE = re.compile(
    rb"^(?:(?:\r\n|\r|\n)|(?:\[\d{2}:\d{2}:\d{2}\.\d{3},\d{3}\]\s*<(?:err|wrn|inf|dbg)>[^\r\n]*)(?:\r\n|\r|\n)"
    rb"|(?:-{3}\s*\d+\s+messages? dropped\s*-{3})(?:\r\n|\r|\n)|(?:zplc:~\$ ))*"
)


def _echo_matches(raw: bytes, line: str) -> bool:
    expected = expected_echo(line)
    rest = raw[_NOISE.match(raw).end():] if _NOISE.match(raw).end() else raw
    # Ctrl+U on the empty line clears from the cursor: the shell emits ESC[J, a shell without VT100 emits nothing.
    return rest == expected or rest == b"\x1b[J" + expected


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
    mark = f'zz{_marks}"'  # an open quote: the shell never runs it, and it is the last history entry
    reader = _Reader(ser)
    ser.write(f"{SPOIL}shell echo on\r\n{mark}\r\n".encode())
    return reader.until(SYNC_S, lambda: mark in reader.shown())


def type_line(ser, command: str, synced: bool = True) -> None:
    """Put `command` on the line of the shell, whole and without its Enter, or raise LineError."""
    line = guarded(command)
    try:
        for _ in range(TRIES):
            if not start_over(ser):
                continue
            reader = _Reader(ser)
            ser.write((CLEAR + line).encode())
            if reader.until(ECHO_S + len(line) * ECHO_S_PER_CHARACTER, lambda: _echo_matches(reader.raw, line)):
                return
            if re.search(r"(?:^|[\r\n])(?:OK|WARN|ERROR):", reader.text()):
                raise LineError(f"{told(command)!r} arrived damaged, and a part of it ran: what it did is not known")
        raise LineError(f"the board did not echo {told(command)!r} whole in {TRIES} tries: nothing was run")
    except BaseException:  # Ctrl+C too: what is on the line now must not wait for the Enter of the next command
        with suppress(Exception):
            ser.write(SPOIL.encode())
        raise


def send_line(ser, command: str, synced: bool = True) -> None:
    """Send `command` and its Enter. `synced` is kept for the callers; a checked line always starts over first."""
    if is_checked(command):
        type_line(ser, command, synced)
        ser.write(b"\r")
    else:
        ser.write(f"{'' if command.startswith('zplc link ') else CLEAR + CLEAR}{command}\r\n".encode())
