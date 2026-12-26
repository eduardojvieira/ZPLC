"""A line of the shell that names an address or a value runs only when the board has it whole.

The text shell has no checksum: a lost or changed digit of `zplc dbg force set 0x1000 01` is another force, and the answer is OK too.
But the shell echoes what it takes, before Enter. So the line is typed without Enter, its raw echo is compared with the echo of the
line typed without damage (including the breaks of a long line at the width of the terminal), and only then is Enter sent; a line
that arrived damaged is cleared and typed again. It needs nothing of the firmware. packages/zplc-hil/src/checkedLine.ts is the same
rule in TypeScript.

Every token is quoted and the line ends with a space: an early Enter before the last token leaves a missing argument or an open
quote, and a character added before Enter is one more argument that the firmware refuses by count. After a checked command, a mark
is left at the end of the shell history: one damaged byte of that closing mark can repeat the command that has just run, at once,
with the same address and value; commands that are not the same when repeated show a count that does not match.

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
CLEAR_ECHO = b"\x1b[J"
HIDDEN = "(text hidden because the command carries a secret)"
PROMPT_TEXT = "zplc:~$"
# Commands whose answer is not a verdict: they only read the board.
READ_ONLY = re.compile(
    r"^(?:zplc (?:dbg (?:peek|mpeek|mem|watch|timer|task|info|force list|bp list|trace)|status|sys (?:info|build|io|reset)|"
    r"version|sched (?:status|tasks)|mqtt status|comm map|net status|config get|ntp status|cert status)|wifi connect\b)"
)


class LineError(DeviceError):
    """A line that did not reach the board whole, or whose outcome the board did not confirm."""


# The keys that `zplc config get` never shows (secret_state of firmware/app/src/shell_cmds.c); a test compares the two lists.
SECRET_KEYS = ("wifi_pass", "mqtt_username", "mqtt_password", "azure_sas_key")
SECRET = re.compile(rf"^(zplc config set (?:{'|'.join(SECRET_KEYS)}) |zplc cert chunk |wifi connect\b.*?\s(?:-p|--passphrase|--psk)[ =]?)(.+)$")


def told(command: str) -> str:
    """The command as an error, a log or a record may show it: without its secret."""
    return SECRET.sub(r"\1***", command)


def _shell_tokens(line: str) -> tuple[list[str], str]:
    """The tokens and open quote that z_shell_make_argv and make_argv see."""
    tokens: list[str] = []
    quote = ""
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
                        value = ((value << 3) | int(line[end])) & 0xFF
                        end += 1
                        digits += 1
                    if digits:
                        out.append(chr(value))
                        index = end
                        continue
                if nxt == "x":
                    digits, end, value = 0, index + 2, 0
                    while end < length and digits < 2 and line[end] in "0123456789abcdefABCDEF":
                        value = ((value << 4) | int(line[end], 16)) & 0xFF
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
    """The line as it is typed: every token quoted and a space at the end, so a byte added before Enter is one more argument.

    `zplc dbg peek` accepts one optional length and only reads memory, and `wifi connect` ignores its arguments, so the extra
    argument there changes no write; every command that writes refuses it by count."""
    tokens, quote = _shell_tokens(command)
    if quote:
        raise ValueError(f"the command has an open quote: {told(command)!r}")
    if not tokens:
        return ""
    return " ".join(_quote_token(token) for token in tokens) + " "


def _secret_parts(command: str) -> tuple[set[str], set[str]]:
    """The secret values and the command markers of a command that carries a secret."""
    raw = SECRET.match(command)
    if not raw:
        return set(), set()
    values: set[str] = set()
    markers: set[str] = set()
    typed = raw[2]
    values.add(typed)
    values.add(typed.strip("\"'"))
    tokens, _ = _shell_tokens(command)
    paths = [
        ["zplc", "config", "set"], ["zplc", "cert", "chunk"], ["wifi", "connect"],
    ]
    secret_at: int | None = None
    secret_tokens: list[str] = []
    if tokens[:3] == paths[0] and len(tokens) >= 5 and tokens[3] in SECRET_KEYS:
        secret_at = 4
        secret_tokens = [tokens[4]]
    elif tokens[:3] == paths[1] and len(tokens) >= 4:
        secret_at = 3
        secret_tokens = [tokens[3]]
    elif tokens[:2] == ["wifi", "connect"]:
        for at, token in enumerate(tokens[2:], 2):
            if token in ("-p", "--passphrase", "--psk") and at + 1 < len(tokens):
                secret_at = at + 1
                secret_tokens = [tokens[at + 1]]
                break
            for flag in ("--passphrase=", "--psk=", "-p="):
                if token.startswith(flag) and len(token) > len(flag):
                    secret_at = at
                    secret_tokens = [token[len(flag):]]
                    break
            if secret_at is not None:
                break
        if secret_at is None:
            for token in tokens:
                for flag in ("--passphrase=", "--psk=", "-p="):
                    if token.startswith(flag):
                        secret_tokens = [token[len(flag):]]
    for value in secret_tokens:
        if not value:
            continue
        values.add(value)
        values.add("'" + value + "'")
        escaped = value.replace("\\", "\\\\").replace('"', '\\"')
        values.add('"' + escaped + '"')
        values.add('"' + value + '"')
    markers.add(command.strip())
    markers.add(guarded(command).strip())
    prefix = raw[1].strip()
    if prefix:
        markers.add(prefix)
    if secret_at is not None:
        before = " ".join(_quote_token(token) for token in tokens[:secret_at])
        if before:
            markers.add(before)
        plain_before = " ".join(tokens[:secret_at])
        if plain_before:
            markers.add(plain_before)
    return {value for value in values if value}, {marker for marker in markers if marker}


def _state_of(ser) -> dict | None:
    state = getattr(ser, "_zplc_secret_state", None)
    if state is None:
        state = {"values": set(), "markers": set()}
        try:
            setattr(ser, "_zplc_secret_state", state)
        except Exception:  # a port that does not take attributes: the caller still passes the current command
            return None
    return state


def remember_secrets(ser, command: str) -> None:
    """Keep what a secret command sent, so a later echo or reprint of it is hidden too."""
    values, markers = _secret_parts(command)
    if not values and not markers:
        return
    state = _state_of(ser)
    if state is not None:
        state["values"].update(values)
        state["markers"].update(markers)


def _verdict(text: str) -> str | None:
    for line in ANSI.sub("", text).splitlines():
        match = re.search(r"\b(OK|WARN|ERROR):", line)
        if match:
            return match.group(1)
    return None


def _line_hidden(line: str, values: set[str], markers: set[str]) -> bool:
    plain = ANSI.sub("", line)
    stripped = plain.strip()
    after_prompt = stripped.split(PROMPT_TEXT, 1)[1].strip() if PROMPT_TEXT in stripped else stripped
    for value in values:
        if value and (value in line or value in plain or (after_prompt and after_prompt in value)):
            return True
    for marker in markers:
        if marker and (marker in line or marker in plain):
            return True
    return False


def _hide(line: str) -> str:
    body = line.rstrip("\r\n")
    return HIDDEN + line[len(body):]


def _redact_lines(text: str, values: set[str], markers: set[str]) -> str:
    if not values and not markers:
        return text
    return "".join(_hide(line) if _line_hidden(line, values, markers) else line for line in text.splitlines(keepends=True))


def told_answer(text: str, command: str, ser=None) -> str:
    """What may be returned and logged for an answer: a secret command gives its verdict only, and a remembered secret hides its line."""
    values, markers = _secret_parts(command)
    state = _state_of(ser) if ser is not None else None
    if state is not None:
        values |= state["values"]
        markers |= state["markers"]
    if _secret_parts(command)[0]:
        verdict = _verdict(text)
        return f"{verdict}: {HIDDEN}" if verdict else HIDDEN
    return _redact_lines(text, values, markers)


def expected_echo(line: str) -> bytes:
    """What the shell echoes for `line` typed without damage: its bytes and the breaks at the width of the terminal."""
    data = line.encode("utf-8")
    out = bytearray()
    for index, byte in enumerate(data):
        out.append(byte)
        if (PROMPT_WIDTH + index + 1) % TERMINAL_WIDTH == 0:
            out += b"\r\n"
    return bytes(out)


def _echo_state(raw: bytes, line: str) -> str:
    expected = CLEAR_ECHO + expected_echo(line)
    if raw.endswith(expected):
        return "match"
    at = raw.find(CLEAR_ECHO)
    if at < 0:
        return "possible"
    while at >= 0:
        tail = raw[at:]
        if expected.startswith(tail):
            return "possible"
        at = raw.find(CLEAR_ECHO, at + 1)
    return "mismatch"


def is_checked(command: str) -> bool:
    return not command.startswith("zplc link ") and NAMES_SOMETHING.search(command) is not None


def is_read_only(command: str) -> bool:
    return READ_ONLY.match(command) is not None


class _Reader:
    """What the board sends from now on, without colours and cursor moves."""

    def __init__(self, ser):
        self.ser, self.raw = ser, b""
        while ser.in_waiting:
            ser.read(ser.in_waiting)

    def text(self) -> str:
        return ANSI.sub("", self.raw.decode("utf-8", errors="ignore"))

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

    def wait_echo(self, seconds: float, line: str) -> bool:
        end = time.monotonic() + seconds
        while True:
            while self.ser.in_waiting:
                self.raw += self.ser.read(self.ser.in_waiting)
            state = _echo_state(self.raw, line)
            if state == "match":
                return True
            if state == "mismatch":
                return False
            if time.monotonic() > end:
                return False
            time.sleep(0.001)


_marks = 0


def _refuse_non_ascii(command: str) -> None:
    if any(ord(char) > 0x7F for char in command):
        raise LineError("the shell drops every byte over 0x7F: the command was refused, nothing was sent")


def start_over(ser) -> bool:
    """Leave an empty line, the echo on and a refused mark as the last history entry, and wait until the prompt is back."""
    global _marks
    _marks += 1
    mark = f'zz{_marks}"'  # an open quote: the shell never runs it, and it is the last history entry
    reader = _Reader(ser)
    ser.write(f"{SPOIL}shell echo on\r\n{mark}\r\n".encode())

    def done() -> bool:
        plain = reader.text()
        mark_at = plain.rfind(mark)
        return mark_at >= 0 and plain.rfind(PROMPT_TEXT) > mark_at

    return reader.until(SYNC_S, done)


def type_line(ser, command: str, synced: bool = True) -> None:
    """Put `command` on the line of the shell, whole and without its Enter, or raise LineError."""
    _refuse_non_ascii(command)
    line = guarded(command)
    try:
        for attempt in range(TRIES):
            if (attempt > 0 or not synced) and not start_over(ser):
                continue
            reader = _Reader(ser)
            ser.write((CLEAR + line).encode())
            if reader.wait_echo(ECHO_S + len(line) * ECHO_S_PER_CHARACTER, line):
                return
            if re.search(r"(?:^|[\r\n])(?:OK|WARN|ERROR):", reader.text()):
                raise LineError(f"{told(command)!r} arrived damaged, and a part of it ran: what it did is not known")
        raise LineError(f"the board did not echo {told(command)!r} whole in {TRIES} tries: nothing was run")
    except BaseException:  # Ctrl+C too: what is on the line now must not wait for the Enter of the next command
        with suppress(Exception):
            ser.write(SPOIL.encode())
        raise


def send_line(ser, command: str, synced: bool = True) -> None:
    """Send `command` and its Enter. A checked line leaves `synced` behind as the caller knew it; close_line marks the history again."""
    _refuse_non_ascii(command)
    if is_checked(command):
        remember_secrets(ser, command)
        type_line(ser, command, synced)
        ser.write(b"\r")
    else:
        remember_secrets(ser, command)
        ser.write(f"{'' if command.startswith('zplc link ') else CLEAR + CLEAR}{command}\r\n".encode())


def close_line(ser) -> bool:
    """After the answer of a checked command, leave the refused mark last in the history; True when the prompt confirmed it."""
    return start_over(ser)
