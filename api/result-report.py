"""Create a PDF from the explanation blocks shown on the participant's device."""

import base64
from http import HTTPStatus
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler
from io import BytesIO
import json
from pathlib import Path
import re
from urllib.parse import parse_qs, urlsplit
from xml.sax.saxutils import escape
import zlib
from PIL import Image as PILImage

from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Image as ReportImage, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


ROOT = Path(__file__).resolve().parent.parent
source = (ROOT / "ptci-data.js").read_text(encoding="utf-8")
catalog = json.JSONDecoder().raw_decode(source.split("globalThis.PTCI_DATA=", 1)[1])[0]
TYPES = {item["code"]: item for item in catalog["types"]}
FONT = "PTCI-Korean"
pdfmetrics.registerFont(TTFont(FONT, str(ROOT / "assets/card-font/ptci-ko.ttf")))
MAX_DOCUMENT = 64000
STYLES = {
    key: ParagraphStyle(key, fontName=FONT, fontSize=size, leading=leading,
                        textColor=HexColor(color), spaceBefore=before, spaceAfter=after,
                        wordWrap="CJK", keepWithNext=key in ("h2", "h3", "title"))
    for key, size, leading, color, before, after in (
        ("title", 27, 36, "#35123f", 0, 12),
        ("h2", 17, 24, "#70248f", 14, 6),
        ("h3", 12, 18, "#432b4d", 6, 3),
        ("p", 10.5, 16, "#342c38", 0, 4),
        ("note", 9, 14, "#706375", 0, 5),
    )
}
FOOD_CAPTION = ParagraphStyle("food-caption", parent=STYLES["p"], fontSize=10, leading=14,
                              textColor=HexColor("#35123f"), spaceBefore=4, spaceAfter=1)
FOOD_DESCRIPTION = ParagraphStyle("food-description", parent=STYLES["p"], fontSize=8.5,
                                  leading=12, textColor=HexColor("#706375"), spaceAfter=2)


def food_grid(foods, image_buffers):
    tiles = []
    for food in foods:
        with PILImage.open(ROOT / food["src"]) as original:
            image = original.convert("RGB")
            if food.get("sheet"):
                left, top = food.get("position", "0% 0%").split()
                half_w, half_h = image.width // 2, image.height // 2
                x = half_w if left == "100%" else 0
                y = half_h if top == "100%" else 0
                image = image.crop((x, y, x + half_w, y + half_h))
            buffer = BytesIO()
            image.save(buffer, format="JPEG", quality=90)
        buffer.seek(0)
        image_buffers.append(buffer)
        picture = ReportImage(buffer, width=210, height=210)
        caption = Paragraph(escape(food["name"]), FOOD_CAPTION)
        description = Paragraph(escape(food.get("description", "")), FOOD_DESCRIPTION)
        tile = Table([[picture], [caption], [description]], colWidths=[230])
        tile.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), HexColor("#f8f0fb")),
            ("BOX", (0, 0), (-1, -1), 0.8, HexColor("#e9dcef")),
            ("LEFTPADDING", (0, 0), (-1, -1), 8), ("RIGHTPADDING", (0, 0), (-1, -1), 8),
            ("TOPPADDING", (0, 0), (-1, 0), 8), ("BOTTOMPADDING", (0, 0), (-1, 0), 2),
            ("TOPPADDING", (0, 1), (-1, 1), 3), ("BOTTOMPADDING", (0, 1), (-1, 1), 2),
            ("TOPPADDING", (0, 2), (-1, 2), 2), ("BOTTOMPADDING", (0, 2), (-1, 2), 8),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ]))
        tiles.append(tile)
    rows = []
    for index in range(0, len(tiles), 2):
        pair = tiles[index:index + 2]
        if len(pair) == 1:
            pair.append("")
        row = Table([pair], colWidths=[246, 246], hAlign="LEFT")
        row.setStyle(TableStyle([
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("LEFTPADDING", (0, 0), (-1, -1), 0),
            ("RIGHTPADDING", (0, 0), (-1, -1), 8),
            ("TOPPADDING", (0, 0), (-1, -1), 4),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
        ]))
        rows.append(row)
    return rows


def make_pdf(code, blocks):
    output = BytesIO()
    profile = TYPES[code]
    title = f"{code} · {profile['name']}"
    doc = SimpleDocTemplate(output, pagesize=A4, leftMargin=48, rightMargin=48,
                            topMargin=58, bottomMargin=50, title=title, author="FOODING CLUB")
    story = [Paragraph(title, STYLES["title"])]
    image_buffers = []
    for kind, text in blocks:
        story.append(Paragraph(escape(text), STYLES[kind]))
        if text == "유형별 메뉴 예시입니다. 실제 선호나 섭취 적합성을 보장하지는 않습니다.":
            story.append(Spacer(1, 4))
            story.extend(food_grid(profile["foods"], image_buffers))
            story.append(Spacer(1, 8))

    def decorate(canvas, document):
        canvas.saveState()
        canvas.setFillColor(HexColor("#70248f"))
        canvas.setFont(FONT, 9)
        canvas.drawString(54, A4[1] - 36, "FOODING CLUB  /  PTCI")
        canvas.setStrokeColor(HexColor("#e2d8e7"))
        canvas.line(54, 39, A4[0] - 54, 39)
        canvas.setFillColor(HexColor("#706375"))
        canvas.drawString(54, 24, title)
        canvas.drawRightString(A4[0] - 54, 24, str(document.page))
        canvas.restoreState()

    doc.build(story, onFirstPage=decorate, onLaterPages=decorate)
    return output.getvalue()


def valid_blocks(blocks):
    return isinstance(blocks, list) and 0 < len(blocks) <= 400 and all(
        isinstance(block, list) and len(block) == 2 and isinstance(block[0], str)
        and block[0] in ("h2", "h3", "p", "note") and isinstance(block[1], str)
        and 0 < len(block[1]) <= 3000 for block in blocks
    )


class handler(BaseHTTPRequestHandler):
    def do_POST(self):
        self.serve_pdf()

    def do_GET(self):
        self.serve_pdf()

    def do_HEAD(self):
        self.serve_pdf()

    def serve_pdf(self):
        query = parse_qs(urlsplit(self.path).query)
        code = query.get("code", [""])[0]
        if code not in TYPES:
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        try:
            if self.command == "POST":
                size = int(self.headers.get("Content-Length", 0))
                if not 0 < size <= MAX_DOCUMENT * 3:
                    raise ValueError
                fields = parse_qs(self.rfile.read(size).decode(), max_num_fields=2)
                raw = fields["report"][0]
                if len(raw.encode()) > MAX_DOCUMENT:
                    raise ValueError
            else:
                ticket = query.get("ticket", [""])[0]
                if not re.fullmatch("[0-9a-f]{16}", ticket):
                    raise ValueError
                cookies = SimpleCookie(self.headers.get("Cookie", ""))
                prefix = "ptci_" + ticket + "_"
                encoded = cookies[prefix + "0"].value
                if prefix + "1" in cookies:
                    encoded += cookies[prefix + "1"].value
                compressed = base64.b64decode(encoded, validate=True)
                decoder = zlib.decompressobj(16 + zlib.MAX_WBITS)
                raw = decoder.decompress(compressed, MAX_DOCUMENT + 1)
                if not decoder.eof or len(raw) > MAX_DOCUMENT:
                    raise ValueError
            blocks = json.loads(raw)
            if not valid_blocks(blocks):
                raise ValueError
        except (ValueError, KeyError, zlib.error, RecursionError):
            self.send_error(HTTPStatus.BAD_REQUEST, "Return to your result and download the PDF again.")
            return
        pdf = make_pdf(code, blocks)
        self.send_response(200)
        self.send_header("Content-Type", "application/pdf")
        self.send_header("Content-Disposition", f'attachment; filename="PTCI_{code}_report.pdf"')
        self.send_header("Content-Length", str(len(pdf)))
        self.send_header("Cache-Control", "private, no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(pdf)
