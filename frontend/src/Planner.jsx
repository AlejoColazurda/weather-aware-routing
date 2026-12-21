import { Choices } from "./Welcome";
import { OriginButton } from "./Location";
import React, { useEffect, useState } from "react";
import { ArrowDownUp, Search, LoaderCircle } from "lucide-react";

function Place({ label, value, change, t, focus }) {
  const [items, show] = useState([]),
    [status, set] = useState("");
  useEffect(() => {
    show([]);
    set("");
    const q = value.label.trim();
    if (value.lat != null || q.length < 2) return;
    const ac = new AbortController();
    const timer = setTimeout(async () => {
      set(t("Buscando…", "Searching…"));
      try {
        const r = await fetch(
          "/api/v1/locations/search?q=" + encodeURIComponent(q),
          { signal: ac.signal },
        );
        if (!r.ok) throw Error();
        const rows = await r.json();
        if (!ac.signal.aborted) {
          show(rows);
          set(rows.length ? "" : t("Sin resultados", "No matches"));
        }
      } catch {
        if (!ac.signal.aborted)
          set(
            t(
              "No se pudo buscar. Intentá de nuevo.",
              "Search failed. Try again.",
            ),
          );
      }
    }, 400);
    return () => {
      clearTimeout(timer);
      ac.abort();
    };
  }, [value]);
  return (
    <div className="mb-3">
      <label>
        {label}
        <input
          autoFocus={focus}
          type="search"
          autoComplete="off"
          onFocus={(e) => e.target.select()}
          placeholder={t("Ciudad o dirección", "City or street address")}
          required
          value={value.label}
          onChange={(e) => change({ label: e.target.value })}
        />
      </label>
      {status && (
        <p role="status" className="text-xs muted p-2">
          {status}
        </p>
      )}
      {items.length > 0 && (
        <div className="soft max-h-40 overflow-y-auto rounded-xl">
          {items.map((l, i) => (
            <button
              type="button"
              key={i}
              className="block text-sm text-left p-3 hover:underline"
              onClick={() => change(l)}
            >
              {l.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
export function localTime(date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
export function Planner({
  current,
  initial,
  t,
  mass,
  dist,
  submit,
  focus,
  length,
  save,
}) {
  const [stops, stopList] = useState(initial.stops || []),
    [optimize, order] = useState(initial.optimizeOrder || false);
  const [locating, setLocating] = useState(false);
  const [a, A] = useState(initial.a),
    [b, B] = useState(initial.b);
  const [time, T] = useState(initial.time),
    [weight, W] = useState(
      initial.routes.length
        ? String(+(initial.lb * (mass === "lb" ? 1 : 0.45359237)).toFixed(3))
        : "",
    ),
    [step, S] = useState(initial.step);
  const pounds = React.useRef(initial.routes.length ? initial.lb : null);
  function setMass(unit) {
    if (pounds.current !== null)
      W(
        String(+(pounds.current * (unit === "lb" ? 1 : 0.45359237)).toFixed(5)),
      );
    save("mass", unit);
  }
  const [busy, load] = useState(false),
    [error, fail] = useState("");
  const valid =
    a.lat != null && b.lat != null && stops.every((x) => x.lat != null);
  const abort = React.useRef();
  useEffect(() => () => abort.current?.abort(), []);
  async function run(e) {
    e.preventDefault();
    if (!valid)
      return fail(
        t(
          "Elegí todas las ubicaciones de la lista.",
          "Pick all places from the list.",
        ),
      );
    if (
      new Set([a, ...stops, b].map((x) => [x.lat, x.lng].join())).size !==
      stops.length + 2
    )
      return fail(
        t(
          "Hay lugares repetidos. Elegí lugares distintos.",
          "Choose distinct places.",
        ),
      );
    const dt = new Date(time);
    if (localTime(dt) !== time || dt.getTime() < Date.now() - 60000)
      return fail(
        t(
          "Elegí una hora de salida válida y futura.",
          "Choose a valid future departure.",
        ),
      );
    const lb = pounds.current ?? 0;
    load(true);
    fail("");
    abort.current = new AbortController();
    try {
      const r = await fetch("/api/v1/trips/analyze", {
        method: "POST",
        signal: abort.current.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          origin: a,
          stops,
          optimizeOrder: !!stops.length && optimize,
          destination: b,
          departureTime: dt.toISOString(),
          loadWeightLbs: lb,
          samplingIntervalMiles: step,
          includeForecast: true,
        }),
      });
      if (!r.ok) {
        fail(
          r.status === 422
            ? t("No encontramos una ruta para camión.", "No truck route found.")
            : t(
                "El proveedor no pudo calcular este viaje. Reintentá.",
                "Route provider unavailable. Try again.",
              ),
        );
        return;
      }
      const result = await r.json();
      if (!result.routes?.length) throw Error();
      submit({
        a,
        b,
        stops,
        optimizeOrder: !!stops.length && optimize,
        lb,
        time,
        step,
        ...result,
      });
    } catch (e) {
      if (e.name !== "AbortError")
        fail(
          t(
            "No se pudo conectar. Volvé a intentar.",
            "Connection failed. Try again.",
          ),
        );
    } finally {
      load(false);
    }
  }
  return (
    <form onSubmit={run}>
      <fieldset disabled={busy || locating}>
        <Place
          label={t("Origen", "Origin")}
          value={a}
          change={A}
          t={t}
          focus={focus === "a"}
        />
        <OriginButton
          t={t}
          current={current}
          change={A}
          busy={locating}
          setBusy={setLocating}
        />
        <button
          className="btn soft float-right -mt-2"
          type="button"
          aria-label={t("Intercambiar", "Swap")}
          onClick={() => {
            stopList([...stops].reverse());
            A(b);
            B(a);
          }}
        >
          <ArrowDownUp size={16} />
        </button>
        {stops.map((place, i) => (
          <div key={i} className="clear-both">
            <button
              className="float-right text-xs accent p-1"
              type="button"
              onClick={() => stopList(stops.filter((_, j) => i !== j))}
            >
              {t("Quitar", "Remove")}
            </button>
            <Place
              label={
                (optimize
                  ? t("Destino ", "Destination ")
                  : t("Parada ", "Stop ")) +
                (i + 1)
              }
              value={place}
              change={(v) => stopList(stops.map((x, j) => (i === j ? v : x)))}
              t={t}
            />
          </div>
        ))}
        <Place
          label={
            stops.length && optimize
              ? t("Destino ", "Destination ") + (stops.length + 1)
              : t("Destino", "Destination")
          }
          value={b}
          change={B}
          t={t}
          focus={focus === "b"}
        />
        {stops.length < 2 && (
          <button
            className="btn soft w-full mb-3"
            type="button"
            onClick={() => stopList([...stops, { label: "" }])}
          >
            {t("+ Agregar parada", "+ Add stop")}
          </button>
        )}
        {stops.length > 0 && (
          <div className="rounded-xl soft p-3 mb-4">
            <label className="flex! gap-2 items-center">
              <input
                type="checkbox"
                className="w-5! min-h-5! m-0! p-0!"
                checked={optimize}
                onChange={(e) => order(e.target.checked)}
              />
              {t("Comparar órdenes de visita", "Compare visit orders")}
            </label>
            <p className="text-xs muted mt-1">
              {optimize
                ? t(
                    "El origen queda fijo. El último destino puede cambiar según el riesgo y el tiempo.",
                    "Origin stays fixed. Risk and time may change the final destination.",
                  )
                : t(
                    "Visitá las paradas en el orden ingresado.",
                    "Visit stops in the order entered.",
                  )}{" "}
              {t(
                "Sin tiempo de espera en las paradas.",
                "No waiting time at stops.",
              )}
            </p>
          </div>
        )}
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="cargo">{t("Peso de la carga", "Load weight")}</label>
          <Choices
            label={t("Unidad de peso", "Weight unit")}
            options={[
              ["kg", "kg"],
              ["lb", "lb"],
            ]}
            value={mass}
            change={setMass}
          />
        </div>
        <div>
          <input
            autoFocus={focus === "weight"}
            type="number"
            id="cargo"
            placeholder={mass === "kg" ? "15 000 kg" : "35 000 lb"}
            step="any"
            inputMode="decimal"
            required
            min="0"
            value={weight}
            onChange={(e) => {
              W(e.target.value);
              pounds.current =
                e.target.value === ""
                  ? null
                  : +e.target.value / (mass === "kg" ? 0.45359237 : 1);
            }}
          />
        </div>
        <label>
          {t("Salida", "Departure")} ·{" "}
          {Intl.DateTimeFormat().resolvedOptions().timeZone}
          <input
            type="datetime-local"
            required
            min={localTime(new Date())}
            max={localTime(new Date(Date.now() + 5 * 86400000))}
            value={time}
            onChange={(e) => T(e.target.value)}
          />
        </label>
        <div className="flex items-center justify-between gap-2">
          <p className="font-semibold text-sm">
            {t("Puntos de control", "Checkpoints")}
          </p>
          <Choices
            label={t("Unidad de distancia", "Distance unit")}
            options={[
              ["km", "km"],
              ["mi", "mi"],
            ]}
            value={length}
            change={(v) => save("length", v)}
          />
        </div>
        <p className="text-xs muted leading-5 mt-1">
          {t(
            `Cada ${dist(step)} estimamos a qué hora pasará el camión y consultamos el viento, la lluvia y la nieve. El color indica el riesgo para la carga. No hace falta detenerse.`,
            `Every ${dist(step)} we estimate when the truck will pass and check wind, rain and snow. The color shows risk for this load. No stop is required.`,
          )}
        </p>
        <div className="grid grid-cols-3 gap-2 mt-2">
          {[10, 25, 50].map((x) => (
            <button
              type="button"
              key={x}
              aria-pressed={step === x}
              onClick={() => S(x)}
              className={"btn " + (step === x ? "primary" : "soft")}
            >
              {dist(x)}
            </button>
          ))}
        </div>
        {error && (
          <p className="text-sm my-2 font-semibold" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn primary w-full mt-5">
          {busy ? (
            <>
              <LoaderCircle size={18} className="animate-spin" />
              {t("Calculando rutas y clima…", "Analyzing routes and weather…")}
            </>
          ) : (
            <>
              <Search size={18} />
              {t("Analizar rutas", "Analyze routes")}
            </>
          )}
        </button>
      </fieldset>
    </form>
  );
}
