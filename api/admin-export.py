"""Password-gated export of consented PTCI pilot responses to an Excel workbook."""

from datetime import datetime
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler
from io import BytesIO
import json
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from urllib.parse import quote
from zoneinfo import ZoneInfo

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter


SUPABASE_URL = "https://xjrthnthqbooszgybrfc.supabase.co"
SUPABASE_KEY = "sb_publishable_zar3AeXLghcgLW1MaLRQNg_H4y1pVqS"
PAGE_SIZE = 1000
QUESTIONS = json.loads((Path(__file__).resolve().parent.parent / "ptci-questions.json").read_text(encoding="utf-8"))
def excel_datetime(value):
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).replace(tzinfo=None)
    except (AttributeError, ValueError):
        return value


def fetch_responses(password):
    rows = []
    offset = 0
    while True:
        payload = json.dumps({"p_password": password}).encode("utf-8")
        request = Request(
            f"{SUPABASE_URL}/rest/v1/rpc/ptci_admin_export",
            data=payload,
            method="POST",
            headers={
                "apikey": SUPABASE_KEY,
                "Authorization": f"Bearer {SUPABASE_KEY}",
                "Content-Type": "application/json",
                "Range-Unit": "items",
                "Range": f"{offset}-{offset + PAGE_SIZE - 1}",
                "Cache-Control": "no-store",
            },
        )
        try:
            with urlopen(request, timeout=25) as response:
                page = json.loads(response.read())
        except HTTPError as exc:
            if exc.code in (400, 401, 403) and b"unauthorized" in exc.read().lower():
                raise PermissionError from None
            raise RuntimeError("database") from None
        except (URLError, TimeoutError, json.JSONDecodeError):
            raise RuntimeError("database") from None
        if not isinstance(page, list):
            raise RuntimeError("database")
        rows.extend(page)
        if len(page) < PAGE_SIZE:
            return rows
        offset += PAGE_SIZE
        if offset >= 1_000_000:
            raise RuntimeError("limit")


def safe_excel_text(value):
    if value is None:
        return None
    if isinstance(value, str) and value[:1] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + value
    return value


def make_workbook(rows):
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "응답 데이터"
    headers = ["응답 ID", "응답 제출 시각", "결과 유형", "성별", "나이", "지역"]
    headers += [f"Q{item['id']}" for item in QUESTIONS]
    headers += ["탐험 평균", "조합 평균", "식감 평균", "향 평균", "만족도_유형", "만족도_탐험", "만족도_조합", "만족도_식감", "만족도_향", "만족도 제출 시각"]
    sheet.append(headers)

    for row in rows:
        answers = row.get("answers") or []
        means = row.get("axis_means") or []
        ratings = row.get("fit_ratings") or []
        if len(answers) != 65 or len(means) != 4:
            raise ValueError("invalid response shape")
        sheet.append([
            row.get("response_id"), excel_datetime(row.get("submitted_at")), row.get("result_code"),
            safe_excel_text(row.get("gender")), row.get("age"), safe_excel_text(row.get("region")),
            *answers,
            *means,
            *[(ratings[index] if index < len(ratings) else None) for index in range(5)],
            excel_datetime(row.get("feedback_submitted_at")),
        ])

    questions = workbook.create_sheet("문항 안내")
    questions.append(["문항", "질문 내용", "응답값 안내"])
    for item in QUESTIONS:
        questions.append([item["id"], safe_excel_text(item["text"]), "1 전혀 그렇지 않다 · 2 그렇지 않은 편이다 · 3 보통이다 · 4 그런 편이다 · 5 매우 그렇다"])
    questions.append([])
    questions.append(["응답 ID", "응답 한 건마다 생성되는 고유 ID이며, 0부 기본 정보는 검사 응답에 저장되고, 만족도를 제출하면 같은 ID로 연결됩니다."])

    for tab in (sheet, questions):
        tab.freeze_panes = "G2" if tab is sheet else "A2"
        tab.auto_filter.ref = tab.dimensions
        for cell in tab[1]:
            cell.font = Font(bold=True, color="FFFFFF")
            cell.fill = PatternFill("solid", fgColor="6D3C84")
            cell.alignment = Alignment(vertical="center", wrap_text=True)
        tab.row_dimensions[1].height = 30
        for column in tab.columns:
            letter = get_column_letter(column[0].column)
            if tab is sheet:
                width = min(max(max(len(str(cell.value or "")) for cell in column[:100]) + 2, 12), 28)
            else:
                width = {"A": 10, "B": 82, "C": 78}.get(letter, 20)
            tab.column_dimensions[letter].width = width
        for row in tab.iter_rows(min_row=2):
            for cell in row:
                cell.alignment = Alignment(vertical="top", wrap_text=tab is questions)
    for row in sheet.iter_rows(min_row=2):
        for column in (2, 81):
            row[column - 1].number_format = "yyyy-mm-dd hh:mm:ss"

    output = BytesIO()
    workbook.save(output)
    return output.getvalue()


class handler(BaseHTTPRequestHandler):
    def do_POST(self):
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 4096:
                self.send_json(HTTPStatus.BAD_REQUEST, "요청 형식이 올바르지 않습니다.")
                return
            payload = json.loads(self.rfile.read(size))
            password = payload.get("password") if isinstance(payload, dict) else None
            if not isinstance(password, str) or not 12 <= len(password) <= 256:
                self.send_json(HTTPStatus.UNAUTHORIZED, "관리자 비밀번호가 올바르지 않습니다.")
                return
            rows = fetch_responses(password)
        except PermissionError:
            self.send_json(HTTPStatus.UNAUTHORIZED, "관리자 비밀번호가 올바르지 않습니다.")
            return
        except (ValueError, KeyError, TypeError, json.JSONDecodeError):
            self.send_json(HTTPStatus.BAD_REQUEST, "요청 형식이 올바르지 않습니다.")
            return
        except RuntimeError:
            self.send_json(HTTPStatus.BAD_GATEWAY, "데이터를 가져오지 못했습니다. 잠시 후 다시 시도해 주세요.")
            return

        try:
            content = make_workbook(rows)
        except Exception:
            self.send_json(HTTPStatus.INTERNAL_SERVER_ERROR, "엑셀 파일을 만들지 못했습니다.")
            return
        filename = "PTCI_파일럿_응답데이터_" + datetime.now(ZoneInfo("Asia/Seoul")).strftime("%Y%m%d") + ".xlsx"
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
        self.send_header("Content-Disposition", f"attachment; filename*=UTF-8''{quote(filename, safe='')}")
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "private, no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(content)

    def do_GET(self):
        self.send_json(HTTPStatus.METHOD_NOT_ALLOWED, "POST 요청만 허용됩니다.")

    def send_json(self, status, message):
        body = json.dumps({"error": message}, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)
