from datetime import UTC, datetime

import httpx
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


def test_distance_limit_retries_each_leg(monkeypatch):
    calls = []

    def fetch(url, params):
        calls.append(params)
        if len(calls) == 1:
            httpx.Response(
                400, request=httpx.Request("GET", url), json={"error_code": 154}
            ).raise_for_status()
        return {"trip": {"legs": [leg()]}}

    monkeypatch.setattr(providers, "fetch", fetch)
    result = providers.via(
        [TRIP["origin"], {"lat": 39, "lng": -89}, TRIP["destination"]]
    )
    assert len(calls) == 3 and len(result) == 2


def test_all_orders(client, monkeypatch):
    stops = [{"lat": 40, "lng": -89}, {"lat": 39, "lng": -89}]

    def via(locations):
        assert locations[0] == TRIP["origin"]
        return [leg() for _ in locations[1:]]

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
    assert len({tuple(v["place"] for v in r["visits"]) for r in data["routes"]}) == 6
    assert data["recommendedRouteId"] == "route_2"
    fixed = post(stops, False).json()["routes"]
    assert len(fixed) == 1 and [v["place"] for v in fixed[0]["visits"]] == [0, 1, 2]
    assert post(stops + [{"lat": 41, "lng": -89}], True).status_code == 400
    assert post([TRIP["origin"]], True).status_code == 400
