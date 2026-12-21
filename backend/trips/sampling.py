"""Interpolate time within each maneuver by distance along its polyline."""

from bisect import bisect_right
from datetime import datetime, timedelta
from itertools import accumulate, pairwise
from math import asin, cos, radians, sin, sqrt

import polyline

KM_PER_MILE = 1.609344


def arc(a, b):
    x, y = map(radians, a)
    u, v = map(radians, b)
    h = sin((v - y) / 2) ** 2 + cos(y) * cos(v) * sin((u - x) / 2) ** 2
    return 2 * asin(sqrt(min(1, h)))


def sample(leg: dict, departure: datetime, interval: int) -> dict:
    coords = polyline.decode(leg["shape"], precision=6, geojson=True)
    distance = leg["summary"]["length"] / KM_PER_MILE
    seconds = leg["summary"]["time"]
    if distance <= 0 or len(coords) < 2 or interval <= 0:
        raise ValueError("Empty route")
    lengths = [0.0]
    times = [0.0]
    vertices = [coords[0]]
    for m in leg["maneuvers"]:
        path = coords[m["begin_shape_index"] : m["end_shape_index"] + 1]
        if len(path) < 2:
            continue
        cumulative = list(accumulate(arc(a, b) for a, b in pairwise(path)))
        if not cumulative[-1]:
            continue
        start, elapsed = lengths[-1], times[-1]
        for point, offset in zip(path[1:], cumulative):
            fraction = offset / cumulative[-1]
            vertices.append(point)
            lengths.append(start + m["length"] * fraction)
            times.append(elapsed + m["time"] * fraction)
    if lengths[-1] <= 0 or times[-1] <= 0:
        raise ValueError("Missing maneuver data")

    # Reconcile provider rounding against the authoritative trip totals.
    def checkpoint(mile):
        target = lengths[-1] * (mile / distance)
        i = bisect_right(lengths, target)
        if mile == distance:
            (lng, lat), delay = coords[-1], seconds
        elif mile == 0:
            (lng, lat), delay = coords[0], 0
        else:
            f = (target - lengths[i - 1]) / (lengths[i] - lengths[i - 1])
            x, y = vertices[i - 1]
            u, v = vertices[i]
            lng = x + (u - x) * f
            lat = y + (v - y) * f
            delay = (times[i - 1] + f * (times[i] - times[i - 1])) * seconds / times[-1]
        return {
            "lng": lng,
            "lat": lat,
            "mile": mile,
            "eta": departure + timedelta(seconds=delay),
        }

    points = [checkpoint(0)]
    while points[-1]["mile"] + interval < distance - 1e-8:
        points.append(checkpoint(points[-1]["mile"] + interval))
    points.append(checkpoint(distance))
    return {
        "segmented": leg.get("segmented", False),
        "hasToll": leg["summary"].get("has_toll"),
        "distanceMiles": distance,
        "durationSeconds": seconds,
        "geometry": {"type": "LineString", "coordinates": coords},
        "checkpoints": points,
    }


def itinerary(legs, order, departure, interval):
    """Each stop is a checkpoint. Restart the spacing on the next leg."""
    coords, points, visits = [], [], []
    miles = seconds = 0.0
    for leg, place in zip(legs, order, strict=True):
        part = sample(leg, departure + timedelta(seconds=seconds), interval)
        geometry = part["geometry"]["coordinates"]
        coords.extend(
            geometry[1:] if coords and coords[-1] == geometry[0] else geometry
        )
        for point in part["checkpoints"][1 if points else 0 :]:
            point["mile"] += miles
            points.append(point)
        miles += part["distanceMiles"]
        seconds += part["durationSeconds"]
        visits.append(
            {"place": place, "eta": points[-1]["eta"], "hasToll": part["hasToll"]}
        )
    flags = [v["hasToll"] for v in visits]
    return {
        "geometry": {"type": "LineString", "coordinates": coords},
        "distanceMiles": miles,
        "durationSeconds": seconds,
        "checkpoints": points,
        "visits": visits,
        "segmented": any(leg.get("segmented") for leg in legs),
        "hasToll": True if any(flags) else None if None in flags else False,
    }
