"""Decides when to leave. Pure functions: no network, no AWS, no AI."""
import math
from datetime import datetime, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))
TRAFFIC = 1.15        # assumption: real driving is slower than free flow
REACTION_S = 2.5      # driver reaction time used in road design
BRAKE = 3.4           # comfortable braking, metres per second squared
BANDS = [(50, "very_dense", 8), (200, "dense", 4), (500, "moderate", 2), (1000, "shallow", 1)]
TOWNS = [
    ("Delhi", 28.61, 77.21), ("Sonipat", 28.99, 77.02), ("Panipat", 29.39, 76.97), ("Karnal", 29.69, 76.99),
    ("Kurukshetra", 29.97, 76.85), ("Ambala", 30.38, 76.78), ("Rajpura", 30.48, 76.59), ("Chandigarh", 30.73, 76.78),
    ("Ludhiana", 30.90, 75.85), ("Phagwara", 31.22, 75.77), ("Jalandhar", 31.33, 75.58), ("Amritsar", 31.63, 74.87),
    ("Pathankot", 32.27, 75.65), ("Jammu", 32.73, 74.86), ("Patiala", 30.34, 76.39), ("Bathinda", 30.21, 74.95),
    ("Rohtak", 28.90, 76.61), ("Hisar", 29.15, 75.72), ("Sirsa", 29.53, 75.03), ("Gurugram", 28.46, 77.03),
    ("Rewari", 28.20, 76.62), ("Neemrana", 27.99, 76.38), ("Kotputli", 27.70, 76.20), ("Jaipur", 26.91, 75.79),
    ("Ajmer", 26.45, 74.64), ("Meerut", 28.98, 77.71), ("Muzaffarnagar", 29.47, 77.70), ("Roorkee", 29.87, 77.89),
    ("Haridwar", 29.95, 78.16), ("Dehradun", 30.32, 78.03), ("Moradabad", 28.84, 78.77), ("Rampur", 28.80, 79.03),
    ("Bareilly", 28.37, 79.43), ("Shahjahanpur", 27.88, 79.91), ("Sitapur", 27.57, 80.68), ("Lucknow", 26.85, 80.95),
    ("Greater Noida", 28.47, 77.50), ("Jewar", 28.12, 77.55), ("Mathura", 27.49, 77.67), ("Agra", 27.18, 78.01),
    ("Firozabad", 27.15, 78.40), ("Etawah", 26.78, 79.02), ("Kannauj", 27.05, 79.92), ("Kanpur", 26.45, 80.33),
    ("Unnao", 26.54, 80.49), ("Prayagraj", 25.44, 81.85), ("Varanasi", 25.32, 82.97), ("Ayodhya", 26.79, 82.20),
    ("Gorakhpur", 26.76, 83.37), ("Patna", 25.59, 85.14), ("Gwalior", 26.22, 78.18), ("Aligarh", 27.88, 78.08),
]


def km_between(a, b, c, d):
    p = math.pi / 180
    h = (math.sin((c - a) * p / 2) ** 2
         + math.cos(a * p) * math.cos(c * p) * math.sin((d - b) * p / 2) ** 2)
    return 12742 * math.asin(math.sqrt(h))


def band(v):
    for limit, name, _ in BANDS:
        if v < limit:
            return name
    return "mist" if v < 2000 else "clear"


def weight(v):
    for limit, _, w in BANDS:
        if v < limit:
            return w
    return 0


def safe_speed(v):
    """Metres per second at which a car can stop within half of what is visible."""
    d = max(v, 10) / 2
    return BRAKE * (-REACTION_S + math.sqrt(REACTION_S ** 2 + 2 * d / BRAKE))


def label(dt):
    return dt.strftime("%I:%M %p").lstrip("0")


def sample_route(coords, seg_m, seg_s):
    """coords are [lon, lat]. Returns sample points and the slice of line before each one."""
    total = sum(seg_m)
    step = min(25000, max(12000, total / 22))
    pts, line = [], [coords[0]]
    dist = secs = 0.0
    nxt = step
    pts.append({"lat": coords[0][1], "lon": coords[0][0], "km": 0.0, "s": 0.0, "line": []})
    for i, (m, s) in enumerate(zip(seg_m, seg_s)):
        dist += m
        secs += s
        line.append(coords[i + 1])
        last = i == len(seg_m) - 1
        if (dist >= nxt and total - dist > step * 0.5) or last:
            keep = line[::max(1, len(line) // 25)]
            if keep[-1] != line[-1]:
                keep.append(line[-1])
            pts.append({"lat": coords[i + 1][1], "lon": coords[i + 1][0], "km": round(dist / 1000, 1),
                        "s": secs, "line": [[round(x, 4), round(y, 4)] for x, y in keep]})
            line = [coords[i + 1]]
            nxt = dist + step
    return pts


def name_points(pts, start, end):
    used = {start, end}
    for i, p in enumerate(pts):
        if i == 0 or i == len(pts) - 1:
            p["place"] = start if i == 0 else end
            continue
        d, n = min((km_between(p["lat"], p["lon"], la, lo), n) for n, la, lo in TOWNS)
        if d <= 45:
            p["near"] = n
        if d <= 16 and n not in used:
            p["place"] = n
            used.add(n)
        else:
            p["place"] = "km %d" % round(p["km"])
    return pts


def vis_at(p, t):
    """Lower of the two hourly forecasts around t, after the airport correction. None past the forecast."""
    h = (t - p["t0"]).total_seconds() / 3600
    i = int(math.floor(h))
    if i < 0 or i + 1 >= len(p["vis"]):
        return None
    a, b = p["vis"][i], p["vis"][i + 1]
    if a is None or b is None:
        return None
    v = min(a, b)
    if p.get("ratio", 1) < 1:
        fade = min(1.0, max(0.0, (t - p["obs_t"]).total_seconds() / 43200))
        v *= p["ratio"] + (1 - p["ratio"]) * fade
    return v


def simulate(pts, dep):
    t = dep
    vs, mins = [], []
    tally = {"shallow": 0.0, "moderate": 0.0, "dense": 0.0, "very_dense": 0.0}
    exposure = 0.0
    for i, p in enumerate(pts):
        v = vis_at(p, t)
        if v is None:
            return None
        vs.append(int(round(v)))
        mins.append(int(round((t - dep).total_seconds() / 60)))
        if i + 1 < len(pts):
            q = pts[i + 1]
            metres = (q["km"] - p["km"]) * 1000
            usual = metres / max(1.0, (q["s"] - p["s"]) * TRAFFIC)
            secs = metres / max(1.5, min(usual, safe_speed(v)))
            if band(v) in tally:
                tally[band(v)] += secs / 60
                exposure += weight(v) * secs / 60
            t += timedelta(seconds=secs)
    worst = min(range(len(vs)), key=lambda k: vs[k])
    return {"dep": dep.isoformat(), "label": label(dep), "day": dep.strftime("%a %d %b"),
            "arr": t.isoformat(), "arr_label": label(t), "arr_day": t.strftime("%a %d %b"),
            "drive_min": round((t - dep).total_seconds() / 60),
            "fog_min": round(sum(tally.values())), "dense_min": round(tally["dense"] + tally["very_dense"]),
            "bands": {k: round(x) for k, x in tally.items()}, "exposure": round(exposure, 1),
            "worst": vs[worst], "worst_place": pts[worst].get("near", pts[worst]["place"]), "worst_band": band(vs[worst]),
            "worst_at": label(dep + timedelta(minutes=mins[worst])),
            "night": dep.hour >= 23 or dep.hour < 5, "v": vs, "mins": mins}


def ceil_half(dt):
    dt = dt.replace(second=0, microsecond=0) + timedelta(minutes=(-dt.minute) % 30)
    return dt


def plan(pts, planned, flex, now, allow_night=False):
    first = ceil_half(now)
    planned = max(ceil_half(planned), first)
    t = max(first, planned - timedelta(hours=flex))
    end = planned + timedelta(hours=flex)
    options = []
    while t <= end:
        r = simulate(pts, t)
        if r:
            options.append(r)
        t += timedelta(minutes=30)
    mine = next((o for o in options if o["dep"] == planned.isoformat()), None)
    if not mine:
        raise ValueError("The forecast does not reach that far ahead. Pick a time in the next two days.")
    pool = [o for o in options if allow_night or not o["night"]] or options
    low = min(o["exposure"] for o in pool)
    good = [o for o in pool if o["exposure"] <= low + 5]
    best = min(good, key=lambda o: (abs(datetime.fromisoformat(o["dep"]) - planned), o["exposure"]))
    if mine["exposure"] <= best["exposure"] + 5:
        best = mine
    shift = round((datetime.fromisoformat(best["dep"]) - planned).total_seconds() / 60)
    if shift == 0:
        verdict = "go" if best["fog_min"] == 0 else "care"
    else:
        verdict = "shift"
    return {"options": options, "planned": mine, "best": best, "shift_min": shift, "verdict": verdict,
            "fog_saved": mine["fog_min"] - best["fog_min"]}


HI_HALF = {1: "डेढ़", 2: "ढाई"}


def hindi_time(dt):
    h = dt.hour
    part = "रात" if h < 4 else "सुबह" if h < 12 else "दोपहर" if h < 16 else "शाम" if h < 20 else "रात"
    h12 = h % 12 or 12
    if dt.minute < 15:
        return "%s %d बजे" % (part, h12)
    if dt.minute < 45:
        return "%s %s बजे" % (part, HI_HALF.get(h12, "साढ़े %d" % h12))
    return hindi_time(dt.replace(minute=0) + timedelta(hours=1))


def voice_text(res, start, end, lang):
    b, p = res["best"], res["planned"]
    dep, arr = datetime.fromisoformat(b["dep"]), datetime.fromisoformat(b["arr"])
    if lang == "hi":
        s = "नमस्ते। %s से %s के सफ़र की जानकारी। " % (start, end)
        s += "पूर्वानुमान के हिसाब से निकलने का सबसे साफ़ समय %s है। " % hindi_time(dep)
        if res["verdict"] == "shift":
            s += "%s निकलने पर करीब %d मिनट कोहरे में गाड़ी चलानी पड़ती। " % (
                hindi_time(datetime.fromisoformat(p["dep"])), p["fog_min"])
        if b["fog_min"]:
            s += "इस समय भी %s के पास करीब %d मिनट कोहरा मिल सकता है, गाड़ी धीरे चलाएँ। " % (b["worst_place"], b["fog_min"])
        return s + "पहुँचने का अनुमान %s। निकलने से पहले एक बार फिर देख लें।" % hindi_time(arr)
    s = "Hello. This is about the drive from %s to %s. " % (start, end)
    s += "The clearest forecast time to leave is %s. " % b["label"]
    if res["verdict"] == "shift":
        s += "Leaving at %s would mean about %d minutes of driving in fog. " % (p["label"], p["fog_min"])
    if b["fog_min"]:
        s += "Expect about %d minutes of fog even then, the thickest near %s, so go slowly. " % (b["fog_min"], b["worst_place"])
    return s + "Expected arrival is around %s. Please check once more before starting." % b["arr_label"]
