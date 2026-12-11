"""Serve result cards as ordinary PNG files for mobile download managers."""

from functools import lru_cache
from http.server import BaseHTTPRequestHandler
from io import BytesIO
import json
from pathlib import Path
import re
from urllib.parse import parse_qs, urlsplit

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parent.parent
# Use the catalog that the survey uses for its labels and character artwork.
catalog_source = (ROOT / "ptci-data.js").read_text(encoding="utf-8")
catalog = json.JSONDecoder().raw_decode(catalog_source.split("globalThis.PTCI_DATA=", 1)[1])[0]
TYPES = {profile["code"]: profile for profile in catalog["types"]}
AXES = catalog["axes"]
PALETTES = {
    "CL": ("#7b3fb0", "#f3e7fb"),
    "CM": ("#31845d", "#e7f5ec"),
    "FL": ("#3474c5", "#e8f0fc"),
    "FM": ("#c58a16", "#fbf3dd"),
}


@lru_cache(maxsize=8)
def font(size):
    return ImageFont.truetype(str(ROOT / "assets/card-font/ptci-ko.ttf"), size)


def render_card(code, scores, means=None):
    profile = TYPES[code]
    card = Image.new("RGB", (900, 1360))
    draw = ImageDraw.Draw(card)
    for y in range(card.height):
        accent, wash = PALETTES[code[:2]]
        end = tuple(int(wash[i:i + 2], 16) for i in (1, 3, 5))
        color = tuple(255 - round((255 - channel) * y / (card.height - 1)) for channel in end)
        draw.line((0, y, card.width, y), fill=color)

    ink = "#35123f"
    accent, wash = PALETTES[code[:2]]

    def center(y, text, size, color=ink, bold=False):
        draw.text((450, y), text, font=font(size), fill=color, anchor="ms", stroke_width=int(bold))

    center(62, "FOODING CLUB", 42, bold=True)
    with Image.open(ROOT / profile["characterSrc"]) as source:
        art = source.convert("RGBA")
    art.thumbnail((280, 280), Image.Resampling.LANCZOS)
    card.paste(art, ((900 - art.width) // 2, 90 + (280 - art.height) // 2), art)
    center(414, code, 48, accent, bold=True)
    center(466, profile["name"], 38, bold=True)

    lines = [""]
    for word in profile["summary"].split():
        candidate = (lines[-1] + " " + word).strip()
        if lines[-1] and draw.textlength(candidate, font=font(21)) > 750:
            lines.append(word)
        else:
            lines[-1] = candidate
    for index, line in enumerate(lines):
        center(510 + index * 28, line, 21)

    if scores is None:
        center(620, "유형 안내 예시 · 실제 점수는 검사 후 표시", 20)
    else:
        for index, (axis, letter, value) in enumerate(zip(AXES, code, scores)):
            y = 635 + index * 150
            high = letter == axis["high"]
            chosen = axis["highName"] if high else axis["lowName"]
            mean = means[index] if means else 3 + (value / 100 * 2 if high else -value / 100 * 2)
            draw.text((78, y + 22), f"{axis['name']} {letter}", font=font(25), fill=ink, anchor="ls", stroke_width=1)
            draw.text((78, y + 51), f"{chosen} · 평균 {mean:.2f}/5", font=font(19), fill="#806d86", anchor="ls")

            left, right, track_y = 285, 645, y + 43
            draw.rounded_rectangle((left, track_y - 9, right, track_y + 9), radius=9, fill="#eadcf0")
            middle = (left + right) // 2
            draw.line((middle, track_y - 20, middle, track_y + 20), fill="#c7afd4", width=4)
            marker_x = round(left + (mean - 1) / 4 * (right - left))
            draw.ellipse((marker_x - 14, track_y - 14, marker_x + 14, track_y + 14), fill=accent, outline="#ffffff", width=5)
            draw.rounded_rectangle((690, y + 10, 828, y + 76), radius=22, fill=wash)
            draw.text((759, y + 43), f"{value}%", font=font(29), fill=accent, anchor="mm", stroke_width=1)
            if index < 3:
                draw.line((75, y + 112, 830, y + 112), fill="#e6d9ec", width=2)
    center(1325, "PTCI · 음식 취향 결과", 17, "#806d86")
    output = BytesIO()
    card.save(output, format="PNG")
    return output.getvalue()


class handler(BaseHTTPRequestHandler):
    def do_HEAD(self):
        self.serve_card()

    def do_GET(self):
        self.serve_card()

    def serve_card(self):
        query = parse_qs(urlsplit(self.path).query)
        card_id = query.get("card", [""])[0]
        code, *parts = card_id.split("-")
        scores = None
        means = None
        if parts:
            if len(parts) not in (4, 8) or not all(re.fullmatch(r"(?:0|[1-9][0-9]?|100)", value) for value in parts[:4]):
                self.send_error(404)
                return
            scores = [int(value) for value in parts[:4]]
            if len(parts) == 8:
                if not all(re.fullmatch(r"[1-5](?:\.\d{1,2})?", value) for value in parts[4:]):
                    self.send_error(404)
                    return
                means = [float(value) for value in parts[4:]]
                if not all(1 <= value <= 5 for value in means):
                    self.send_error(404)
                    return
        if code not in TYPES:
            self.send_error(404)
            return
        image = render_card(code, scores, means)
        disposition = "inline" if query.get("view") == ["1"] else "attachment"
        self.send_response(200)
        self.send_header("Content-Type", "image/png")
        self.send_header("Content-Disposition", f'{disposition}; filename="PTCI_{code}.png"')
        self.send_header("Content-Length", str(len(image)))
        self.send_header("Cache-Control", "private, no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(image)
