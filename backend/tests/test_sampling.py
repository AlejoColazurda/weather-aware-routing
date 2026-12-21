from datetime import UTC, datetime

import polyline
import pytest
from trips.sampling import KM_PER_MILE, sample


def leg():
    return {
        "shape": polyline.encode(
            [(40, -90), (40, -89.5), (40, -89), (40, -88)], precision=6
        ),
        "summary": {"length": 60 * KM_PER_MILE, "time": 4800},
        "maneuvers": [
            {
                "begin_shape_index": 0,
                "end_shape_index": 2,
                "length": 20 * KM_PER_MILE,
                "time": 2400,
            },
            {
                "begin_shape_index": 2,
                "end_shape_index": 3,
                "length": 40 * KM_PER_MILE,
                "time": 2400,
            },
        ],
    }


@pytest.mark.parametrize("interval", [10, 25, 50])
def test_eta(interval):
    departure = datetime(2026, 12, 21, 23, 50, tzinfo=UTC)
    points = sample(leg(), departure, interval)["checkpoints"]
    assert [p["mile"] for p in points] == pytest.approx([*range(0, 60, interval), 60])
    for p in points:
        mile = p["mile"]
        assert (p["eta"] - departure).total_seconds() == pytest.approx(
            min(mile, 20) * 120 + max(0, mile - 20) * 60
        )
    assert points[-1]["lng"] == -88
    assert points[-1]["eta"].day == 22
