"""Generate the TuLuo app icon from scratch (no external image libraries).

New flat mark (2026 redesign): cobalt tile + white three-node graph + highlighter center.
Outputs build/icon.png (1024x1024) and build/icon.ico (16..256).
Run: python scripts/make_icon.py
"""

import math
import struct
import zlib
from pathlib import Path

BASE = 1024
OUT_SIZE = 1024
ROOT = Path(__file__).resolve().parent.parent
BUILD = ROOT / "build"


def blend(dst, src, alpha):
    return tuple(int(round(d * (1 - alpha) + s * alpha)) for d, s in zip(dst, src))


def rounded_rect_inside(x, y, left, top, right, bottom, radius):
    cx = min(max(x, left + radius), right - radius)
    cy = min(max(y, top + radius), bottom - radius)
    dx = x - cx
    dy = y - cy
    return dx * dx + dy * dy <= radius * radius


def seg_dist(px, py, ax, ay, bx, by):
    vx = bx - ax
    vy = by - ay
    wx = px - ax
    wy = py - ay
    denom = vx * vx + vy * vy
    t = 0.0 if denom == 0 else max(0.0, min(1.0, (wx * vx + wy * vy) / denom))
    return math.hypot(px - (ax + vx * t), py - (ay + vy * t))


def main():
    S = BASE
    buf = bytearray(S * S * 4)
    left, top, right, bottom = 40, 40, S - 40, S - 40
    radius = S * 0.215
    bg = (44, 85, 217)
    white = (255, 253, 247)
    marker = (242, 214, 75)

    for y in range(S):
        for x in range(S):
            if not rounded_rect_inside(x, y, left, top, right, bottom, radius):
                continue
            idx = (y * S + x) * 4
            buf[idx], buf[idx + 1], buf[idx + 2], buf[idx + 3] = bg[0], bg[1], bg[2], 255

    def fill_pixels(x0, x1, y0, y1, color, alpha=1.0, inside=None):
        for y in range(max(0, int(y0)), min(S, int(y1))):
            for x in range(max(0, int(x0)), min(S, int(x1))):
                if inside is not None and not inside(x + 0.5, y + 0.5):
                    continue
                idx = (y * S + x) * 4
                cov = alpha * (inside.cov(x + 0.5, y + 0.5) if inside is not None and hasattr(inside, "cov") else 1.0)
                if cov <= 0:
                    continue
                c = blend((buf[idx], buf[idx + 1], buf[idx + 2]), color, min(1.0, cov))
                buf[idx], buf[idx + 1], buf[idx + 2] = c
                buf[idx + 3] = 255

    def draw_line(ax, ay, bx, by, width, color, alpha=1.0):
        pad = width + 2
        for y in range(max(0, int(min(ay, by) - pad)), min(S, int(max(ay, by) + pad))):
            for x in range(max(0, int(min(ax, bx) - pad)), min(S, int(max(ax, bx) + pad))):
                d = seg_dist(x + 0.5, y + 0.5, ax, ay, bx, by)
                if d > width / 2:
                    continue
                cov = min(1.0, (width / 2 - d) + 0.6) * alpha
                idx = (y * S + x) * 4
                c = blend((buf[idx], buf[idx + 1], buf[idx + 2]), color, min(1.0, cov))
                buf[idx], buf[idx + 1], buf[idx + 2] = c
                buf[idx + 3] = 255

    def draw_circle(cx, cy, r, color, alpha=1.0):
        pad = r + 2
        for y in range(max(0, int(cy - pad)), min(S, int(cy + pad))):
            for x in range(max(0, int(cx - pad)), min(S, int(cx + pad))):
                d = math.hypot(x + 0.5 - cx, y + 0.5 - cy)
                if d > r:
                    continue
                cov = min(1.0, (r - d) + 0.6) * alpha
                idx = (y * S + x) * 4
                c = blend((buf[idx], buf[idx + 1], buf[idx + 2]), color, min(1.0, cov))
                buf[idx], buf[idx + 1], buf[idx + 2] = c
                buf[idx + 3] = 255

    k = S * 0.029
    cx, cy = S * 0.5, S * 0.5
    lx, ly = cx - 7 * k, cy
    tx, ty = cx + 7 * k, cy - 5.2 * k
    bx, by = cx + 7 * k, cy + 5.2 * k
    line_w = S * 0.032

    draw_line(lx, ly, cx, cy, line_w, white)
    draw_line(cx, cy, tx, ty, line_w, white)
    draw_line(cx, cy, bx, by, line_w, white)

    draw_circle(lx, ly, S * 0.066, white)
    draw_circle(cx, cy, S * 0.062, marker)
    draw_circle(tx, ty, S * 0.066, white)
    draw_circle(bx, by, S * 0.066, white)

    def resize(sw, sh, dw, dh):
        out = bytearray(dw * dh * 4)
        for dy in range(dh):
            y0 = dy * sh // dh
            y1 = max(y0 + 1, (dy + 1) * sh // dh)
            for dx in range(dw):
                x0 = dx * sw // dw
                x1 = max(x0 + 1, (dx + 1) * sw // dw)
                r = g = b = a = 0
                count = 0
                for sy in range(y0, y1):
                    for sx in range(x0, x1):
                        idx = (sy * sw + sx) * 4
                        r += buf[idx]
                        g += buf[idx + 1]
                        b += buf[idx + 2]
                        a += buf[idx + 3]
                        count += 1
                idx = (dy * dw + dx) * 4
                out[idx] = r // count
                out[idx + 1] = g // count
                out[idx + 2] = b // count
                out[idx + 3] = a // count
        return out

    base_img = resize(S, S, OUT_SIZE, OUT_SIZE)

    def png_bytes(width, height, rgba):
        raw = bytearray()
        stride = width * 4
        for y in range(height):
            raw.append(0)
            raw.extend(rgba[y * stride : (y + 1) * stride])

        def chunk(tag, data):
            payload = tag + data
            return struct.pack(">I", len(data)) + payload + struct.pack(">I", zlib.crc32(payload) & 0xFFFFFFFF)

        return (
            b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(bytes(raw), 9))
            + chunk(b"IEND", b"")
        )

    BUILD.mkdir(parents=True, exist_ok=True)
    (BUILD / "icon.png").write_bytes(png_bytes(OUT_SIZE, OUT_SIZE, base_img))

    sizes = [16, 24, 32, 48, 64, 128, 256]
    images = []
    for size in sizes:
        data = base_img if size == OUT_SIZE else resize(OUT_SIZE, OUT_SIZE, size, size)
        images.append((size, png_bytes(size, size, data)))

    header = struct.pack("<HHH", 0, 1, len(images))
    offset = 6 + 16 * len(images)
    entries = bytearray()
    payload = bytearray()
    for size, data in images:
        entries.extend(
            struct.pack(
                "<BBBBHHII",
                0 if size >= 256 else size,
                0 if size >= 256 else size,
                0,
                0,
                1,
                32,
                len(data),
                offset,
            )
        )
        payload.extend(data)
        offset += len(data)

    (BUILD / "icon.ico").write_bytes(header + bytes(entries) + bytes(payload))
    print(f"Wrote {BUILD / 'icon.png'} ({OUT_SIZE}x{OUT_SIZE})")
    print(f"Wrote {BUILD / 'icon.ico'} ({', '.join(str(s) for s, _ in images)})")


if __name__ == "__main__":
    main()
