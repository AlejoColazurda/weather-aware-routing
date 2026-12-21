import { useSyncExternalStore } from "react";

function subscribe(refresh) {
  window.addEventListener("online", refresh);
  window.addEventListener("offline", refresh);
  return () => {
    window.removeEventListener("online", refresh);
    window.removeEventListener("offline", refresh);
  };
}
export function useOnline() {
  return useSyncExternalStore(subscribe, () => navigator.onLine);
}

export async function requestError(t, response, search = false) {
  const status = response?.status;
  const body = await response?.json().catch(() => null);
  if (body?.code === "DISTANCE_LIMIT")
    return t(
      "No pudimos dividir este viaje largo. Agregá una parada intermedia sobre la ruta.",
      "We couldn't split this long trip. Add a stop along the route.",
    );
  if (status === 422)
    return t(
      "No encontramos una ruta para camión. Revisá los accesos al origen, las paradas y el destino.",
      "No truck route found. Check access to the origin, stops and destination.",
    );
  if (status === 400)
    return t(
      "Revisá los datos ingresados.",
      "Check the information you entered.",
    );
  if (status === 429)
    return t(
      "Hay demasiadas consultas. Esperá un momento y reintentá.",
      "Too many requests. Wait a moment and try again.",
    );
  if (status === 504 || status === 408)
    return t(
      "La consulta tardó demasiado. Volvé a intentar.",
      "The request timed out. Try again.",
    );
  if (!status)
    return t(
      "No pudimos conectar con Wayline. Revisá tu conexión y reintentá.",
      "Could not reach Wayline. Check your connection and retry.",
    );
  return search
    ? t(
        "El buscador de lugares no está disponible. Reintentá en unos minutos.",
        "Place search is unavailable. Try again in a few minutes.",
      )
    : t(
        "El servicio de rutas no está disponible. Reintentá en unos minutos.",
        "Routing is unavailable. Try again in a few minutes.",
      );
}
