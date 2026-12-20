"""Reads the road, the forecast and the airport reports."""
import json
import time
import unicodedata
import urllib.parse
import urllib.request
from datetime import datetime, timedelta

from engine import IST, km_between, name_points, sample_route

UA = {"User-Agent": "kohra/1.0"}
AIRPORTS = {"VIDP": "Delhi", "VICG": "Chandigarh", "VIAR": "Amritsar", "VILK": "Lucknow", "VIJP": "Jaipur",
            "VIAG": "Agra", "VIBN": "Varanasi", "VEPT": "Patna", "VIDN": "Dehradun", "VIGR": "Gwalior",
            "VIPT": "Pantnagar", "VIJU": "Jammu"}
_cache = {}


def get_json(url, ttl=0, timeout=12):
    hit = _cache.get(url)
    if hit and time.time() - hit[0] < ttl:
        return hit[1]
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
        data = json.load(r)
    if ttl:
        if len(_cache) > 200:
            _cache.clear()
        _cache[url] = (time.time(), data)
    return data


def places(q):
    url = "https://geocoding-api.open-meteo.com/v1/search?" + urllib.parse.urlencode(
        {"name": q, "count": 6, "countryCode": "IN", "language": "en"})
    found = get_json(url, ttl=3600).get("results") or []
    found.sort(key=lambda r: -(r.get("population") or 0))
    plain = lambda s: unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode() or s
    return [{"name": plain(r["name"]), "state": r.get("admin1", ""), "lat": round(r["latitude"], 4),
             "lon": round(r["longitude"], 4)} for r in found]


def route(a, b):
    url = ("https://router.project-osrm.org/route/v1/driving/%.4f,%.4f;%.4f,%.4f"
           "?overview=full&geometries=geojson&annotations=duration,distance"
           % (a["lon"], a["lat"], b["lon"], b["lat"]))
    d = get_json(url, timeout=15)
    if d.get("code") != "Ok":
        raise ValueError("No road found between these places.")
    r = d["routes"][0]
    ann = r["legs"][0]["annotation"]
    if r["distance"] < 15000:
        raise ValueError("This trip is too short for a fog forecast. Try places at least 15 km apart.")
    if r["distance"] > 1200000:
        raise ValueError("Trips over 1,200 km need an overnight stop. Plan one day at a time.")
    return name_points(sample_route(r["geometry"]["coordinates"], ann["distance"], ann["duration"]),
                       a["name"], b["name"])


def photo(lat, lon, bearing, token):
    """Nearest daytime street photo facing the way the car drives. Mapillary, CC BY-SA."""
    d = 0.02
    url = "https://graph.mapillary.com/images?" + urllib.parse.urlencode({
        "access_token": token, "limit": 100, "is_pano": "false",
        "fields": "id,captured_at,compass_angle,computed_geometry,geometry,thumb_1024_url",
        "bbox": "%.4f,%.4f,%.4f,%.4f" % (lon - d, lat - d, lon + d, lat + d)})
    best = None
    for p in get_json(url, ttl=3000, timeout=10).get("data", []):
        geo = p.get("computed_geometry") or p.get("geometry")
        if not geo or not p.get("thumb_1024_url") or p.get("compass_angle") is None:
            continue
        when = datetime.fromtimestamp(p["captured_at"] / 1000, IST)
        off = abs((p["compass_angle"] - bearing + 180) % 360 - 180)
        if off > 50 or not 8 <= when.hour <= 16:
            continue
        km = km_between(lat, lon, geo["coordinates"][1], geo["coordinates"][0])
        score = km + off / 50 - when.year / 10
        if best is None or score < best[0]:
            best = (score, {"url": p["thumb_1024_url"], "date": when.strftime("%b %Y"), "km": round(km, 1),
                            "link": "https://www.mapillary.com/app/?pKey=" + str(p["id"])})
    return best[1] if best else None


def add_forecast(pts, base="https://api.open-meteo.com/v1/forecast", span="forecast_days=4"):
    url = "%s?latitude=%s&longitude=%s&hourly=visibility&timezone=Asia%%2FKolkata&%s" % (
        base, ",".join("%.3f" % p["lat"] for p in pts), ",".join("%.3f" % p["lon"] for p in pts), span)
    rows = get_json(url, ttl=600, timeout=25)
    rows = rows if isinstance(rows, list) else [rows]
    for p, r in zip(pts, rows):
        p["t0"] = datetime.fromisoformat(r["hourly"]["time"][0]).replace(tzinfo=IST)
        p["vis"] = r["hourly"]["visibility"]
    return pts


def add_airports(pts, now):
    """Pulls the forecast down where a nearby airport reports worse visibility right now."""
    try:
        rows = get_json("https://aviationweather.gov/api/data/metar?format=json&ids=" + ",".join(AIRPORTS),
                        ttl=600, timeout=8)
    except Exception:
        return []
    seen = {}
    for r in rows:
        try:
            metres = float(str(r["visib"]).replace("+", "")) * 1609.34
            when = datetime.fromtimestamp(r["obsTime"], IST)
        except (KeyError, TypeError, ValueError):
            continue
        if now - when > timedelta(hours=2):
            continue
        for p in pts:
            d = km_between(p["lat"], p["lon"], r["lat"], r["lon"])
            if d > 60 or d >= p.get("_d", 999):
                continue
            i = int((when - p["t0"]).total_seconds() // 3600)
            if not 0 <= i < len(p["vis"]) or not p["vis"][i]:
                continue
            p["_d"] = d
            p["ratio"] = max(0.25, min(1.0, metres / p["vis"][i])) if metres < 9000 else 1.0
            p["obs_t"] = when
            old = seen.get(r["icaoId"])
            if not old or d < old["km"]:
                seen[r["icaoId"]] = {"airport": AIRPORTS[r["icaoId"]], "km": round(d), "near": p.get("near", p["place"]),
                                     "observed": int(round(metres, -2)), "forecast": int(p["vis"][i]),
                                     "at": when.strftime("%I:%M %p").lstrip("0"), "raw": r.get("rawOb", "")[:120]}
    return list(seen.values())
