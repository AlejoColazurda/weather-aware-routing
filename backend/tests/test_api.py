from datetime import UTC, datetime

import httpx
import pytest
from test_sampling import leg
from trips import views, weather
from trips.providers import alternatives
from trips.weather import conditions

URL = "/api/v1/trips/analyze"
TRIP = {
    "origin": {"lat": 40, "lng": -90},
    "destination": {"lat": 40, "lng": -88},
    "departureTime": "2026-12-21T04:00:00-06:00",
    "loadWeightLbs": 35000,
    "samplingIntervalMiles": 25,
}
T = int(datetime(2026, 12, 21, 10, tzinfo=UTC).timestamp())
HOURS = {
    "time": [T, T + 3600, T + 7200],
    "wind_speed_10m": [10, 20, 30],
    "rain": [0, 0.1, 0.2],
    "snowfall": [0, 0, 0],
}


def test_forecast():
    assert conditions(HOURS, T + 1800) == {
        "windMph": 15,
        "rainInPerHour": 0.1,
        "snowInPerHour": 0,
    }
    assert conditions(HOURS, T)["windMph"] == 10
    assert conditions(HOURS, T + 7201) is None
    assert conditions(HOURS, T - 1) is None
    assert conditions({**HOURS, "rain": [None] * 3}, T) is None


@pytest.mark.parametrize(
    "change",
    [
        {"origin": TRIP["destination"]},
        {"samplingIntervalMiles": 5},
        {"departureTime": "2026-12-21T12:00"},
        {"loadWeightLbs": -1},
        {"origin": {"lat": "nan", "lng": 1}},
    ],
)
def test_invalid(client, change):
    assert (
        client.post(
            URL, {**TRIP, **change}, content_type="application/json"
        ).status_code
        == 400
    )


def test_trip(client, monkeypatch):
    calls = []

    def forecast(url, params):
        calls.append(params)
        return [{"hourly": HOURS} for _ in params["latitude"].split(",")]

    monkeypatch.setattr(views, "alternatives", lambda *_: [leg()])
    monkeypatch.setattr(weather, "fetch", forecast)
    data = client.post(URL, TRIP, content_type="application/json").json()
    assert len(calls) == 1
    assert data["recommendedRouteId"] == "route_1"
    assert data["warnings"] == ["FEWER_THAN_THREE_ROUTES"]
    r = data["routes"][0]
    assert r["checkpoints"][0]["eta"] == "2026-12-21T10:00:00Z"
    assert sum(r["riskMiles"].values()) == pytest.approx(60)
    assert r["unknownMiles"] == 0


def test_weather_outage(client, monkeypatch):
    def fail(*args):
        raise httpx.ReadTimeout("timeout")

    monkeypatch.setattr(views, "alternatives", lambda *_: [leg()])
    monkeypatch.setattr(weather, "fetch", fail)
    data = client.post(URL, TRIP, content_type="application/json").json()
    assert data["recommendedRouteId"] is None
    assert data["routes"][0]["unknownMiles"] == pytest.approx(60)
    assert "INCOMPLETE_WEATHER" in data["warnings"]


def test_duplicate_routes(monkeypatch):
    trip = {"trip": {"legs": [leg()]}}
    monkeypatch.setattr(
        "trips.providers.fetch", lambda *_: {**trip, "alternates": [trip, trip]}
    )
    assert len(alternatives(TRIP["origin"], TRIP["destination"])) == 1


def test_locations(client, monkeypatch):
    monkeypatch.setattr(
        views,
        "fetch",
        lambda *_: {"results": [{"name": "Chicago", "latitude": 41, "longitude": -87}]},
    )
    assert client.get("/api/v1/locations/search?q=Chicago").json()[0]["lng"] == -87
