import struct

from render_api.photo_geometry import photo_geometry


def test_png_dimensions_and_unavailable_headers(tmp_path):
    path = tmp_path / "image.png"
    path.write_bytes(
        b"\x89PNG\r\n\x1a\n" + struct.pack(">I", 13) + b"IHDR" + struct.pack(">II", 800, 400)
    )
    assert photo_geometry(path) == {
        "width_px": 800,
        "height_px": 400,
        "aspect_ratio": 2,
        "exif_orientation": None,
    }
    path.write_bytes(b"\x89PNG\r\n\x1a\n")
    assert photo_geometry(path) is None
    assert photo_geometry(tmp_path / "missing") is None


def test_jpeg_dimensions_follow_exif_orientation(tmp_path):
    path = tmp_path / "image.jpg"
    # Little-endian TIFF with one orientation tag, followed by a JPEG SOF marker.
    tiff = b"II" + struct.pack("<HIH", 42, 8, 1) + struct.pack("<HHIHH", 0x112, 3, 1, 6, 0)
    exif = b"Exif\x00\x00" + tiff
    sof = b"\x08" + struct.pack(">HH", 400, 800) + b"\x03"
    path.write_bytes(
        b"\xff\xd8\xff\xe1"
        + struct.pack(">H", len(exif) + 2)
        + exif
        + b"\xff\xc0"
        + struct.pack(">H", len(sof) + 2)
        + sof
    )
    assert photo_geometry(path) == {
        "width_px": 400,
        "height_px": 800,
        "aspect_ratio": 0.5,
        "exif_orientation": 6,
    }
    path.write_bytes(b"\xff\xd8\xff\xe1\xff\xff")
    assert photo_geometry(path) is None
