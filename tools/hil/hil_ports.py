"""Serial port selection for the HIL tools (HIL-007).

A port is a parameter (`--port`), the environment (`ZPLC_SERIAL_PORT`), or found by the USB
identifiers of the board (tools/hil/usb-ids.json). Nothing here opens a port: `list_serial_ports`
only asks pyserial what is plugged in, and it is a parameter so tests give a fake list.
"""
from __future__ import annotations

import json
import os
import re
import stat
import sys
from pathlib import Path
from typing import Callable, Iterable, Mapping

USB_IDS = Path(__file__).with_name("usb-ids.json")
ENV_PORT = "ZPLC_SERIAL_PORT"
LEGACY_ENV_PORT = "ZPLC_PORT"  # what zplc_tester.py read before HIL-007
# (device, vid, pid, description); vid and pid are None for a port that is not USB.
PortInfo = tuple


class PortError(Exception):
    """No port could be chosen; the message says what was seen and what to pass."""


class DeviceRefused(PortError):
    """The device cannot be evidence of a board: it is not a real serial port."""


def real_serial_port_problem(path: str | None) -> str | None:
    """Why `path` cannot be the serial port of a real board, or None when it can be one."""
    if not path:
        return "no serial port path was given"
    if os.name == "nt" and re.fullmatch(r"COM\d+", path, re.IGNORECASE):
        return None
    resolved = os.path.realpath(path)
    if resolved in ("/dev/ptmx", "/dev/pts") or resolved.startswith("/dev/pts/"):
        return f"{path} is a pseudo-terminal ({resolved}), not a serial port of a board"
    try:
        mode = os.stat(resolved).st_mode
    except OSError:
        return f"{path} does not exist, so it is not a serial port of a board"
    if stat.S_ISSOCK(mode):
        return f"{path} is a socket ({resolved}), not a serial port of a board"
    if not stat.S_ISCHR(mode):
        return f"{path} ({resolved}) is not a character device, so it is not a serial port of a board"
    if resolved in ("/dev/null", "/dev/zero", "/dev/full", "/dev/random", "/dev/urandom", "/dev/tty"):
        return f"{path} ({resolved}) is not a serial port of a board"
    return None


def require_board_serial_port(kind: str, path: str | None = None) -> None:
    """Refuse anything but a real serial port when the record would claim a board (level hil / hardware)."""
    if kind != "serial":
        raise DeviceRefused(f"hil evidence needs a serial port to a board, not the {kind!r} device")
    problem = real_serial_port_problem(path)
    if problem:
        raise DeviceRefused(f"hil evidence needs a serial port to a board: {problem}")


def list_serial_ports() -> list[PortInfo]:
    try:
        from serial.tools import list_ports  # noqa: PLC0415
    except ImportError as error:
        raise PortError(f"pyserial is not installed for {sys.executable}, so ports cannot be listed: run with the Python of the firmware workspace (${{ZPLC_FW_WS:-~/zplc-zephyr-ws}}/.venv/bin/python3), pass --port, or set {ENV_PORT}") from error
    return [(p.device, p.vid, p.pid, p.description or "") for p in list_ports.comports()]


def board_usb_ids(board: str | None) -> list[tuple[int, int]]:
    boards = json.loads(USB_IDS.read_text())["boards"]
    wanted = boards.values() if board is None else [boards.get(board, {})]
    return [(int(entry["vid"], 16), int(entry["pid"], 16)) for item in wanted for entry in item.get("ids", [])]


def _same_device(device: str) -> str:
    """macOS lists one device as /dev/tty.X and /dev/cu.X; the cu one is the one to open."""
    return device.replace("/dev/tty.", "/dev/cu.", 1) if device.startswith("/dev/tty.") else device


def _describe(ports: Iterable[PortInfo]) -> str:
    seen = [f"{device} ({vid:04X}:{pid:04X})" if vid is not None else device for device, vid, pid, _ in ports]
    return ", ".join(seen) if seen else "no serial port at all"


def matching_ports(board: str | None, lister: Callable[[], list[PortInfo]] | None = None) -> tuple[list[str], list[PortInfo]]:
    """(the ports with the USB identifiers of the board, every port that was seen)."""
    ids = board_usb_ids(board)
    # looked up at the call, so that a test can stand in for the port list with hil_ports.list_serial_ports
    ports = (lister or list_serial_ports)()
    return sorted({_same_device(device) for device, vid, pid, _ in ports if (vid, pid) in ids}), ports


def resolve_port(
    port: str | None = None,
    board: str | None = None,
    env: Mapping[str, str] | None = None,
    lister: Callable[[], list[PortInfo]] | None = None,
) -> str:
    if port:
        return port
    environment = {} if env is None else env
    named = environment.get(ENV_PORT) or environment.get(LEGACY_ENV_PORT)
    if named:
        return named
    if not board_usb_ids(board):
        raise PortError(f"no USB identifiers are known for board {board!r}: pass --port or set {ENV_PORT}")
    found, ports = matching_ports(board, lister)
    if len(found) == 1:
        return found[0]
    if not found:
        raise PortError(f"no port matches board {board!r}; seen: {_describe(ports)}. Pass --port or set {ENV_PORT}")
    raise PortError(f"more than one port matches board {board!r}: {', '.join(found)}. Pass --port to say which")
