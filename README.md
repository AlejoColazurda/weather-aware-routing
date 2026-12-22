# Weather-aware routing

Wayline compares truck routes using weather at estimated arrival times. The React and Tailwind interface displays MapLibre routes, checkpoints and hourly wind along the trip corridor.
Visit the App! [wayline](https://wayline-trucking.vercel.app)
## Local development

Use Python 3.12 and [uv](https://docs.astral.sh/uv/). Run from the repository root.

```sh
uv venv --python 3.12
uv pip install -r requirements.txt
uv run --no-project python backend/manage.py check
uv run --no-project python -m pytest -q
uv run --no-project ruff check backend
uv run --no-project python backend/manage.py runserver 127.0.0.1:8073
```

Local defaults require no API keys or database migrations. Export settings from .env.example in the process environment to override them. The app generates a temporary Django secret if none is provided. Set a stable private secret and explicit allowed hosts before hosting.

### Web app

With Django running, open another terminal with Node 22.12+ or Node 24.

```sh
cd frontend
npm ci
npm run dev -- --host 127.0.0.1
```

Open http://127.0.0.1:5173. Confirm language, distance and load units once. The three-second welcome draws the route logo. Preferences are stored in localStorage under `wayline` for this browser and origin. Settings can be changed later. Clearing site data or using another browser will show setup again.

Origin and destination start empty. Choose search results for both locations, enter the cargo weight and a departure in the browser's local time zone. Unit switches in the planner convert the display while preserving the original load in pounds. Metric spacing corresponds to 10, 25 and 50 miles. Only submitted trips generate routes. The menu contains preferences and CSV export. Auto theme uses local time before planning and solar elevation at the selected origin after analysis. Fuel units are a preference only.

Go starts live location on an eligible route. Stop ends the watch and removes the truck. The marker uses the device's position, including when off route. Updates require at least 10 meters of displacement and account for reported accuracy. Readings older than 30 seconds or with uncertainty above 100 meters are ignored. The marker expires after a minute without a usable reading. There is no turn-by-turn guidance.

Location access is optional and requires localhost or HTTPS and browser permission. The map locator starts and stops a browser watch. The planner can capture a single position as the origin. A trip keeps that origin until edited, and the app sends it to the routing API only when submitting the plan. Live positions are held in memory. Map tiles reflect the visible area.

Settings → Route weather controls sampling. The default is 25 miles. A changed interval applies to the next analysis. Trip → Route weather shows arrival forecasts by distance. Wind → Show risk by location reveals the optional sampled risk layer. User-entered stops are separate from these automatic calculations.

### Departure comparison

Open Trip → Best departure time to compare the selected departure and the next 48 hourly offsets for this route. Each ETA shifts by the delay. The comparison reuses the original forecast and load rules, skips incomplete and No Travel options, and ranks the rest by severe miles, high miles and average risk. Ties go to the earliest departure. Recalculating requests a fresh analysis for all routes and may select a different route. The map timeline changes only the wind display. Starting GPS from Go requires confirmation for severe risk.

### Vercel configuration

The repository root contains the Vite build configuration for Vercel. The two Python entry points under `api/v1` use Django WSGI. Use the repository root with the Other preset, set a private `DJANGO_SECRET_KEY` in the target environment and include any custom domain in `ALLOWED_HOSTS`. Vercel host variables are recognized automatically. The shared public routing and forecast providers have usage limits. Verify large trip response sizes and timeouts before enabling public traffic.

### Weather notifications

The selected route shows a warning for its worst High, Severe or No Travel stretch. Consecutive risky samples form one stretch. Live location uses a 10-mile approach window. GPS matching estimates progress within 500 meters of the planned route and can be ambiguous on overlapping roads. Warnings use the forecast from the last analysis. They do not refresh weather or track the vehicle with the app closed.

Sound is enabled by default after user interaction. Settings allows muting and testing the chime. System notifications require permission, HTTPS or localhost and browser support. The service worker displays locally triggered notifications. Run `node --test tests/*.test.js` in frontend for warning and motion tests.

### Optional stops

Add up to two intermediate stops before the destination. The default keeps their order. Enable Compare visit orders to keep the origin fixed and evaluate every ordering of the remaining two or three destinations. The final stop can change. For each order the app evaluates compatible truck itineraries with the same weather ranking as a direct trip. It displays up to three distinct routes across the orders evaluated. It assumes constant load and no dwell time. Checkpoint spacing restarts at each stop. Toll indicators refer to provider-reported road segments, without toll prices or booth locations.

In the analysis request, pass `stops` as an array of coordinate objects and `optimizeOrder` as a boolean. The response's `visits` entries contain an arrival time, an inbound toll flag and a zero-based index into the stops followed by the destination. An incomplete set of feasible orders triggers INCOMPLETE_ORDERS.

Run `npm run build` to compile and `npm run preview` to test the bundle. Both Vite commands proxy /api to port 8073. A deployed frontend needs an equivalent same-origin reverse proxy. Use a production tile provider before scaling beyond local evaluation. Map tiles © OpenStreetMap contributors.

The client requests `includeForecast: true` to include 49 hourly wind readings per checkpoint, beginning at departure. Missing hours are null. The wind overlay interpolates local checkpoint values for display. It is not a radar feed. The time slider operates locally and leaves the ETA-based recommendation unchanged. Rain and snow are shown at each checkpoint's ETA.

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

The response includes routes, recommendedRouteId and warnings. Each route includes a GeoJSON LineString in longitude/latitude order, distanceMiles, durationSeconds, arrivalTime, checkpoints, riskMiles, unknownMiles and averageRisk. Each checkpoint includes its mile marker, coordinates, UTC ETA, weather and risk. Invalid inputs return 400, unroutable pairs can return 422 and upstream routing failures return 502. The API distinguishes NO_ROUTE and DISTANCE_LIMIT (422), RATE_LIMIT (429), TIMEOUT (504) and UNAVAILABLE (502).

When Valhalla reports distance error 154, Wayline first tries individual user-defined legs. For an oversized leg it sends only the two endpoints rounded to two decimal places to [OSRM](https://project-osrm.org/) for a coarse road corridor. Set ROUTE_GUIDE_URL to a compatible driving endpoint or an empty string to disable this fallback. Wayline chooses up to eight sections and requests each with Valhalla's truck profile. Only matching endpoints are joined. The result carries SEGMENTED_ROUTE and preserves sampling across joins. Each leg requests the primary truck path and up to two alternatives. At each join, the search retains up to nine fastest compatible combinations to bound memory and provider requests. This can miss better weather on longer combinations. The complete candidates are ranked by forecast and load, with blocked or incomplete options last. A route sharing at least 97% of the longer path's distance on identical directed road segments with a higher-ranked route is omitted. FEWER_THAN_THREE_ROUTES indicates that fewer than three distinct routes remain. The public services are for testing. Use dedicated services for production.

## Decisions and limits

1. Valhalla requests a truck profile and two alternatives. Identical shapes are deduplicated. FEWER_THAN_THREE_ROUTES reports limited coverage. Cargo weight affects risk only. The routing profile uses default vehicle specifications. ETAs exclude breaks.
2. Sampling follows the decoded six-decimal polyline. Within each maneuver, elapsed time is proportional to distance along the shape. Checkpoints include both endpoints and every 10, 25 or 50 miles.
3. Forecasts use UTC hourly data for seven calendar days starting today. Requests group coordinates rounded to five decimals in batches of 40. Django caches provider responses locally for 15 minutes. Wind is interpolated between adjacent hours. Rain and snowfall use the hour ending at or immediately after the ETA.
4. The highest condition or load severity wins. Shared precipitation boundaries use the higher level except that exactly 1 inch of rain or 3 inches of snow per hour remains Severe. Load thresholds are strict. Each segment inherits the worse endpoint. Average risk weights levels 0 through 4 by miles.
5. Missing forecasts produce INCOMPLETE_WEATHER. Affected segments count as unknown. Routes with any unknown or No Travel miles are ineligible. Remaining routes are ordered by Severe miles, High miles, average risk and travel seconds. NO_ELIGIBLE_ROUTE means recommendedRouteId is null.

This prototype uses shared public endpoints. Confirm quotas and usage terms before public deployment. Location queries and coordinates go to external providers. Use synthetic examples for evaluation.

Routing and address data from [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) via [Valhalla](https://valhalla.github.io/valhalla/) and [Photon](https://photon.komoot.io/). Weather and city search from [Open-Meteo](https://open-meteo.com/) and [GeoNames](https://www.geonames.org/).
