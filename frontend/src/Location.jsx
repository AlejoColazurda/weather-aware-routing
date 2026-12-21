import React, { useState, useEffect, useRef } from "react";
import { LocateFixed, LoaderCircle, LocateOff } from "lucide-react";

function message(code, t) {
  if (code === 3)
    return t(
      "La ubicación tardó demasiado. Reintentá o escribí el origen.",
      "Location request timed out. Retry or type the origin.",
    );
  if (code === 1)
    return t(
      "Permiso denegado. Podés habilitar la ubicación en el navegador o escribir el origen.",
      "Permission denied. Enable location in your browser or type an origin.",
    );
  return t(
    "No se pudo obtener la ubicación. Reintentá o ingresá el origen.",
    "Location unavailable. Retry or enter the origin.",
  );
}

const options = { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 };
export function useLiveLocation() {
  const [location, set] = useState(null),
    [active, enable] = useState(false),
    [error, fail] = useState(0);
  useEffect(() => {
    if (!active) return;
    let live = true;
    let hasPosition = false;
    function stop(e) {
      if (hasPosition && e.code !== 1) {
        if (live && e.code === 2) {
          set(null);
          fail(2);
        }
        return;
      }
      if (live) {
        fail(e.code || 2);
        enable(false);
        set(null);
      }
    }
    if (!navigator.geolocation) {
      stop({ code: 2 });
      return;
    }
    const id = navigator.geolocation.watchPosition(
      ({ coords, timestamp }) => {
        hasPosition = true;
        if (live) fail(0);
        if (live)
          set({ lat: coords.latitude, lng: coords.longitude, timestamp });
      },
      stop,
      options,
    );
    return () => {
      live = false;
      navigator.geolocation?.clearWatch(id);
    };
  }, [active]);
  return {
    location,
    active,
    error,
    toggle: () => {
      set(null);
      fail(0);
      enable(!active);
    },
    dismiss: () => fail(0),
  };
}

export function LocationControl({ gps, t }) {
  const label = gps.active
    ? t("Detener ubicación en vivo", "Stop live location")
    : t("Mostrar mi ubicación en vivo", "Show my live location");
  const Icon = gps.active
    ? gps.location
      ? LocateOff
      : LoaderCircle
    : LocateFixed;
  return (
    <>
      <button
        className={"btn " + (gps.active ? "primary" : "")}
        onClick={gps.toggle}
        aria-label={label}
        title={label}
        aria-pressed={gps.active}
      >
        <Icon
          size={19}
          className={gps.active && !gps.location ? "animate-spin" : ""}
        />
      </button>
      {gps.error !== 0 && (
        <button
          role="alert"
          onClick={gps.dismiss}
          className="absolute top-0 right-13 float text-left p-3 rounded-xl w-52 text-sm"
        >
          {message(gps.error, t)} ×
        </button>
      )}
    </>
  );
}

// A trip uses a snapshot. Moving after submission never changes its endpoints.
export function OriginButton({ t, change, current, busy, setBusy }) {
  const [error, fail] = useState(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  function locate() {
    fail(0);
    const apply = ({ latitude, longitude }) => {
      if (!mounted.current) return;
      change({
        label:
          t("Mi ubicación", "My location") +
          " · " +
          latitude.toFixed(4) +
          ", " +
          longitude.toFixed(4),
        lat: latitude,
        lng: longitude,
      });
      setBusy(false);
    };
    if (current && Date.now() - current.timestamp < 15000)
      return apply({ latitude: current.lat, longitude: current.lng });
    if (!navigator.geolocation) return fail(2);
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => apply(coords),
      (e) => {
        if (mounted.current) {
          setBusy(false);
          fail(e.code || 2);
        }
      },
      options,
    );
  }
  return (
    <>
      <button type="button" className="btn accent mb-2" onClick={locate}>
        {busy ? (
          <LoaderCircle size={16} className="animate-spin" />
        ) : (
          <LocateFixed size={16} />
        )}
        {busy
          ? t("Buscando ubicación…", "Locating…")
          : t("Usar mi ubicación como origen", "Use my location as origin")}
      </button>
      {error !== 0 && (
        <p className="text-sm mb-2" role="alert">
          {message(error, t)}
        </p>
      )}
    </>
  );
}
