"""Bench utility: print the SHA-256, the identity, the header and the segment table of a .zplc file.

It reads a file and touches no device. It is listed in tools/hil/non-gating.json (HIL-004). The header layout is
the generated contract (tools/contract/zplc_contract.py), not a copy (HIL-008). Exits 1 when the file is not a ZPLC container.
"""
import argparse
import hashlib
import struct
import sys
import zlib
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "contract"))
from zplc_contract import BUILD_ENTRY_SIZE, HEADER_SIZE, HEADER_STRUCT, SEGMENT_ENTRY_SIZE, SEGMENT_ENTRY_STRUCT, SEGMENT_TYPE, ZPLC_MAGIC  # noqa: E402


def identity_of(data: bytes) -> tuple[str | None, bool]:
    """(the build identity in 8 hexadecimal digits or None, whether the file starts with it). ValueError when it is not a whole container.

    A CRC over some bytes followed by the CRC-32 of those bytes does not depend on them. The compiler of 2.0.x writes the identity,
    which is such a CRC-32, after the program: then every program of one size has the same CRC-32. With the identity first, two
    different programs have different ones.
    """
    if len(data) < HEADER_SIZE or struct.unpack_from("<I", data)[0] != ZPLC_MAGIC:
        raise ValueError("it has no ZPLC header")
    count = struct.unpack_from(HEADER_STRUCT, data)[8]
    at = HEADER_SIZE + count * SEGMENT_ENTRY_SIZE
    if at > len(data):
        raise ValueError("it is cut short")
    build_id, first = None, False
    for index in range(count):
        kind, _flags, size = struct.unpack_from(SEGMENT_ENTRY_STRUCT, data, HEADER_SIZE + index * SEGMENT_ENTRY_SIZE)
        if kind == SEGMENT_TYPE["BUILD"] and size == BUILD_ENTRY_SIZE and at + size <= len(data):
            build_id, first = f"{struct.unpack_from('<I', data, at)[0]:08x}", index == 0
        at += size
    if at != len(data):
        raise ValueError("its segments do not add up to its size")
    return build_id, first


def proof_problem(path) -> str | None:
    """Why the CRC-32 of this file cannot tell its program from another one, or None when it can."""
    again = "compile the program again with the compiler of this checkout, and deploy that file"
    try:
        _, first = identity_of(Path(path).read_bytes())
    except ValueError as error:
        return f"{path} is not a .zplc file ({error}): {again}"
    return None if first else (f"{path} does not start with its identity, so another program of the same size can have the same CRC-32, "
                               f"and the board cannot show which one it holds: {again}")


def inspect(data: bytes) -> int:
    print(f"File size: {len(data)}")
    print(f"SHA-256: {hashlib.sha256(data).hexdigest()}")
    if len(data) < HEADER_SIZE:
        print("The file is shorter than a header")
        return 1
    fields = struct.unpack_from(HEADER_STRUCT, data, 0)
    magic = fields[0]
    print(f"Magic: {hex(magic)}")
    if magic != ZPLC_MAGIC:
        print("Not a ZPLC container (bad magic)")
        return 1
    # magic, version major and minor, flags, crc32, code size, data size, entry point, segment count, draft counter
    _, major, minor, flags, crc, code_size, data_size, entry, segment_count, draft = fields
    print(f"Version: {major}.{minor}, flags {flags:#x}, header CRC-32 {crc:08x}")
    print(f"Contract draft: {draft if draft else 'none (built before the draft counter)'}")
    print(f"Code {code_size} bytes, data {data_size} bytes, entry point {entry}, {segment_count} segments")
    offset = HEADER_SIZE
    for index in range(segment_count):
        if offset + SEGMENT_ENTRY_SIZE > len(data):
            print("The segment table is cut short")
            return 1
        entry = struct.unpack_from(SEGMENT_ENTRY_STRUCT, data, offset)
        names = {value: name for name, value in SEGMENT_TYPE.items()}
        print(f"Segment {index}: {names.get(entry[0], entry[0])}, flags {entry[1]:#x}, {entry[2]} bytes")
        offset += SEGMENT_ENTRY_SIZE
    try:
        build_id, first = identity_of(data)
    except ValueError as error:
        print(f"The file is not whole: {error}")
        return 1
    where = "first in the file" if first else "NOT first in the file" if build_id else "the file has no identity"
    print(f"Identity: {build_id or 'none'}, {where}")
    print(f"CRC-32 of the file: {zlib.crc32(data):08x}, the one that a board reports: "
          + ("another program has another one" if first else "like the one of the header, it does NOT tell this program from another one of the same size"))
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", help="a .zplc file, for example one made by `zplc-cli compile`")
    args = parser.parse_args(argv)
    return inspect(Path(args.file).read_bytes())


if __name__ == "__main__":
    sys.exit(main())
