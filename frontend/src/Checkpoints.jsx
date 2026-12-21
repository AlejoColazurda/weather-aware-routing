import React, { useState, useRef, useEffect } from "react";
import {
  MapPinned,
  ChevronDown,
  Wind,
  CloudRain,
  Snowflake,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
export default function Checkpoints({
  route,
  selected,
  inspect,
  t,
  dist,
  speed,
  labels,
  palette,
  keys,
  date,
  units,
  step,
  hour,
  edit,
}) {
  const [expanded, show] = useState(false);
  const list = useRef();
  const points = route.checkpoints;
  const i = selected ?? 0,
    p = points[i],
    risk = (pt) => (pt.risk ? keys.indexOf(pt.risk) : 5);
  const title = (j) =>
    j === 0
      ? t("Origen", "Origin")
      : j === points.length - 1
        ? t("Destino", "Destination")
        : t("Punto ", "Point ") + (j + 1);
  const precip = (v) =>
    units === "km" ? +(v * 25.4).toFixed(2) + " mm/h" : +v.toFixed(3) + " in/h";
  useEffect(() => {
    if (expanded && list.current) {
      const el = list.current.children[i];
      list.current.scrollTop = el.offsetTop;
    }
  }, [expanded, i]);
  return (
    <section
      className="checkpoint"
      aria-label={t("Puntos de control", "Checkpoints")}
    >
      <button
        className="flex w-full items-center gap-2 py-3 text-sm font-bold"
        aria-expanded={selected !== null}
        onClick={() => {
          show(false);
          inspect(selected === null ? 0 : null);
        }}
      >
        <MapPinned size={17} />
        {t("Puntos de control", "Checkpoints")}
        <span className="soft rounded-full px-2 py-1 ml-auto text-xs">
          {points.length}
        </span>
        <ChevronDown
          size={17}
          className={selected !== null ? "rotate-180" : ""}
        />
      </button>
      {selected !== null && (
        <>
          <div className="flex items-center gap-1">
            <button
              className="btn soft"
              aria-label={t("Anterior", "Previous")}
              disabled={!i}
              onClick={() => inspect(i - 1)}
            >
              <ChevronLeft size={17} />
            </button>
            <button
              className="btn soft flex-1"
              aria-expanded={expanded}
              onClick={() => show(!expanded)}
            >
              {title(i)} · {dist(p.mile)}
              <ChevronDown size={15} />
            </button>
            <button
              className="btn soft"
              aria-label={t("Siguiente", "Next")}
              disabled={i === points.length - 1}
              onClick={() => inspect(i + 1)}
            >
              <ChevronRight size={17} />
            </button>
          </div>
          {expanded && (
            <div
              ref={list}
              className="soft relative mt-2 rounded-xl max-h-44 overflow-auto"
              data-vaul-no-drag
            >
              {points.map((pt, j) => (
                <button
                  key={j}
                  aria-pressed={j === i}
                  className={
                    "flex gap-2 w-full items-center text-xs text-left px-3 py-3 min-h-11 " +
                    (j === i ? "accent font-bold" : "")
                  }
                  onClick={() => {
                    inspect(j);
                    show(false);
                  }}
                >
                  <span
                    className="size-2.5 rounded-full"
                    style={{ background: "var(--" + palette[risk(pt)] + ")" }}
                  />
                  {title(j)} · {dist(pt.mile)}
                  <span className="ml-auto">{labels[risk(pt)]}</span>
                </button>
              ))}
            </div>
          )}
          <div aria-live="polite" className="py-3 text-sm">
            <div className="flex flex-wrap gap-1 items-center justify-between">
              <span>
                {t("Llegada", "Arrival")} · {date(p.eta)}
              </span>
              <span className="flex items-center gap-1 font-bold">
                <span
                  className="size-2.5 rounded-full"
                  style={{ background: "var(--" + palette[risk(p)] + ")" }}
                />
                {labels[risk(p)]}
              </span>
            </div>
            {hour != null && (
              <p className="mt-2 text-xs muted">
                {t("Viento en el mapa", "Map wind")} +{hour}h ·{" "}
                {p.hourlyWindMph?.[hour] == null
                  ? labels[5]
                  : speed(p.hourlyWindMph[hour])}
              </p>
            )}
            {p.weather && (
              <div className="grid grid-cols-3 gap-1 mt-3 text-xs">
                {[
                  [Wind, t("Viento", "Wind"), speed(p.weather.windMph)],
                  [
                    CloudRain,
                    t("Lluvia", "Rain"),
                    precip(p.weather.rainInPerHour),
                  ],
                  [
                    Snowflake,
                    t("Nieve", "Snow"),
                    precip(p.weather.snowInPerHour),
                  ],
                ].map(([Icon, label, v]) => (
                  <div
                    key={label}
                    className="soft flex flex-col items-center py-2 gap-1 rounded-xl"
                  >
                    <Icon size={16} />
                    {label}
                    <b>{v}</b>
                  </div>
                ))}
              </div>
            )}
          </div>
          <button
            className="text-xs accent pb-3 font-bold"
            onClick={() => edit("step")}
          >
            {t("Cambiar intervalo", "Change interval")} · {dist(step)}
          </button>
        </>
      )}
    </section>
  );
}
