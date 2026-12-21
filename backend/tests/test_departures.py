from test_api import TRIP, URL, T
from test_sampling import leg
from trips import views, weather


def analyze(client, monkeypatch, wind, load=35000, rain=None, snow=None):
    monkeypatch.setattr(views, "alternatives", lambda *_: [leg()])
    calls = []

    def fetch(url, params):
        calls.append(url)
        hourly = {
            "time": [T + 3600 * i for i in range(len(wind))],
            "wind_speed_10m": wind,
            "rain": rain or [0] * len(wind),
            "snowfall": snow or [0] * len(wind),
        }
        return [{"hourly": hourly} for _ in params["latitude"].split(",")]

    monkeypatch.setattr(weather, "fetch", fetch)
    response = client.post(
        URL,
        {**TRIP, "includeForecast": True, "loadWeightLbs": load},
        content_type="application/json",
    )
    route = response.json()["routes"][0]
    assert len(calls) == 1
    assert "_later" not in route["checkpoints"][0]
    return route["departureWindow"]


def test_time_shift_uses_arrival_and_includes_hour_48(client, monkeypatch):
    window = analyze(client, monkeypatch, [55] * 48 + [5] * 3)
    assert window["completeHours"] == 49
    assert window["best"]["delayHours"] == 48
    assert analyze(client, monkeypatch, [5] * 51)["best"]["delayHours"] == 0


def test_weight_weather_and_unknown_hours(client, monkeypatch):
    assert analyze(client, monkeypatch, [46] * 51)["best"] is None
    assert (
        analyze(client, monkeypatch, [46] * 51, 30000)["best"]["riskMiles"]["SEVERE"]
        > 0
    )
    assert (
        analyze(client, monkeypatch, [10] * 51, rain=[0, 2] + [0] * 49)["best"][
            "delayHours"
        ]
        == 2
    )
    assert (
        analyze(client, monkeypatch, [10] * 51, snow=[0, 0, 4] + [0] * 48)["best"][
            "delayHours"
        ]
        == 3
    )
    assert analyze(client, monkeypatch, [10, 10, 10])["completeHours"] == 1
    assert analyze(client, monkeypatch, [None] * 51) == {
        "completeHours": 0,
        "best": None,
    }
