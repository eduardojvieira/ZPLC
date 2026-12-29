"""The bench a hardware chain runs on (the HIL contract; HIL-003, HIL-012, HIL-014).

A bench is what the chain cannot do over the device link: flash an image, wire the board, turn a potentiometer, cut
the power. Three benches implement it:

    HumanBench     a person at a real board. Every physical step is a prompt under the human-presence guard of
                   HIL-003: it needs an interactive terminal, and the person types the identity the board reports.
                   Its records are `hardware` evidence.
    EmulatorBench  an emulator (rp2040js for the Pico, Espressif QEMU for the ESP32-S3), written by the emulator bench
                   in tools/hil/emulator/bench_emulated.py and loaded from there when present. It needs no terminal and
                   its records are always `emulated`: they never raise a support level.
    SerialBench    a real board and a program, with nobody watching (tools/hil/serial_bench.py). It runs only under an
                   exception to the rule that a person runs a board, which it asks for before anything else and writes in
                   the record. It never prompts, so it does not go through that guard and changes nothing of it: what
                   needs hands is announced as a pause, and it counts only when the port shows that it happened. Its
                   records are `serial-hil` evidence, which never raises a board to human-hil.

A bench that cannot do a step raises `Unsupported`: the chain records the step as not run (`not-emulable` on an
emulator, `skipped` elsewhere), never as passed. `StandInBench` is the bench of a dry run on a fake device or the host
runtime: it has no wiring and no power to cut, so every physical action is `Unsupported`.

An emulated bench also carries `emulator = {"name", "version", "patch_sha256"}` for the record, and may offer
`sleep(seconds)` when its clock is not the host's.
"""
from __future__ import annotations

import importlib.util
import os
import time
from datetime import date
from pathlib import Path
from typing import Protocol

import hil_guard
from hil_ports import DeviceRefused, PortError, matching_ports, resolve_port
from hil_record import SERIAL_LEVEL, without_names

EMULATOR_DIR = Path(__file__).resolve().parent / "emulator"


class Unsupported(Exception):
    """This bench cannot do the step: it is recorded as not run, with this reason."""


class Bench(Protocol):
    level: str  # "hardware" | "emulated" | "serial-hil"

    def port(self) -> str: ...
    def flash(self, image: Path | None) -> None: ...
    def confirm_wiring(self, bench: str) -> None: ...
    def power_cycle(self) -> None: ...
    def cut_power_during_deploy(self, cut_index: int, of: int) -> None: ...
    def set_analog(self, channel: str, fraction: float) -> None: ...
    def now_ms(self) -> float: ...


# The bench wiring of the HIL contract, as the bench guide (docs/docs/development/hardware-in-the-loop.md) describes it.
WIRING = {
    "digital-loopback": (
        "Wire DO0 to DI0, DO1 to DI1, DO2 to DI2 and DO3 to DI3, each through a 1 kΩ resistor in series, with the USB "
        "cable unplugged. Nothing else on those pins. The pins of each channel are in the board's pin map (boards.json)."
    ),
    "analog": "A 10 kΩ linear potentiometer: one end to 3V3, the other end to GND, the wiper to AI0.",
    "modbus-rtu": (
        "UART1 of the Pico: GP4 (TX) to RX of a 3.3 V USB-serial adapter, GP5 (RX) to its TX, GND to GND. The adapter is "
        "plugged into this computer and named with --rtu-port."
    ),
    "network": (
        "The ESP32-S3 joins the same Wi-Fi network as this computer (its credentials are stored with `zplc config set wifi_ssid` and `wifi_pass`; the board joins by itself after a restart); this computer "
        "serves the local Modbus TCP server and MQTT broker on its LAN address."
    ),
}


class HumanBench:
    """A person at a real board. Every action is a prompt; the guard of HIL-003 confirms it."""

    level = "hardware"

    def __init__(self, io, board: dict, port: str | None = None, env=None, clock=time.monotonic):
        hil_guard.require_interactive(io, "the hardware bench")
        self.io, self.board, self.port_arg, self.env, self.clock = io, board, port, env if env is not None else os.environ, clock
        self.identity = ""  # what the device reported at the handshake; the chain sets it
        self.build_command = board.get("build_command", "")
        self.last_confirmation: dict | None = None

    def port(self) -> str:
        return resolve_port(self.port_arg, self.board["ide_id"], self.env)

    def _confirm(self, step_id: str, title: str, instruction: str) -> None:
        if not self.identity:
            raise hil_guard.IdentityMismatch("the device has not reported who it is, so a physical step cannot be confirmed")
        self.last_confirmation = hil_guard.confirm_physical(
            self.io, {"id": step_id, "title": title, "instruction": instruction}, self.identity, wait_first=True
        )

    def flash(self, image: Path | None) -> None:
        """Before the handshake the board has not said who it is: the person presses Enter, and confirms the identity next."""
        self.io.say(
            f"\nPhysical step: flash the firmware image for {self.board['display_name']}\n"
            f"  Build it with exactly this command, from the repository root:\n    {self.build_command}\n"
            f"  and flash {'it' if image is None else image} by the procedure of the bench guide "
            "(docs/docs/development/hardware-in-the-loop.md). Nothing here flashes a board."
        )
        self.io.ask("  Press Enter when the board has restarted: ")

    def confirm_wiring(self, bench: str) -> None:
        self._confirm(f"wiring-{bench}", f"Bench wiring: {bench}", WIRING[bench])

    def power_cycle(self) -> None:
        self._confirm("power-cycle", "Power cycle", "Unplug the USB cable of the board, count to three, and plug it back in.")

    def cut_power_during_deploy(self, cut_index: int, of: int) -> None:
        self._confirm(
            "deploy-cut", f"Power cut during a deploy ({cut_index} of {of})",
            "A program is being sent to the board now. Unplug its USB cable at once, count to three, and plug it back in.",
        )

    def set_analog(self, channel: str, fraction: float) -> None:
        where = {0.0: "fully to the GND end", 1.0: "fully to the 3V3 end"}.get(fraction, f"to {fraction:.0%} of its travel (the middle)")
        self._confirm(f"analog-{channel}-{fraction:.0%}", f"Set {channel} to {fraction:.0%}", f"Turn the potentiometer on {channel} {where}.")

    def now_ms(self) -> float:
        return self.clock() * 1000.0


class BenchRefused(Exception):
    """The bench by serial port does not start: nothing was opened and nothing was sent."""


def exception_problems(exception) -> list[str]:
    """Why this is not the text of an exception that a record can carry."""
    given = exception if isinstance(exception, dict) else {}
    text = {key: str(given.get(key) or "").strip() for key in ("by", "order", "date")}
    problems = [f"it does not say {what}" for key, what in (("by", "who runs it"), ("order", "by which order")) if not text[key]]
    try:
        written = date.fromisoformat(text["date"]).isoformat() == text["date"]
    except ValueError:
        written = False
    if not written:
        problems.append("the date of the order is not written as 2026-12-28")
    problems += [f"{key!r} names a person, an address or a folder, and the record is published: say the role and the order" for key in text if without_names(text[key]) != text[key]]
    return problems


class SerialBench:
    """A real board through its serial port, driven by a program with nobody watching. Its evidence is `serial-hil`.

    `hands` names the pauses that somebody agreed to attend: "power" (take the cable out and put it back), "bootsel" (copy
    the image to a Pico) and "button" (press the button of the board). A pause that nobody agreed to, or that nobody did in
    time, raises Unsupported: the step is not run, never passed. That it was done is measured at the port, and never asked."""

    level = SERIAL_LEVEL
    HANDS = ("power", "bootsel", "button")
    LOOK_S = 0.2  # how often a pause looks at the ports

    def __init__(self, board: dict, exception: dict, say=print, hands=(), pause_s: float = 180.0, lister=None, clock=time.monotonic, sleep=time.sleep):
        problems = exception_problems(exception)
        if problems:
            raise BenchRefused("this bench runs a board with nobody there, so it needs the text of the exception that allows it: who, which order and its date. " + "; ".join(problems))
        self.board, self.exception = board, {key: exception[key].strip() for key in ("by", "order", "date")}
        self.say, self.hands, self.pause_s, self.lister, self.clock, self.sleep = say, tuple(hands), pause_s, lister, clock, sleep
        self.identity = ""  # what the device reported at the handshake; the chain sets it

    def ports(self) -> list[str]:
        return matching_ports(self.board["ide_id"], self.lister)[0]

    def port(self) -> str:
        """The one port with the USB identifiers of this board. No option and no variable names another one."""
        found = self.ports()
        if len(found) > 1:
            raise DeviceRefused(f"more than one port matches {self.board['display_name']}: {', '.join(found)}. Leave only the board of this run connected")
        if not found:
            raise PortError(f"no port matches {self.board['display_name']}: connect the board by the port of its shell")
        return found[0]

    # what needs hands ----------------------------------------------------------------------------------
    def pause(self, name: str, instruction: str) -> None:
        if name not in self.hands:
            raise Unsupported(f"it needs somebody at the board, and nobody was asked (--hands {name})")
        self.say(f"PAUSE {name}: {instruction} It waits {self.pause_s:.0f} s.")

    def within(self, happened) -> bool:
        """Look until `happened()` is true, for as long as a pause lasts."""
        end = self.clock() + self.pause_s
        while not happened():
            if self.clock() >= end:
                return False
            self.sleep(self.LOOK_S)
        return True

    def _gone(self) -> None:
        if not self.within(lambda: not self.ports()):
            raise Unsupported(f"nobody did it: the port of the board was there for the whole {self.pause_s:.0f} s")

    def _back(self) -> None:
        if not self.within(lambda: len(self.ports()) == 1):
            raise PortError(f"the port of the board did not come back within {self.pause_s:.0f} s")
        self.say("The port is back.")

    def flash(self, image: Path | None) -> str:
        """Wait for somebody to copy `image`, and return what was seen, which is a port and never a copy."""
        if image is None or Path(image).suffix != ".uf2":
            raise Unsupported("this board has no BOOTSEL drive: `serial_bench.py flash` writes its image before the run")
        if len(self.ports()) > 1:
            self.port()  # refuses: with two boards nobody can say which one is written
        self.pause("bootsel", f"hold BOOTSEL while you connect the board, and copy {Path(image).name} to the drive that appears.")
        there = bool(self.ports())
        if there:
            self._gone()
        self._back()
        return "the port went away and came back" if there else "a port appeared where there was none"

    def power_cycle(self) -> None:
        self.pause("power", "unplug the USB cable of the board, count to three, and plug it back in.")
        self._gone()
        self.say("The port is gone: count to three and plug the cable back in.")
        self._back()

    # what this bench does not have ---------------------------------------------------------------------
    def confirm_wiring(self, bench: str) -> None:
        raise Unsupported(f"this bench has nothing wired to the pins ({bench})")

    def cut_power_during_deploy(self, cut_index: int, of: int) -> None:
        raise Unsupported("this bench does not ask for a power cut in the middle of a deploy")

    def set_analog(self, channel: str, fraction: float) -> None:
        raise Unsupported(f"this bench has no known voltage on {channel}")

    def now_ms(self) -> float:
        return self.clock() * 1000.0


class StandInBench:
    """The bench of a run on a fake device or the host runtime: no person, no wiring, no power to cut."""

    level = None

    def __init__(self, what: str, clock=time.monotonic):
        self.what, self.clock = what, clock
        self.identity = ""

    def port(self) -> str:
        raise Unsupported(f"{self.what} has no serial port")

    def flash(self, image: Path | None) -> None:
        return None

    def confirm_wiring(self, bench: str) -> None:
        raise Unsupported(f"{self.what} has no bench wiring ({bench})")

    def power_cycle(self) -> None:
        raise Unsupported(f"{self.what} has no power to cycle")

    def cut_power_during_deploy(self, cut_index: int, of: int) -> None:
        raise Unsupported(f"{self.what} has no power to cut")

    def set_analog(self, channel: str, fraction: float) -> None:
        raise Unsupported(f"{self.what} has no potentiometer on {channel}")

    def now_ms(self) -> float:
        return self.clock() * 1000.0


class BenchMissing(Exception):
    pass


def load_emulator_bench(board: dict, directory: Path = EMULATOR_DIR):
    """The EmulatorBench of tools/hil/emulator/bench_emulated.py for `board`; BenchMissing when it is not installed."""
    path = directory / "bench_emulated.py"
    if not path.is_file():
        raise BenchMissing(f"the emulated bench is not installed here ({path} is missing): see tools/hil/emulator")
    spec = importlib.util.spec_from_file_location("bench_emulated", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)  # type: ignore[union-attr]
    bench = module.EmulatorBench(board)
    if getattr(bench, "level", None) != "emulated" or not isinstance(getattr(bench, "emulator", None), dict):
        raise BenchMissing(f"{path}: an emulated bench has level 'emulated' and names its emulator")
    return bench
