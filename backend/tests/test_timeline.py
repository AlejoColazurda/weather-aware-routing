from test_api import HOURS, TRIP, URL
from test_sampling import leg
from trips import views, weather


def test_wind_timeline_uses_departure_and_preserves_gaps(client, monkeypatch):
    monkeypatch.setattr(views, "alternatives", lambda *_: [leg()])
    calls = []

    def forecast(url, params):
        calls.append(params)
        return [{"hourly": HOURS} for _ in params["latitude"].split(",")]

    monkeypatch.setattr(weather, "fetch", forecast)
    data = client.post(
        URL, {**TRIP, "includeForecast": True}, content_type="application/json"
    ).json()
    assert len(calls) == 1
    for p in data["routes"][0]["checkpoints"]:
        assert p["hourlyWindMph"] == [10, 20, 30] + [None] * 46
