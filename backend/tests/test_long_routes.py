import json

import httpx
import polyline
import pytest
from test_api import TRIP, URL
from test_sampling import leg
from trips import providers, views


def reject(url, code=154, status=400):
    httpx.Response(
        status, request=httpx.Request("GET", url), json={"error_code": code}
    ).raise_for_status()


def test_long_trip_without_artificial_stops(client, monkeypatch):
    calls = []

    def fetch(url, params):
        if url != providers.ROUTER:
            assert "-90.00,40.00;-86.00,40.00" in url
            return {
                "routes": [
                    {"geometry": {"coordinates": [[-90, 40], [-88, 40], [-86, 40]]}}
                ]
            }
        request = json.loads(params["json"])
        assert request["costing"] == "truck"
        calls.append(request)
        if len(calls) == 1:
            reject(url)
        part = leg()
        if len(calls) == 3:
            assert request["locations"][0] == {"lat": 40, "lon": -88}
            part["shape"] = polyline.encode(
                [(40, -88), (40, -87.5), (40, -87), (40, -86)], precision=6
            )
            part["summary"]["has_toll"] = True
        return {"trip": {"legs": [part]}}

    def weather(points, *args):
        for p in points:
            p["risk"] = "LOW"

    monkeypatch.setattr(providers, "fetch", fetch)
    monkeypatch.setattr(views, "enrich", weather)
    response = client.post(
        URL,
        {**TRIP, "destination": {"lat": 40, "lng": -86}},
        content_type="application/json",
    )
    data = response.json()
    assert "SEGMENTED_ROUTE" in data["warnings"]
    (route,) = data["routes"]
    assert route["hasToll"] and "visits" not in route
    assert len(route["geometry"]["coordinates"]) == 7
    assert route["durationSeconds"] == 9600
    assert [round(p["mile"]) for p in route["checkpoints"]] == [0, 25, 50, 75, 100, 120]
    assert route["arrivalTime"] == "2026-12-21T12:40:00Z"


@pytest.mark.parametrize("stops", [[], [{"lat": 39, "lng": -89}]])
def test_gap_rejected(client, monkeypatch, stops):
    def fetch(url, params):
        if url != providers.ROUTER:
            return {
                "routes": [
                    {"geometry": {"coordinates": [[-90, 40], [-89.5, 40], [-88, 40]]}}
                ]
            }
        locations = json.loads(params["json"])["locations"]
        if locations[-1]["lon"] == -88 and locations[0]["lon"] != -88:
            reject(url)
        return {"trip": {"legs": [leg()]}}

    monkeypatch.setattr(providers, "fetch", fetch)
    response = client.post(
        URL, {**TRIP, "stops": stops}, content_type="application/json"
    )
    assert response.status_code == 422 and response.json()["code"] == "DISTANCE_LIMIT"


@pytest.mark.parametrize(
    "status,code",
    [(504, "TIMEOUT"), (429, "RATE_LIMIT"), (422, "NO_ROUTE"), (502, "UNAVAILABLE")],
)
def test_error_codes(client, monkeypatch, status, code):
    def fetch(url, params):
        if status == 504:
            raise httpx.ReadTimeout("timeout")
        reject(url, 442, 400 if status == 422 else status)

    monkeypatch.setattr(providers, "fetch", fetch)
    response = client.post(URL, TRIP, content_type="application/json")
    assert response.status_code == status and response.json()["code"] == code
