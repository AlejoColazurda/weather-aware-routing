import json
import os
from hashlib import sha256
from itertools import pairwise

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


def _long_leg(origin, destination):
    try:
        locations = road_points(origin, destination, fetch)
        legs = []
        start = origin
        for end in locations[1:]:
            leg = _truck([start, end])["trip"]["legs"][0]
            legs.append(leg)
            # Reuse the exact road coordinate snapped by the truck router.
            lat, lng = polyline.decode(leg["shape"], precision=6)[-1]
            start = {"lat": lat, "lng": lng}
        return join_legs(legs)
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code in (400, 404):
            raise DistanceLimit from exc
        raise


def alternatives(origin: dict, destination: dict) -> list[dict]:
    try:
        data = _truck([origin, destination], 2)
    except DistanceLimit:
        return [_long_leg(origin, destination)]
    unique = {}
    for item in [data, *data.get("alternates", [])]:
        leg = item["trip"]["legs"][0]
        unique.setdefault(leg["shape"], leg)
    return list(unique.values())[:3]


def via(locations: list[dict]) -> list[dict]:
    try:
        data = _truck(locations)
    except DistanceLimit:
        if len(locations) > 2:
            return [via([a, b])[0] for a, b in pairwise(locations)]
        return [_long_leg(*locations)]
    legs = data["trip"]["legs"]
    if len(legs) != len(locations) - 1:
        raise ValueError("Missing route leg")
    return legs
