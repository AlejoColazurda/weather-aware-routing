import { createPortal } from "react-dom";
import { Truck } from "lucide-react";
import { windGrid, renderWind } from "./wind";
import { LocationControl } from "./Location";
import React, { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
maplibregl.setWorkerUrl(workerUrl);
import "maplibre-gl/dist/maplibre-gl.css";
import { Plus, Minus, Scan } from "lucide-react";

const colors = ["#188366", "#e8b326", "#e47120", "#dc374c", "#882ba9"];
const keys = ["LOW", "MODERATE", "HIGH", "SEVERE", "NO_TRAVEL"];
const fc = (features) => ({ type: "FeatureCollection", features });
export default function MapView(props) {
  const { trip, index, theme, h, on, opacity, t, gps, point } = props;
  const live = useRef(null);
  const [markerElement] = useState(() => document.createElement("div"));
  const hasRoute = !!trip.routes[index];
  const host = useRef(),
    instance = useRef(),
    wind = useRef(),
    latest = useRef(props);
  latest.current = props;
  const [error, setError] = useState(false),
    [ready, setReady] = useState(false);
  const fit = () => {
    const map = instance.current;
    if (!map) return;
    const { trip, mobile, detailsOpen } = latest.current;
    const bounds = new maplibregl.LngLatBounds();
    if (trip.routes.length)
      trip.routes.forEach((r) =>
        r.checkpoints.forEach((p) => bounds.extend([p.lng, p.lat])),
      );
    else {
      if (latest.current.gps.location) {
        const { lng, lat } = latest.current.gps.location;
        map.jumpTo({ center: [lng, lat], zoom: 12 });
      }
      return;
    }
    const w = host.current.clientWidth,
      y = host.current.clientHeight;
    const pad = mobile
      ? {
          left: Math.min(62, w * 0.19),
          right: Math.min(116, w * 0.3),
          top: Math.min(135, y * 0.26),
          bottom: Math.min(358, y * 0.52),
        }
      : {
          left: detailsOpen ? Math.min(450, w * 0.4) : Math.min(112, w * 0.12),
          right: Math.min(112, w * 0.12),
          top: Math.min(130, y * 0.24),
          bottom: Math.min(266, y * 0.38),
        };
    map.fitBounds(bounds, { padding: pad, maxZoom: 13, duration: 0 });
  };
  useEffect(() => {
    let map;
    try {
      map = instance.current = new maplibregl.Map({
        container: host.current,
        center: [0, 20],
        zoom: 1,
        style: { version: 8, sources: {}, layers: [] },
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
      });
    } catch (err) {
      console.error(err);
      setError(true);
      return;
    }
    map.addControl(
      new maplibregl.AttributionControl({ compact: true }),
      "bottom-right",
    );
    map.on("error", (e) => {
      console.error(e.error);
      setError(true);
    });
    map.on("load", () => {
      map.addSource("osm", {
        type: "raster",
        tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
        tileSize: 256,
        maxzoom: 19,
        attribution:
          '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      });
      for (const style of ["light_all", "dark_all"]) {
        map.addLayer({
          id: style,
          type: "raster",
          source: "osm",
          paint:
            style === "dark_all"
              ? {
                  "raster-saturation": -0.78,
                  "raster-brightness-min": 0.96,
                  "raster-brightness-max": 0.07,
                  "raster-hue-rotate": 180,
                }
              : { "raster-saturation": -0.65, "raster-contrast": -0.08 },
          layout: { visibility: "none" },
        });
      }
      const canvas = document.createElement("canvas");
      canvas.className = "absolute inset-0 w-full h-full pointer-events-none";
      map.addSource("wind", {
        type: "canvas",
        canvas,
        animate: false,
        coordinates: [
          [-1, 1],
          [1, 1],
          [1, -1],
          [-1, -1],
        ],
      });
      map.addLayer({
        id: "wind",
        type: "raster",
        source: "wind",
        paint: { "raster-fade-duration": 0 },
      });
      wind.current = canvas;
      for (const id of ["routes", "checks"])
        map.addSource(id, { type: "geojson", data: fc([]) });
      for (const [id, width, color] of [
        ["alternatives", 5, "#758aa0"],
        ["outline", 10, "#fff"],
        ["selected", 6, "#175bdc"],
      ]) {
        map.addLayer({
          id,
          source: "routes",
          type: "line",
          layout: { "line-join": "round", "line-cap": "round" },
          filter: [
            id === "alternatives" ? "!=" : "==",
            ["get", "selected"],
            true,
          ],
          paint: { "line-width": width, "line-color": color },
        });
      }
      map.addLayer({
        id: "dots",
        type: "circle",
        source: "checks",
        paint: {
          "circle-radius": [
            "interpolate",
            ["linear"],
            ["zoom"],
            3,
            3.75,
            7,
            4.75,
            11,
            6,
          ],
          "circle-color": ["get", "color"],
          "circle-stroke-width": 0.75,
          "circle-stroke-color": "white",
        },
      });
      // The route remains continuous over the weather samples.
      map.moveLayer("dots", "selected");
      map.setLayoutProperty("dots", "visibility", "none");
      map.on("click", (e) => {
        const box = [
          [e.point.x - 7, e.point.y - 7],
          [e.point.x + 7, e.point.y + 7],
        ];
        const features = map.queryRenderedFeatures(box, {
          layers: ["dots", "selected", "alternatives"],
        });
        const f =
          features.find((item) => item.layer.id === "dots") ?? features[0];
        if (f?.layer.id === "dots") latest.current.check(f.properties.i);
        else if (f) latest.current.select(f.properties.i);
      });
      map.on("mousemove", (e) => {
        map.getCanvas().style.cursor = map.queryRenderedFeatures(e.point, {
          layers: ["dots", "selected", "alternatives"],
        }).length
          ? "pointer"
          : "";
      });
      setReady(true);
    });
    const observer = new ResizeObserver(() => {
      map.resize();
      fit();
    });
    observer.observe(host.current);
    return () => {
      observer.disconnect();
      map.remove();
    };
  }, []);
  useEffect(() => {
    if (!ready) return;
    const map = instance.current;
    const night = theme === "night" || theme === "mix";
    map.setLayoutProperty("dark_all", "visibility", night ? "visible" : "none");
    map.setLayoutProperty(
      "light_all",
      "visibility",
      night ? "none" : "visible",
    );
    map.setPaintProperty(
      "selected",
      "line-color",
      night ? "#54d8ff" : "#175bdc",
    );
    map.setPaintProperty("outline", "line-color", night ? "#102238" : "#fff");
  }, [theme, ready]);
  useEffect(() => {
    if (ready)
      instance.current.setLayoutProperty(
        "dots",
        "visibility",
        props.showSamples ? "visible" : "none",
      );
  }, [props.showSamples, ready]);
  useEffect(() => {
    if (!ready) return;
    fit();
    const dest = [...(trip.stops || []), trip.b];
    const order = trip.routes[index]?.visits?.map((v) => dest[v.place]) || [
      trip.b,
    ];
    const markers = order.slice(0, -1).map((place, i) => {
      const el = document.createElement("button");
      el.className = "pin";
      el.textContent = String(i + 1);
      el.title = place.label;
      el.setAttribute("aria-label", place.label);
      el.onclick = () =>
        latest.current.edit(
          place === trip.b ? "b" : "stop" + dest.indexOf(place),
        );
      return new maplibregl.Marker({
        element: el,
        anchor: "bottom",
      })
        .setLngLat([place.lng, place.lat])
        .addTo(instance.current);
    });
    return () => markers.forEach((m) => m.remove());
  }, [trip, index, ready, props.detailsOpen]);
  useEffect(() => {
    if (!ready) return;
    const map = instance.current;
    map.getSource("routes").setData(
      fc(
        trip.routes.map((r, i) => ({
          type: "Feature",
          geometry: r.geometry,
          properties: { i, selected: index === i },
        })),
      ),
    );
    map.getSource("checks").setData(
      fc(
        (trip.routes[index]?.checkpoints || []).map((p, i) => ({
          type: "Feature",
          geometry: { type: "Point", coordinates: [p.lng, p.lat] },
          properties: { i, color: colors[keys.indexOf(p.risk)] || "#758491" },
        })),
      ),
    );
  }, [trip, index, ready]);
  useEffect(() => {
    if (!ready || !gps.location) {
      live.current?.remove();
      live.current = null;
      return;
    }
    const map = instance.current;
    const coord = [gps.location.lng, gps.location.lat];
    if (!live.current) {
      live.current = new maplibregl.Marker({ element: markerElement })
        .setLngLat(coord)
        .addTo(map);
      map.easeTo({
        center: coord,
        zoom: Math.max(map.getZoom(), 12),
        duration: 450,
        padding: {
          bottom: latest.current.mobile ? 160 : 0,
          left: latest.current.mobile ? 0 : 330,
          top: 0,
          right: 0,
        },
        retainPadding: false,
      });
    } else live.current.setLngLat(coord);
  }, [ready, gps.location, markerElement]);
  useEffect(() => {
    markerElement.classList.toggle("live-truck", hasRoute);
    markerElement.classList.toggle("live-position", !hasRoute);
    markerElement.setAttribute("role", "img");
    markerElement.setAttribute(
      "aria-label",
      hasRoute
        ? t("Ubicación del camión", "Truck location")
        : t("Ubicación actual", "Current position"),
    );
  }, [markerElement, hasRoute, t]);
  useEffect(() => {
    if (!ready || point == null) return;
    const map = instance.current,
      pt = trip.routes[index]?.checkpoints[point];
    if (!pt) return;
    const el = document.createElement("div");
    el.className = "active-position";
    const coord = [pt.lng, pt.lat];
    const marker = new maplibregl.Marker({ element: el })
      .setLngLat(coord)
      .addTo(map);
    const { clientWidth: w, clientHeight: y } = host.current;
    map.easeTo({
      center: coord,
      offset: latest.current.mobile ? [0, -y * 0.25] : [w * 0.14, 0],
      duration: 350,
    });
    return () => marker.remove();
  }, [ready, point, index, trip]);
  useEffect(() => {
    if (!ready) return;
    const map = instance.current,
      canvas = wind.current;
    const points = [
      ...new Map(
        trip.routes
          .flatMap((r) => r.checkpoints)
          .map((p) => [[p.lng, p.lat].join(), p]),
      ).values(),
    ];
    map.setPaintProperty(
      "wind",
      "raster-opacity",
      on && points.length ? opacity / 100 : 0,
    );
    if (!on || !points.length) return;
    const distance = Math.max(...trip.routes.map((r) => r.distanceMiles));
    const grid = windGrid(
      points,
      1.6 * Math.max(1, Math.min(trip.step, distance)),
    );
    canvas.width = grid.w;
    canvas.height = grid.height;
    const ctx = canvas.getContext("2d");
    const image = ctx.createImageData(grid.w, grid.height);
    renderWind(grid, h, image.data);
    ctx.putImageData(image, 0, 0);
    const source = map.getSource("wind");
    source.setCoordinates(grid.coordinates);
    source.play();
    source.pause();
  }, [trip, h, opacity, on, ready]);
  return (
    <>
      {hasRoute &&
        gps.location &&
        createPortal(<Truck size={25} strokeWidth={2.25} />, markerElement)}
      <div style={{ position: "absolute", inset: 0 }} ref={host} />
      {error && (
        <button
          className="float absolute top-20 left-1/2 -translate-x-1/2 rounded-xl p-3 text-sm"
          onClick={() => location.reload()}
        >
          {t("Mapa no disponible. Reintentar", "Map unavailable. Retry")}
        </button>
      )}
      <div className="tools float rounded-xl absolute flex flex-col right-3 top-20">
        <LocationControl gps={gps} t={t} />
        {[
          [Plus, "+", () => instance.current?.zoomIn()],
          [Minus, "−", () => instance.current?.zoomOut()],
          [Scan, t("Centrar", "Recenter"), fit],
        ].map(([Icon, name, action]) => (
          <button key={name} aria-label={name} className="btn" onClick={action}>
            <Icon size={18} />
          </button>
        ))}
      </div>
    </>
  );
}
