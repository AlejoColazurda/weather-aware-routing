# Weather-aware routing

Django REST backend for comparing truck routes by forecast exposure at estimated arrival times. The React map and the 48-hour heatmap are planned separately.

## Local development

Use Python 3.12 and [uv](https://docs.astral.sh/uv/). Run from the repository root.

```sh
uv venv --python 3.12
uv pip install -r requirements.txt
uv run --no-project python backend/manage.py check
uv run --no-project python -m pytest -q
uv run --no-project ruff check backend
uv run --no-project python backend/manage.py runserver
```

Local defaults require no API keys or database migrations. Export settings from .env.example in the process environment to override them. The app generates a temporary Django secret if none is provided. Set a stable private secret and explicit allowed hosts before hosting.

## Example requests

GET /api/v1/locations/search?q=Chicago returns up to seven places with label, lat, lng and optional timezone. Queries with digits or commas and empty city results use Photon. Its timezone is null. Supply an explicit UTC offset when planning a trip.

POST /api/v1/trips/analyze accepts JSON. Replace the sample time with an upcoming departure within the forecast window.

```json
{
  "origin": {"lat": 41.8781, "lng": -87.6298},
  "destination": {"lat": 32.7767, "lng": -96.797},
  "departureTime": "2026-12-22T08:00:00-06:00",
  "loadWeightLbs": 35000,
  "samplingIntervalMiles": 25
}
```

The response includes routes, recommendedRouteId and warnings. Each route includes a GeoJSON LineString in longitude/latitude order, distanceMiles, durationSeconds, arrivalTime, checkpoints, riskMiles, unknownMiles and averageRisk. Each checkpoint includes its mile marker, coordinates, UTC ETA, weather and risk. Invalid inputs return 400, unroutable pairs can return 422 and upstream routing failures return 502.

## Decisions and limits

1. Valhalla requests a truck profile and two alternatives. Identical shapes are deduplicated. FEWER_THAN_THREE_ROUTES reports limited coverage. Cargo weight affects risk only. The routing profile uses default vehicle specifications. ETAs exclude breaks.
2. Sampling follows the decoded six-decimal polyline. Within each maneuver, elapsed time is proportional to distance along the shape. Checkpoints include both endpoints and every 10, 25 or 50 miles.
3. Forecasts use UTC hourly data for seven calendar days starting today. Requests group coordinates rounded to five decimals in batches of 40. Django caches provider responses locally for 15 minutes. Wind is interpolated between adjacent hours. Rain and snowfall use the hour ending at or immediately after the ETA.
4. The highest condition or load severity wins. Shared precipitation boundaries use the higher level except that exactly 1 inch of rain or 3 inches of snow per hour remains Severe. Load thresholds are strict. Each segment inherits the worse endpoint. Average risk weights levels 0 through 4 by miles.
5. Missing forecasts produce INCOMPLETE_WEATHER. Affected segments count as unknown. Routes with any unknown or No Travel miles are ineligible. Remaining routes are ordered by Severe miles, High miles, average risk and travel seconds. NO_ELIGIBLE_ROUTE means recommendedRouteId is null.

This prototype uses shared public endpoints. Confirm quotas and usage terms before public deployment. Location queries and coordinates go to external providers. Use synthetic examples for evaluation.

Routing and address data from [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) via [Valhalla](https://valhalla.github.io/valhalla/) and [Photon](https://photon.komoot.io/). Weather and city search from [Open-Meteo](https://open-meteo.com/) and [GeoNames](https://www.geonames.org/).
