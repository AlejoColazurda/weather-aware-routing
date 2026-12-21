"""Risk policy. Measurements use mph, inches/hour and pounds."""

import itertools
from bisect import bisect_right
from enum import IntEnum
from math import isfinite


class Risk(IntEnum):
    LOW = 0
    MODERATE = 1
    HIGH = 2
    SEVERE = 3
    NO_TRAVEL = 4


def classify(wind: float, rain: float, snow: float, load: float) -> Risk:
    if any(not isfinite(x) or x < 0 for x in (wind, rain, snow, load)):
        raise ValueError("Expected finite, nonnegative measurements")
    wind_level = bisect_right((25, 35, 45, 55), wind)
    if wind >= 45 and load > 30000:
        return Risk.NO_TRAVEL
    if wind >= 35 and load > 40000:
        wind_level = max(wind_level, Risk.SEVERE)
    rain_level = 4 if rain > 1 else bisect_right((0.1, 0.25, 0.5), rain)
    snow_level = 4 if snow > 3 else bisect_right((0.5, 1, 2), snow)
    return Risk(max(wind_level, rain_level, snow_level))


def summarize(points: list[dict]) -> dict:
    miles = {level.name: 0.0 for level in Risk}
    unknown = 0.0
    for left, right in itertools.pairwise(points):
        length = right["mile"] - left["mile"]
        if not left["risk"] or not right["risk"]:
            unknown += length
        else:
            level = max(Risk[left["risk"]], Risk[right["risk"]])
            miles[level.name] += length
    total = sum(miles.values())
    average = (
        sum(miles[level.name] * level.value for level in Risk) / total
        if total and not unknown
        else None
    )
    return {"riskMiles": miles, "unknownMiles": unknown, "averageRisk": average}


def recommend(routes: list[dict]) -> str | None:
    eligible = [
        r
        for r in routes
        if r["averageRisk"] is not None and not r["riskMiles"]["NO_TRAVEL"]
    ]

    return min(eligible, key=rank)["id"] if eligible else None


def rank(r):
    return (
        r["riskMiles"]["SEVERE"],
        r["riskMiles"]["HIGH"],
        r["averageRisk"],
        r["durationSeconds"],
    )


def departure_window(route):
    """Reuse the route geometry and shift every ETA by the same whole hours."""
    points = route["checkpoints"]
    later = [p.pop("_later", None) for p in points]
    best = None
    available = 0
    for hour in range(49):
        risks = [
            p["risk"] if not hour else values[hour - 1] if values else None
            for p, values in zip(points, later, strict=True)
        ]
        if None in risks:
            continue
        available += 1
        if "NO_TRAVEL" in risks:
            continue
        summary = summarize(
            [
                {"mile": p["mile"], "risk": risk}
                for p, risk in zip(points, risks, strict=True)
            ]
        )
        candidate = {
            **summary,
            "durationSeconds": route["durationSeconds"],
            "delayHours": hour,
        }
        if best is None or rank(candidate) < rank(best):
            best = candidate
    return {"completeHours": available, "best": best}
