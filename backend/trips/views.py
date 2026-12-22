from datetime import UTC
from itertools import permutations
from math import isfinite

import httpx
from django.utils.dateparse import parse_datetime
from rest_framework import serializers
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .long_routes import DistanceLimit
from .providers import GEOCODE, alternatives, fetch, via
from .risk import departure_window, recommend, summarize
from .sampling import itinerary, sample
from .selection import select_routes
from .weather import enrich


class Location(serializers.Serializer):
    lat = serializers.FloatField(min_value=-90, max_value=90)
    lng = serializers.FloatField(min_value=-180, max_value=180)

    def validate(self, attrs):
        if not all(map(isfinite, attrs.values())):
            raise serializers.ValidationError("Invalid coordinates.")
        return attrs


class Trip(serializers.Serializer):
    stops = Location(many=True, max_length=2, required=False, default=list)
    optimizeOrder = serializers.BooleanField(default=False)
    includeForecast = serializers.BooleanField(default=False)
    origin = Location()
    destination = Location()
    departureTime = serializers.CharField(max_length=64)
    loadWeightLbs = serializers.FloatField(min_value=0)
    samplingIntervalMiles = serializers.ChoiceField(choices=[10, 25, 50])

    def validate_loadWeightLbs(self, value):
        if not isfinite(value):
            raise serializers.ValidationError("Invalid weight.")
        return value

    def validate_departureTime(self, value):
        try:
            dt = parse_datetime(value)
            if dt and dt.tzinfo:
                return dt.astimezone(UTC)
        except (ValueError, OverflowError):
            pass
        raise serializers.ValidationError("Include an ISO 8601 time and UTC offset.")

    def validate(self, attrs):
        places = [attrs["origin"], *attrs["stops"], attrs["destination"]]
        if len({(p["lat"], p["lng"]) for p in places}) != len(places):
            raise serializers.ValidationError("Choose distinct locations.")
        return attrs


def provider_error(exc, service):
    if isinstance(exc, httpx.TimeoutException):
        return Response(
            {"code": "TIMEOUT", "detail": f"{service} timed out."}, status=504
        )
    if isinstance(exc, httpx.HTTPStatusError) and exc.response.status_code == 429:
        return Response(
            {"code": "RATE_LIMIT", "detail": f"{service} is rate limited."}, status=429
        )
    return Response(
        {"code": "UNAVAILABLE", "detail": f"{service} unavailable."}, status=502
    )


def addresses(query: str) -> list[dict]:
    data = fetch(
        "https://photon.komoot.io/api/", {"q": query, "limit": 7, "lang": "en"}
    )
    results = []
    for feature in data["features"]:
        props = feature["properties"]
        lng, lat = feature["geometry"]["coordinates"]
        street = " ".join(filter(None, [props.get("housenumber"), props.get("street")]))
        fields = [
            props.get("name"),
            street,
            props.get("city"),
            props.get("state"),
            props.get("country"),
        ]
        label = ", ".join(dict.fromkeys(filter(None, fields)))
        results.append({"label": label, "lat": lat, "lng": lng, "timezone": None})
    return results


@api_view(["GET"])
def search(request):
    query = request.query_params.get("q", "").strip()
    if not 2 <= len(query) <= 100:
        return Response({"detail": "Enter 2 to 100 characters."}, status=400)
    try:
        if any(c.isdigit() for c in query) or "," in query:
            return Response(addresses(query))
        rows = fetch(GEOCODE, {"name": query, "count": 7, "language": "en"}).get(
            "results", []
        )
        if not rows:
            return Response(addresses(query))
        return Response(
            [
                {
                    "label": ", ".join(
                        filter(None, [r["name"], r.get("admin1"), r.get("country")])
                    ),
                    "lat": r["latitude"],
                    "lng": r["longitude"],
                    "timezone": r.get("timezone"),
                }
                for r in rows
            ]
        )
    except (httpx.HTTPError, KeyError, ValueError, TypeError, AttributeError) as exc:
        return provider_error(exc, "Location lookup")


@api_view(["POST"])
def analyze(request):
    serializer = Trip(data=request.data)
    serializer.is_valid(raise_exception=True)
    d = serializer.validated_data
    warnings = []
    limited = False
    try:
        if d["stops"]:
            destinations = [*d["stops"], d["destination"]]
            fixed = tuple(range(len(destinations)))
            orders = list(permutations(fixed)) if d["optimizeOrder"] else [fixed]
            routes = []
            completed = 0
            for order in orders:
                try:
                    paths = via([d["origin"], *(destinations[i] for i in order)])
                    plans = [
                        itinerary(
                            legs, order, d["departureTime"], d["samplingIntervalMiles"]
                        )
                        for legs in paths
                    ]
                except DistanceLimit:
                    limited = True
                    continue
                except httpx.HTTPStatusError as exc:
                    if exc.response.status_code not in (400, 404):
                        raise
                    continue
                completed += 1
                routes.extend(plans)
            if not routes:
                if limited:
                    raise DistanceLimit
                return Response(
                    {"code": "NO_ROUTE", "detail": "No feasible order."}, status=422
                )
            if limited:
                warnings.append("DISTANCE_LIMIT")
            if completed < len(orders):
                warnings.append("INCOMPLETE_ORDERS")
        else:
            legs = alternatives(d["origin"], d["destination"])
            routes = [
                sample(leg, d["departureTime"], d["samplingIntervalMiles"])
                for leg in legs
            ]
    except DistanceLimit:
        return Response(
            {
                "code": "DISTANCE_LIMIT",
                "detail": "Cannot split this long route. Add an intermediate stop.",
            },
            status=422,
        )
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code in (400, 404):
            return Response(
                {"code": "NO_ROUTE", "detail": "No truck route for these locations."},
                status=422,
            )
        return provider_error(exc, "Routing provider")
    except (
        httpx.HTTPError,
        KeyError,
        ValueError,
        IndexError,
        TypeError,
        AttributeError,
    ) as exc:
        return provider_error(exc, "Routing provider")
    points = [p for r in routes for p in r["checkpoints"]]
    start = d["departureTime"].timestamp() if d["includeForecast"] else None
    enrich(points, d["loadWeightLbs"], start)
    for r in routes:
        r.update(summarize(r["checkpoints"]))
    routes = select_routes(routes)
    if any(r.get("segmented") for r in routes):
        warnings.append("SEGMENTED_ROUTE")
    if len(routes) < 3:
        warnings.append("FEWER_THAN_THREE_ROUTES")
    if any(r["unknownMiles"] > 0 for r in routes):
        warnings.append("INCOMPLETE_WEATHER")
    for i, r in enumerate(routes, 1):
        r["id"] = f"route_{i}"
        if d["includeForecast"]:
            r["departureWindow"] = departure_window(r)
        r["arrivalTime"] = r["checkpoints"][-1]["eta"]
    best = recommend(routes)
    if best is None:
        warnings.append("NO_ELIGIBLE_ROUTE")
    return Response(
        {"routes": routes, "recommendedRouteId": best, "warnings": warnings}
    )
