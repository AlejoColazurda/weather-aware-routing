import React, { useEffect, useMemo, useRef, useState } from "react";
import { BellRing, Volume2, X } from "lucide-react";
import { exposures, approaching, locateMile } from "./weatherAlerts";

let context;
export function unlock() {
  try {
    context ??= new AudioContext();
    if (context.state !== "running") context.resume().catch(() => {});
  } catch {
    /* Text alerts remain available without Web Audio. */
  }
}
export function chime() {
  unlock();
  if (!context) return;
  const now = context.currentTime;
  for (const [delay, hz] of [
    [0, 660],
    [0.23, 880],
  ]) {
    const start = now + delay,
      osc = context.createOscillator(),
      gain = context.createGain();
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.13, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);
    osc.connect(gain).connect(context.destination);
    osc.start(start);
    osc.stop(start + 0.35);
  }
}
async function notify(title, body, silent) {
  if (!("Notification" in window) || Notification.permission !== "granted")
    return;
  const registration = await navigator.serviceWorker.register("/alerts-sw.js");
  const worker = registration.active
    ? registration
    : await navigator.serviceWorker.ready;
  await worker.showNotification(title, {
    body,
    tag: "wayline-weather",
    silent,
  });
}

export function AlertSettings({ prefs, save, t }) {
  const [message, set] = useState("");
  const supported = "Notification" in window && "serviceWorker" in navigator;
  const enabled =
    supported && prefs.systemAlerts && Notification.permission === "granted";
  async function permission() {
    if (enabled) {
      save("systemAlerts", false);
      set("");
      return;
    }
    try {
      if ((await Notification.requestPermission()) === "granted") {
        await navigator.serviceWorker.register("/alerts-sw.js");
        save("systemAlerts", true);
        set("");
        return;
      }
    } catch {}
    set(
      t(
        "Las notificaciones del sistema no están habilitadas. Seguirás viendo los avisos en la app.",
        "System notifications unavailable. In-app alerts remain active.",
      ),
    );
  }
  return (
    <section className="soft rounded-2xl p-3 mb-4 text-sm">
      <h3 className="flex items-center gap-2 font-bold">
        <BellRing size={17} />
        {t("Avisos de clima", "Weather alerts")}
      </h3>
      <p className="text-xs muted mt-1">
        {t(
          "Avisamos desde riesgo alto. Mantené Wayline abierta para recibir avisos del viaje.",
          "Alerts start at High risk. Keep Wayline open for trip alerts.",
        )}
      </p>
      <label className="flex items-center justify-between min-h-11">
        {t("Sonido", "Sound")}
        <input
          className="size-5"
          type="checkbox"
          checked={prefs.sound !== false}
          onChange={(e) => {
            save("sound", e.target.checked);
            if (e.target.checked) chime();
          }}
        />
      </label>
      {supported && (
        <label className="flex items-center justify-between min-h-11">
          {t("Notificaciones del sistema", "System notifications")}
          <input
            type="checkbox"
            className="size-5"
            checked={!!enabled}
            onChange={permission}
          />
        </label>
      )}
      <button
        className="btn accent w-full"
        onClick={async () => {
          chime();
          set(t("Prueba de sonido · Dos tonos", "Sound test · Two tones"));
          if (enabled)
            try {
              await notify("Wayline", t("Prueba de aviso", "Test alert"), true);
            } catch {
              set(
                t(
                  "No se pudo enviar la prueba al sistema.",
                  "System test failed.",
                ),
              );
            }
        }}
      >
        <Volume2 size={16} />
        {t("Probar sonido", "Test sound")}
      </button>
      {message && (
        <p role="status" className="text-xs">
          {message}
        </p>
      )}
    </section>
  );
}

export function useAlerts({
  route,
  gps,
  prefs,
  simulation,
  t,
  dist,
  speed,
  labels,
  date,
}) {
  const [notice, set] = useState(null);
  const groups = useMemo(() => exposures(route?.checkpoints || []), [route]);
  const seen = useRef(new Set());
  useEffect(() => {
    if (prefs.sound === false) return;
    const arm = () => unlock();
    window.addEventListener("pointerdown", arm);
    window.addEventListener("keydown", arm);
    return () => {
      window.removeEventListener("pointerdown", arm);
      window.removeEventListener("keydown", arm);
    };
  }, [prefs.sound]);
  function issue(group, mode) {
    const p = route.checkpoints[group.index],
      w = p.weather;
    const title =
      (mode === "sim" ? t("Simulación · ", "Simulation · ") : "") +
      (group.level === 4
        ? labels[4]
        : t("Riesgo ", "Risk · ") + labels[group.level].toLowerCase());
    const metric = prefs.length === "km";
    const precip = (v) =>
      metric ? +(v * 25.4).toFixed(2) + " mm/h" : +v.toFixed(3) + " in/h";
    const details = w
      ? [
          w.windMph >= 25 && t("Viento ", "Wind ") + speed(w.windMph),
          w.rainInPerHour >= 0.1 &&
            t("Lluvia ", "Rain ") + precip(w.rainInPerHour),
          w.snowInPerHour >= 0.5 &&
            t("Nieve ", "Snow ") + precip(w.snowInPerHour),
        ]
          .filter(Boolean)
          .join(" · ")
      : "";
    const body = [
      details,
      dist(p.mile) + t(" desde el origen", " from start"),
      date(p.eta),
    ]
      .filter(Boolean)
      .join(" · ");
    set({ title, body, index: group.index });
    if (
      prefs.sound !== false &&
      (!prefs.systemAlerts ||
        document.visibilityState === "visible" ||
        mode === "sim")
    )
      chime();
    if (prefs.systemAlerts && mode !== "sim")
      notify(
        "Wayline · " + title,
        body,
        prefs.sound === false || document.visibilityState === "visible",
      ).catch(() => {
        if (prefs.sound !== false && document.hidden) chime();
      });
  }
  const simulated = useRef(new Set());
  const previousSimulation = useRef(simulation);
  useEffect(() => {
    seen.current.clear();
    simulated.current.clear();
    set(null);
    if (groups.length) {
      const worst = groups.reduce((a, b) => (a.level >= b.level ? a : b));
      issue(worst, "plan");
      if (worst.start <= 10) seen.current.add(worst.index);
    }
  }, [groups]);
  useEffect(() => {
    if (previousSimulation.current !== simulation) {
      previousSimulation.current = simulation;
      simulated.current.clear();
      set(null);
    }
  }, [simulation]);
  useEffect(() => {
    if (
      !route ||
      !gps.location ||
      simulation ||
      !groups.length ||
      Date.now() - gps.location.timestamp > 60000
    )
      return;
    const group = approaching(
      groups,
      locateMile(route, gps.location),
      seen.current,
    );
    if (group) {
      seen.current.add(group.index);
      issue(group, "gps");
    }
  }, [gps.location, groups, simulation]);
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => set(null), 12000);
    return () => clearTimeout(id);
  }, [notice]);
  return {
    notice,
    dismiss: () => set(null),
    progress: (mile) => {
      const group = approaching(groups, mile, simulated.current);
      if (group) {
        simulated.current.add(group.index);
        issue(group, "sim");
      }
    },
  };
}
export function Notice({ alerts, t, check }) {
  const { notice, dismiss } = alerts;
  if (!notice) return null;
  return (
    <div className="weather-notice float" role="alert">
      <BellRing size={20} />
      <button
        className="text-left flex-1"
        onClick={() => {
          dismiss();
          check(notice.index);
        }}
      >
        <b>{notice.title}</b>
        <p className="text-xs mt-1">{notice.body}</p>
      </button>
      <button
        className="btn"
        aria-label={t("Cerrar aviso", "Dismiss alert")}
        onClick={dismiss}
      >
        <X size={18} />
      </button>
    </div>
  );
}
