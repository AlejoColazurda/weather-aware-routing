import pytest
from trips.risk import Risk, classify, recommend, summarize


@pytest.mark.parametrize(
    "variable,thresholds",
    [
        ("wind", [25, 35, 45, 55]),
        ("rain", [0.1, 0.25, 0.5, 1]),
        ("snow", [0.5, 1, 2, 3]),
    ],
)
def test_boundaries(variable, thresholds):
    for index, t in enumerate(thresholds):

        def evaluate(x):
            args = {"wind": 0, "rain": 0, "snow": 0, "load": 0}
            args[variable] = x
            return classify(**args)

        assert evaluate(t - 0.00001) == index
        assert evaluate(t) == (3 if variable != "wind" and index == 3 else index + 1)
        assert evaluate(t + 0.00001) == index + 1


@pytest.mark.parametrize(
    "wind,load,expected",
    [
        (45, 30000, 3),
        (45, 30001, 4),
        (35, 40000, 2),
        (35, 40001, 3),
        (34.99, 50000, 1),
        (55, 0, 4),
    ],
)
def test_load(wind, load, expected):
    assert classify(wind, 0, 0, load) == expected
    assert classify(wind, 1.1, 0, load) == Risk.NO_TRAVEL


def test_partial_segment():
    summary = summarize(
        [
            {"mile": 0, "risk": "LOW"},
            {"mile": 25, "risk": "LOW"},
            {"mile": 28, "risk": "HIGH"},
        ]
    )
    assert summary["riskMiles"]["HIGH"] == 3
    assert summary["averageRisk"] == 6 / 28


def test_priority():
    def route(i, severe, high, average, time, blocked=0):
        return {
            "id": i,
            "riskMiles": {"SEVERE": severe, "HIGH": high, "NO_TRAVEL": blocked},
            "averageRisk": average,
            "durationSeconds": time,
        }

    routes = [route("unknown", 0, 0, None, 1), route("blocked", 0, 0, 1, 1, 1)]
    assert recommend(routes) is None
    for entry in [
        route("a", 1, 0, 0.1, 1),
        route("b", 0, 4, 0.5, 2),
        route("c", 0, 3, 0.6, 3),
        route("d", 0, 3, 0.5, 4),
        route("e", 0, 3, 0.5, 3),
    ]:
        routes.append(entry)
        assert recommend(routes) == entry["id"]
