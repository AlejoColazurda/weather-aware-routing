from bisect import bisect_left
from itertools import batched
from math import isfinite

import httpx

from .providers import FORECAST, fetch
from .risk import classify


def conditions(hourly: dict, stamp: float) -> dict | None:
    hours = hourly["time"]
    end = bisect_left(hours, stamp)
    if end == len(hours) or stamp < hours[0]:
        return None
    start = end if hours[end] == stamp else end - 1
    wind = hourly["wind_speed_10m"]
    rain = hourly["rain"][end]
    snow = hourly["snowfall"][end]
    if any(
        x is None or not isfinite(x) or x < 0
        for x in (wind[start], wind[end], rain, snow)
    ):
        return None
    # Wind is instantaneous. Precipitation totals cover the preceding hour.
    fraction = (stamp - hours[start]) / 3600
    mph = wind[start] + fraction * (wind[end] - wind[start])
    return {"windMph": mph, "rainInPerHour": rain, "snowInPerHour": snow}


def risk_at(hourly, stamp, load):
    weather = conditions(hourly, stamp)
    if weather is None:
        return None
    return classify(
        weather["windMph"], weather["rainInPerHour"], weather["snowInPerHour"], load
    ).name


def enrich(
    points: list[dict], load: float, forecast_start: float | None = None
) -> None:
    groups = {}
    for p in points:
        p.update(weather=None, risk=None)
        key = (round(p["lat"], 5), round(p["lng"], 5))
        groups.setdefault(key, []).append(p)
    for batch in batched(groups, 40):
        params = {
            "latitude": ",".join(str(k[0]) for k in batch),
            "longitude": ",".join(str(k[1]) for k in batch),
            "hourly": "wind_speed_10m,rain,snowfall",
            "wind_speed_unit": "mph",
            "precipitation_unit": "inch",
            "timeformat": "unixtime",
            "timezone": "GMT",
            "forecast_days": 7,
        }
        try:
            data = fetch(FORECAST, params)
            rows = data if isinstance(data, list) else [data]
            if len(rows) != len(batch):
                continue
            for key, row in zip(batch, rows, strict=True):
                if forecast_start is not None:
                    timeline = []
                    for hour in range(49):
                        sample = conditions(row["hourly"], forecast_start + 3600 * hour)
                        timeline.append(round(sample["windMph"], 2) if sample else None)
                    for p in groups[key]:
                        p["hourlyWindMph"] = timeline
                for p in groups[key]:
                    weather = conditions(row["hourly"], p["eta"].timestamp())
                    if forecast_start is not None:
                        p["_later"] = [
                            risk_at(
                                row["hourly"], p["eta"].timestamp() + 3600 * hour, load
                            )
                            for hour in range(1, 49)
                        ]
                    if weather:
                        p.update(
                            weather=weather,
                            risk=classify(
                                weather["windMph"],
                                weather["rainInPerHour"],
                                weather["snowInPerHour"],
                                load,
                            ).name,
                        )
        except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError):
            # Remaining points keep their explicit unknown status.
            continue
