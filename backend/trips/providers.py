import json
import os
from hashlib import sha256

import httpx
from django.core.cache import cache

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


def alternatives(origin: dict, destination: dict) -> list[dict]:
    request = {
        "locations": [
            {"lat": p["lat"], "lon": p["lng"]} for p in (origin, destination)
        ],
        "costing": "truck",
        "units": "kilometers",
        "alternates": 2,
    }
    data = fetch(ROUTER, {"json": json.dumps(request, separators=(",", ":"))})
    unique = {}
    for item in [data, *data.get("alternates", [])]:
        leg = item["trip"]["legs"][0]
        unique.setdefault(leg["shape"], leg)
    return list(unique.values())[:3]
