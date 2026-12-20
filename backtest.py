"""Replays December 2025 and January 2026 with archived forecasts. These are forecasts, not observed fog."""
import json
import statistics as st
import sys
import time
from datetime import datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent / "src"))
import engine  # noqa: E402
import sources  # noqa: E402

C = {"Delhi": (28.6139, 77.209), "Jalandhar": (31.3256, 75.5792), "Chandigarh": (30.7333, 76.7794), "Lucknow": (26.8467, 80.9462),
     "Agra": (27.1767, 78.0081), "Jaipur": (26.9124, 75.7873), "Varanasi": (25.3176, 82.9739)}
ROUTES = [("Delhi", "Jalandhar"), ("Delhi", "Chandigarh"), ("Delhi", "Agra"), ("Delhi", "Jaipur"), ("Agra", "Lucknow"), ("Lucknow", "Varanasi")]
BASE = "https://historical-forecast-api.open-meteo.com/v1/forecast"
SHIFTS = (2, 4, 6)
out = []
for a, b in ROUTES:
    pts = sources.route({"name": a, "lat": C[a][0], "lon": C[a][1]}, {"name": b, "lat": C[b][0], "lon": C[b][1]})
    sources.add_forecast(pts, BASE, "start_date=2025-12-01&end_date=2026-02-02")
    time.sleep(2)
    for d in range(62):
        day = datetime(2025, 12, 1, tzinfo=engine.IST) + timedelta(days=d)
        row = {"route": a + " to " + b, "day": day.strftime("%Y-%m-%d")}
        for h in SHIFTS:
            r = engine.plan(pts, day + timedelta(hours=5), h, day)
            row.update({"planned": r["planned"]["fog_min"], "best%d" % h: r["best"]["fog_min"], "shift%d" % h: r["shift_min"] / 60})
        out.append(row)
foggy = [x for x in out if x["planned"] >= 15]
tot = sum(x["planned"] for x in foggy)
left = {str(h): sum(x["best%d" % h] for x in foggy) for h in SHIFTS}
s = {"method": "Archived Open-Meteo forecasts, 5 AM departure, no airport correction. The same forecast picks and scores the hour.",
     "trips": len(out), "foggy_trips": len(foggy), "fog_min": {"0": tot, **left},
     "cut_percent": {h: round(100 * (tot - v) / tot) for h, v in left.items()},
     "median_shift_h": {str(h): st.median(x["shift%d" % h] for x in foggy) for h in SHIFTS},
     "by_route": {r: {"foggy": sum(x["route"] == r for x in foggy), "planned": sum(x["planned"] for x in foggy if x["route"] == r),
                      **{"best%d" % h: sum(x["best%d" % h] for x in foggy if x["route"] == r) for h in SHIFTS}} for r in sorted({x["route"] for x in out})}}
Path(__file__).with_name("backtest.json").write_text(json.dumps({"summary": s, "rows": out}, indent=1), encoding="utf-8")
print(json.dumps(s, indent=1))
