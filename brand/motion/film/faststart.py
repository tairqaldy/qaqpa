#!/usr/bin/env python3
"""Move the moov atom of an MP4 in front of mdat, so a browser can start playing before the whole file arrives.

Blender writes ftyp/free/mdat/moov. This is the qt-faststart idea without ffmpeg: put moov after ftyp and
shift every chunk offset (stco, co64) by moov's size. The picture is not touched.

    python3 faststart.py *.mp4
"""
import struct
import sys

CONTAINERS = {b"moov", b"trak", b"mdia", b"minf", b"stbl", b"edts", b"dinf", b"udta"}


def atoms(b, start, end):
    i = start
    while i + 8 <= end:
        size, kind = struct.unpack(">I4s", b[i:i + 8])
        head = 8
        if size == 1:
            size = struct.unpack(">Q", b[i + 8:i + 16])[0]
            head = 16
        elif size == 0:
            size = end - i
        if size < head or i + size > end:
            raise ValueError(f"bad atom {kind!r} at {i}")
        yield kind, i, size, head
        i += size


def shift_offsets(moov, start, end, delta):
    for kind, i, size, head in atoms(moov, start, end):
        if kind in CONTAINERS:
            shift_offsets(moov, i + head, i + size, delta)
        elif kind == b"stco":
            n = struct.unpack(">I", moov[i + 12:i + 16])[0]
            for k in range(n):
                o = i + 16 + 4 * k
                v = struct.unpack(">I", moov[o:o + 4])[0] + delta
                if v > 0xFFFFFFFF:
                    raise ValueError("offset overflows stco; would need co64")
                moov[o:o + 4] = struct.pack(">I", v)
        elif kind == b"co64":
            n = struct.unpack(">I", moov[i + 12:i + 16])[0]
            for k in range(n):
                o = i + 16 + 8 * k
                moov[o:o + 8] = struct.pack(">Q", struct.unpack(">Q", moov[o:o + 8])[0] + delta)


def faststart(path):
    b = open(path, "rb").read()
    top = list(atoms(b, 0, len(b)))
    order = [k for k, *_ in top]
    if b"moov" not in order or b"mdat" not in order:
        return "skipped (no moov or mdat)"
    if order.index(b"moov") < order.index(b"mdat"):
        return "already fast"
    _, mi, msize, _ = next(a for a in top if a[0] == b"moov")
    moov = bytearray(b[mi:mi + msize])
    shift_offsets(moov, 8, len(moov), msize)  # everything before moov's old place moves down by msize
    rest = b"".join(b[i:i + s] for k, i, s, _ in top if k not in (b"ftyp", b"moov"))
    ftyp = b"".join(b[i:i + s] for k, i, s, _ in top if k == b"ftyp")
    if not ftyp or top[0][0] != b"ftyp":
        return "skipped (ftyp is not first)"
    out = ftyp + bytes(moov) + rest
    assert len(out) == len(b)
    open(path, "wb").write(out)
    return "moved moov to the front"


if __name__ == "__main__":
    for p in sys.argv[1:]:
        print(f"{p}: {faststart(p)}")
