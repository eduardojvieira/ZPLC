"""The device-side tester of the HIL scripts: shell grammar over a transport, plus checks that decide the exit status.

A script makes its judgements with `tester.check(...)` and ends with `sys.exit(tester.finish())`: a run that
checked nothing, or whose checks did not all hold, exits non-zero (HIL-004). The transport is a serial port
found from a parameter, ZPLC_SERIAL_PORT or the USB identifiers of the board (HIL-007), or a fake device
(ZPLC_HIL_DEVICE=null|host, see hil_devices.py). Programs are compiled at run time into a directory that is
removed on close; nothing compiled is kept in the tree (HIL-006). The opcode table is the generated contract
(HIL-008).
"""
from __future__ import annotations

import json
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time
from contextlib import contextmanager, suppress
from pathlib import Path
from typing import NamedTuple

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "contract"))
from zplc_contract import Opcode  # noqa: E402

from checked_line import LineError, carries_secret, close_line, is_checked, is_read_only, secret_window, send_line, strip_mark, told, told_answer  # noqa: E402
from hil_devices import DeviceError, SerialTransport, open_fake  # noqa: E402
from hil_ports import PortError, resolve_port  # noqa: E402
from hil_record import IDENTITY_KEYS, parse_identity_text, parse_io_identity, parse_io_identity_text  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
CLI = ROOT / "packages/zplc-ide/src/cli/index.ts"
EXIT_SKIPPED = 77
PROMPT = "zplc:~$"
ANSI = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")
# what the firmware prints on its own, whatever command runs: a Zephyr log line and the count of dropped ones. The
# shell prints its prompt (and the line being run) again after each, so neither is part of an answer.
LOG_LINE = re.compile(r"^\s*(?:\[\d{2}:\d{2}:\d{2}\.\d{3},\d{3}\]\s*<(?:err|wrn|inf|dbg)>|-{3}\s*\d+\s+messages? dropped\s*-{3})")


PROMPT_COLOURED = "\x1b[1;32mzplc:~$ \x1b[m"
_LOG_ERASE = re.compile(r"(?:\x1b\[\d+[AD])+\x1b\[J")


def _strip_log_blocks(text: str) -> str:
    """Remove the shell's deferred log blocks: line erase, log text, prompt and the line typed again.

    The block is structural: the shell erases with cursor moves and ESC[J, prints the log (whose text is arbitrary), then
    prints its coloured prompt and the line from its buffer (which ends at a newline or the next erase)."""
    out = text
    at = 0
    while True:
        erase = _LOG_ERASE.search(out, at)
        if not erase:
            return out
        prompt = out.find(PROMPT_COLOURED, erase.end())
        if prompt < 0:
            return out
        stop = prompt + len(PROMPT_COLOURED)
        col = 8  # visible width of the prompt: the colour is before it
        while stop < len(out):
            char = out[stop]
            if char in "\r\n":
                if col != 80:
                    break
                stop += 1
                if char == "\r" and stop < len(out) and out[stop] == "\n":
                    stop += 1
                col = 0
                continue
            if char == "\x1b":
                break
            stop += 1
            col += 1
        out = out[: erase.start()] + out[stop:]
        at = erase.start()


def _is_command_echo(text: str, command: str) -> bool:
    if not command:
        return False
    plain = text.strip()
    return plain == command or plain.rstrip() == command


def shell_answer(text: str, command: str, wait_for: str = PROMPT) -> str | None:
    """The answer to `command` in what the shell printed, or None while it is not complete.

    The answer starts after the echo of the command (what came before it belongs to an earlier command or to the log)
    and ends at a prompt that the command's own output ends with. Log lines go, and so does the prompt the shell prints
    again after one; with `wait_for` other than the prompt, the answer is complete when it holds that text.
    """
    text = _strip_log_blocks(text)
    lines = ANSI.sub("", text).replace("\r", "").split("\n")
    start = 0
    if command:
        echoes = [i for i, line in enumerate(lines) if line.rstrip().endswith(command)]
        if not echoes:
            return None
        start = echoes[0] + 1
    drop = set()
    for index in range(start + 1, len(lines)):
        stripped = lines[index].strip()
        if not stripped.startswith(PROMPT):
            continue
        rest = stripped[len(PROMPT):].strip()
        if _is_command_echo(rest, command):
            back = index - 1
            while back >= start and lines[back].strip() and not lines[back].strip().startswith(PROMPT):
                drop.add(back)
                back -= 1
    kept: list[str] = []
    after_log = False
    ended = False
    for index, line in enumerate(lines[start:], start):
        if index in drop:
            continue
        if LOG_LINE.match(line):
            after_log = True
            continue
        stripped = line.strip()
        if stripped.startswith(PROMPT):
            rest = stripped[len(PROMPT):].strip()
            if after_log or _is_command_echo(rest, command):
                after_log = False  # the prompt printed again after a log line, with the line being run
                if rest and not _is_command_echo(rest, command):
                    kept.append(rest)
                elif not rest and all(
                    LOG_LINE.match(tail) or not tail.strip() or _LOG_ERASE.match(tail) for tail in lines[index + 1 :]
                ):
                    ended = True
                    break
                continue
            if not rest:
                ended = True
                break
            kept.append(rest)
            continue
        after_log = False
        kept.append(line)
    for index, line in enumerate(kept):
        if re.match(r"^(?:OK|WARN|ERROR):", line.strip()):
            kept = kept[index:]
            break
    answer = "\n".join(kept)
    if wait_for != PROMPT:
        return answer if wait_for in answer else None
    return answer + "\n" + PROMPT if ended else None


class CompileError(Exception):
    pass


class UploadError(Exception):
    pass


class StopError(DeviceError):
    """A program that this tool started may still be running."""


MAY_BE_RUNNING = ("THE PROGRAM MAY BE RUNNING: the board did not confirm the stop. Look at its outputs and take its power away, "
                  "both power sources if it has two.")

STOPPED_STATES = ("idle", "error", "uninit")


def status_state(text: str) -> str | None:
    """The top-level `state` of a status JSON answer, or None when it does not say (a nested object's state is not it)."""
    match = re.search(r"\{.*\}", text or "", re.DOTALL)
    if not match:
        return None
    try:
        body = json.loads(match.group(0))
    except json.JSONDecodeError:
        return None
    state = body.get("state") if isinstance(body, dict) else None
    return state if isinstance(state, str) else None


ENDS = [getattr(signal, name) for name in ("SIGHUP", "SIGTERM") if hasattr(signal, name)]
_STOPPING = False
_ENDED = False


def ended_once() -> KeyboardInterrupt:
    """What to raise when the tool was told to end. From here on a closed terminal or a `kill` raises nothing more: the tool is on its way
    to the stop, and a second one would cut it there. Ctrl+C still does, until the stop is in progress."""
    global _ENDED
    _ENDED = True
    return KeyboardInterrupt()


def end_like_ctrl_c() -> None:
    """A closed terminal and a `kill` end the tool as Ctrl+C does, so that it stops the program first, and only once (`ended_once`)."""
    global _ENDED
    _ENDED = False

    def ended(number, _frame):
        if number == signal.SIGINT and _STOPPING:
            print("Stop is in progress: waiting for the board to confirm it.", file=sys.stderr, flush=True)
            return
        if number not in (signal.SIGTERM, signal.SIGINT):  # the terminal is gone: a print to it would be one more error on the way to the stop
            sys.stdout = sys.stderr = open(os.devnull, "w")  # noqa: SIM115
        if number == signal.SIGINT or not _ENDED:
            raise ended_once()

    for number in [*ENDS, signal.SIGINT]:
        signal.signal(number, ended)


@contextmanager
def stopping():
    """While a stop is in progress, a terminal that closes and a `kill` do not cut it, and a second Ctrl+C is told that it is in progress (`end_like_ctrl_c`)."""
    global _STOPPING
    before = {number: signal.signal(number, signal.SIG_IGN) for number in ENDS}
    was_stopping, _STOPPING = _STOPPING, True
    try:
        yield
    finally:
        for number, handler in before.items():
            signal.signal(number, handler)
        _STOPPING = was_stopping


def leave_stopped(tester, again=None, seconds=30.0, clock=None, sleep=None) -> bool:
    """Send STOP until the board says that no program runs, for about `seconds`. True when it said so.

    `again` opens the port once more and gives a new tester: after a pulled cable the old one never works again. The first try can
    end a line that was cut half way, so one refusal is not the end. Nothing cuts it half way (`stopping`).

    The stop is the first thing that goes through a port that `again` opened: nothing here asks who is there. That is the tool of a
    person, who looks at the board and named its port. Where nobody looks (serial_bench.py) `again` asks first, and then:

        the image of the run answers        its tester comes back, and the stop goes
        nothing answers, or too late        the same: silence is no other board, and a program that goes on is worse than one stop too many
        another image answers               `again` closes the port and raises, so that board gets nothing. It is tried again for the
                                            time that is left, and then the answer is False: the program of the run was not seen to stop
    """
    clock, sleep = clock or time.monotonic, sleep or time.sleep
    end, opened = clock() + seconds, None
    with stopping():  # around the close of the port too: a Ctrl+C there would lose the line that says how the board was left
        try:
            while True:
                with suppress(Exception):  # whatever the port does, the program is still to be stopped
                    if tester is None:
                        tester = opened = again()
                    tester.send("zplc stop", timeout=3.0)
                    if status_state(tester.send("zplc status --json", timeout=3.0)) in STOPPED_STATES:
                        return True
                if clock() >= end:
                    return False
                if again is not None:
                    with suppress(Exception):
                        tester.close()
                    tester = None
                sleep(1)
        except KeyboardInterrupt:
            return False
        finally:
            if opened is not None:
                with suppress(Exception):
                    opened.close()


def note_cleanup_errors(error: BaseException, errors: list[BaseException]) -> None:
    """Keep the body error as the one read, with the cleanup errors noted after it. A Ctrl+C or a `kill` that came while the cleanup
    stopped the program ends the run all the same: `ended` takes no second `kill`, so a note would leave a run that nobody can end.
    What was wrong is said first, because an end by Ctrl+C says only "interrupted", and it may be that the program is running."""
    if not errors:
        return
    note = "cleanup: " + "; ".join(str(item) for item in errors)
    if hasattr(error, "add_note"):
        error.add_note(note)
    text = str(error)
    error.args = (f"{text}; {note}" if text else note,)
    if any(isinstance(item, KeyboardInterrupt) for item in errors):
        with suppress(OSError, ValueError):  # the terminal may be gone
            print(error, file=sys.stderr)
        raise KeyboardInterrupt from error


PIECE = 16  # bytes a `data` command carries: its line fits the buffer of the shell


def load_answer(size: int) -> str:
    """What the firmware answers to `load <size>`."""
    return f"OK: Ready to receive {size} bytes"


def data_answer(count: int, received: int, size: int) -> str:
    """What the firmware answers to a `data` command of `count` bytes that makes `received` of `size`: after the last one, that it loaded the program."""
    return f"OK: Program loaded ({size} bytes)" if received == size else f"OK: Received {count} bytes ({received}/{size})"


def cli(main, *args) -> None:
    """The `if __name__ == "__main__"` of a device script: its status, or 2 with a plain message when there is no device to use."""
    end_like_ctrl_c()
    try:
        code = main(*args)
    except (PortError, DeviceError, CompileError, UploadError) as error:
        print(f"error: {error}", file=sys.stderr)
        code = 2
    except KeyboardInterrupt:  # what it started was stopped on the way here, or StopError said that it was not
        print("interrupted", file=sys.stderr)
        code = 130
    sys.exit(code if isinstance(code, int) else 0)


class Check(NamedTuple):
    name: str
    ok: bool
    detail: str


class ZPLCTester:
    # Opcode name -> number, from the generated contract (tools/contract/contract.json),
    # so this table cannot fall behind the VM (HIL-008).
    OP = {op.name: int(op) for op in Opcode}

    def __init__(self, port=None, baud=115200, transport=None, board=None):
        self.checks: list[Check] = []
        self.skip_reason: str | None = None
        self.log: list[tuple[str, str]] = []
        self.workdir: str | None = None
        self.board = board
        self.synced = False  # a new connection has no closing mark in its history yet
        self.again = None  # opens the same port once more
        if transport is None:
            fake = os.environ.get("ZPLC_HIL_DEVICE")
            if fake:
                transport = open_fake(fake)
            else:
                transport = SerialTransport(resolve_port(port, board, os.environ), baud)
                self.again = lambda: type(self)(port=port, baud=baud, board=board)
                time.sleep(1)  # the board resets when the port opens
        self.ser = transport
        self.kind = getattr(transport, "kind", "fake")
        # pace scales the time a program is given to run; settle scales the pauses the serial protocol needs between
        # commands, which a fake does not (the host runtime still needs its real time to run scans)
        self.pace = 0.0 if self.kind == "null" else 1.0
        self.settle_scale = 1.0 if self.kind == "serial" else 0.0

    # judgement -------------------------------------------------------------------------------------
    def sleep(self, seconds: float) -> None:
        """Let a program run for `seconds`."""
        if self.pace:
            time.sleep(seconds * self.pace)

    def settle(self, seconds: float) -> None:
        """Pause for the serial protocol between commands."""
        if self.settle_scale:
            time.sleep(seconds * self.settle_scale)

    def check(self, name: str, ok: bool, detail: str = "") -> bool:
        self.checks.append(Check(name, bool(ok), detail))
        print(f"{'PASS' if ok else 'FAIL'}  {name}" + (f"  ({detail})" if detail and not ok else ""))
        return bool(ok)

    def check_eq(self, name: str, got, want) -> bool:
        return self.check(name, got == want, f"got {got!r}, wanted {want!r}")

    def skip(self, reason: str) -> None:
        self.skip_reason = reason
        print(f"SKIP  {reason}")

    def finish(self) -> int:
        """0 when every check held, 77 when the run said it was skipped, 1 otherwise (including a run that checked nothing)."""
        failed = [c for c in self.checks if not c.ok]
        if self.skip_reason is not None and not self.checks:
            print(f"RESULT: SKIPPED ({self.skip_reason})")
            return EXIT_SKIPPED
        if not self.checks:
            print("RESULT: FAILED (the run made no check)")
            return 1
        print(f"RESULT: {'PASSED' if not failed else 'FAILED'} ({len(self.checks) - len(failed)} of {len(self.checks)} checks)")
        return 0 if not failed else 1

    # lifecycle ---------------------------------------------------------------------------------------
    def close(self):
        self.ser.close()
        if self.workdir:
            shutil.rmtree(self.workdir, ignore_errors=True)
            self.workdir = None

    # shell -------------------------------------------------------------------------------------------
    def send(self, cmd, wait_for=PROMPT, timeout=5.0):
        """Send a command and wait for its answer: up to its prompt, or up to `wait_for`. Log lines and the prompts the
        shell prints again after them are left out (shell_answer).

        A line that names an address or a value runs only when the board echoed it whole (checked_line.py): LineError when it did not.
        A checked command whose answer has no verdict raises LineError saying that what it did is not known."""
        while self.ser.in_waiting:
            self.ser.read(self.ser.in_waiting)
        checked = is_checked(cmd)
        stop = cmd.strip().split()[:2] == ["zplc", "stop"]
        if secret_window(self.ser) and not stop:
            confirmed = False
            for _ in range(3):
                if close_line(self.ser):
                    confirmed = True
                    break
            if not confirmed:
                raise LineError("the closing mark of the secret window was not confirmed: nothing was sent")
            self.synced = True
        hidden = secret_window(self.ser) or carries_secret(cmd)
        synced, self.synced = self.synced, False
        try:
            send_line(self.ser, cmd, synced)
        except LineError as error:
            hidden = hidden or secret_window(self.ser) or carries_secret(cmd)
            self.log += [("tx", f"(not sent whole) {told(cmd)}"), ("rx", told_answer(str(error), cmd, window=hidden))]
            if checked and "0x7F" not in str(error):
                self.synced = close_line(self.ser)
            if cmd.startswith("zplc dbg peek"):
                return ""
            raise
        self.log.append(("tx", told(cmd)))
        deadline = time.time() + timeout
        raw = cmd if checked else ""  # its echo came before the Enter
        answer = None
        while time.time() < deadline:
            if self.ser.in_waiting > 0:
                raw += self.ser.read(self.ser.in_waiting).decode("utf-8", errors="ignore")
                visible = raw if checked else strip_mark(raw)
                answer = shell_answer(visible, cmd.strip(), wait_for)
                if answer is not None:
                    break
            else:
                time.sleep(0.01)
        if answer is not None and wait_for != PROMPT:
            # the answer came before its prompt: take the prompt too, or it would be taken for the end of the next command's answer
            quiet = time.time() + 0.3
            while time.time() < quiet and shell_answer(raw if checked else strip_mark(raw), cmd.strip()) is None:
                if self.ser.in_waiting > 0:
                    raw += self.ser.read(self.ser.in_waiting).decode("utf-8", errors="ignore")
                else:
                    time.sleep(0.005)
            answer = shell_answer(raw if checked else strip_mark(raw), cmd.strip()) or answer
        if checked:
            self.synced = close_line(self.ser)
        else:
            self.synced = False
        visible = raw if checked else strip_mark(raw)
        result = answer if answer is not None else visible
        self.log.append(("rx", told_answer(visible, cmd, window=hidden)))
        if checked:
            clean = ANSI.sub("", result)
            if answer is None or (not is_read_only(cmd) and not re.search(r"(?:^|\b)(?:OK|WARN|ERROR):", clean)):
                raise LineError(f"no verdict for {told(cmd)!r}: what it did is not known")
        return told_answer(result, cmd, window=hidden)

    def stop_and_clear(self) -> list[BaseException]:
        """Send Stop first and then force clear_all: both are tried, and their errors are returned in order."""
        errors: list[BaseException] = []
        for command, options in (("zplc stop", {"wait_for": "OK:"}), ("zplc dbg force clear_all", {})):
            try:
                self.send(command, **options)
            except BaseException as error:
                errors.append(error)
        return errors

    def identity(self) -> dict:
        """What the device says it is: the JSON of `zplc sys info --json` ({} when it answers nothing parseable)."""
        match = re.search(r"\{.*\}", self.send("zplc sys info --json"), re.DOTALL)
        try:
            return json.loads(match.group(0)) if match else {}
        except json.JSONDecodeError:
            return {}

    def build_identity(self, timeout: float = 5.0) -> dict:
        """Which firmware image this is (REL-023): the object of `zplc sys build --json`, or the one `zplc version` prints.

        {} when the image reports neither (an older image, or a device that shows nothing): the record then says it does not know.
        """
        match = re.search(r"\{.*\}", self.send("zplc sys build --json", timeout=timeout), re.DOTALL)
        try:
            found = json.loads(match.group(0)) if match else {}
        except json.JSONDecodeError:
            found = {}
        if isinstance(found, dict) and set(found) == set(IDENTITY_KEYS):
            return found
        return parse_identity_text(self.send("zplc version", timeout=timeout))

    def io_identity(self) -> dict:
        """Which board I/O description the image was built from (IO-004): `zplc sys io --json`, else the line `zplc sys io` prints; {} when it reports none."""
        match = re.search(r"\{.*\}", self.send("zplc sys io --json"), re.DOTALL)
        try:
            found = parse_io_identity(json.loads(match.group(0))) if match else {}
        except json.JSONDecodeError:
            found = {}
        return found or parse_io_identity_text(self.send("zplc sys io"))

    def reset_state(self):
        self.send("zplc stop")
        self.send("zplc reset")
        self.settle(0.5)

    def upload_bytecode(self, bytecode):
        self.send("zplc stop")
        self.send("zplc reset")
        self.send_program(bytecode)
        self.send("")

    def send_program(self, bytecode, prefix="zplc", upto: int | None = None) -> None:
        """Send a program with `<prefix> load` and `<prefix> data`. UploadError unless the device counts every piece as it was sent and
        says at the end that it loaded the program: until then it holds the one from before, and `zplc start` would run that one.
        `upto` leaves the load unfinished on purpose after that many bytes: a test cuts the power there."""
        data = bytes(bytecode)
        self._upload_command(f"{prefix} load {len(data)}", load_answer(len(data)), f"{prefix} load failed")
        for at in range(0, len(data) if upto is None else upto, PIECE):
            piece = data[at : at + PIECE]
            self._upload_command(f"{prefix} data {piece.hex()}", data_answer(len(piece), at + len(piece), len(data)), f"{prefix} data failed at byte {at}")
            self.settle(0.05)

    def _upload_command(self, command: str, wanted: str, failure: str) -> None:
        """Send one command of an upload. Only an answer that never came is asked again: an `ERROR:` is the device's
        verdict (a refused program ends the load, so a chunk sent again only hears "Not in loading state"), and an `OK:` with
        another count means that something was lost on the way, or was taken twice."""
        response = ""
        for attempt in range(3):
            while self.ser.in_waiting:
                self.ser.read(self.ser.in_waiting)
            try:
                response = self.send(command, timeout=5.0)
            except LineError as error:
                raise UploadError(f"{failure}: {error}") from error
            if wanted in response:
                return
            counted = next((line.strip() for line in response.splitlines() if "OK:" in line), None)
            if counted is not None:
                raise UploadError(f"{failure}: the device answered {counted!r} and not {wanted!r}. Upload the program again")
            refusal = next((line.strip() for line in response.splitlines() if "ERROR:" in line), None)
            if refusal is not None:
                raise UploadError(f"{failure}: the device refused it: {refusal}")
            print(f"WARN: {told(command).rsplit(maxsplit=1)[0]} retry {attempt + 1}")
            self.settle(0.5)
        raise UploadError(f"{failure}: {response.strip()}")

    # observation --------------------------------------------------------------------------------------
    @contextmanager
    def left_stopped(self):
        """Around everything that starts a program: whatever ends it, an error, a lost port or Ctrl+C, the program is stopped, or StopError says that it may not be."""
        try:
            yield
        finally:
            if not leave_stopped(self, self.again):
                raise StopError(MAY_BE_RUNNING)

    def start_and_capture(self, duration=1.0):
        """Send `zplc start` in verbose HIL mode and collect the JSON trace frames for `duration` seconds; then stop it."""
        self.send("zplc hil mode verbose")
        self.ser.reset_input_buffer()
        with self.left_stopped():
            self.ser.write(b"zplc start\r\n")
            traces = []
            buffer = ""
            deadline = time.time() + duration * self.pace
            while time.time() < deadline:
                if self.ser.in_waiting > 0:
                    buffer += self.ser.read(self.ser.in_waiting).decode("utf-8", errors="ignore")
                    while "}" in buffer:
                        start_idx, end_idx = buffer.find("{"), buffer.find("}")
                        if start_idx == -1 or end_idx < start_idx:
                            buffer = buffer[end_idx + 1 :] if end_idx != -1 else buffer
                            break
                        try:
                            data = json.loads(buffer[start_idx : end_idx + 1])
                            if data.get("t") in ("opcode", "error", "task", "fb", "ack"):
                                traces.append(data)
                        except json.JSONDecodeError:
                            pass
                        buffer = buffer[end_idx + 1 :]
                else:
                    time.sleep(0.01)
        return traces

    def start_and_wait(self, duration=1.0):
        """Send `zplc start` with tracing off, let it run, and stop it."""
        self.send("zplc hil mode off")
        self.ser.reset_input_buffer()
        with self.left_stopped():
            self.send("zplc start")
            self.sleep(duration)

    def observe(self, duration, regions):
        """Start with tracing off, run for `duration` seconds, read each (address, length) while it is still running, then stop.

        The outputs are read before the stop on purpose: STOP puts the outputs in their safe state, so a read after it
        shows zeros whatever the program computed. Memory that is not an output survives the stop and can be read after.
        """
        self.send("zplc hil mode off")
        self.ser.reset_input_buffer()
        with self.left_stopped():
            self.send("zplc start")
            self.sleep(duration)
            return [self.peek(address, length) for address, length in regions]

    def peek(self, addr, length=1):
        """Read memory with `zplc dbg peek`, ignoring log lines and retrying an empty read. [] when it cannot be read."""
        command = f"zplc dbg peek {hex(addr)} {length}"
        for _ in range(3):
            self.ser.reset_input_buffer()
            response = self.send(command, wait_for=PROMPT)
            values = []
            for line in response.splitlines():
                line = line.strip()
                if line.startswith("[") or not line or ":" not in line:
                    continue
                values += [int(h, 16) for h in re.findall(r"\b([0-9A-Fa-f]{2})\b", line.split(":", 1)[1])]
            if len(values) >= length:
                return values[:length]
            self.settle(0.2)
        return []

    def poke(self, addr, data):
        """Write bytes one at a time: `zplc dbg poke` takes one value from 0 to 255 per command."""
        for at, value in enumerate(bytes(data)):
            self.send(f"zplc dbg poke {hex(addr + at)} {value}", wait_for="OK:")

    # compile ---------------------------------------------------------------------------------------------
    def compile_st(self, source):
        """Compile a source file with the repository compiler into this tester's own directory; return the artifact bytes.

        For a known board the source is compiled as a workspace whose target is that board, so its work memory is the
        board's: a single-file compile assumes 8 KB and the ESP32-S3 has 2 KB."""
        bun = shutil.which("bun")
        if bun is None:
            raise CompileError("bun is not on PATH: the repository compiler runs on it")
        path = Path(source)
        path = path if path.is_absolute() else ROOT / path
        if self.workdir is None:
            self.workdir = tempfile.mkdtemp(prefix="zplc-hil-")
        out = Path(self.workdir) / (path.name.split(".")[0] + ".zplc")
        if self.board:
            import hil_steps  # noqa: PLC0415

            try:
                bytecode = hil_steps.compile_file(path, self.board)
            except RuntimeError as error:
                raise CompileError(f"compilation of {path.name} failed: {error}") from error
            out.write_bytes(bytes(bytecode))
            return bytecode
        done = subprocess.run([bun, str(CLI), "compile", str(path), "-o", str(out)], capture_output=True, text=True, cwd=ROOT)
        if done.returncode != 0:
            raise CompileError(f"compilation of {path.name} failed: {(done.stderr or done.stdout).strip()}")
        return list(out.read_bytes())

    def compile_project(self, directory):
        """Compile a Studio workspace (a folder with zplc.json and src/) into this tester's directory; return the artifact bytes.

        For a known board the copy's target is that board (what Project settings, Target does)."""
        bun = shutil.which("bun")
        if bun is None:
            raise CompileError("bun is not on PATH: the repository compiler runs on it")
        path = Path(directory)
        path = path if path.is_absolute() else ROOT / path
        if self.workdir is None:
            self.workdir = tempfile.mkdtemp(prefix="zplc-hil-")
        out = Path(self.workdir) / (path.name + ".zplc")
        target = path
        if self.board:
            target = Path(self.workdir) / f"src-{path.name}"
            shutil.copytree(path, target, ignore=shutil.ignore_patterns("build", "tests"))
            manifest = json.loads((target / "zplc.json").read_text())
            manifest["target"] = {**manifest.get("target", {}), "board": self.board}
            (target / "zplc.json").write_text(json.dumps(manifest))
        done = subprocess.run([bun, str(CLI), "compile", str(target), "-o", str(out)], capture_output=True, text=True, cwd=ROOT)
        if done.returncode != 0:
            raise CompileError(f"compilation of project {path.name} failed: {(done.stderr or done.stdout).strip()}")
        return list(out.read_bytes())

    def run_st(self, st_file, reset=True, duration=2.0):
        bytecode = self.compile_st(st_file)
        if reset:
            self.reset_state()
        self.upload_bytecode(bytecode)
        return self.start_and_capture(duration=duration)

    def run_bytecode(self, bytecode, reset=True, duration=0.5, before_start=None):
        """Upload raw bytecode (a list of bytes) and run it, capturing the traces of verbose mode.

        `before_start` runs after the upload, which resets the runtime, and before the start: memory a program needs
        poked in goes there, because a reset would take it away if it were written earlier.
        """
        if reset:
            self.reset_state()
        self.upload_bytecode(bytecode)
        if before_start is not None:
            before_start(self)
        return self.start_and_capture(duration=duration)

    @staticmethod
    def get_last_tos(traces):
        """The top of stack of the last opcode trace, or None when there is none."""
        for trace in reversed(traces):
            if trace.get("t") == "opcode" and "tos" in trace:
                return trace["tos"]
        return None

    @staticmethod
    def get_last_sp(traces):
        """The stack pointer of the last opcode trace, or None when there is none."""
        for trace in reversed(traces):
            if trace.get("t") == "opcode" and "sp" in trace:
                return trace["sp"]
        return None
