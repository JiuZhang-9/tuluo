"""Generate the TuLuo app icon from scratch (no external image libraries).

Outputs build/icon.png (512x512) and build/icon.ico (16..256).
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
    dx = px - (ax + vx * t)
    dy = py - (ay + vy * t)
    return math.hypot(dx, dy)


def main():
    S = BASE
    buf = bytearray(S * S * 4)

    left, top, right, bottom = 16, 16, S - 16, S - 16
    radius = S * 0.225

    # Background rounded square with a vertical gradient and a soft teal glow.
    for y in range(S):
        t = y / (S - 1)
        top_color = (30, 41, 54)
        bottom_color = (14, 20, 27)
        base = tuple(int(top_color[i] * (1 - t) + bottom_color[i] * t) for i in range(3))
        for x in range(S):
            if not rounded_rect_inside(x, y, left, top, right, bottom, radius):
                continue
            glow = math.exp(-(((x - S * 0.28) ** 2 + (y - S * 0.22) ** 2) / (2 * (S * 0.28) ** 2)))
            glow = min(1.0, glow * 0.55)
            color = blend(base, (61, 220, 151), glow * 0.20)
            edge = min(x - left, y - top, right - x, bottom - y)
            border_alpha = 0.0
            if edge < 4:
                border_alpha = 0.0
            idx = (y * S + x) * 4
            buf[idx] = color[0]
            buf[idx + 1] = color[1]
            buf[idx + 2] = color[2]
            buf[idx + 3] = 255

    # Faint inner border.
    for y in range(S):
        for x in range(S):
            if not rounded_rect_inside(x, y, left, top, right, bottom, radius):
                continue
            inside_inner = rounded_rect_inside(x, y, left + 6, top + 6, right - 6, bottom - 6, radius - 6)
            if inside_inner:
                continue
            idx = (y * S + x) * 4
            color = blend((buf[idx], buf[idx + 1], buf[idx + 2]), (127, 240, 191), 0.22)
            buf[idx], buf[idx + 1], buf[idx + 2] = color

    def draw_line(ax, ay, bx, by, width, color, alpha=1.0):
        pad = width + 2
        x0 = max(0, int(min(ax, bx) - pad))
        x1 = min(S, int(max(ax, bx) + pad))
        y0 = max(0, int(min(ay, by) - pad))
        y1 = min(S, int(max(ay, by) + pad))
        for y in range(y0, y1):
            for x in range(x0, x1):
                d = seg_dist(x + 0.5, y + 0.5, ax, ay, bx, by)
                if d > width / 2:
                    continue
                idx = (y * S + x) * 4
                cov = min(1.0, (width / 2 - d) + 0.6) * alpha
                blended = blend((buf[idx], buf[idx + 1], buf[idx + 2]), color, cov)
                buf[idx], buf[idx + 1], buf[idx + 2] = blended
                if buf[idx + 3] == 0:
                    buf[idx + 3] = 255

    def draw_circle(cx, cy, r, color, alpha=1.0, ring=None, ring_width=0.0):
        pad = r + 3
        x0 = max(0, int(cx - pad))
        x1 = min(S, int(cx + pad))
        y0 = max(0, int(cy - pad))
        y1 = min(S, int(cy + pad))
        for y in range(y0, y1):
            for x in range(x0, x1):
                d = math.hypot(x + 0.5 - cx, y + 0.5 - cy)
                if ring is not None:
                    if abs(d - r) > ring_width / 2:
                        continue
                    fill = ring
                else:
                    if d > r:
                        continue
                    fill = color
                idx = (y * S + x) * 4
                cov = min(1.0, (r - d if ring is None else ring_width / 2 - abs(d - r)) + 0.6)
                cov *= alpha
                blended = blend((buf[idx], buf[idx + 1], buf[idx + 2]), fill, cov)
                buf[idx], buf[idx + 1], buf[idx + 2] = blended
                if buf[idx + 3] == 0:
                    buf[idx + 3] = 255

    teal = (61, 220, 151)
    mint = (127, 240, 191)
    blue = (110, 168, 254)
    violet = (199, 146, 234)
    rose = (255, 123, 138)

    cx, cy = S * 0.335, S * 0.55
    hub_x = S * 0.475
    top_x, top_y = S * 0.715, S * 0.315
    mid_x, mid_y = S * 0.735, S * 0.55
    bot_x, bot_y = S * 0.715, S * 0.785
    up_x, up_y = S * 0.49, S * 0.33
    down_x, down_y = S * 0.49, S * 0.77

    line_w = S * 0.024
    draw_line(cx, cy, hub_x, cy, line_w, mint)
    draw_line(hub_x, cy, top_x, top_y, line_w, teal, 0.95)
    draw_line(hub_x, cy, mid_x, mid_y, line_w, teal, 0.85)
    draw_line(hub_x, cy, bot_x, bot_y, line_w, teal, 0.95)
    draw_line(hub_x, cy, up_x, up_y, line_w, blue, 0.75)
    draw_line(hub_x, cy, down_x, down_y, line_w, rose, 0.65)

    draw_circle(cx, cy, S * 0.082, teal)
    draw_circle(cx, cy, S * 0.082, None, 1.0, ring=mint, ring_width=S * 0.012)
    draw_circle(hub_x, cy, S * 0.043, (14, 26, 22), ring=mint, ring_width=S * 0.011)
    draw_circle(top_x, top_y, S * 0.055, blue)
    draw_circle(mid_x, mid_y, S * 0.055, teal)
    draw_circle(bot_x, bot_y, S * 0.055, violet)
    draw_circle(up_x, up_y, S * 0.038, mint, 0.95)
    draw_circle(down_x, down_y, S * 0.038, rose, 0.9)

    # Downsample 1024 -> 512 with a 2x2 box filter.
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
            raw.extend(rgba[y * stride:(y + 1) * stride])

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
        if size == OUT_SIZE:
            data = base_img
        else:
            data = resize(OUT_SIZE, OUT_SIZE, size, size)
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
