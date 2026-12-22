import json

import httpx
import polyline
from test_api import TRIP, URL
from test_sampling import leg
from trips import providers, views
from trips.selection import select_routes


def road(start, end, bend):
    part = leg()
    part["shape"] = polyline.encode(
        [(40, start), (40 + bend, start + 0.25), (40 + bend, end - 0.25), (40, end)],
        precision=6,
    )
    part["summary"]["time"] += 100 * bend
    return {"trip": {"legs": [part]}}


def test_cartesian_product_ranked_after_weather(client, monkeypatch):
    calls = []

    def fetch(url, params):
        if url != providers.ROUTER:
            return {
                "routes": [
                    {"geometry": {"coordinates": [[-90, 40], [-89, 40], [-88, 40]]}}
                ]
            }
        request = json.loads(params["json"])
        calls.append(request)
        start, end = [p["lon"] for p in request["locations"]]
        if (start, end) == (-90, -88):
            httpx.Response(
                400, request=httpx.Request("GET", url), json={"error_code": 154}
            ).raise_for_status()
        extra = [road(start, end, 1)]
        if start == -90:
            extra.append(road(start, end, 2))
        else:
            extra.append(road(start + 0.01, end, 2))  # disconnected at the join
        return {**road(start, end, 0), "alternates": extra}

    def enrich(points, load, start):
        assert load == TRIP["loadWeightLbs"]
        assert sum(p["mile"] == 0 for p in points) == 6
        # Make the slowest combination the only low-risk option.
        for p in points:
            p["risk"] = "LOW"
        groups = []
        for p in points:
            if p["mile"] == 0:
                groups.append([])
            groups[-1].append(p)
        for group in groups[:-1]:
            group[1]["risk"] = "HIGH"

    monkeypatch.setattr(providers, "fetch", fetch)
    monkeypatch.setattr(views, "enrich", enrich)
    for stops in ([], [{"lat": 40, "lng": -89}]):
        result = client.post(
            URL, {**TRIP, "stops": stops}, content_type="application/json"
        ).json()
        assert len(result["routes"]) == 3
        best = result["routes"][0]
        assert best["id"] == result["recommendedRouteId"]
        assert best["durationSeconds"] == 9900
        assert len(best.get("visits", [])) == (2 if stops else 0)
        assert best["geometry"]["coordinates"].count([-89, 40]) == 1
        assert "FEWER_THAN_THREE_ROUTES" not in result["warnings"]
    assert all(c["alternates"] == 2 and c["costing"] == "truck" for c in calls)


def test_similar_path_keeps_weather_winner():
    points = [(0, 0), (0.49, 0), (0.5, 0), (0.51, 0), (1, 0)]

    def route(bend, high):
        return {
            "geometry": {"coordinates": [*points[:2], (0.5, bend), *points[3:]]},
            "riskMiles": {"NO_TRAVEL": 0, "HIGH": high, "SEVERE": 0},
            "unknownMiles": 0,
            "durationSeconds": 200,
            "averageRisk": 0.2,
        }

    worst = route(0, 5)
    better = route(0.001, 2)
    other = route(0.1, 3)
    assert select_routes([worst, better, other]) == [better, other]
