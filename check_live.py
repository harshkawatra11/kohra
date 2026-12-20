"""End to end check against a running site: python check_live.py <url>"""
import json
import sys
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone

U = sys.argv[1].rstrip("/")
bad = 0


def req(path, body=None):
    r = urllib.request.Request(U + path, json.dumps(body).encode() if body else None, {"content-type": "application/json"})
    try:
        with urllib.request.urlopen(r, timeout=40) as f:
            return f.status, f.read()
    except urllib.error.HTTPError as err:
        return err.code, err.read()


def check(name, fn):
    global bad
    try:
        print("PASS", name, fn())
    except Exception as err:
        bad += 1
        print("FAIL", name, repr(err)[:300])


def js(path, body=None):
    code, raw = req(path, body)
    assert code == 200, (code, raw[:200])
    return json.loads(raw)


day = (datetime.now(timezone(timedelta(hours=5, minutes=30))) + timedelta(days=1)).strftime("%Y-%m-%dT04:00")
trip = {"from": {"name": "Delhi", "lat": 28.6139, "lon": 77.209}, "to": {"name": "Jalandhar", "lat": 31.3256, "lon": 75.5792},
        "planned": day, "flex": 6}


def plan():
    d = js("/api/plan", trip)
    assert len(d["options"]) > 5 and len(d["points"]) > 8
    return "planned %s fog %s min, best %s fog %s min, airports %d" % (
        d["planned"]["label"], d["planned"]["fog_min"], d["best"]["label"], d["best"]["fog_min"], len(d["airports"]))


def link():
    t = js("/api/trips", trip)
    assert js("/api/trips/" + t["id"])["id"] == t["id"]
    return U + "/t/" + t["id"]


def voice(lang):
    d = js("/api/voice", dict(trip, lang=lang))
    if not d["url"]:
        assert "localhost" in U or "127.0.0.1" in U, "no audio"
        return "text only on localhost"
    with urllib.request.urlopen(d["url"], timeout=20) as f:
        n = len(f.read())
    assert n > 10000
    return "%d bytes" % n


health = js("/api/health")
print("health", dict(health, map=bool(health["map"])))
check("page", lambda: len(req("/")[1]))
check("places", lambda: js("/api/places?q=Ambala")[0]["name"])
check("plan", plan)
check("family link", link)
check("voice hi", lambda: voice("hi"))
check("voice en", lambda: voice("en"))
check("bad input", lambda: (req("/api/plan", {"from": 1})[0] == 400) or 1 / 0)


def tiles():
    url = "https://maps.geo.%s.amazonaws.com/v2/tiles/raster.satellite/11/1460/838?key=%s" % (health["region"], health["map"])
    with urllib.request.urlopen(urllib.request.Request(url, headers={"Referer": U + "/"}), timeout=20) as f:
        return "%s %d bytes" % (f.headers["content-type"], len(f.read()))


if health["map"]:
    check("AWS satellite tiles", tiles)
else:
    print("SKIP AWS satellite tiles (the page uses Sentinel-2 instead)")
if health["photos"]:
    check("road photo", lambda: js("/api/photo?lat=30.38&lon=76.78&bearing=330"))
else:
    print("SKIP road photo")
if health["ask"]:
    def ask():
        d = js("/api/ask", {"text": "Kal subah 4 baje Delhi se Jalandhar jaana hai"})
        assert d["from"]["name"] and d["to"]["name"] == "Jalandhar" and d["planned"].endswith("04:00"), d
        return d["planned"]
    check("ask", ask)
else:
    print("SKIP ask")
sys.exit(bad)
