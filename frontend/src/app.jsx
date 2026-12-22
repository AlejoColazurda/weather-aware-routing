import { Departure } from "./Departure";
import { useOnline } from "./network";
import { AlertSettings, Notice, useAlerts } from "./Alerts";
import Welcome from "./Welcome";
import Checkpoints from "./Checkpoints";
import { useLiveLocation } from "./Location";
import React, {
  useState as state,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react";
import { createRoot } from "react-dom/client";
import { Drawer } from "vaul";
import {
  Route,
  Settings,
  ArrowRight,
  Download,
  X,
  CloudSun,
  Clock3,
  Navigation,
  ChevronUp,
  ChevronDown,
  ShieldCheck,
  OctagonX,
  Truck,
  CalendarDays,
  SlidersHorizontal,
  MapPinned,
  ListFilter,
  Menu,
  Pencil,
  Search,
} from "lucide-react";
import SunCalc from "suncalc";
import "@fontsource-variable/public-sans";
import MapView from "./Map";
import { Planner, localTime } from "./Planner";
import "./ui.css";
const snap = ["128px", 0.55, 0.91];
const themeNames = ["auto", "day", "night", "mix"];
const keys = ["LOW", "MODERATE", "HIGH", "SEVERE", "NO_TRAVEL"];
const stored = () => {
  try {
    return JSON.parse(localStorage.getItem("wayline")) || {};
  } catch {
    return {};
  }
};
const initial = {
  a: { label: "" },
  b: { label: "" },
  lb: 0,
  step: 25,
  time: localTime(
    new Date(Math.ceil((Date.now() + 1800000) / 3600000) * 3600000),
  ),
  routes: [],
};
function Entry() {
  const [prefs, finish] = state(() => ({
    theme: "auto",
    lang: "es",
    length: "mi",
    volume: "gal",
    mass: "lb",
    ...stored(),
  }));
  return prefs.configured ? (
    <App initialPrefs={prefs} />
  ) : (
    <Welcome initial={prefs} finish={finish} />
  );
}
function App({ initialPrefs }) {
  const gps = useLiveLocation();
  const [detailsOpen, showDetails] = state(false);
  let [prefs, setPrefs] = state(initialPrefs);
  let { lang, length, volume, mass } = prefs;
  const spacing = [10, 25, 50].includes(prefs.spacing) ? prefs.spacing : 25;
  let t = (es, en) => (lang === "es" ? es : en);
  let [mobile, mobileSet] = state(innerWidth <= 760),
    [index, set] = state(0),
    [h, setH] = state(0),
    [panel, open] = state(""),
    [level, setLevel] = state(snap[0]),
    [on, toggle] = state(true),
    [opacity, setOpacity] = state(76),
    [timeline, expand] = state(false);
  let [trip, update] = state(initial),
    [focus, field] = state(""),
    [point, inspect] = state(null),
    [now, tick] = state(Date.now());
  const dialog = useRef();
  const comparison = useRef(null);
  const scrollToRoutes = useRef(false);
  useEffect(() => {
    if (detailsOpen && scrollToRoutes.current && comparison.current) {
      comparison.current.scrollIntoView({ block: "start" });
      scrollToRoutes.current = false;
    }
  }, [detailsOpen, panel]);
  useEffect(() => {
    // Vaul's non-modal sheet shares the screen with the interactive map.
    if (!mobile) return;
    const root = document.getElementById("root");
    const id = requestAnimationFrame(() => {
      if (root.hasAttribute("data-aria-hidden"))
        root.removeAttribute("aria-hidden");
    });
    return () => cancelAnimationFrame(id);
  }, [mobile, detailsOpen, trip]);
  const night =
    trip.a.lat == null
      ? new Date(now).getHours() < 7 || new Date(now).getHours() >= 19
      : SunCalc.getPosition(new Date(now), trip.a.lat, trip.a.lng).altitude <
        -0.0145;
  const theme =
    prefs.theme === "auto" ? (night ? "night" : "day") : prefs.theme;
  useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 60000);
    const resize = () => mobileSet(innerWidth <= 760);
    window.addEventListener("resize", resize);
    return () => {
      clearInterval(id);
      window.removeEventListener("resize", resize);
    };
  }, []);
  useLayoutEffect(() => {
    document.body.dataset.theme = theme;
    document.documentElement.lang = lang;
    try {
      localStorage.setItem("wayline", JSON.stringify(prefs));
    } catch {}
  }, [prefs, theme]);
  useEffect(() => {
    if (panel) {
      dialog.current.showModal();
      dialog.current.scrollTop = 0;
      if (panel === "edit")
        dialog.current
          .querySelectorAll(
            'input[type="search"],input[type="number"],input[type="datetime-local"]',
          )
          [
            {
              a: 0,
              b: 1 + (trip.stops?.length || 0),
              weight: 2 + (trip.stops?.length || 0),
              time: 3 + (trip.stops?.length || 0),
            }[focus] ?? Number(focus.slice(4)) + 1
          ]?.focus();
    } else dialog.current.close();
  }, [panel]);
  const save = (key, v) => setPrefs({ ...prefs, [key]: v });
  const edit = (key = "a") => {
    field(key);
    open("edit");
  };
  const pick = (i) => {
    showDetails(false);
    set(i);
    inspect(null);
    setLevel(snap[0]);
  };
  function submit(result) {
    update(result);
    pick(
      Math.max(
        0,
        result.routes.findIndex((r) => r.id === result.recommendedRouteId),
      ),
    );
    setH(0);
    open("");
  }
  const r = trip.routes[index],
    start = new Date(trip.time).getTime();
  const title = t("Ruta ", "Route "),
    suffix = t("No viajar", "No travel"),
    labels = t(
      ["Bajo", "Moderado", "Alto", "Severo", suffix, "Sin datos"],
      ["Low", "Moderate", "High", "Severe", suffix, "Unknown"],
    ),
    palette = ["low", "mod", "high", "sev", "stop", "muted"];
  const dist = (x) =>
    +(x * (length === "mi" ? 1 : 1.609344)).toFixed(1) + " " + length;
  const speed = (x) =>
    +(x * (length === "mi" ? 1 : 1.609344)).toFixed(1) +
    (length === "mi" ? " mph" : " km/h");
  const date = (x) =>
    new Intl.DateTimeFormat(t("es-AR", "en-US"), {
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    }).format(new Date(x));
  const time = (x) => {
    const m = Math.round(x.durationSeconds / 60);
    return Math.floor(m / 60) + "h " + (m % 60) + "m";
  };
  const parts = (x) => [...keys.map((k) => x.riskMiles[k]), x.unknownMiles];
  const name = (i) => title + String.fromCharCode(i + 65);
  const blocked = (x) => x.riskMiles.NO_TRAVEL > 0 || x.unknownMiles > 0;
  function csv() {
    let rows = [
      [
        "route",
        "visit_order",
        "tolls",
        "departure_utc",
        "arrival_utc",
        "load_lb",
        "distance_" + length,
        "duration_s",
        "recommended",
        ...keys,
        "unknown",
      ],
      ...trip.routes.map((x, i) => [
        name(i),
        '"Order: ' + sequence(x).replaceAll('"', '""') + '"',
        toll(x),
        new Date(start).toISOString(),
        x.arrivalTime,
        trip.lb,
        dist(x.distanceMiles).split(" ")[0],
        x.durationSeconds,
        x.id === trip.recommendedRouteId,
        ...parts(x).map((n) => dist(n).split(" ")[0]),
      ]),
    ];
    let a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([rows.map((row) => row.join(",")).join("\r\n")], {
        type: "text/csv;charset=utf-8",
      }),
    );
    const city = (place) =>
      short(place)
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 40) || `${place.lat}_${place.lng}`;
    const weight = +load.toFixed(3);
    const date = trip.time.slice(0, 10);
    a.download = `wayline-${city(trip.a)}-${city(last)}-${weight}${mass}-${date}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  let icon = (Icon, name, click, style = "") => (
    <button
      className={"btn " + style}
      title={name}
      aria-label={name}
      onClick={click}
    >
      <Icon size={20} />
    </button>
  );
  let select = (name, key, options, values) => (
    <label className="flex items-center justify-between gap-2 py-2 font-medium text-sm">
      {name}
      <select value={prefs[key]} onChange={(e) => save(key, e.target.value)}>
        {options.map((o, i) => (
          <option key={o} value={values?.[i] || o}>
            {o}
          </option>
        ))}
      </select>
    </label>
  );
  let bar = (p) => (
    <div className="my-3 flex h-2 overflow-hidden rounded-full gap-0.5">
      {p.map((x, i) =>
        x ? (
          <span
            key={i}
            style={{ flex: x, background: "var(--" + palette[i] + ")" }}
          />
        ) : null,
      )}
    </div>
  );

  const badge = (x) => (
    <span
      className="flex items-center gap-1 text-xs font-bold"
      style={{ color: blocked(x) ? "var(--stop)" : "var(--action)" }}
    >
      {x.id === trip.recommendedRouteId ? (
        <>
          <ShieldCheck size={15} />
          {t("Recomendada", "Recommended")}
        </>
      ) : blocked(x) ? (
        <>
          <OctagonX size={15} />
          {x.riskMiles.NO_TRAVEL ? suffix : labels[5]}
        </>
      ) : (
        t("Alternativa", "Alternative")
      )}
    </span>
  );
  const logo = (
    <span className="flex items-center gap-2 font-extrabold text-[22px] tracking-tight">
      <Route className="accent" size={27} />
      Wayline
    </span>
  );
  const destinations = [...(trip.stops || []), trip.b];
  const visits = (x) =>
    x?.visits?.map((v) => destinations[v.place]) || [trip.b];
  const short = (p) => p.label.split(/[·,]/)[0];
  const sequence = (x) => visits(x).map(short).join(" → ");
  const last = visits(r).at(-1);
  const toll = (x) =>
    x.hasToll === true
      ? t("Con peaje", "Toll road")
      : x.hasToll === false
        ? t("Sin peajes reportados", "No reported tolls")
        : t("Peajes sin confirmar", "Tolls unknown");
  const places = (
    <div className="flex items-center gap-2 text-[19px] font-bold tracking-tight min-w-0">
      {["a", "b"].map((k) => (
        <React.Fragment key={k}>
          {k === "b" && <ArrowRight size={17} className="shrink-0" />}
          <button
            onClick={() =>
              edit(
                k === "a" || last === trip.b
                  ? k
                  : "stop" + destinations.indexOf(last),
              )
            }
            className="truncate min-h-11 hover:underline"
            title={(k === "a" ? trip.a : last).label}
          >
            {short(k === "a" ? trip.a : last) ||
              (k === "a" ? t("Origen", "Origin") : t("Destino", "Destination"))}
          </button>
        </React.Fragment>
      ))}
    </div>
  );
  const load = trip.lb * (mass === "lb" ? 1 : 0.45359237);
  const summary = (
    <button
      className="flex gap-2 items-center text-sm min-h-11"
      onClick={() => edit("weight")}
    >
      <Truck size={17} />
      {r
        ? load.toLocaleString(lang) + " " + mass
        : t("Ingresar peso", "Enter weight")}{" "}
      <Pencil size={14} />
    </button>
  );
  const details = (
    <div className="pb-4">
      {!mobile && places}
      {r && (
        <button
          onClick={() => edit("time")}
          className="mt-2 muted text-sm flex items-center gap-2"
        >
          <CalendarDays size={16} />
          {date(start)}
        </button>
      )}
      {summary}
      <button
        className={"btn w-full " + (r ? "soft" : "primary")}
        onClick={() => edit()}
      >
        {r ? <Pencil size={16} /> : <Search size={16} />}
        {r
          ? t("Editar viaje", "Edit trip")
          : t("Planificar viaje", "Plan trip")}
      </button>
      {r && (
        <>
          <button
            className="btn soft w-full mt-2"
            onClick={() => open("departure")}
          >
            <Clock3 size={16} />
            {t("Mejor horario de salida", "Best departure time")}
          </button>
          {r.visits && (
            <ol className="mt-3 grid gap-2 text-xs">
              {r.visits.map((v, j) => (
                <li
                  key={v.place}
                  className="flex justify-between items-center gap-1"
                >
                  <b>
                    {j + 1}. {short(destinations[v.place])}
                  </b>
                  <span className="text-right">
                    {date(v.eta)}
                    <br />
                    {toll(v)}
                  </span>
                </li>
              ))}
            </ol>
          )}
          <div>
            <Checkpoints
              key={r.id}
              route={r}
              selected={point}
              hour={on ? h : null}
              units={length}
              {...{
                inspect,
                t,
                dist,
                speed,
                date,
                labels,
                palette,
                keys,
              }}
            />
          </div>
          <div
            ref={comparison}
            className="flex justify-between items-center mt-6 mb-3 scroll-mt-2"
          >
            <h2 className="font-bold text-lg">
              {t("Comparar rutas", "Compare routes")}
            </h2>
            <span className="muted text-sm">{trip.routes.length}/3</span>
          </div>
          {trip.warnings?.includes("FEWER_THAN_THREE_ROUTES") && (
            <p className="text-sm muted mb-3">
              {trip.routes.length === 1
                ? t(
                    "Encontramos una sola ruta distinta para camión en este recorrido.",
                    "We found only one distinct truck route for this trip.",
                  )
                : t(
                    "Encontramos dos rutas distintas para camión en este recorrido.",
                    "We found two distinct truck routes for this trip.",
                  )}
            </p>
          )}
          {trip.optimizeOrder && (
            <p className="text-xs muted mb-3">
              {t(
                "Se prioriza evitar tramos peligrosos y luego reducir el tiempo. El origen queda fijo.",
                "Avoiding hazardous segments takes priority over travel time. The origin stays fixed.",
              )}
            </p>
          )}
          {r?.segmented && (
            <p className="text-sm muted mb-2">
              {t(
                "Calculamos el viaje por tramos sin agregar paradas.",
                "Trip calculated in sections without adding stops.",
              )}
            </p>
          )}
          {r?.checkpoints.some((p) => p.risk == null) && (
            <p role="status" className="text-sm font-semibold mb-2">
              {r.checkpoints.every((p) => p.risk == null)
                ? t(
                    "Sin pronóstico para este viaje. Revisá la fecha de salida o reintentá más tarde.",
                    "No forecast for this trip. Check the departure date or retry later.",
                  )
                : t(
                    "Faltan datos del clima en parte del recorrido. Revisá los tramos sin datos antes de salir.",
                    "Weather data is missing along the route. Review unknown sections before leaving.",
                  )}
            </p>
          )}
          {trip.warnings?.includes("DISTANCE_LIMIT") ? (
            <p>
              {t(
                "Algunos órdenes superan el límite de distancia.",
                "Some orders exceed the distance limit.",
              )}
            </p>
          ) : (
            trip.warnings?.includes("INCOMPLETE_ORDERS") && (
              <p>
                {t(
                  "Algunos órdenes no tienen ruta disponible.",
                  "Some orders have no available route.",
                )}
              </p>
            )
          )}
          {!trip.recommendedRouteId && (
            <div className="mb-3 font-semibold text-sm">
              {t(
                "Ninguna ruta elegible. Revisá los avisos.",
                "No eligible route. Review warnings.",
              )}
            </div>
          )}
          {trip.routes.map((x, i) => (
            <button
              key={x.id}
              onClick={() => pick(i)}
              aria-pressed={index === i}
              className="text-left w-full p-4 rounded-2xl mb-3"
              style={{
                boxShadow:
                  index === i
                    ? "inset 0 0 0 2px var(--action)"
                    : "inset 0 0 0 1px var(--edge)",
                background: index === i ? "var(--tint)" : "transparent",
              }}
            >
              <div className="flex items-center justify-between">
                <b>{name(i)}</b>
                {badge(x)}
              </div>
              <div className="mt-3 flex items-center justify-between">
                <b className="text-xl">{time(x)}</b>
                <span className="text-sm muted">{dist(x.distanceMiles)}</span>
              </div>
              {x.visits && (
                <p className="mt-2 text-sm font-semibold">{sequence(x)}</p>
              )}
              <p className="text-xs muted mt-2">{toll(x)}</p>
              {bar(parts(x))}
              <p className="text-sm">
                {t("Llegada", "Arrival")} · {date(x.arrivalTime)}
              </p>
              <p className="muted text-xs mt-2 leading-5">
                {parts(x)
                  .map((n, j) => (n ? labels[j] + " " + dist(n) : ""))
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </button>
          ))}
          <div className="flex flex-wrap gap-3 muted text-xs">
            {labels.map((v, i) => (
              <span key={v} className="flex items-center gap-1">
                <i
                  style={{ background: "var(--" + palette[i] + ")" }}
                  className="rounded-full size-2.5"
                />
                {v}
              </span>
            ))}
          </div>
        </>
      )}
    </div>
  );
  const adjust = t("Ajustes", "Settings"),
    forecast = t("Pronóstico", "Forecast"),
    layers = t("Viento", "Wind"),
    plan = t("Planificar viaje", "Plan trip");
  const values = trip.routes.flatMap((x) =>
    x.checkpoints.map((c) => c.hourlyWindMph?.[h]),
  );
  const coverage = values.some((v) => v == null)
    ? values.every((v) => v == null)
      ? labels[5]
      : t("Parcial", "Partial")
    : "";
  const check = (i) => {
    inspect(i);
    open("");
    showDetails(true);
    setLevel(snap[2]);
  };
  const closeDetails = () => {
    showDetails(false);
    inspect(null);
    setLevel(snap[0]);
  };
  const online = useOnline();
  const offline = !online && (
    <p
      role="status"
      className="text-sm font-semibold rounded-xl px-3 py-2 soft"
    >
      {t(
        "Sin conexión. Revisá el Wi-Fi o los datos móviles.",
        "Offline. Check Wi-Fi or mobile data.",
      )}
    </p>
  );
  const tripText = t("Detalles del viaje", "Trip details");
  const visible = !r || detailsOpen;
  const toggleGps = () => {
    inspect(null);
    expand(false);
    closeDetails();
    open("");
    gps.toggle();
  };
  const alerts = useAlerts({
    route: r,
    gps,
    prefs,
    t,
    dist,
    speed,
    labels,
    date,
  });
  return (
    <>
      {!panel && offline && (
        <div className="float fixed z-20 top-20 left-1/2 -translate-x-1/2 rounded-xl w-[min(75vw,360px)] pointer-events-none">
          {offline}
        </div>
      )}
      <Notice alerts={alerts} t={t} check={check} />
      <MapView
        showSamples={!!prefs.weatherMarks}
        {...{
          trip,
          index,
          h,
          theme,
          on,
          opacity,
          mobile,
          t,
          edit,
          check,
          gps,
          point,
          detailsOpen,
          select: pick,
        }}
      />
      <header
        style={{ visibility: panel === "menu" ? "hidden" : "visible" }}
        className="absolute top-3 left-3 flex items-center gap-3"
      >
        {icon(Menu, t("Menú", "Menu"), () => open("menu"), "float")}
        <div className="float px-3 h-11 flex items-center rounded-xl">
          {logo}
        </div>
      </header>
      {!mobile && visible && (
        <aside className="absolute left-3 top-[70px] max-h-[calc(100dvh-88px)] overflow-auto rounded-3xl float p-5 w-[clamp(320px,29vw,398px)]">
          {r && (
            <div className="flex items-center justify-between">
              <b>
                {name(index)} · {dist(r.distanceMiles)}
              </b>
              {icon(X, t("Cerrar panel", "Close panel"), closeDetails, "soft")}
            </div>
          )}
          {details}
        </aside>
      )}
      {r && (
        <>
          <button
            className="absolute top-3 right-3 float rounded-xl flex items-center gap-2 px-3 h-11 text-xs font-semibold"
            onClick={() => open("layer")}
          >
            <CloudSun size={18} />
            <span>
              {on ? layers : t("Oculto", "Hidden")}
              {on && <div className="grad h-1.5 rounded-full mt-1" />}
            </span>
            <SlidersHorizontal size={14} />
          </button>
          <div
            className={
              "dock absolute flex flex-col items-center gap-2" +
              (!detailsOpen ? " dock-wide" : "")
            }
          >
            {!detailsOpen && (
              <button
                className="float rounded-full flex items-center justify-center flex-wrap gap-x-2 px-3 py-2 text-xs font-semibold"
                onClick={() => {
                  scrollToRoutes.current = true;
                  check(null);
                }}
              >
                <span>
                  {name(index)} · {time(r)} · {dist(r.distanceMiles)}
                </span>
                <span className="accent inline-flex items-center gap-1">
                  {trip.routes.length}{" "}
                  {trip.routes.length === 1
                    ? t("ruta", "route")
                    : t("rutas", "routes")}
                  <ChevronUp size={14} />
                </span>
              </button>
            )}
            {on && (
              <button
                onClick={() => open("layer")}
                className="float rounded-xl px-3 py-2 w-full max-w-80 text-xs text-left"
              >
                <div className="flex justify-between items-center gap-1">
                  <b>
                    {t("Viento", "Wind")} +{h}h
                  </b>
                  <span>
                    {coverage || t("Azul = viento leve", "Blue = light wind")} ·{" "}
                    {length === "mi" ? "mph" : "km/h"}
                  </span>
                </div>
                <div className="grad h-1.5 rounded-full mt-1" />
                <div className="flex justify-between mt-0.5 text-[11px]">
                  {[0, 18.33, 36.67, 55].map((x) => (
                    <span key={x}>
                      {Math.round(x * (length === "mi" ? 1 : 1.609344))}
                      {x === 55 ? "+" : ""}
                    </span>
                  ))}
                </div>
              </button>
            )}
            {timeline && (
              <div className="float rounded-2xl w-full px-4 py-2">
                <div className="flex justify-between text-xs font-medium">
                  <b>
                    {layers} +{h}h {coverage}
                  </b>
                  <span>{date(start + h * 3600000)}</span>
                </div>
                <input
                  type="range"
                  className="block w-full h-8"
                  min="0"
                  max="48"
                  value={h}
                  aria-label={forecast}
                  onChange={(e) => {
                    setH(+e.target.value);
                    toggle(true);
                  }}
                />
                <div className="flex justify-between text-[11px] muted">
                  {[0, 12, 24, 36, 48].map((x) => (
                    <span key={x}>{x}h</span>
                  ))}
                </div>
              </div>
            )}
            <div className="float rounded-full p-1.5 flex items-center gap-2">
              {icon(
                Clock3,
                forecast,
                () => expand(!timeline),
                timeline ? "accent soft rounded-full" : "",
              )}
              <button
                className="btn primary min-w-28! rounded-full! px-4"
                onClick={() => {
                  if (!gps.active && (blocked(r) || r.riskMiles.SEVERE > 0)) {
                    open("departure");
                    return;
                  }
                  toggleGps();
                }}
              >
                {gps.active ? (
                  <>
                    <X size={17} />
                    {t("Detener", "Stop")}
                  </>
                ) : blocked(r) ? (
                  <>
                    <OctagonX size={17} />
                    {r.riskMiles.NO_TRAVEL ? suffix : labels[5]}
                  </>
                ) : (
                  <>
                    <Navigation size={17} />
                    {t("Ir", "Go")}
                  </>
                )}
              </button>
              <button
                className={
                  "btn gap-0! flex-col text-[11px]! px-2 rounded-full! " +
                  (detailsOpen ? "accent soft" : "")
                }
                aria-label={tripText}
                title={tripText}
                aria-expanded={detailsOpen}
                onClick={() => (detailsOpen ? closeDetails() : check(null))}
              >
                <ListFilter size={18} />
                {t("Viaje", "Trip")}
              </button>
            </div>
          </div>
        </>
      )}

      {mobile && visible && (
        <Drawer.Root
          open
          modal={false}
          dismissible={false}
          snapPoints={snap}
          activeSnapPoint={level}
          setActiveSnapPoint={(next) => {
            if (r && next === snap[0]) closeDetails();
            else setLevel(next);
          }}
          noBodyStyles
        >
          <Drawer.Portal>
            <Drawer.Content
              aria-describedby={undefined}
              className="float fixed inset-x-0 bottom-0 z-20 h-[100dvh] rounded-t-[24px] outline-none flex flex-col"
            >
              <Drawer.Title className="sr-only">{plan}</Drawer.Title>
              <div className="px-4 shrink-0 h-[128px]">
                <Drawer.Handle className="my-2.5 mx-auto bg-slate-400!" />
                <div className="flex gap-1 justify-between items-center">
                  {places}
                  {icon(
                    r ? X : level === snap[0] ? ChevronUp : ChevronDown,
                    r
                      ? t("Cerrar panel", "Close panel")
                      : t("Planificar viaje", "Plan trip"),
                    r
                      ? closeDetails
                      : () => setLevel(level === snap[0] ? snap[2] : snap[0]),
                    "soft",
                  )}
                </div>
                {r ? (
                  <button
                    className="w-full flex items-center justify-between min-h-11 gap-1"
                    onClick={() => setLevel(snap[1])}
                  >
                    <b className="text-sm">
                      {String.fromCharCode(index + 65)} · {time(r)} ·{" "}
                      {dist(r.distanceMiles)}
                    </b>
                    {badge(r)}
                  </button>
                ) : (
                  <button
                    className="btn primary w-full mt-1"
                    onClick={() => edit("a")}
                  >
                    <Truck size={18} />
                    {plan}
                  </button>
                )}
              </div>
              <div
                className="overflow-y-auto px-5 pb-6"
                style={{
                  height: level === snap[0] ? 0 : level * 100 + "dvh",
                  maxHeight:
                    level === snap[0]
                      ? 0
                      : "calc(" + level * 100 + "dvh - 128px)",
                }}
                inert={level === snap[0]}
              >
                {details}
              </div>
            </Drawer.Content>
          </Drawer.Portal>
        </Drawer.Root>
      )}
      <dialog
        aria-labelledby="title"
        className={panel === "menu" ? "menu" : ""}
        ref={dialog}
        onClose={() => open("")}
        onClick={(e) => {
          if (e.target !== dialog.current) return;
          const rect = dialog.current.getBoundingClientRect();
          if (
            e.clientX < rect.left ||
            e.clientX > rect.right ||
            e.clientY < rect.top ||
            e.clientY > rect.bottom
          )
            open("");
        }}
      >
        <div>
          {offline}
          <div className="flex justify-between items-center pb-3">
            <h2 id="title" className="text-xl font-bold">
              {
                {
                  settings: adjust,
                  layer: layers,
                  edit: plan,
                  menu: logo,

                  info: name(index),
                  departure: name(index) + " · " + t("Salida", "Departure"),
                }[panel]
              }
            </h2>
            {icon(X, t("Cerrar", "Close"), () => open(""), "soft")}
          </div>
          {panel === "menu" && (
            <nav className="grid gap-3 mt-3">
              <button className="btn justify-start!" onClick={() => edit()}>
                <Pencil size={18} />
                {plan}
              </button>
              <button
                className="btn justify-start!"
                onClick={() => open("settings")}
              >
                <Settings size={18} />
                {adjust}
              </button>
              {r && (
                <button className="btn justify-start!" onClick={csv}>
                  <Download size={18} />
                  {t("Descargar rutas", "Download routes")}
                </button>
              )}
            </nav>
          )}
          {panel === "edit" && (
            <Planner
              current={gps.location}
              initial={trip}
              step={spacing}
              {...{ focus, t, mass, submit, length, save }}
            />
          )}
          {panel === "settings" ? (
            <>
              {select(
                t("Idioma", "Language"),
                "lang",
                ["Español", "English"],
                ["es", "en"],
              )}
              {select(
                t("Tema", "Theme"),
                "theme",
                t(
                  ["Auto · origen", "Claro", "Oscuro", "Híbrido"],
                  ["Auto · origin", "Light", "Dark", "Hybrid"],
                ),
                themeNames,
              )}
              {select(
                t("Distancia", "Distance"),
                "length",
                t(["Millas", "Kilómetros"], ["Miles", "Kilometers"]),
                ["mi", "km"],
              )}
              {select(
                t("Carga", "Load"),
                "mass",
                t(["Libras", "Kilogramos"], ["Pounds", "Kilograms"]),
                ["lb", "kg"],
              )}
              <AlertSettings {...{ prefs, save, t }} />
              <fieldset className="my-3 soft rounded-2xl p-3">
                <legend className="sr-only">
                  {t("Clima en ruta", "Route weather")}
                </legend>
                <h3 className="font-bold text-sm mb-1">
                  {t("Clima en ruta", "Route weather")}
                </h3>
                <p className="text-sm muted leading-5">
                  {t(
                    "Elegí cada cuánto calcular el riesgo al pasar. Menor distancia da más detalle. No hace falta parar.",
                    "Choose how often to check risk along the route. Shorter intervals give more detail. No stops required.",
                  )}
                </p>
                <div className="grid grid-cols-3 gap-1 mt-3">
                  {[10, 25, 50].map((v) => (
                    <button
                      key={v}
                      className={"btn " + (v === spacing ? "primary" : "paper")}
                      aria-pressed={v === spacing}
                      onClick={() => save("spacing", v)}
                    >
                      {dist(v)}
                    </button>
                  ))}
                </div>
                {r && trip.step !== spacing && (
                  <div className="text-xs mt-3">
                    {t("El viaje actual usa", "This trip uses")}{" "}
                    {dist(trip.step)}.{" "}
                    {t(
                      "El cambio se aplica al volver a calcular.",
                      "Recalculate to apply the change.",
                    )}
                    <button
                      className="btn accent w-full"
                      onClick={() => edit("time")}
                    >
                      {t("Revisar viaje", "Review trip")}
                    </button>
                  </div>
                )}
              </fieldset>
              {select(
                t("Combustible", "Fuel"),
                "volume",
                t(["Galones (EE. UU.)", "Litros"], ["US gallons", "Liters"]),
                ["gal", "L"],
              )}
              <p className="text-xs muted mb-4">
                {volume === "gal"
                  ? "10 L ≈ 2.64 US gal"
                  : "10 US gal ≈ 37.85 L"}
              </p>
              <button
                disabled={!r}
                className="btn primary w-full"
                onClick={csv}
              >
                <Download size={18} />
                {t("Descargar rutas", "Download routes")} · CSV
              </button>
            </>
          ) : panel === "layer" ? (
            <>
              <label className="flex justify-between py-3">
                {t("Mostrar viento", "Show wind")}
                <input
                  type="checkbox"
                  className="size-5"
                  checked={on}
                  onChange={() => toggle(!on)}
                />
              </label>
              <label className="flex justify-between py-3">
                {t("Mostrar riesgo por ubicación", "Show risk by location")}
                <input
                  type="checkbox"
                  checked={!!prefs.weatherMarks}
                  onChange={(e) => save("weatherMarks", e.target.checked)}
                  className="size-5"
                />
              </label>
              <div className="grid gap-3 text-sm leading-5">
                <p>
                  <b>{t("Línea azul o celeste", "Blue or cyan line")}</b> ·{" "}
                  {t(
                    "Ruta seleccionada. Las grises son alternativas.",
                    "Selected route. Gray lines are alternatives.",
                  )}
                </p>
                <p>
                  <b>{t("Zonas de color", "Shaded areas")}</b> ·{" "}
                  {t(
                    "Viento previsto a la hora del mapa. Azul indica viento leve y rojo indica viento fuerte. Fuera de la zona coloreada no se estima el viento.",
                    "Forecast wind at map time. Blue means light wind and red means strong wind. Unshaded areas have no estimate.",
                  )}
                </p>
                <p>
                  <b>{t("Marcas sobre la ruta", "Route markings")}</b> ·{" "}
                  {t(
                    "Indican el riesgo al pasar según el clima y la carga. Tocá una marca o abrí Viaje → Clima en ruta.",
                    "Risk at arrival based on weather and load. Tap a mark or open Trip → Route weather.",
                  )}
                </p>
                <div className="flex flex-wrap gap-2 text-xs">
                  {labels.map((l, j) => (
                    <span key={l} className="flex items-center gap-1">
                      <i
                        className="size-2 rounded-full"
                        style={{ background: "var(--" + palette[j] + ")" }}
                      />
                      {l}
                    </span>
                  ))}
                </div>
              </div>
              <div className="grad h-3 rounded-full mt-3" />
              <div className="flex justify-between text-xs my-2">
                <span>{speed(0)}</span>
                <span>{speed(55)}+</span>
              </div>
              <label className="block py-3">
                {t("Opacidad", "Opacity")} · {opacity}%
                <input
                  className="w-full h-8 block"
                  type="range"
                  min="15"
                  max="100"
                  value={opacity}
                  onChange={(e) => {
                    toggle(true);
                    setOpacity(+e.target.value);
                  }}
                />
              </label>
              <p className="text-sm muted">
                {date(start + h * 3600000)} ·{" "}
                {t(
                  "Viento interpolado entre puntos. La hora del mapa no cambia el riesgo previsto a la llegada.",
                  "Wind interpolated between checkpoints. Map time does not affect arrival risk.",
                )}
              </p>
            </>
          ) : null}
          {panel === "departure" && r && (
            <Departure
              route={r}
              {...{
                trip,
                t,
                date,
                dist,
                speed,
                length,
                mass,
                submit,
                edit,
                online,
              }}
              alternatives={() => check(null)}
              confirm={
                !blocked(r) && r.riskMiles.SEVERE > 0 && !gps.active
                  ? toggleGps
                  : null
              }
            />
          )}
          {panel === "info" && r && (
            <>
              {badge(r)}
              <button
                className="btn soft mt-3 w-full"
                onClick={() => open("departure")}
              >
                <Clock3 size={16} />
                {t("Mejor horario de salida", "Best departure time")}
              </button>
              <p className="mt-3">
                {trip.a.label} → {sequence(r)} · {toll(r)}
              </p>
              <p className="my-2">
                {dist(r.distanceMiles)} · {time(r)}
              </p>
              <p className="text-sm">
                {t("Llegada", "Arrival")} · {date(r.arrivalTime)}
              </p>
              {bar(parts(r))}
              {labels.map((l, i) => (
                <div key={l} className="flex justify-between my-2">
                  <span>{l}</span>
                  <b>{dist(parts(r)[i])}</b>
                </div>
              ))}
              <button className="btn soft w-full mt-4" onClick={() => check(0)}>
                <MapPinned size={17} />
                {t("Ver clima en ruta", "View route weather")}
              </button>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")).render(<Entry />);
