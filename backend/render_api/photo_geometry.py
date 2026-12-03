"""Read bounded PNG/JPEG dimensions without decoding untrusted image data."""

import struct

MAX_HEADER_BYTES = 1024 * 1024
MAX_SEGMENTS = 4096
SOF = {0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF}


def _orientation(payload):
    if not payload.startswith(b"Exif\x00\x00"):
        return None
    tiff = payload[6:]
    if len(tiff) < 8 or tiff[:2] not in (b"II", b"MM"):
        return None
    endian = "<" if tiff[:2] == b"II" else ">"
    magic, offset = struct.unpack_from(endian + "HI", tiff, 2)
    if magic != 42 or offset > len(tiff) - 2:
        return None
    count = min(struct.unpack_from(endian + "H", tiff, offset)[0], 256)
    for index in range(count):
        position = offset + 2 + index * 12
        if position > len(tiff) - 12:
            return None
        tag, kind, length = struct.unpack_from(endian + "HHI", tiff, position)
        if tag == 0x0112 and kind == 3 and length == 1:
            value = struct.unpack_from(endian + "H", tiff, position + 8)[0]
            return value if 1 <= value <= 8 else None
    return None


def photo_geometry(path):
    """Return oriented dimensions when available; None means metadata was not measured."""
    try:
        with path.open("rb") as stream:
            data = stream.read(MAX_HEADER_BYTES)
    except OSError:
        return None
    width = height = None
    orientation = None
    if len(data) >= 24 and data[:8] == b"\x89PNG\r\n\x1a\n" and data[12:16] == b"IHDR":
        width, height = struct.unpack_from(">II", data, 16)
    elif data[:2] == b"\xff\xd8":
        pos = 2
        for _ in range(MAX_SEGMENTS):
            if pos >= len(data) or data[pos] != 0xFF:
                break
            while pos < len(data) and data[pos] == 0xFF:
                pos += 1
            if pos >= len(data):
                break
            marker = data[pos]
            pos += 1
            if marker in (0xD9, 0xDA):
                break
            if marker in (0x01, 0xD8) or 0xD0 <= marker <= 0xD7:
                continue
            if pos + 2 > len(data):
                break
            size = struct.unpack_from(">H", data, pos)[0]
            if size < 2 or pos + size > len(data):
                break
            payload = data[pos + 2 : pos + size]
            if marker == 0xE1 and orientation is None:
                orientation = _orientation(payload)
            if marker in SOF and len(payload) >= 5:
                height, width = struct.unpack_from(">HH", payload, 1)
                break
            pos += size
    if not width or not height or width > 1_000_000 or height > 1_000_000:
        return None
    if orientation in (5, 6, 7, 8):
        width, height = height, width
    return {
        "width_px": width,
        "height_px": height,
        "aspect_ratio": round(width / height, 5),
        "exif_orientation": orientation,
    }
