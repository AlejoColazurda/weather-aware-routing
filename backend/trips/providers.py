import json
import os
from hashlib import sha256

import httpx
import polyline
from django.core.cache import cache

from .long_routes import DistanceLimit, join_legs, road_points

ROUTER = os.getenv("VALHALLA_URL", "https://valhalla1.openstreetmap.de/route")
FORECAST = "https://api.open-meteo.com/v1/forecast"
GEOCODE = "https://geocoding-api.open-meteo.com/v1/search"


def fetch(url: str, params: dict) -> dict | list:
    key = sha256(json.dumps([url, params], sort_keys=True).encode()).hexdigest()
    data = cache.get(key)
    if data is None:
        response = httpx.get(
            url,
            params=params,
            timeout=15,
            headers={
                "User-Agent": "WeatherAwareRouting/1.0 (github.com/AlejoColazurda/weather-aware-routing)"
            },
        )
        response.raise_for_status()
        data = response.json()
        cache.set(key, data, 900)
    return data


def _truck(locations, alternates=0):
    request = {
        "locations": [{"lat": p["lat"], "lon": p["lng"]} for p in locations],
        "costing": "truck",
        "units": "kilometers",
    }
    if alternates:
        request["alternates"] = alternates
    try:
        return fetch(ROUTER, {"json": json.dumps(request, separators=(",", ":"))})
    except httpx.HTTPStatusError as exc:
        if (
            exc.response.status_code == 400
            and exc.response.json().get("error_code") == 154
        ):
            raise DistanceLimit from exc
        raise


# Bound the number of full geometries before weather sampling on multi-leg trips.
MAX_CANDIDATES = 9


def _options(origin, destination):
    data = _truck([origin, destination], 2)
    unique = {}
    for item in [data, *data.get("alternates", [])]:
        leg = item["trip"]["legs"][0]
        unique.setdefault(leg["shape"], leg)
    return list(unique.values())[:3]


def _combine(locations, request):
    """Extend only paths whose snapped ends match the next truck leg exactly."""
    paths = [((), None, 0)]
    for end in locations[1:]:
        choices = {}
        extended = []
        failure = None
        for prefix, anchor, duration in paths:
            if anchor not in choices:
                start = (
                    locations[0]
                    if anchor is None
                    else {"lat": anchor[0], "lng": anchor[1]}
                )
                choices[anchor] = []
                try:
                    legs = request(start, end)
                except (DistanceLimit, httpx.HTTPStatusError) as exc:
                    if isinstance(
                        exc, httpx.HTTPStatusError
                    ) and exc.response.status_code not in (400, 404):
                        raise
                    failure = exc
                    continue
                for leg in legs:
                    coords = polyline.decode(leg["shape"], precision=6)
                    if len(coords) >= 2 and (anchor is None or coords[0] == anchor):
                        choices[anchor].append((leg, coords[-1]))
            for leg, finish in choices[anchor]:
                extended.append(
                    (prefix + (leg,), finish, duration + leg["summary"]["time"])
                )
        if not extended:
            if failure:
                raise failure
            raise DistanceLimit
        paths = sorted(extended, key=lambda x: x[2])[:MAX_CANDIDATES]
    return [legs for legs, _, _ in paths]


def alternatives(origin: dict, destination: dict) -> list[dict]:
    try:
        return _options(origin, destination)
    except DistanceLimit:
        try:
            locations = road_points(origin, destination, fetch)
            return [join_legs(path) for path in _combine(locations, _options)]
        except httpx.HTTPStatusError as exc:
            if exc.response.status_code in (400, 404):
                raise DistanceLimit from exc
            raise


def via(locations: list[dict]) -> list[tuple]:
    try:
        return _combine(locations, alternatives)
    except DistanceLimit:
        # A real stop may be on opposite carriageways. Ask the router for a
        # continuous multi-stop itinerary instead of bridging a gap ourselves.
        legs = _truck(locations)["trip"]["legs"]
        if len(legs) != len(locations) - 1:
            raise ValueError("Missing route leg")
        last = None
        for leg in legs:
            shape = polyline.decode(leg["shape"], precision=6)
            if len(shape) < 2 or (last is not None and last != shape[0]):
                raise DistanceLimit
            last = shape[-1]
        return [tuple(legs)]
