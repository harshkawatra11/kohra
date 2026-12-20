import sys
from datetime import datetime, timedelta
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parents[1] / "src"))
import app  # noqa: E402
import engine as e  # noqa: E402

T0 = datetime(2026, 12, 21, 0, 0, tzinfo=e.IST)


def road(fog=None):
    """Five points, 50 km and 40 minutes apart. fog maps point index to {hour: metres}."""
    pts = []
    for i in range(5):
        vis = [9000.0] * 72
        for h, v in (fog or {}).get(i, {}).items():
            vis[h] = v
        pts.append({"place": "P%d" % i, "km": 50.0 * i, "s": 2400.0 * i, "t0": T0, "vis": vis})
    return pts


@pytest.mark.parametrize("v,name", [(49, "very_dense"), (50, "dense"), (199, "dense"), (200, "moderate"),
                                    (500, "shallow"), (999, "shallow"), (1000, "mist"), (2000, "clear")])
def test_bands(v, name):
    assert e.band(v) == name


def test_speed_falls_with_visibility():
    s = [e.safe_speed(v) for v in (30, 50, 200, 1000)]
    assert s == sorted(s)
    assert 20 < s[1] * 3.6 < 30


def test_clear_road_keeps_the_planned_time():
    r = e.plan(road(), T0 + timedelta(hours=7), 4, T0)
    assert r["verdict"] == "go" and r["shift_min"] == 0 and r["best"]["fog_min"] == 0


def test_fog_moves_the_departure():
    r = e.plan(road({2: {h: 100.0 for h in range(5, 9)}}), T0 + timedelta(hours=5), 6, T0)
    assert r["verdict"] == "shift" and r["shift_min"] > 0
    assert r["planned"]["dense_min"] > 0 and r["best"]["fog_min"] == 0


def test_what_counts_is_the_hour_you_arrive():
    # Fog at the far end at 5 AM only. Leaving at 5 AM reaches it long after it clears.
    r = e.simulate(road({4: {5: 60.0}}), T0 + timedelta(hours=5))
    assert r["fog_min"] == 0


def test_fog_slows_the_drive():
    clear = e.simulate(road(), T0 + timedelta(hours=6))
    thick = e.simulate(road({1: {h: 60.0 for h in range(24)}}), T0 + timedelta(hours=6))
    assert thick["drive_min"] > clear["drive_min"]


def test_night_is_not_recommended_by_default():
    fog = {1: {h: 80.0 for h in range(5, 30)}}
    now = T0 - timedelta(hours=0)
    assert not e.plan(road(fog), T0 + timedelta(hours=6), 6, now)["best"]["night"]
    assert e.plan(road(fog), T0 + timedelta(hours=6), 6, now, True)["best"]["night"]


def test_airport_correction_fades():
    p = road()[0]
    p.update(ratio=0.25, obs_t=T0)
    assert e.vis_at(p, T0) == pytest.approx(2250)
    assert e.vis_at(p, T0 + timedelta(hours=12)) == pytest.approx(9000)


def test_past_the_forecast_is_an_error():
    with pytest.raises(ValueError):
        e.plan(road(), T0 + timedelta(hours=90), 1, T0)


@pytest.mark.parametrize("h,m,text", [(5, 30, "सुबह साढ़े 5 बजे"), (13, 30, "दोपहर डेढ़ बजे"), (21, 0, "रात 9 बजे"), (7, 50, "सुबह 8 बजे")])
def test_hindi_time(h, m, text):
    assert e.hindi_time(T0.replace(hour=h, minute=m)) == text


def test_sampling_keeps_both_ends():
    coords = [[77 + i * 0.01, 28.6] for i in range(301)]
    pts = e.name_points(e.sample_route(coords, [1000] * 300, [45] * 300), "A", "B")
    assert pts[0]["place"] == "A" and pts[-1]["place"] == "B" and pts[-1]["km"] == 300
    assert 12 <= len(pts) <= 27


def call(method, path, body=None):
    return app.handler({"requestContext": {"http": {"method": method}}, "rawPath": path, "body": body})


def test_http_edges():
    assert call("GET", "/")["statusCode"] == 200
    assert call("GET", "/t/abc")["headers"]["content-type"].startswith("text/html")
    assert call("GET", "/../app.py")["statusCode"] == 404
    assert call("GET", "/api/trips/nope")["statusCode"] == 404
    assert call("POST", "/api/plan", "{}")["statusCode"] == 400
    assert call("POST", "/api/plan", "not json")["statusCode"] == 400
    far = '{"from":{"name":"Paris","lat":48.8,"lon":2.3},"to":{"name":"Delhi","lat":28.6,"lon":77.2},"planned":"2026-12-21T04:00"}'
    assert call("POST", "/api/plan", far)["statusCode"] == 400
