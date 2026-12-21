"""Pick internal road points from a coarse guide, never use it for truck directions."""

import os
from itertools import pairwise

import polyline

from .sampling import arc

GUIDE = os.getenv("ROUTE_GUIDE_URL", "https://router.project-osrm.org/route/v1/driving")
MAX_PARTS = 8


class DistanceLimit(Exception):
    """The truck router rejected the distance and no continuous split was found."""


def road_points(origin, destination, fetch):
    if not GUIDE:
        raise DistanceLimit
    ends = ";".join(f"{p['lng']:.2f},{p['lat']:.2f}" for p in (origin, destination))
    result = fetch(
        f"{GUIDE.rstrip('/')}/{ends}",
        {"overview": "simplified", "geometries": "geojson", "steps": "false"},
    )
    coords = result["routes"][0]["geometry"]["coordinates"]
    if len(coords) < 3:
        raise DistanceLimit
    coords[0], coords[-1] = [(p["lng"], p["lat"]) for p in (origin, destination)]
    cuts = [0, len(coords) - 1]
    # The router checks straight-line distance. Leave a margin below 1,500 km.
    while True:
        for i, (a, b) in enumerate(pairwise(cuts)):
            if len(cuts) > 2 and arc(coords[a], coords[b]) * 6371 <= 1400:
                continue
            if b - a < 2 or len(cuts) > MAX_PARTS:
                raise DistanceLimit
            mid = min(
                range(a + 1, b),
                key=lambda k: max(arc(coords[a], coords[k]), arc(coords[k], coords[b])),
            )
            cuts.insert(i + 1, mid)
            break
        else:
            return [{"lng": coords[k][0], "lat": coords[k][1]} for k in cuts]


def join_legs(legs):
    """Merge before sampling so internal cuts never become user stops or reset mileage."""
    path, maneuvers = [], []
    for leg in legs:
        shape = polyline.decode(leg["shape"], precision=6)
        if len(shape) < 2 or (path and path[-1] != shape[0]):
            raise DistanceLimit
        offset = max(0, len(path) - 1)
        path.extend(shape[1:] if path else shape)
        for m in leg["maneuvers"]:
            maneuvers.append(
                {
                    **m,
                    "begin_shape_index": offset + m["begin_shape_index"],
                    "end_shape_index": offset + m["end_shape_index"],
                }
            )
    flags = [leg["summary"].get("has_toll") for leg in legs]
    summary = {
        field: sum(leg["summary"][field] for leg in legs)
        for field in ("length", "time")
    }
    summary["has_toll"] = True if any(flags) else None if None in flags else False
    return {
        "shape": polyline.encode(path, precision=6),
        "maneuvers": maneuvers,
        "summary": summary,
        "segmented": True,
    }
