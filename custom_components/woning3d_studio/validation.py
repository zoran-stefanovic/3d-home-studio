"""Validate the persisted schema and self-contained GLB files."""

import json
import re
import struct

MAX_MODEL = 64 * 1024 * 1024
MAX_LAYOUT = 2 * 1024 * 1024


def require(test):
    if not test:
        raise ValueError("Invalid layout or model")


def number(v):
    require(type(v) in (float, int) and -1e6 <= v <= 1e6)
    return v


def name(v, size=100):
    require(isinstance(v, str) and 0 < len(v.strip()) <= size)


def point(v):
    require(isinstance(v, list) and len(v) == 2)
    return tuple(number(c) for c in v)


def inside(p, polygon):
    x, z = p
    hit = False
    for (a, b), (c, d) in zip(polygon, polygon[1:] + polygon[:1]):
        if (
            abs((x - a) * (d - b) - (z - b) * (c - a)) < 1e-8
            and min(a, c) <= x <= max(a, c)
            and min(b, d) <= z <= max(b, d)
        ):
            return True
        if (b > z) != (d > z) and x < a + (z - b) * (c - a) / (d - b):
            hit = not hit
    return hit


def validate_style(style):
    require(isinstance(style, dict))
    for key, value in style.items():
        if key == "icon":
            require(
                isinstance(value, str)
                and re.fullmatch(r"(?:mdi:)?[a-z0-9-]{1,80}", value)
            )
        elif key == "when":
            require(isinstance(value, str) and len(value) <= 64)
        elif key in ("active", "inactive", "unavailable", "highlight"):
            require(isinstance(value, str) and re.fullmatch(r"#[a-fA-F0-9]{6}", value))
        elif key == "size":
            require(type(value) is int and 20 <= value <= 96)
        elif key in ("tap", "double", "hold"):
            require(
                value
                in (
                    "none",
                    "info",
                    "focus",
                    "toggle",
                    "turn_on",
                    "turn_off",
                    "open_cover",
                    "close_cover",
                    "stop_cover",
                    "press",
                )
            )
        elif key == "visible":
            require(type(value) is bool)
        elif key == "value":
            require(value in ("always", "auto", "never"))
        else:
            raise ValueError("Unknown marker setting")


def validate_card(card):
    require(isinstance(card, dict))
    for key, value in card.items():
        if key == "floor":
            require(isinstance(value, str) and re.fullmatch(r"[a-z0-9_-]{1,60}", value))
        elif key == "view":
            require(value in ("3d", "plan"))
        elif key == "height":
            require(type(value) is int and 200 <= value <= 1400)
        else:
            require(
                key in ("controls", "rotation", "lights", "temperatures", "cameras")
                and type(value) is bool
            )


def validate(data):
    require(
        isinstance(data, dict)
        and set(data) - {"card"} == {"revision", "filename", "levels", "rooms", "pins"}
    )
    validate_card(data.get("card", {}))
    require(type(data["revision"]) is int and data["revision"] >= 0)
    name(data["filename"], 250)
    levels, rooms, pins = data["levels"], data["rooms"], data["pins"]
    for rows, limit in [(levels, 32), (rooms, 300), (pins, 2000)]:
        require(
            isinstance(rows, list)
            and len(rows) <= limit
            and all(isinstance(v, dict) for v in rows)
        )
    require(levels)
    ids = set()
    for item in levels + rooms:
        key = item["id"]
        require(
            isinstance(key, str)
            and re.fullmatch("[a-z0-9_-]{1,60}", key)
            and key not in ids
        )
        ids.add(key)
        name(item["name"])
    for item in levels:
        require(set(item) == {"id", "name", "y", "cut"})
        number(item["y"])
        require(0.1 <= number(item["cut"]) <= 10000)
    polygons = {}
    for room in rooms:
        require(set(room) == {"id", "name", "area", "level", "poly"})
        require(room["level"] in {v["id"] for v in levels})
        require(isinstance(room["area"], str) and len(room["area"]) <= 128)
        poly = room["poly"]
        require(isinstance(poly, list) and 3 <= len(poly) <= 100)
        pts = [point(v) for v in poly]
        require(
            abs(sum(a * d - b * c for (a, b), (c, d) in zip(pts, pts[1:] + pts[:1])))
            > 1e-6
        )
        polygons[room["id"]] = pts
    seen = set()
    for pin in pins:
        require(set(pin) - {"style"} == {"entity", "room", "pos", "height"})
        validate_style(pin.get("style", {}))
        entity = pin["entity"]
        name(entity, 256)
        require(re.fullmatch(r"[a-z0-9_]+\.[a-z0-9_]+", entity) and entity not in seen)
        seen.add(entity)
        require(inside(point(pin["pos"]), polygons[pin["room"]]))
        require(0 <= number(pin["height"]) <= 10000)
    return data


def validate_model(buf):
    require(28 <= len(buf) <= MAX_MODEL)
    magic, version, size, n, chunk = struct.unpack_from("<4sIIII", buf)
    require(
        magic == b"glTF"
        and version == 2
        and size == len(buf)
        and chunk == 0x4E4F534A
        and 0 < n <= size - 28
    )
    doc = json.loads(buf[20 : 20 + n])
    require(doc["asset"]["version"] == "2.0" and doc["meshes"])
    require(len(doc["buffers"]) == 1 and "uri" not in doc["buffers"][0])
    require(
        all("uri" not in img and "bufferView" in img for img in doc.get("images", []))
    )
    length, kind = struct.unpack_from("<II", buf, 20 + n)
    require(kind == 0x004E4942 and length + n + 28 == size)
