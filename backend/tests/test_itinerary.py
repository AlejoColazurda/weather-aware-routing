import json
from datetime import UTC, datetime
from itertools import pairwise

import polyline
from test_api import TRIP, URL
from test_sampling import leg
from trips import providers, views
from trips.sampling import itinerary


def test_stop_is_counted_once():
    first = leg()
    first["summary"]["has_toll"] = True
    departure = datetime(2026, 12, 21, 10, tzinfo=UTC)
    route = itinerary([first, leg()], [1, 0], departure, 25)
    assert route["hasToll"]
    assert [round(p["mile"]) for p in route["checkpoints"]] == [
        0,
        25,
        50,
        60,
        85,
        110,
        120,
    ]
    assert (route["visits"][1]["eta"] - departure).total_seconds() == 9600


def test_each_stop_requests_truck_alternatives(monkeypatch):
    calls = []

    def fetch(url, params):
        request = json.loads(params["json"])
        calls.append(request)
        first = leg()
        if len(calls) == 1:
            first["shape"] = polyline.encode(
                [(40, -90), (40, -89.8), (40, -89.3), (40, -89)], precision=6
            )
        else:
            first["shape"] = polyline.encode(
                [(40, -89), (40, -88.8), (40, -88.3), (40, -88)], precision=6
            )
        return {"trip": {"legs": [first]}}

    monkeypatch.setattr(providers, "fetch", fetch)
    paths = providers.via(
        [TRIP["origin"], {"lat": 40, "lng": -89}, TRIP["destination"]]
    )
    assert len(calls) == 2 and len(paths) == 1 and len(paths[0]) == 2
    assert all(req["alternates"] == 2 and req["costing"] == "truck" for req in calls)
    assert calls[0]["locations"][1] == calls[1]["locations"][0]


def test_all_orders(client, monkeypatch):
    stops = [{"lat": 40, "lng": -89}, {"lat": 39, "lng": -89}]

    evaluated = []

    def via(locations):
        assert locations[0] == TRIP["origin"]
        path = []
        evaluated.append(tuple((p["lng"], p["lat"]) for p in locations))
        for a, b in pairwise(locations):
            part = leg()
            part["shape"] = polyline.encode(
                [
                    (
                        a["lat"] * (1 - f) + b["lat"] * f,
                        a["lng"] * (1 - f) + b["lng"] * f,
                    )
                    for f in (0, 0.25, 0.75, 1)
                ],
                precision=6,
            )
            path.append(part)
        return [tuple(path)]

    def enrich(points, *_):
        for p in points:
            p["risk"] = "LOW"
        points[1]["risk"] = "SEVERE"

    monkeypatch.setattr(views, "via", via)
    monkeypatch.setattr(views, "enrich", enrich)

    def post(places, opt):
        return client.post(
            URL,
            {**TRIP, "stops": places, "optimizeOrder": opt},
            content_type="application/json",
        )

    data = post(stops, True).json()
    assert len(set(evaluated)) == 6
    assert len({tuple(v["place"] for v in r["visits"]) for r in data["routes"]}) == 3
    assert data["recommendedRouteId"] == data["routes"][0]["id"]
    assert not any(r["riskMiles"]["SEVERE"] for r in data["routes"])
    fixed = post(stops, False).json()["routes"]
    assert len(fixed) == 1 and [v["place"] for v in fixed[0]["visits"]] == [0, 1, 2]
    assert post(stops + [{"lat": 41, "lng": -89}], True).status_code == 400
    assert post([TRIP["origin"]], True).status_code == 400
