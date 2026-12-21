import React, { useEffect, useRef, useState } from "react";
import { Clock3, TriangleAlert, LoaderCircle, ArrowRight } from "lucide-react";
import { analyzeTrip, localTime } from "./Planner";
import { requestError } from "./network";

export function Departure({
  route,
  trip,
  t,
  date,
  dist,
  speed,
  length,
  mass,
  submit,
  edit,
  alternatives,
  confirm,
  online,
}) {
  const windowData = route.departureWindow;
  const best = windowData?.best;
  const severity = route.riskMiles.NO_TRAVEL
    ? "NO_TRAVEL"
    : route.riskMiles.SEVERE
      ? "SEVERE"
      : null;
  const point = severity && route.checkpoints.find((p) => p.risk === severity);
  const weather = point?.weather;
  const metric = length === "km";
  const delay = best?.delayHours;
  const start = new Date(trip.time).getTime();
  const proposed = start + delay * 3600000;
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  const pending = useRef();
  useEffect(() => () => pending.current?.abort(), []);
  const load =
    (trip.lb * (mass === "kg" ? 0.45359237 : 1)).toLocaleString() + " " + mass;
  const amount = (v) =>
    metric ? +(v * 25.4).toFixed(2) + " mm/h" : +v.toFixed(3) + " in/h";
  const factors =
    weather &&
    [
      weather.windMph >= 35 &&
        t("Viento de ", "Wind at ") + speed(weather.windMph),
      weather.rainInPerHour >= 0.5 &&
        t("Lluvia de ", "Rain at ") + amount(weather.rainInPerHour),
      weather.snowInPerHour >= 2 &&
        t("Nieve de ", "Snow at ") + amount(weather.snowInPerHour),
    ].filter(Boolean);
  async function apply() {
    if (proposed < Date.now() - 60000) return edit("time");
    setBusy(true);
    fail("");
    const controller = new AbortController();
    pending.current = controller;
    try {
      const result = await analyzeTrip(
        { ...trip, time: localTime(new Date(proposed)) },
        t,
        controller.signal,
      );
      if (!controller.signal.aborted) submit(result);
    } catch (e) {
      if (!controller.signal.aborted)
        fail(e.userMessage || (await requestError(t)));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return (
    <div className="grid gap-3 text-sm">
      {point && (
        <section
          role="alert"
          className="rounded-2xl p-4 soft border-l-4"
          style={{
            borderColor:
              severity === "NO_TRAVEL" ? "var(--stop)" : "var(--sev)",
          }}
        >
          <strong className="flex items-center gap-2 mb-2">
            <TriangleAlert size={18} />
            {severity === "NO_TRAVEL"
              ? t("No viajar", "No travel")
              : t(
                  "Riesgo severo en el recorrido",
                  "Severe risk along the route",
                )}
          </strong>
          <p>{factors?.join(" · ")}</p>
          <p className="mt-1">
            {dist(point.mile)} {t("desde el origen", "from the origin")} ·{" "}
            {date(point.eta)}
          </p>
          {weather &&
            weather.windMph >= 35 &&
            weather.windMph < 55 &&
            trip.lb > (weather.windMph >= 45 ? 30000 : 40000) && (
              <p className="mt-2">
                {t(
                  "Con este viento, la carga de ",
                  "At this wind speed, the load of ",
                )}
                {load}
                {t(" eleva el nivel de riesgo.", " raises the risk level.")}
              </p>
            )}
        </section>
      )}
      {route.unknownMiles > 0 && (
        <p>
          {t("Falta el pronóstico para ", "Missing forecast for ")}
          {dist(route.unknownMiles)}
          {t(
            " del viaje. No se puede evaluar toda la ruta.",
            " of the trip. The full route cannot be assessed.",
          )}
        </p>
      )}
      {windowData && (
        <section className="soft rounded-2xl p-4">
          <div className="flex items-center gap-2 font-semibold">
            <Clock3 size={17} />
            {t("Mejor salida", "Best departure")} · 48 h
          </div>
          {best ? (
            <>
              <p className="text-lg font-bold mt-2">{date(proposed)}</p>
              <p>
                {delay
                  ? t("Salida actual", "Current departure") +
                    " · " +
                    date(start)
                  : t(
                      "La hora elegida ya es la mejor entre las evaluadas.",
                      "Your departure is already the best among those evaluated.",
                    )}
              </p>
              {delay > 0 && (
                <>
                  <div className="mt-3 grid gap-1">
                    {["NO_TRAVEL", "SEVERE", "HIGH"].map(
                      (key, i) =>
                        route.riskMiles[key] !== best.riskMiles[key] && (
                          <div
                            key={key}
                            className="flex justify-between gap-2 flex-wrap"
                          >
                            <span>
                              {
                                t(
                                  ["No viajar", "Severo", "Alto"],
                                  ["No travel", "Severe", "High"],
                                )[i]
                              }
                            </span>
                            <b>
                              {dist(route.riskMiles[key])} →{" "}
                              {dist(best.riskMiles[key])}
                            </b>
                          </div>
                        ),
                    )}
                  </div>
                  {best.riskMiles.SEVERE > 0 && (
                    <p className="font-semibold">
                      {t(
                        "Todavía hay tramos con riesgo severo.",
                        "Severe risk remains on some sections.",
                      )}
                    </p>
                  )}
                  <button
                    disabled={!online || busy}
                    onClick={apply}
                    className="btn primary w-full mt-3"
                  >
                    {busy ? (
                      <LoaderCircle className="animate-spin" size={17} />
                    ) : (
                      <ArrowRight size={17} />
                    )}
                    {t(
                      "Recalcular con esta salida",
                      "Recalculate for this time",
                    )}
                  </button>
                </>
              )}
            </>
          ) : (
            <p className="mt-2">
              {windowData.completeHours
                ? t(
                    "Todos los horarios con datos completos tienen tramos de no viajar.",
                    "All departures with complete data include no-travel sections.",
                  )
                : t(
                    "No hay pronóstico completo para comparar salidas.",
                    "No complete forecasts to compare departures.",
                  )}
            </p>
          )}
          <p className="text-xs muted mt-2">
            {windowData.completeHours}/49{" "}
            {t(
              "horarios con datos completos, desde la salida elegida.",
              "complete forecasts starting at the selected time.",
            )}
          </p>
          {error && <p role="alert">{error}</p>}
        </section>
      )}
      <button disabled={busy} className="btn soft" onClick={() => edit("time")}>
        {t("Cambiar horario", "Change departure")}
      </button>
      {trip.routes.length > 1 && (
        <button disabled={busy} className="btn soft" onClick={alternatives}>
          {t("Comparar rutas", "Compare routes")}
        </button>
      )}
      {confirm && (
        <button disabled={busy} onClick={confirm} className="btn primary">
          {t(
            "Entiendo el riesgo. Iniciar GPS",
            "I understand the risk. Start GPS",
          )}
        </button>
      )}
    </div>
  );
}
