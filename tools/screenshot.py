"""Saves the BUSY Bar screen as a PNG, the way the Apps Catalog wants screenshots: front 72x16, back 160x80, 8-bit RGB.

    python -I tools/screenshot.py <out.png> [front|back]

The front frame from `/api/screen?display=0` is raw BGR (3 bytes per pixel) or BGRA (4); the back frame from
`display=1` is 4-bit grayscale, two pixels per byte, the low nibble first.
"""
import base64
import struct
import sys
import urllib.request
import zlib

BASE = "http://10.0.4.20"


def fetch(display: int) -> bytes:
    req = urllib.request.Request(f"{BASE}/api/screen?display={display}", headers={"User-Agent": "curl/8.4.0"})
    with urllib.request.urlopen(req, timeout=10) as r:
        return base64.b64decode(r.read().strip().strip(b'"'))


def png(path: str, width: int, height: int, rgb_rows: list[bytes]) -> None:
    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)

    raw = b"".join(b"\x00" + row for row in rgb_rows)
    data = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )
    with open(path, "wb") as f:
        f.write(data)


def main() -> None:
    out = sys.argv[1]
    which = sys.argv[2] if len(sys.argv) > 2 else "front"
    if which == "front":
        w, h = 72, 16
        raw = fetch(0)
        bpp = len(raw) // (w * h)
        rows = []
        for y in range(h):
            row = bytearray()
            for x in range(w):
                o = (y * w + x) * bpp
                b, g, r = raw[o], raw[o + 1], raw[o + 2]
                row += bytes((r, g, b))
            rows.append(bytes(row))
    else:
        w, h = 160, 80
        raw = fetch(1)
        rows = []
        for y in range(h):
            row = bytearray()
            for x in range(w):
                byte = raw[(y * w + x) // 2]
                v = (byte & 0x0F) if x % 2 == 0 else (byte >> 4)
                row += bytes((v * 17,) * 3)
            rows.append(bytes(row))
    png(out, w, h, rows)
    print(out, f"{w}x{h}")


if __name__ == "__main__":
    main()
