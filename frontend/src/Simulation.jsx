import React, { useEffect, useState, useRef, useMemo } from "react";
import { createPortal } from "react-dom";
import { Marker } from "maplibre-gl";
import { Truck, Pause, Play, RotateCcw, X } from "lucide-react";
import { createTrack } from "./playback";

const duration = 30000;
export default function Simulation({
  api,
  route,
  t,
  date,
  dist,
  close,
  setHour,
  onProgress,
  hidden,
}) {
  const locate = useMemo(() => createTrack(route), [route]);
  const [el] = useState(() => {
    const div = document.createElement("div");
    div.className = "simulation-truck";
    return div;
  });
  const [playing, play] = useState(true);
  const [progress, set] = useState(0);
  const current = useRef(0);
  const marker = useRef(null);
  useEffect(() => {
    const map = api.current.map;
    api.current.fit();
    marker.current = new Marker({ element: el })
      .setLngLat(locate(0).coord)
      .addTo(map);
    return () => marker.current.remove();
  }, [api, el, locate]);
  function move(p) {
    current.current = p;
    marker.current?.setLngLat(locate(p).coord);
  }
  useEffect(() => {
    if (!playing || hidden) return;
    let frame,
      prev,
      painted = 0;
    function advance(now) {
      const p = Math.min(
        1,
        current.current + Math.min(100, now - (prev ?? now)) / duration,
      );
      prev = now;
      move(p);
      if (now - painted >= 80 || p === 1) {
        painted = now;
        set(p);
      }
      if (p === 1) play(false);
      else frame = requestAnimationFrame(advance);
    }
    frame = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(frame);
  }, [playing, hidden, locate]);
  const { stamp, mile } = locate(progress);
  const hour = Math.floor((progress * route.durationSeconds) / 3600);
  useEffect(() => setHour(Math.min(48, hour)), [hour, setHour]);
  useEffect(() => {
    if (playing && !hidden) onProgress(mile);
  }, [mile, playing, hidden]);
  const ended = progress === 1;
  return (
    <div className="float rounded-2xl px-4 py-3 w-full max-w-[390px]">
      {createPortal(<Truck size={25} strokeWidth={2.25} />, el)}
      <div className="flex items-center gap-2">
        <button
          className="btn primary"
          aria-label={
            ended
              ? t("Repetir", "Replay")
              : playing
                ? t("Pausar", "Pause")
                : t("Continuar", "Resume")
          }
          onClick={() => {
            if (ended) {
              move(0);
              set(0);
            }
            play(!playing);
          }}
        >
          {ended ? (
            <RotateCcw size={17} />
          ) : playing ? (
            <Pause size={17} />
          ) : (
            <Play size={17} />
          )}
        </button>
        <div className="flex-1 text-xs">
          <b className="text-sm">
            {t("Simulación", "Simulation")} · {Math.floor(progress * 100)}%
          </b>
          <p>{date(stamp)}</p>
        </div>
        <button
          className="btn soft"
          aria-label={t("Salir de la simulación", "Exit simulation")}
          onClick={close}
        >
          <X size={17} />
        </button>
      </div>
      <input
        type="range"
        min="0"
        max="1000"
        className="block w-full h-8"
        aria-label={t("Avance del camión", "Truck progress")}
        value={Math.round(progress * 1000)}
        onChange={(e) => {
          play(false);
          const p = Number(e.target.value) / 1000;
          move(p);
          set(p);
        }}
      />
      <div className="text-xs flex flex-wrap justify-between gap-1">
        <span>
          {dist(mile)} / {dist(route.distanceMiles)}
        </span>
        <b>
          {ended
            ? t("Llegada", "Arrived")
            : t("Restan ", "Remaining ") + dist(route.distanceMiles - mile)}
        </b>
      </div>
    </div>
  );
}
