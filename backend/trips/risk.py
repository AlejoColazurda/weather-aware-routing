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

    def rank(r):
        return (
            r["riskMiles"]["SEVERE"],
            r["riskMiles"]["HIGH"],
            r["averageRisk"],
            r["durationSeconds"],
        )

    return min(eligible, key=rank)["id"] if eligible else None
