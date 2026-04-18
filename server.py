from __future__ import annotations

import json
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse


ROOT = Path(__file__).resolve().parent
FEEDBACK_FILE = ROOT / "feedback_store.json"
UPDATED_AT = "2026-04-18 16:30"
WEEKS = [
    {"week": "2026-W11", "week_label": "2026年第11周"},
    {"week": "2026-W12", "week_label": "2026年第12周"},
    {"week": "2026-W13", "week_label": "2026年第13周"},
    {"week": "2026-W14", "week_label": "2026年第14周"},
    {"week": "2026-W15", "week_label": "2026年第15周"},
]

REGION_NAMES = {
    460100: "海口市",
    460200: "三亚市",
    460300: "三沙市",
    460400: "儋州市",
    469001: "五指山市",
    469002: "琼海市",
    469005: "文昌市",
    469006: "万宁市",
    469007: "东方市",
    469021: "定安县",
    469022: "屯昌县",
    469023: "澄迈县",
    469024: "临高县",
    469025: "白沙黎族自治县",
    469026: "昌江黎族自治县",
    469027: "乐东黎族自治县",
    469028: "陵水黎族自治县",
    469029: "保亭黎族苗族自治县",
    469030: "琼中黎族苗族自治县",
}

RISK_SEED = {
    460100: {"trend": [0.42, 0.48, 0.58, 0.66, 0.79], "A": 0.84, "E": 0.76, "C": 0.68, "G": 0.82, "focus": True, "rank": 1, "status": "新进入", "feedback": "待进一步核查"},
    460200: {"trend": [0.51, 0.63, 0.72, 0.78, 0.81], "A": 0.82, "E": 0.88, "C": 0.69, "G": 0.76, "focus": True, "rank": 2, "status": "持续关注", "feedback": "已验证属实"},
    460300: {"trend": [0.30, 0.32, 0.34, 0.36, 0.38], "A": 0.31, "E": 0.44, "C": 0.36, "G": 0.33, "focus": False, "rank": 99, "status": "风险回落", "feedback": "待进一步核查"},
    460400: {"trend": [0.56, 0.61, 0.74, 0.77, 0.83], "A": 0.78, "E": 0.69, "C": 0.84, "G": 0.86, "focus": True, "rank": 3, "status": "持续关注", "feedback": "已验证属实"},
    469007: {"trend": [0.48, 0.55, 0.59, 0.66, 0.72], "A": 0.68, "E": 0.58, "C": 0.73, "G": 0.72, "focus": True, "rank": 4, "status": "新进入", "feedback": "待进一步核查"},
    469023: {"trend": [0.44, 0.52, 0.57, 0.61, 0.64], "A": 0.56, "E": 0.67, "C": 0.63, "G": 0.59, "focus": True, "rank": 5, "status": "持续关注", "feedback": "部分属实"},
    469028: {"trend": [0.39, 0.44, 0.54, 0.62, 0.67], "A": 0.62, "E": 0.72, "C": 0.61, "G": 0.68, "focus": True, "rank": 6, "status": "新进入", "feedback": "待进一步核查"},
    469002: {"trend": [0.46, 0.53, 0.58, 0.60, 0.62], "A": 0.57, "E": 0.68, "C": 0.60, "G": 0.61, "focus": False, "rank": 99, "status": "风险回落", "feedback": "误报/低关联"},
    469005: {"trend": [0.35, 0.41, 0.46, 0.56, 0.59], "A": 0.49, "E": 0.64, "C": 0.57, "G": 0.66, "focus": False, "rank": 99, "status": "风险回落", "feedback": "待进一步核查"},
    469006: {"trend": [0.33, 0.35, 0.39, 0.41, 0.44], "A": 0.35, "E": 0.43, "C": 0.47, "G": 0.40, "focus": False, "rank": 99, "status": "风险回落", "feedback": "误报/低关联"},
    469022: {"trend": [0.38, 0.43, 0.51, 0.55, 0.57], "A": 0.51, "E": 0.52, "C": 0.64, "G": 0.56, "focus": False, "rank": 99, "status": "风险回落", "feedback": "待进一步核查"},
}


def default_seed(adcode: int) -> dict:
    offset = (int(str(adcode)[-2:]) % 7) * 0.025
    trend = [min(value + offset, 0.61) for value in [0.31, 0.35, 0.39, 0.43, 0.47]]
    return {"trend": trend, "A": min(0.38 + offset, 0.58), "E": min(0.42 + offset, 0.62), "C": min(0.45 + offset, 0.64), "G": min(0.37 + offset, 0.58), "focus": False, "rank": 99, "status": "风险回落", "feedback": "待进一步核查"}


def week_index(week: str | None) -> int:
    for index, item in enumerate(WEEKS):
        if week in (item["week"], item["week_label"]):
            return index
    return len(WEEKS) - 1


def feedback_store() -> dict:
    if not FEEDBACK_FILE.exists():
        return {}
    try:
        return json.loads(FEEDBACK_FILE.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return {}


def save_feedback_store(data: dict) -> None:
    FEEDBACK_FILE.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def main_drivers(record: dict) -> list[str]:
    drivers = [("A", record["A"]), ("E", record["E"]), ("C", record["C"]), ("G", record["G"])]
    return [item[0] for item in sorted(drivers, key=lambda item: item[1], reverse=True)[:2]]


def risk_level(score: float) -> str:
    if score >= 0.7:
        return "高"
    if score >= 0.55:
        return "中"
    return "低"


def region_record(adcode: int, index: int) -> dict:
    seed = RISK_SEED.get(adcode, default_seed(adcode))
    score = seed["trend"][index]
    previous = seed["trend"][max(0, index - 1)]
    delta = score - previous
    week = WEEKS[index]
    fb = feedback_store().get(f"{adcode}_{week['week']}", {})
    drivers = main_drivers(seed)
    return {
        "region_code": adcode,
        "region_name": REGION_NAMES[adcode],
        "week": week["week"],
        "week_label": week["week_label"],
        "risk_level": risk_level(score),
        "risk_score": score,
        "A_score": seed["A"],
        "E_score": seed["E"],
        "C_score": seed["C"],
        "G_score": seed["G"],
        "focus_flag": seed["focus"],
        "focus_rank": seed["rank"],
        "focus_status": seed["status"],
        "focus_reason": "+".join(drivers) + "驱动",
        "main_drivers": drivers,
        "change_direction": "上升" if delta > 0.04 else "下降" if delta < -0.04 else "平稳",
        "week_delta": delta,
        "trend_series": [{"week": item["week"], "week_label": item["week_label"], "risk_score": value} for item, value in zip(WEEKS, seed["trend"])],
        "feedback_status": fb.get("feedback_status", seed["feedback"]),
        "feedback_note": fb.get("feedback_note", ""),
        "feedback_time": fb.get("feedback_time", ""),
        "updated_at": UPDATED_AT,
    }


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def send_json(self, payload: dict, status: int = 200) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.end_headers()

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        if not parsed.path.startswith("/api/"):
            return super().do_GET()

        query = parse_qs(parsed.query)
        requested_week = query.get("week", query.get("week_label", [None]))[0]
        index = week_index(requested_week)
        if parsed.path == "/api/weeks":
            self.send_json({"weeks": WEEKS, "current_week": WEEKS[-1]["week"]})
            return
        if parsed.path == "/api/risk-map":
            self.send_json({"week": WEEKS[index]["week"], "week_label": WEEKS[index]["week_label"], "updated_at": UPDATED_AT, "regions": [region_record(code, index) for code in REGION_NAMES]})
            return
        if parsed.path == "/api/region-detail":
            code = int(query.get("region_code", [460100])[0])
            if code not in REGION_NAMES:
                self.send_json({"error": "unknown region_code"}, 404)
                return
            self.send_json(region_record(code, index))
            return
        if parsed.path == "/api/focus-list":
            records = [region_record(code, index) for code in REGION_NAMES]
            focus = [item for item in records if item["focus_flag"]]
            focus.sort(key=lambda item: ({"高": 3, "中": 2, "低": 1}[item["risk_level"]], item["risk_score"], -item["focus_rank"]), reverse=True)
            self.send_json({"week": WEEKS[index]["week"], "week_label": WEEKS[index]["week_label"], "regions": focus})
            return
        if parsed.path == "/api/trend":
            code = int(query.get("region_code", [460100])[0])
            if code not in REGION_NAMES:
                self.send_json({"error": "unknown region_code"}, 404)
                return
            self.send_json({"region_code": code, "region_name": REGION_NAMES[code], "trend_series": region_record(code, index)["trend_series"]})
            return
        if parsed.path == "/api/feedback-history":
            code = int(query.get("region_code", [460100])[0])
            records = []
            store = feedback_store()
            for item in WEEKS:
                payload = store.get(f"{code}_{item['week']}")
                if payload:
                    records.append({"week": item["week"], "week_label": item["week_label"], **payload})
            self.send_json({"region_code": code, "region_name": REGION_NAMES.get(code, ""), "records": records})
            return
        self.send_json({"error": "not found"}, 404)

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path != "/api/feedback":
            self.send_json({"error": "not found"}, 404)
            return
        length = int(self.headers.get("Content-Length", 0))
        payload = json.loads(self.rfile.read(length).decode("utf-8") or "{}")
        code = int(payload["region_code"])
        week = payload.get("week") or payload.get("week_label") or WEEKS[-1]["week"]
        index = week_index(week)
        data = feedback_store()
        key = f"{code}_{WEEKS[index]['week']}"
        data[key] = {
            "feedback_status": payload.get("feedback_status", "待进一步核查"),
            "feedback_note": payload.get("feedback_note", ""),
            "feedback_time": payload.get("feedback_time", ""),
        }
        save_feedback_store(data)
        self.send_json({"ok": True, "record": data[key]})


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8000"))
    server = ThreadingHTTPServer(("0.0.0.0", port), Handler)
    print(f"WebGIS prototype server: http://0.0.0.0:{port}/index.html")
    server.serve_forever()
