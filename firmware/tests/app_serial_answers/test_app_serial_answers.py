#!/usr/bin/env python3
"""The literal answers of the firmware application to every command that ZPLC types on a serial port.

ZPLC reads these answers with parsers of its own, and its tests and its window journeys use a double of a board. Both
read the recorded answers of packages/zplc-ide/src/test/fixtures/firmwareAnswers.json, and this test runs the same
commands on the real application and fails when an answer is no longer the recorded one: the double and the firmware
cannot drift apart. (ZPLC 2.0.0 and 2.0.1 refused every board because the double had invented a field of the status.)

The application is the one of `tools/firmware-test/run.sh app-native`: firmware/app on native_sim with the channel map
and the options of the Raspberry Pi Pico. What changes from one run to the next (times, counters, versions, the commit)
is compared by its shape only. The framed link is recorded for its hello alone: its messages have one definition for
both sides (tools/contract/protocol.json) and tests of their own (app_device_link).

Usage:
  tools/firmware-test/run.sh app-native
  ZPLC_FW_WS=<west workspace> python3 firmware/tests/app_serial_answers/test_app_serial_answers.py            compare
  ZPLC_FW_WS=<west workspace> python3 firmware/tests/app_serial_answers/test_app_serial_answers.py --write    record

An emulated image is not hardware evidence.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import struct
import subprocess
import sys
import tempfile
import time
import zlib
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "tools" / "hil" / "emulator"))
sys.path.insert(0, str(REPO / "tools" / "contract"))
import generate_protocol as proto  # noqa: E402
from native_sim import PROMPT, NativeSim  # noqa: E402

FIXTURE = REPO / "packages/zplc-ide/src/test/fixtures/firmwareAnswers.json"
WORKSPACE = Path(os.environ.get("ZPLC_FW_WS", Path.home() / "zplc-zephyr-ws"))
PUSH8, STORE8, DIV, HALT = 0x40, 0x84, 0x23, 0x01

# Every setting that ZPLC provisions, and one that does not exist. firmwareAnswers.test.ts asks the double for all that ZPLC
# really sends, and the double refuses a setting that is not recorded from this list.
SETTINGS = """
hostname dhcp ip wifi_ssid wifi_security wifi_pass
modbus_id modbus_tcp_port modbus_rtu_baud modbus_rtu_parity modbus_tcp_enabled modbus_rtu_enabled
modbus_rtu_client_enabled modbus_tcp_client_enabled modbus_rtu_client_slave_id modbus_rtu_client_poll_ms
modbus_tcp_client_host modbus_tcp_client_port modbus_tcp_client_unit_id modbus_tcp_client_poll_ms modbus_tcp_client_timeout_ms
mqtt_enabled mqtt_broker mqtt_client_id mqtt_topic_namespace mqtt_profile mqtt_protocol mqtt_transport mqtt_port mqtt_keepalive
mqtt_publish_interval mqtt_publish_qos mqtt_subscribe_qos mqtt_publish_retain mqtt_clean_session mqtt_session_expiry
mqtt_security mqtt_websocket_path mqtt_alpn mqtt_lwt_enabled mqtt_lwt_topic mqtt_lwt_payload mqtt_lwt_qos mqtt_lwt_retain
mqtt_username mqtt_password mqtt_ca_cert_path mqtt_client_cert_path mqtt_client_key_path
azure_sas_key azure_sas_expiry_s azure_twin_enabled azure_direct_methods_enabled azure_c2d_enabled
azure_dps_enabled azure_dps_id_scope azure_dps_registration_id azure_dps_endpoint
azure_event_grid_topic azure_event_grid_source azure_event_grid_event_type
aws_shadow_enabled aws_jobs_enabled aws_fleet_enabled aws_fleet_template_name aws_claim_cert_path aws_claim_key_path
nonsense
""".split()

# What ZPLC types whose answer depends on what the program is doing; each is asked in every state.
IN_EVERY_STATE = [
    "zplc status --json",
    "zplc status",
    "zplc start",
    "zplc stop",
    "zplc reset",
    "zplc dbg info --json",
    "zplc dbg pause",
    "zplc dbg resume",
    "zplc dbg step",
    "zplc dbg bp add 0x2",
    "zplc dbg bp list --json",
    "zplc dbg bp remove 0x2",
    "zplc dbg bp clear",
    "zplc dbg force set 0x2000 0102",
    "zplc dbg force list --json",
    "zplc dbg force clear 0x2000",
    "zplc dbg force clear_all",
]


def artifact(info: dict, code: bytes) -> bytes:
    """A program of one cyclic 10 ms task."""
    task = struct.pack("<HBBIHHHH", 0, 0, 1, 10000, 0, 16, 0, 0)
    segments = struct.pack("<HHI", 0x01, 0, len(code)) + struct.pack("<HHI", 0x20, 0, len(task))
    header = struct.pack(
        "<4sHHIIIIHHI", b"ZPLC", info["bytecode_abi_major"], info["bytecode_abi_minor"], 0, 0, len(code), len(task), 0, 2,
        info["draft_counter"],
    )
    body = header + segments + code + task
    crc = zlib.crc32(body[16:], zlib.crc32(body[:12])) & 0xFFFFFFFF
    return body[:12] + struct.pack("<I", crc) + body[16:]


class Recorder:
    def __init__(self, image: Path, flash: Path) -> None:
        self.sim = NativeSim(image, flash)
        self.answers: dict[str, dict[str, str]] = {}

    def ask(self, name: str, command: str) -> str:
        text = self.sim.command(command, timeout=10)
        if PROMPT not in text:
            sys.exit(f"FAIL: no prompt after `{command}`: {text[-300:]!r}")
        text = text[: text.rindex(PROMPT) + len(PROMPT)] + " "
        if name:
            self.answers[name] = {"command": command, "answer": text}
        time.sleep(0.02)
        return text

    def upload(self, program: bytes, name: str = "") -> None:
        self.ask(name and f"{name} load", f"zplc sched load {len(program)}")
        for offset in range(0, len(program), 64):
            last = offset + 64 >= len(program)
            self.ask(name and f"{name} {'last ' if last else ''}data", f"zplc sched data {program[offset : offset + 64].hex()}")

    def ask_in(self, state: str, enter: list[str]) -> None:
        """Every command of IN_EVERY_STATE, each after `enter` has brought the program to `state` again."""
        for command in IN_EVERY_STATE:
            for line in enter:
                self.ask("", line)
            time.sleep(0.15)
            self.ask(f"{command.removeprefix('zplc ')} when {state}", command)

    def run(self) -> None:
        self.sim.start()
        ask = self.ask
        self.ask_in("blank", ["zplc dbg force clear_all"])
        ask("status blank", "zplc status --json")
        info = json.loads(re.search(r"\{.*\}", ask("sys info", "zplc sys info --json"), re.S).group(0))
        ask("sys io", "zplc sys io --json")
        ask("status text", "zplc status")
        ask("version", "zplc version")
        ask("unknown command", "zplc nonsense")
        ask("comm map", "zplc comm map --json")
        ask("comm set refused", "zplc comm set modbus 0 100")
        ask("mqtt status", "zplc mqtt status --json")
        ask("start refused", "zplc start")
        ask("wifi connect", "zplc wifi connect")
        for setting in SETTINGS:
            ask(f"config set {setting} (no number)", f"zplc config set {setting} x")
            ask(f"config set {setting} (too large)", f"zplc config set {setting} 4294967296")
            ask(f"config set {setting}", f"zplc config set {setting} {2 if setting == 'mqtt_security' else 1}")
        ask("config set refused", "zplc config set mqtt_security 1")  # a broker whose certificate nobody checks
        ask("config save", "zplc config save")
        ask("cert begin", "zplc cert begin ca 4")
        ask("cert chunk", "zplc cert chunk 41414141")
        ask("cert commit", "zplc cert commit")

        program = artifact(info, bytes([PUSH8, 1, STORE8, 0x00, 0x10, HALT]))
        self.upload(program, "upload")
        self.upload(program[:-1] + bytes([program[-1] ^ 0xFF]), "damaged upload")
        ask("data refused", "zplc sched data 00")
        ask("status loaded", "zplc status --json")
        ask("start", "zplc start")
        time.sleep(0.2)
        ask("status running", "zplc status --json")
        ask("peek", "zplc dbg peek 0x1000 20")
        ask("peek refused", "zplc dbg peek 0x1000 300")
        ask("peek out of bounds", "zplc dbg peek 0x9000 4")
        ask("mpeek", "zplc dbg mpeek 0x1000:1,0x2000:4")
        ask("mpeek refused", "zplc dbg mpeek 0x9000:4")
        ask("poke", "zplc dbg poke 0x2000 7")
        ask("force set", "zplc dbg force set 0x2000 0102")
        ask("force list", "zplc dbg force list --json")
        ask("force overlap", "zplc dbg force set 0x2001 01")
        ask("force clear", "zplc dbg force clear 0x2000")
        ask("force clear refused", "zplc dbg force clear 0x2000")
        ask("force clear all", "zplc dbg force clear_all")
        ask("force list empty", "zplc dbg force list --json")
        ask("info", "zplc dbg info --json")
        ask("pause", "zplc dbg pause")
        ask("status paused", "zplc status --json")
        ask("step", "zplc dbg step")
        ask("resume", "zplc dbg resume")
        ask("bp add", "zplc dbg bp add 0x2")
        time.sleep(0.1)
        ask("status at a breakpoint", "zplc status --json")
        ask("bp list", "zplc dbg bp list --json")
        ask("bp remove", "zplc dbg bp remove 0x2")
        ask("bp clear", "zplc dbg bp clear")
        ask("resume from a breakpoint", "zplc dbg resume")
        ask("trace status", "zplc dbg trace status --json")
        ask("trace arm", "zplc dbg trace arm 8 1 1 --json")
        time.sleep(0.2)
        ask("trace dump", "zplc dbg trace dump 0 2 --json")
        ask("trace clear", "zplc dbg trace clear --json")
        ask("stop", "zplc stop")
        ask("status stopped", "zplc status --json")
        ask("pause refused", "zplc dbg pause")
        ask("reset", "zplc reset")
        idle = ["zplc stop", "zplc dbg bp clear", "zplc dbg force clear_all", "zplc reset"]
        self.ask_in("idle", idle)
        self.ask_in("running", [*idle, "zplc start"])
        self.ask_in("paused", [*idle, "zplc start", "zplc dbg pause"])
        self.ask_in("breakpoint", [*idle, "zplc dbg bp add 0x2", "zplc start"])
        for line in idle:
            ask("", line)

        self.upload(artifact(info, bytes([PUSH8, 1, PUSH8, 0, DIV, HALT])))
        self.ask_in("error", [*idle, "zplc start"])
        ask("", "zplc reset")
        ask("", "zplc start")
        time.sleep(0.2)
        ask("status faulted", "zplc status --json")
        ask("start faulted", "zplc start")
        ask("step refused", "zplc dbg step")
        ask("", "zplc reset")

        definition = proto.load()
        hello = next(message for message in definition["messages"] if message["name"] == "HELLO")
        frame = proto.encode_frame(definition, 0, hello["id"], 1, struct.pack("<BH", 1, 512))
        ask("link hello", f"zplc link {frame.hex()}")
        ask("link damaged", f"zplc link {frame.hex()[:-2]}00")
        self.sim.stop()


VOLATILE = [
    # times, counters and the wear of the store
    (r'"(uptime_ms|cycles|period_min_us|period_max_us|jitter_us|exec_max_us|last_overrun_us|sequence|saves|written|first)":\d+', r'"\1":N'),
    # which build it is
    (r'"(zplc_version|zephyr_version)":"[^"]*"', r'"\1":"V"'),
    (r"(ZPLC Runtime v|Commit: +|Dirty: +|Options hash: +|Options: +)[^\r\n]*", r"\1V"),
    (r"(Uptime: +|Tot Cycles: +)\d+", r"\1N"),
    # the scan times of a trace
    (r"\[\d+,\d+,(\"[0-9a-f]*\",\"[0-9a-f]*\")\]", r"[N,N,\1]"),
    # what the application logs beside an answer comes from other threads
    (r"(?m)^\[[A-Z]+\][^\n]*\n", ""),
    (r"\x1b\[[0-9;]*[A-Za-z]", ""),
]


def shape(text: str) -> str:
    for pattern, replacement in VOLATILE:
        text = re.sub(pattern, replacement, text)
    return text


def differences(recorded: dict, now: dict) -> list[str]:
    problems = [f"no longer asked: {name}" for name in recorded if name not in now]
    for name, entry in now.items():
        if name not in recorded:
            problems.append(f"not recorded: {name}")
        elif recorded[name]["command"] != entry["command"] or shape(recorded[name]["answer"]) != shape(entry["answer"]):
            problems.append(f"{name} (`{entry['command'][:80]}`)\n  recorded {recorded[name]['answer']!r}\n  now      {entry['answer']!r}")
    return problems


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--write", action="store_true", help="record the answers instead of comparing them")
    parser.add_argument("--image", type=Path, default=WORKSPACE / "out/app-native/zephyr/zephyr.exe")
    args = parser.parse_args()
    if not args.image.exists():
        print(f"error: no image at {args.image}: build it with tools/firmware-test/run.sh app-native", file=sys.stderr)
        return 2
    with tempfile.TemporaryDirectory() as work:
        recorder = Recorder(args.image, Path(work) / "flash.bin")
        recorder.run()
    if args.write:
        commit = subprocess.run(
            ["git", "-C", str(REPO), "log", "-1", "--format=%H", "--", "firmware/app", "firmware/lib"], capture_output=True, text=True, check=True
        ).stdout.strip()
        recorded = {
            "note": "Literal answers of firmware/app on native_sim (Pico channel map), not of a physical board. "
            "Written by firmware/tests/app_serial_answers/test_app_serial_answers.py --write.",
            "commit": commit,
            "answers": recorder.answers,
        }
        FIXTURE.parent.mkdir(parents=True, exist_ok=True)
        FIXTURE.write_text(json.dumps(recorded, indent=2, ensure_ascii=True) + "\n", encoding="utf-8")
        print(f"recorded {len(recorder.answers)} answers of {commit[:9]}")
        return 0
    recorded = json.loads(FIXTURE.read_text(encoding="utf-8"))["answers"]
    problems = differences(recorded, recorder.answers)
    for problem in problems:
        print(f"FAIL: {problem}")
    if problems:
        print("The firmware answers something else than what ZPLC's parsers and its double are tested with. If the change is meant, record it")
        print("again with --write and make the tests of packages/zplc-ide pass with the new answers; released versions of ZPLC read them too.")
        return 1
    print(f"ok: {len(recorded)} answers of the firmware are the recorded ones")
    return 0


if __name__ == "__main__":
    sys.exit(main())
