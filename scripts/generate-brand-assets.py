#!/usr/bin/env python3
"""Regenerate Moleboard brand assets from the committed sources.

Run from the repository root:

    python3 scripts/generate-brand-assets.py

What it produces (and why):

- ``src-tauri/icons/icon-macos-rounded-1024.png``
    macOS app icons are displayed with a rounded-rectangle mask by the system
    starting with Big Sur, but the project still supports macOS 10.13-10.15
    where no automatic mask exists.  Baking the rounded corners (Apple HIG
    template radius: 185px on 1024px) into the icon keeps the Dock/Finder
    icon rounded on every supported macOS.  Windows/Linux icons keep the
    full-bleed square design on purpose: Windows does not mask tray/taskbar
    icons, so rounding there would look wrong.

- ``src-tauri/icons/icon.icns``
    Rebuilt from the rounded 1024px source, with PNG chunks for 16, 32, 64,
    128, 256, 512, 1024 and the @2x retina variants (PNG-based icns is
    supported since macOS 10.7, below the 10.13 minimum).

- ``src-tauri/icons/tray-idle-white.rgba`` and ``tray-hit-white.rgba``
    Windows does not adapt tray icons to the dark taskbar, so the app swaps
    to a white silhouette at runtime when the Windows theme is dark.  These
    files are the same 32x32 shapes as the existing gray RGBA frames, with
    white pixels instead (alpha channel preserved).  macOS keeps the gray
    frames and lets its template-image rendering invert them.

Only committed files are read or written; the ``my_design/`` sources are
never modified.
"""

import struct
import subprocess
import sys
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ICONS = ROOT / "src-tauri" / "icons"

SOURCE_ICON = ICONS / "icon.png"  # current full-bleed 512x512 app icon
ROUNDED_OUT = ICONS / "icon-macos-rounded-1024.png"
ICNS_OUT = ICONS / "icon.icns"
TRAY_FRAMES = {
    "tray-idle.png": "tray-idle-white.rgba",
    "tray-hit.png": "tray-hit-white.rgba",
}

# macOS icon grid corner radius (Apple HIG template), 185px per 1024px.
MACOS_CORNER_RADIUS = 185
MACOS_ICON_SIZE = 1024

# The mole/keyboard artwork fills about 82% of the source canvas, which reads
# as much larger than system icons (Finder, Safari) whose glyphs stay inside
# Apple's ~66% safe zone.  Scale the artwork down and re-center it while the
# white card stays full-bleed, so the Dock/Finder icon matches system weight.
DESIGN_SAFE_ZONE_SCALE = 0.83

# icns chunk type -> pixel size (PNG-based chunks, supported since 10.7).
ICNS_CHUNKS = [
    ("icp4", 16),
    ("icp5", 32),
    ("icp6", 64),
    ("ic07", 128),
    ("ic08", 256),
    ("ic09", 512),
    ("ic10", 1024),
    ("ic11", 64),   # 32x32 @2x
    ("ic12", 128),  # 64x64 @2x
    ("ic13", 512),  # 256x256 @2x
    ("ic14", 1024), # 512x512 @2x
]

PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


def decode_png(path: Path) -> tuple[int, int, bytes]:
    """Return (width, height, raw RGBA bytes) for an 8-bit RGBA PNG."""
    data = path.read_bytes()
    assert data.startswith(PNG_SIGNATURE), f"{path} is not a PNG"
    pos = 8
    width = height = None
    bit_depth = color_type = None
    idat = bytearray()
    while pos < len(data):
        length = struct.unpack(">I", data[pos : pos + 4])[0]
        ctype = data[pos + 4 : pos + 8].decode("ascii")
        if ctype == "IHDR":
            width, height, bit_depth, color_type = struct.unpack(
                ">IIBB", data[pos + 8 : pos + 18]
            )
        elif ctype == "IDAT":
            idat += data[pos + 8 : pos + 8 + length]
        pos += 12 + length
    assert width is not None and height is not None, f"{path} has no IHDR"
    assert bit_depth == 8 and color_type == 6, f"{path} must be 8-bit RGBA"
    raw = zlib.decompress(bytes(idat))
    stride = width * 4 + 1
    assert len(raw) == stride * height, f"{path} has a corrupt pixel stream"
    out = bytearray(width * height * 4)
    prev = bytearray(width * 4)
    for y in range(height):
        row = raw[y * stride : (y + 1) * stride]
        filter_type = row[0]
        line = bytearray(row[1:])
        if filter_type == 1:  # Sub
            for i in range(4, width * 4):
                line[i] = (line[i] + line[i - 4]) & 0xFF
        elif filter_type == 2:  # Up
            for i in range(width * 4):
                line[i] = (line[i] + prev[i]) & 0xFF
        elif filter_type == 3:  # Average
            for i in range(width * 4):
                left = line[i - 4] if i >= 4 else 0
                line[i] = (line[i] + ((left + prev[i]) >> 1)) & 0xFF
        elif filter_type == 4:  # Paeth
            for i in range(width * 4):
                left = line[i - 4] if i >= 4 else 0
                up = prev[i]
                up_left = prev[i - 4] if i >= 4 else 0
                p = left + up - up_left
                pa, pb, pc = abs(p - left), abs(p - up), abs(p - up_left)
                predictor = left if pa <= pb and pa <= pc else (up if pb <= pc else up_left)
                line[i] = (line[i] + predictor) & 0xFF
        out[y * width * 4 : (y + 1) * width * 4] = line
        prev = line
    return width, height, bytes(out)


def encode_png(width: int, height: int, rgba: bytes) -> bytes:
    """Encode 8-bit RGBA pixels as a PNG (zlib + filtered scanlines)."""
    def chunk(ctype: bytes, payload: bytes) -> bytes:
        return (
            struct.pack(">I", len(payload))
            + ctype
            + payload
            + struct.pack(">I", zlib.crc32(ctype + payload) & 0xFFFFFFFF)
        )

    stride = width * 4 + 1
    raw = bytearray(stride * height)
    for y in range(height):
        row = rgba[y * width * 4 : (y + 1) * width * 4]
        raw[y * stride] = 0  # filter: None
        raw[y * stride + 1 : (y + 1) * stride] = row
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    return (
        PNG_SIGNATURE
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(bytes(raw), 9))
        + chunk(b"IEND", b"")
    )


def resize_rgba(src: bytes, src_size: int, dst_size: int) -> bytes:
    """Bilinear resample used when ImageMagick is unavailable."""
    if src_size == dst_size:
        return src
    scale = src_size / dst_size
    out = bytearray(dst_size * dst_size * 4)
    for y in range(dst_size):
        src_y = min(src_size - 1, int(y * scale))
        for x in range(dst_size):
            src_x = min(src_size - 1, int(x * scale))
            s = (src_y * src_size + src_x) * 4
            d = (y * dst_size + x) * 4
            out[d : d + 4] = src[s : s + 4]
    return bytes(out)


def round_rgba(rgba: bytes, size: int, radius: int) -> bytes:
    """Apply a rounded-rectangle alpha mask with anti-aliased edges."""
    out = bytearray(rgba)
    # Sample a 4x4 supersampled coverage mask to keep the edge smooth.
    for y in range(size):
        for x in range(size):
            coverage = 0
            for sy in range(4):
                fy = y + (sy + 0.5) / 4.0
                for sx in range(4):
                    fx = x + (sx + 0.5) / 4.0
                    # Distance from the nearest rounded corner center.
                    cx = min(max(fx, radius), size - 1 - radius)
                    cy = min(max(fy, radius), size - 1 - radius)
                    if (fx - cx) ** 2 + (fy - cy) ** 2 <= radius**2:
                        coverage += 1
            if coverage < 16:
                i = (y * size + x) * 4
                out[i + 3] = out[i + 3] * coverage // 16
    return bytes(out)


def scale_and_center_design(rgba: bytes, size: int, scale: float) -> bytes:
    """Shrink the artwork into the macOS icon safe zone and center it.

    Keeps the white card full-bleed; only the non-white artwork (the mole and
    the keyboard) is scaled down with alpha-aware bilinear sampling, then
    composited back onto the card.  This matches the visual weight of system
    icons whose glyphs stay inside Apple's ~66% safe zone.
    """
    def is_whiteish(r: int, g: int, b: int) -> bool:
        return r > 240 and g > 240 and b > 240

    xs: list[int] = []
    ys: list[int] = []
    for y in range(size):
        row = y * size * 4
        for x in range(size):
            i = row + x * 4
            if rgba[i + 3] > 0 and not is_whiteish(rgba[i], rgba[i + 1], rgba[i + 2]):
                xs.append(x)
                ys.append(y)
    if not xs:
        return rgba
    x0, x1 = min(xs), max(xs)
    y0, y1 = min(ys), max(ys)
    dw, dh = x1 - x0 + 1, y1 - y0 + 1

    # Extract the artwork, clearing card-colored pixels to transparent so the
    # scaled result only contains the mole/keyboard, not the white card.
    crop = bytearray(dw * dh * 4)
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            i = (y * size + x) * 4
            j = ((y - y0) * dw + (x - x0)) * 4
            r, g, b, a = rgba[i : i + 4]
            crop[j : j + 4] = (r, g, b, 0 if is_whiteish(r, g, b) else a)

    dw2, dh2 = max(1, round(dw * scale)), max(1, round(dh * scale))
    ox, oy = (size - dw2) // 2, (size - dh2) // 2
    # Start from the white card and remove the original artwork, then draw
    # the scaled copy below; otherwise the old full-size design stays behind.
    out = bytearray(rgba)
    for y in range(size):
        row = y * size * 4
        for x in range(size):
            i = row + x * 4
            if out[i + 3] > 0 and not is_whiteish(out[i], out[i + 1], out[i + 2]):
                out[i] = 255
                out[i + 1] = 255
                out[i + 2] = 255
    for y in range(dh2):
        sy = (y + 0.5) / scale - 0.5
        sy0 = max(0, min(dh - 1, int(sy)))
        sy1 = min(dh - 1, sy0 + 1)
        fy = sy - int(sy)
        for x in range(dw2):
            sx = (x + 0.5) / scale - 0.5
            sx0 = max(0, min(dw - 1, int(sx)))
            sx1 = min(dw - 1, sx0 + 1)
            fx = sx - int(sx)
            j00 = (sy0 * dw + sx0) * 4
            j01 = (sy0 * dw + sx1) * 4
            j10 = (sy1 * dw + sx0) * 4
            j11 = (sy1 * dw + sx1) * 4
            w00 = (1.0 - fx) * (1.0 - fy)
            w01 = fx * (1.0 - fy)
            w10 = (1.0 - fx) * fy
            w11 = fx * fy
            # Alpha-weighted RGB average; transparent (card) samples read as
            # white, so edges blend naturally into the card.
            wa = (
                w00 * crop[j00 + 3]
                + w01 * crop[j01 + 3]
                + w10 * crop[j10 + 3]
                + w11 * crop[j11 + 3]
            )
            if wa <= 0.5:
                continue
            r = (
                w00 * crop[j00] * crop[j00 + 3]
                + w01 * crop[j01] * crop[j01 + 3]
                + w10 * crop[j10] * crop[j10 + 3]
                + w11 * crop[j11] * crop[j11 + 3]
            ) / wa
            g = (
                w00 * crop[j00 + 1] * crop[j00 + 3]
                + w01 * crop[j01 + 1] * crop[j01 + 3]
                + w10 * crop[j10 + 1] * crop[j10 + 3]
                + w11 * crop[j11 + 1] * crop[j11 + 3]
            ) / wa
            b = (
                w00 * crop[j00 + 2] * crop[j00 + 3]
                + w01 * crop[j01 + 2] * crop[j01 + 3]
                + w10 * crop[j10 + 2] * crop[j10 + 3]
                + w11 * crop[j11 + 2] * crop[j11 + 3]
            ) / wa
            i = ((oy + y) * size + (ox + x)) * 4
            out[i] = round(r)
            out[i + 1] = round(g)
            out[i + 2] = round(b)
            out[i + 3] = 255
    return bytes(out)


def build_icns(png_by_size: dict[int, bytes]) -> bytes:
    chunks = b""
    for ctype, size in ICNS_CHUNKS:
        payload = png_by_size[size]
        chunks += struct.pack(">4sI", ctype.encode("ascii"), 8 + len(payload)) + payload
    return b"icns" + struct.pack(">I", 8 + len(chunks)) + chunks


def make_rounded_macos_icon() -> None:
    source = SOURCE_ICON
    assert source.exists(), f"missing source {source}"
    print(f"[1/3] rounding macOS icon from {source.name} ...")

    rgba_1024 = None
    try:
        # ImageMagick gives a much better 512 -> 1024 upscale than the fallback.
        raw = subprocess.run(
            [
                "magick",
                str(source),
                "-resize",
                f"{MACOS_ICON_SIZE}x{MACOS_ICON_SIZE}",
                "-depth",
                "8",
                "rgba:-",
            ],
            check=True,
            capture_output=True,
        ).stdout
        if len(raw) == MACOS_ICON_SIZE * MACOS_ICON_SIZE * 4:
            rgba_1024 = raw
    except (subprocess.CalledProcessError, FileNotFoundError):
        pass

    if rgba_1024 is None:
        w, h, rgba_512 = decode_png(source)
        assert (w, h) == (512, 512), "python fallback requires a 512x512 source icon"
        rgba_1024 = resize_rgba(rgba_512, 512, MACOS_ICON_SIZE)

    rounded = round_rgba(rgba_1024, MACOS_ICON_SIZE, MACOS_CORNER_RADIUS)
    rounded = scale_and_center_design(rounded, MACOS_ICON_SIZE, DESIGN_SAFE_ZONE_SCALE)
    ROUNDED_OUT.write_bytes(encode_png(MACOS_ICON_SIZE, MACOS_ICON_SIZE, rounded))
    print(f"    wrote {ROUNDED_OUT.relative_to(ROOT)}")


def resize_with_magick(source: Path, size: int) -> bytes | None:
    """Resize to `size` via ImageMagick, returning raw RGBA or None."""
    try:
        raw = subprocess.run(
            ["magick", str(source), "-resize", f"{size}x{size}", "-depth", "8", "rgba:-"],
            check=True,
            capture_output=True,
        ).stdout
    except (subprocess.CalledProcessError, FileNotFoundError):
        return None
    return raw if len(raw) == size * size * 4 else None


def rebuild_icns() -> None:
    w, h, rgba = decode_png(ROUNDED_OUT)
    assert (w, h) == (MACOS_ICON_SIZE, MACOS_ICON_SIZE), "unexpected rounded source size"
    png_by_size = {MACOS_ICON_SIZE: ROUNDED_OUT.read_bytes()}
    for _, size in ICNS_CHUNKS:
        if size in png_by_size:
            continue
        raw = resize_with_magick(ROUNDED_OUT, size)
        if raw is None:
            raw = resize_rgba(rgba, MACOS_ICON_SIZE, size)
        png_by_size[size] = encode_png(size, size, raw)
    icns = build_icns(png_by_size)
    ICNS_OUT.write_bytes(icns)
    print(f"[2/3] wrote {ICNS_OUT.relative_to(ROOT)} ({len(icns)} bytes, {len(ICNS_CHUNKS)} chunks)")


def derive_white_tray_frames() -> None:
    print("[3/3] deriving white tray silhouettes ...")
    for source_name, out_name in TRAY_FRAMES.items():
        source = ICONS / source_name
        w, h, rgba = decode_png(source)
        assert (w, h) == (32, 32), f"{source_name} must be 32x32"
        white = bytearray(len(rgba))
        for i in range(0, len(rgba), 4):
            white[i] = 255
            white[i + 1] = 255
            white[i + 2] = 255
            white[i + 3] = rgba[i + 3]
        target = ICONS / out_name
        target.write_bytes(bytes(white))
        assert target.stat().st_size == 32 * 32 * 4
        print(f"    wrote {target.relative_to(ROOT)} ({target.stat().st_size} bytes)")


def main() -> None:
    make_rounded_macos_icon()
    rebuild_icns()
    derive_white_tray_frames()
    print("done.")


if __name__ == "__main__":
    sys.exit(main())
