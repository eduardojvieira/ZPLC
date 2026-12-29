#!/usr/bin/env python3
"""Plant I/O mode on a board: latency, continuity and the three physical checks (LNK-011, LNK-014, LNK-016).

A PERSON runs this at the bench. It refuses to start unless stdin is a terminal and the person types the board id
(G7); no agent, no MCP tool and no CI job runs it (AGENTS.md rule 8). It never flashes and never deploys: the person
deploys the echo program first (tools/hil/README.md) and passes the compiled file as --program. It goes on only when three
things hold: the file starts with its identity, so that its CRC-32 tells it from other programs; the firmware names the
program that it runs (capability PROGRAM_IDENTITY), and not its transfer buffer; and the board reports the size and the
CRC-32 of that file. It reads them again right before RUN, with the generation, and stops if one changed.

    python3 tools/hil/plant_io_bench.py --board esp32s3_devkitc --transport usb-serial --program echo.zplc \\
        --frames 5000 --frame-ms 20 --out specs/012-zplc-2-1-plant-simulation/evidence/plant-io-esp32s3-usb-serial.json

What it does, after the typed board id: opens the framed link as Studio does (`zplc link <hex>` lines), opens a session,
sends RUN if the program is stopped, enters plant mode with a fixed synthetic map (inputs: 4 BOOL at IPI 0.0 to 0.3, an
INT at IPI 2, a REAL at IPI 4; outputs: 2 BOOL at OPI 0.0 and 0.1), streams `--frames` frames with a deterministic
pattern and records the round trip (`rtt_ms`: request written to response read) and the exchange gap (`gap_ms`: time
between two consecutive responses) per frame. Then three physical sequences, each announced and confirmed at the
keyboard: mirror off (the LED stays off while the outputs toggle), mirror on (the LED follows), link loss (with mirroring
still on, the cable is pulled for ten seconds: the LED goes off as the board leaves the mode, and the board must be STOPPED
with the output image reset). The device's uptime (`zplc sys info --json`) is read before the mode starts and after the
cable is back, so a board that restarted because the pull cut its power is not taken for one that left the mode.

The evidence file says its `level`: `hil` only for a real serial port. `--level native-sim` is the rehearsal against the
native simulator (a /dev/pts port, no person, no physical sequence); it says nothing about hardware. However it ends, also
with Ctrl+C or a closed terminal, it stops the program that it started, says whether the board confirmed it, and writes the evidence file. Exit
status: 0 the run holds every check of validate_plant_io_evidence.py, 1 it does not, 2 it did not start.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import re
import struct
import sys
import threading
import time
import zlib
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parents[1] / "tools" / "contract"))
import generate_protocol as proto  # noqa: E402

import hil_record  # noqa: E402
from hil_ports import DeviceRefused, require_board_serial_port, resolve_port  # noqa: E402
from inspect_zplc import identity_of, proof_problem  # noqa: E402
from validate_plant_io_evidence import REAL_BOARD, problems_of  # noqa: E402
from zplc_tester import MAY_BE_RUNNING, STOPPED_STATES, end_like_ctrl_c, leave_stopped, status_state  # noqa: E402

DEFINITION = proto.load()
MSG = {m["name"]: m["id"] for m in DEFINITION["messages"]}
EVT = {e["name"]: e["id"] for e in DEFINITION["events"]}
ERR = {e["value"]: e["name"] for e in DEFINITION["errors"]}
CAP_PLANT = 1 << next(c["bit"] for c in DEFINITION["capabilities"] if c["name"] == "PLANT")
CAP_PROGRAM_IDENTITY = 1 << next(c["bit"] for c in DEFINITION["capabilities"] if c["name"] == "PROGRAM_IDENTITY")
MASK_PLANT = 1 << next(m["bit"] for m in DEFINITION["eventMask"] if m["name"] == "PLANT")
EXIT_REASONS = {e["value"]: e["name"] for e in next(x for x in DEFINITION["enums"] if x["name"] == "PLANT_EXIT_REASON")["members"]}
MAX_PAYLOAD = 512  # what this client offers in HELLO; the answer to a frame is 15 bytes here
OPI_BASE = 0x1000  # ZPLC_MEM_OPI_BASE
BOOL, INT, REAL = 0, 1, 2
# (offset, type, bit): the synthetic map. The echo program copies IPI 0.0 to OPI 0.0 and IPI 0.1 to OPI 0.1.
INPUTS = [(0, BOOL, 0), (0, BOOL, 1), (0, BOOL, 2), (0, BOOL, 3), (2, INT, 0), (4, REAL, 0)]
OUTPUTS = [(0, BOOL, 0), (0, BOOL, 1)]
STEPS = ("mirror-off", "mirror-on", "link-loss")
BOARDS = HERE.parents[1] / "firmware" / "app" / "boards" / "boards.json"
TARGETS = {entry["ide_id"]: entry["zephyr_board"] for entry in json.loads(BOARDS.read_text(encoding="utf-8"))}
LOSS_WAIT_S = 10
BACK_S = 30  # how long a port that went away is waited for
INTERRUPTED = "interrupted by the person"
START_S = 10  # RUN and PLANT_ENTER can take longer than a frame: a late answer is not a lost one


class BenchError(Exception):
    """A run that cannot go on: the evidence says what happened up to here."""


class Silence(BenchError):
    """A frame that nobody answered: the board or its cable is gone. A refusal is an answer, and not this."""


class RefusedStart(BenchError):
    """A run that did not start: the board is not the one asked for, or its firmware is not this checkout's clean build."""


def require_firmware_identity(firmware: dict, board: str, checkout: str | None) -> None:
    """Refuse a board of another target, a dirty image, or firmware from another commit than this checkout."""
    target = TARGETS.get(board)
    if target is None:
        raise RefusedStart(f"--board {board} is not an ide_id of firmware/app/boards/boards.json: use one of {', '.join(sorted(TARGETS))}. Nothing was started")
    actual = firmware.get("board_target")
    if actual != target:
        raise RefusedStart(f"the board says its firmware was built for {actual or 'an unknown target'}, and --board {board} is {target}: "
                           f"flash the firmware built for {board}, or pass --board for the board in your hand. Nothing was started")
    if firmware.get("dirty") is not False:
        state = "built from a dirty tree" if firmware.get("dirty") else "does not say whether its tree was dirty"
        raise RefusedStart(f"the firmware is {state}: build it from a clean checkout (git status --short must print nothing) and flash it. Nothing was started")
    if not firmware.get("commit") or firmware.get("commit") != checkout:
        raise RefusedStart(f"the board runs firmware commit {firmware.get('commit') or 'unknown'}, and this checkout is {checkout or 'unknown'}: "
                           "build and flash this checkout (git log -1), then run again. Nothing was started")


def require_program_identity(capabilities: int) -> None:
    """Refuse a firmware that cannot name the program it holds, as up to 2.0.1 could not."""
    if not capabilities & CAP_PROGRAM_IDENTITY:
        raise BenchError("this firmware does not say for sure which program is loaded (capability PROGRAM_IDENTITY): install the current one")


def descriptor(offset: int, kind: int, bit: int) -> bytes:
    return struct.pack("<HB", offset, kind | bit << 2)


def encode_enter(inputs, outputs, timeout_ms: int) -> bytes:
    return struct.pack("<HBB", timeout_ms, len(inputs), len(outputs)) + b"".join(descriptor(*d) for d in (*inputs, *outputs))


def pattern(seq: int):
    """The deterministic inputs of frame `seq`: four BOOL, an INT and a REAL."""
    return [bool(seq >> k & 1) for k in range(4)], (seq * 7) % 20000 - 10000, seq / 8.0


def encode_values(bools, integer: int, real: float) -> bytes:
    bitmap = bytearray((len(bools) + 7) // 8)
    for index, value in enumerate(bools):
        if value:
            bitmap[index // 8] |= 1 << index % 8
    return bytes(bitmap) + struct.pack("<hf", integer, real)


def expected_outputs(seq: int) -> int:
    """The output bitmap of the echo program after it latched frame `seq`."""
    return (seq & 1) | (seq >> 1 & 1) << 1


def percentiles(values: list[float]) -> dict:
    """Nearest-rank percentiles; an empty list gives zeros and count 0."""
    ordered = sorted(values)
    rank = lambda p: ordered[max(1, math.ceil(p / 100 * len(ordered))) - 1] if ordered else 0  # noqa: E731
    return {"count": len(ordered), "p50": rank(50), "p95": rank(95), "p99": rank(99), "max": ordered[-1] if ordered else 0}


class Link:
    """The framed device link over the shell, with the timing of every request."""

    def __init__(self, tester, response_timeout_s: float, clock, sleep):
        self.tester, self.timeout, self.clock, self.sleep = tester, response_timeout_s, clock, sleep
        self.sequence = 1
        self.events: list[dict] = []

    def request(self, name: str, payload: bytes = b"", timeout: float | None = None):
        """(answer frame or None on silence, rtt in ms). A write to a port that is gone raises OSError."""
        sequence, self.sequence = self.sequence, self.sequence + 1
        timeout = timeout or self.timeout
        line = "zplc link " + proto.encode_frame(DEFINITION, 0, MSG[name], sequence, payload).hex() + "\r\n"
        ser = self.tester.ser
        while ser.in_waiting:  # the prompt and what came after the last answer
            ser.read(ser.in_waiting)
        sent = self.clock()
        ser.write(line.encode())
        text, answer = "", None
        while answer is None and self.clock() - sent < timeout:
            if ser.in_waiting:
                text += ser.read(ser.in_waiting).decode("utf-8", errors="ignore")
                decoder = proto.Decoder(DEFINITION, DEFINITION["limits"]["payloadMaxDefault"])
                for match in re.finditer(r"ZF:((?:[0-9a-f]{2})+)\s", text):
                    decoder.push(bytes.fromhex(match.group(1)))
                for frame in decoder.frames:
                    if frame["kind"] == 2 and frame not in self.events:
                        self.events.append(frame)
                    elif frame["kind"] == 1 and frame["sequence"] == sequence and frame["message"] == MSG[name]:
                        answer = frame
            else:
                self.sleep(0.0005)
        return answer, (self.clock() - sent) * 1000

    def call(self, name: str, payload: bytes = b"", timeout: float | None = None) -> bytes:
        """The payload after the status byte; any status but OK, or silence, ends the run."""
        answer, _ = self.request(name, payload, timeout)
        if answer is None:
            raise BenchError(f"the board did not answer {name} within {timeout or self.timeout:g} s")
        if answer["payload"][0] != 0:
            status = answer["payload"][0]
            raise BenchError(f"the board refused {name}: {ERR.get(status, status)}")
        return answer["payload"][1:]

    def exit_events(self) -> list[dict]:
        return [{"reason": EXIT_REASONS.get(e["payload"][0], e["payload"][0]), "frames": struct.unpack_from("<I", e["payload"], 1)[0]}
                for e in self.events if e["message"] == EVT["EVT_PLANT_EXIT"]]


class Bench:
    def __init__(self, args, open_tester, ask, clock=time.monotonic, sleep=time.sleep, say=print, check_device=require_board_serial_port):
        self.args, self.open_tester, self.ask, self.clock, self.sleep, self.say = args, open_tester, ask, clock, sleep, say
        self.check_device = check_device
        self.seq = 0
        self.stats = {"rtt": [], "gap": [], "sent": 0, "ok": 0, "timeouts": 0, "refused": 0, "echo_mismatches": 0, "regressions": 0, "max_lag": 0}
        self.last_applied = 0
        self.last_end = None
        self.late = self.rejected = 0
        self.mirror_flag = 0
        self.tester = None
        self.program = "not ours"  # then "ours", from RUN to the end of the mode, and "stopped" when the board said so

    # one exchange ----------------------------------------------------------------------------------
    def exchange(self, link: Link, plant_id: int, measure: bool):
        self.seq += 1
        seq = self.seq
        answer, rtt = link.request("PLANT_FRAME", struct.pack("<HI", plant_id, seq) + encode_values(*pattern(seq)))
        end = self.clock()
        if measure:
            self.stats["sent"] += 1
        if answer is None:
            if measure:
                self.stats["timeouts"] += 1
            raise Silence(f"no response to frame {seq} within {link.timeout:g} s: the mode ends after its timeout")
        status = answer["payload"][0]
        if status != 0:
            if measure:
                self.stats["refused"] += 1
            # STATE: the mode is over, or this is not the session that entered it
            raise BenchError(f"frame {seq} refused: {ERR.get(status, status)}" + (" (the mode ended, or another session owns it)" if status == 11 else ""))
        applied, _scans, flags, self.late, self.rejected = struct.unpack_from("<IIBHH", answer["payload"], 1)
        out = answer["payload"][14] if len(answer["payload"]) > 14 else -1
        self.mirror_flag = flags & 1
        if measure:
            self.stats["ok"] += 1
            self.stats["rtt"].append(rtt)
            if self.last_end is not None:
                self.stats["gap"].append((end - self.last_end) * 1000)
            self.last_end = end
            if applied < self.last_applied:
                self.stats["regressions"] += 1
            self.stats["max_lag"] = max(self.stats["max_lag"], seq - applied)
            self.last_applied = max(self.last_applied, applied)
            if applied > seq or out != expected_outputs(applied):
                self.stats["echo_mismatches"] += 1
        return out

    def stream(self, link, plant_id, count: int, measure=False) -> list[int]:
        """`count` frames on the wall clock, one every frame_ms; the output bitmaps seen. A late frame goes at once."""
        period, due, seen = self.args.frame_ms / 1000, self.clock(), []
        for _ in range(count):
            while self.clock() < due:
                self.sleep(0.0005)
            seen.append(self.exchange(link, plant_id, measure))
            due = max(due + period, self.clock())
        return seen

    # the run ---------------------------------------------------------------------------------------
    def shell_state(self, tester) -> str:
        return status_state(tester.send("zplc sched status --json")) or "unknown"

    def output_image(self, tester, length: int) -> str:
        text = tester.send(f"zplc dbg peek 0x{OPI_BASE:04x} {length}")
        return "".join(re.findall(r"\b[0-9a-fA-F]{2}\b", text)[-length:]).lower()

    def uptime(self, tester) -> tuple:
        """(the device's `uptime_ms`, or None when it reports none; when the read was sent, by the bench clock; its round trip in ms)."""
        sent = self.clock()
        found = re.search(r'"uptime_ms"\s*:\s*(\d+)', tester.send("zplc sys info --json"))
        return (int(found.group(1)) if found else None), sent, (self.clock() - sent) * 1000

    def confirm(self, text: str) -> bool:
        return self.ask(f"{text}\nType yes to confirm, anything else says no: ").strip().lower() == "yes"

    def confirm_feeding(self, link, plant_id, text: str) -> tuple[bool, Exception | None]:
        """The person's answer, and what ended the frames while the question was open. The board leaves the plant mode 0.5 s after the last frame."""
        answered, ended = threading.Event(), []

        def feed():
            try:
                while not answered.is_set():
                    self.exchange(link, plant_id, False)
                    self.sleep(self.args.frame_ms / 1000)
            except Exception as error:  # told by the thread that asks
                ended.append(error)

        feeder = threading.Thread(target=feed, daemon=True)
        feeder.start()
        try:
            said = self.confirm(text)
        finally:
            answered.set()
            feeder.join()
        return said, ended[0] if ended else None

    def held_program(self, link) -> tuple:
        """(loaded, size, CRC-32, generation) as the board says it now, in a session opened now: the board ends one after 30 s without a request."""
        link.call("SESSION_OPEN", bytes([0]) + bytes(32) + b"plant-io-bench".ljust(16, b"\0"))
        link.call("EVENTS_SET", struct.pack("<I", MASK_PLANT))
        return struct.unpack_from("<BIII", link.call("PROGRAM_INFO"), 0)

    def run(self, evidence: dict) -> None:
        args, say = self.args, self.say
        tester = self.tester = self.open_tester()
        kind = getattr(tester, "kind", "fake")
        evidence["device"] = {"kind": kind}
        if args.level in REAL_BOARD:
            try:
                self.check_device(kind, getattr(getattr(tester, "ser", None), "port", None))
            except DeviceRefused:
                try:
                    tester.close()
                except Exception:  # noqa: BLE001
                    pass
                raise
        firmware = hil_record.firmware_identity(tester.build_identity())
        evidence["firmware"] = {**{k: v for k, v in firmware.items() if k in ("commit", "version", "dirty", "board_target")},
                                "version_output": tester.send("zplc version").strip()}
        if args.level in REAL_BOARD:
            try:
                require_firmware_identity(firmware, args.board, evidence["repository"].get("commit"))
            except RefusedStart:
                try:
                    tester.close()
                except Exception:  # noqa: BLE001
                    pass
                raise
        link = Link(tester, args.response_timeout_ms / 1000, self.clock, self.sleep)
        hello = link.call("HELLO", bytes([1]) + struct.pack("<H", MAX_PAYLOAD))
        _version, _transport, max_payload, capabilities = struct.unpack_from("<BBHI", hello, 0)
        if not capabilities & CAP_PLANT:
            raise BenchError("this firmware does not advertise plant I/O mode (capability PLANT)")
        require_program_identity(capabilities)
        evidence["run"]["negotiated_payload"] = min(max_payload, MAX_PAYLOAD)
        held = self.held_program(link)
        loaded, size, crc, _generation = held
        evidence["program"] = {"size": size, "crc32": f"{crc:08x}"}
        program = Path(args.program).read_bytes()
        if not loaded or (size, crc) != (len(program), zlib.crc32(program)):
            raise BenchError(f"the board holds a different program than {args.program} (board: {size} bytes, CRC-32 {crc:08x}; "
                             f"file: {len(program)} bytes, CRC-32 {zlib.crc32(program):08x}): deploy the echo program first")
        evidence["program"].update(sha256=hashlib.sha256(program).hexdigest(), build_id=identity_of(program)[0])
        say("The board holds {}: SHA-256 {sha256}, identity {build_id}.".format(Path(args.program).name, **evidence["program"]))
        state = self.shell_state(tester)
        if state not in (*STOPPED_STATES, "running"):
            raise BenchError(f"the board says its program is {state!r}, not stopped: stop it and run again: nothing was started")
        running = state == "running"
        if self.held_program(link) != held:  # right before RUN: another connection can deploy meanwhile
            raise BenchError("the program of the board changed while this run started, and nothing was started: deploy the echo program "
                             "again, with no other connection to the board, and repeat the run with another --out")
        self.program = "ours"  # from here on `leave` stops it, whatever ends the run
        if not running:
            say("The program is stopped: sending RUN (plant mode needs a running program; the outputs stay safe in it).")
            link.call("RUN", timeout=START_S)
            self.sleep(0.3)
        self.marker = self.uptime(tester)  # the start of the window the link-loss check spans (sequence 3)
        plant_id, in_bytes, out_bytes, max_slots, granted = struct.unpack("<HHHBH", link.call("PLANT_ENTER", encode_enter(INPUTS, OUTPUTS, args.timeout_ms), START_S))
        evidence["run"].update(plant_id=plant_id, in_bytes=in_bytes, out_bytes=out_bytes, max_slots=max_slots, timeout_ms_granted=granted)
        say(f"Plant mode entered (entry {plant_id}, timeout {granted} ms); streaming {args.frames} frames every {args.frame_ms} ms.")
        try:
            self.stream(link, plant_id, args.frames, measure=True)
        except BenchError as error:
            evidence["run"]["stopped_by"] = str(error)
        evidence["events"] = link.exit_events()
        if evidence["run"].get("stopped_by") or evidence["events"]:
            return
        phase = max(1, round(args.phase_s * 1000 / args.frame_ms))
        if args.level == "hil":
            evidence["physical"] = []
            self.physical_mirror(link, plant_id, phase, evidence)
            if all(step["confirmed"] for step in evidence["physical"]) and self.physical_loss(tester, link, plant_id, evidence):
                return
        elif self.unattended(link, plant_id, evidence):
            return
        self.exit_mode(link, evidence)

    def unattended(self, link, plant_id, evidence) -> bool:
        """What a run with nobody there does after its frames; True when it ended the mode itself. The rehearsal does nothing: nobody can confirm anything."""
        self.stream(link, plant_id, 2)
        return False

    def measured(self) -> dict:
        s = self.stats
        return {"rtt_ms": percentiles(s["rtt"]), "gap_ms": percentiles(s["gap"]), "frames_sent": s["sent"], "frames_ok": s["ok"],
                "late": self.late, "rejected": self.rejected, "timeouts": s["timeouts"], "refused": s["refused"],
                "applied_seq": {"regressions": s["regressions"], "max_lag": s["max_lag"]}, "echo_mismatches": s["echo_mismatches"]}

    def exit_mode(self, link, evidence) -> None:
        """The person's exit: the program stops and the outputs go safe."""
        closed = dict(zip(("reason", "frames", "late", "rejected"), struct.unpack("<BIHH", link.call("PLANT_EXIT"))))
        closed["reason"] = EXIT_REASONS.get(closed["reason"])
        evidence["closed"] = closed
        self.program = "stopped"

    def reopen(self):
        """The port once more, when its shell answers: a board comes back a moment after its cable, and not always under the same name."""
        end = self.clock() + BACK_S
        while True:
            tester = None
            try:
                tester = self.open_tester()
                if self.shell_state(tester) != "unknown":
                    return tester
            except Exception:  # no port yet, or one that is not usable yet
                pass
            if tester is not None:
                tester.close()
            if self.clock() >= end:
                raise BenchError(f"the port did not come back in {BACK_S} s")
            self.sleep(1)

    def leave(self) -> str:
        """The one rule for every end: a program that this run started is stopped, and the person is told how the board was left."""
        if self.program != "not ours":
            stopped = self.program == "stopped" or leave_stopped(self.tester, self.open_tester, BACK_S, self.clock, self.sleep)
            return "The program is stopped. Look at the outputs: they must be off." if stopped else MAY_BE_RUNNING
        try:
            state = self.shell_state(self.tester) if self.tester else "unknown"
        except (Exception, KeyboardInterrupt):
            state = "unknown"
        if state in ("running", "paused"):  # not stopped: it is not the program of this run, or nobody could say which one it is
            return ("The program that was running before this run still runs: this run did not start it and did not stop it. To stop it, open ZPLC, "
                    "Connect and press Stop, or take both power sources away.")
        if state in STOPPED_STATES:
            return "Nothing was started: the program of the board is stopped."
        return "Nothing was started. The board does not say if a program runs: look at its outputs."

    def physical_mirror(self, link, plant_id, phase, evidence) -> None:
        link.call("PLANT_MIRROR", b"\x00")
        self.say("\n1. MIRROR OFF. For about %g s the program's outputs toggle; the board's LEDs must stay OFF." % self.args.phase_s)
        seen = self.stream(link, plant_id, phase)
        step = {"step": "mirror-off", "device_check": {"outputs_toggled": len(set(seen)) > 1, "mirror_flag": self.mirror_flag}}
        self.confirm_step(link, plant_id, step, "Did the LEDs stay off?", evidence)
        link.call("PLANT_MIRROR", b"\x01")
        self.say("\n2. MIRROR ON. The LEDs must now light and blink. Mirroring stays on into the cable pull of sequence 3.")
        seen = self.stream(link, plant_id, phase)
        step = {"step": "mirror-on", "device_check": {"outputs_toggled": len(set(seen)) > 1, "mirror_flag": self.mirror_flag}}
        self.confirm_step(link, plant_id, step, "Did the LEDs light and blink?", evidence)

    def confirm_step(self, link, plant_id, step, text, evidence) -> None:
        said, ended = self.confirm_feeding(link, plant_id, text)
        step["confirmed"], step["confirmed_by"] = said and ended is None, "person"
        evidence["physical"].append(step)
        if ended:
            raise ended

    def physical_loss(self, tester, link, plant_id, evidence) -> bool:
        """True when the cable was pulled, so the mode ended by itself; False when the person declined."""
        self.say("\n3. LINK LOSS. Mirroring is still on, so the LEDs keep following the outputs while the script streams. UNPLUG THE\n"
                 "USB CABLE now: the LEDs must go off as the board leaves the mode. The script notices, waits %d s, then asks you to\n"
                 "plug it back." % LOSS_WAIT_S)
        ready, ended = self.confirm_feeding(link, plant_id, "Ready to pull the cable?")
        if ended and not isinstance(ended, (Silence, OSError)):
            raise ended
        if not ready:
            evidence["physical"].append({"step": "link-loss", "device_check": {}, "confirmed": False, "confirmed_by": "person"})
            return False
        gone = ended is not None  # the cable came out before the yes
        for _ in range(0 if gone else int(60 / (self.args.frame_ms / 1000)) + 1):  # at most about a minute
            try:
                self.exchange(link, plant_id, False)
            except (Silence, OSError):  # a refusal is an answer: the cable is in, and the run ends with it
                gone = True
                break
            self.sleep(self.args.frame_ms / 1000)
        # the mirror flag of the last answered frame: the LED was following the outputs when the cable went out
        check = {"cable_gone_detected": gone, "waited_s": LOSS_WAIT_S, "mirror_flag": self.mirror_flag}
        step = {"step": "link-loss", "device_check": check}
        if gone:
            self.sleep(LOSS_WAIT_S)
            self.ask("Plug the cable back, then press Enter: ")
            try:
                tester.close()
            except OSError:
                pass
            tester = self.tester = self.reopen()
            check["state"] = self.shell_state(tester)
            if check["state"] == "idle":
                self.program = "stopped"
            check["output_image_hex"] = self.output_image(tester, 2)
            before, before_at, before_rtt = self.marker
            after, after_at, after_rtt = self.uptime(tester)
            # the board samples its uptime somewhere inside each read: without a restart the uptime grows by the bench
            # time between the two reads, less at most the first read's round trip (plus 50 ms for whole milliseconds)
            # ponytail: a 32-bit uptime wraps after 49.7 days of running; a board on the bench never runs that long
            check.update(uptime_before_ms=before, uptime_after_ms=after, host_elapsed_ms=round((after_at - before_at) * 1000),
                         read_slack_ms=round(before_rtt + after_rtt + 50))
            step["confirmed"], step["confirmed_by"] = self.confirm("Did the LEDs go off when the cable came out, and are they off now?"), "person"
        else:
            step["confirmed"], step["confirmed_by"] = False, "person"
        evidence["physical"].append(step)
        return True


def new_evidence(args, repository: dict) -> dict:
    return {"schema": 1, "level": args.level, "board": args.board, "transport": args.transport, "date": hil_record.now(),
            "repository": repository, "tools": {**hil_record.tool_versions(), "bench": "1"},
            "run": {"frames": args.frames, "frame_ms": args.frame_ms, "timeout_ms": args.timeout_ms, "phase_s": args.phase_s}}


def complete(bench: Bench, evidence: dict) -> dict:
    """Run the bench, and leave the board stopped and the evidence whole in every end. A start that was refused goes up: nothing ran."""
    try:
        bench.run(evidence)
    except (DeviceRefused, RefusedStart):
        raise
    except KeyboardInterrupt:
        evidence["run"]["stopped_by"] = INTERRUPTED
    except BenchError as error:
        evidence["run"]["stopped_by"] = str(error)
    except Exception as error:  # every end writes its evidence
        evidence["run"]["stopped_by"] = f"the port failed: {error}" if isinstance(error, OSError) else f"{type(error).__name__}: {error}"
    evidence["run"]["left"] = bench.leave()
    evidence["measurements"] = bench.measured()
    evidence["limits"] = {"max_gap_ms": bench.args.max_gap_ms}
    evidence.setdefault("physical", [])
    return evidence


def main(argv=None, *, is_tty=None, ask=input, open_tester=None, clock=time.monotonic, sleep=time.sleep, say=print, check_device=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--board", required=True, help="the IDE board id, for example esp32s3_devkitc or rpi_pico")
    parser.add_argument("--transport", required=True, choices=["usb-serial"])
    parser.add_argument("--program", required=True, help="the compiled echo program that you deployed")
    parser.add_argument("--frames", type=int, default=5000)
    parser.add_argument("--frame-ms", type=int, default=20)
    parser.add_argument("--timeout-ms", type=int, default=500, help="the staleness bound asked of the board (50 to 2000)")
    parser.add_argument("--response-timeout-ms", type=int, default=1000)
    parser.add_argument("--phase-s", type=float, default=5.0, help="seconds each physical sequence streams")
    parser.add_argument("--max-gap-ms", type=int, default=250, help="the worst exchange gap this run accepts; it goes into the evidence")
    parser.add_argument("--level", choices=["hil", "native-sim"], default="hil")
    parser.add_argument("--port", help="the serial port; else ZPLC_SERIAL_PORT, else found from the USB identifiers of the board")
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args(argv)
    fail = lambda message: (print(f"error: {message}", file=sys.stderr), 2)[1]  # noqa: E731
    end_like_ctrl_c()
    if args.frames < 1 or args.frame_ms < 1:
        return fail("--frames and --frame-ms must be positive")
    if args.out.exists():
        return fail(f"{args.out} exists: a run never overwrites evidence")
    if not args.out.parent.is_dir():
        return fail(f"the folder of --out does not exist: {args.out.parent}. Create it first; nothing was started")
    if not Path(args.program).is_file():
        return fail(f"--program {args.program} is not a file")
    if problem := proof_problem(args.program):
        return fail(f"{problem}. Nothing was started")
    if args.level == "hil":
        if not (sys.stdin.isatty() if is_tty is None else is_tty):
            return fail("this script is run by a person at the bench: stdin is not a terminal")
        say(f"This run enters plant mode on the board '{args.board}' (and sends RUN if its program is stopped), keeps its outputs safe,\n"
            "turns mirroring on and off, and asks you to pull the USB cable. It never flashes or deploys.")
        try:
            typed = ask(f"Type the board id ({args.board}) to start: ").strip()
        except KeyboardInterrupt:
            return fail("interrupted: nothing was started")
        if typed != args.board:
            return fail("the typed board id differs: nothing was started")
    elif not (args.port or "").startswith("/dev/pts/") and not os.environ.get("ZPLC_HIL_DEVICE"):
        return fail("--level native-sim runs against a native_sim pseudo-terminal (--port /dev/pts/N) or a fake device only")
    check_device = check_device or require_board_serial_port
    if open_tester is None:
        from zplc_tester import ZPLCTester  # noqa: PLC0415

        def open_tester():
            fake = os.environ.get("ZPLC_HIL_DEVICE")
            if fake:
                if args.level == "hil":
                    check_device("host-runtime" if fake == "host" else "fake", None)
                return ZPLCTester(port=args.port, board=args.board)
            port = resolve_port(args.port, args.board, os.environ)
            if args.level == "hil":
                check_device("serial", port)
            return ZPLCTester(port=port, board=args.board)
    evidence = new_evidence(args, hil_record.repository_state())
    bench = Bench(args, open_tester, ask, clock, sleep, say, check_device=check_device)
    try:
        complete(bench, evidence)
    except (DeviceRefused, RefusedStart) as error:
        return fail(str(error))
    try:
        say(evidence["run"]["left"])
    finally:
        args.out.write_text(json.dumps(evidence, indent=2) + "\n")
    problems = problems_of(evidence)
    for problem in problems if evidence["run"].get("stopped_by") != INTERRUPTED else []:
        say(f"FAIL  {problem}")
    say(f"{'PASSED' if not problems else 'FAILED'}: {args.out}  (late counts every board scan that found no new frame; it is information, not an error)")
    return 1 if problems else 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as error:  # a port that would not open, no port chosen
        print(f"error: {error}", file=sys.stderr)
        sys.exit(2)
