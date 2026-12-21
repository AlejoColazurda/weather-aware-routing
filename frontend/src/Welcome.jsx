import React, { useState, useEffect } from "react";
import { Route, Languages, Milestone, Weight, ArrowRight } from "lucide-react";
import "./welcome.css";

export function Choices({ label, options, value, change }) {
  return (
    <div className="unit-choice" role="group" aria-label={label}>
      {options.map(([id, name]) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          onClick={() => change(id)}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

export default function Welcome({ initial, finish }) {
  const [prefs, set] = useState(initial);
  const [drawing, draw] = useState(false);
  const t = (es, en) => (prefs.lang === "es" ? es : en);
  useEffect(() => {
    document.documentElement.lang = prefs.lang;
  }, [prefs.lang]);
  useEffect(() => {
    if (!drawing) return;
    const timer = setTimeout(() => finish(prefs), 3000);
    return () => clearTimeout(timer);
  }, [drawing, finish, prefs]);
  const rows = [
    [
      "lang",
      Languages,
      t("Idioma", "Language"),
      [
        ["es", "Español"],
        ["en", "English"],
      ],
    ],
    [
      "length",
      Milestone,
      t("Distancia", "Distance"),
      [
        ["km", t("Kilómetros", "Kilometers") + " · km"],
        ["mi", t("Millas", "Miles") + " · mi"],
      ],
    ],
    [
      "mass",
      Weight,
      t("Peso de la carga", "Load weight"),
      [
        ["kg", t("Kilogramos", "Kilograms") + " · kg"],
        ["lb", t("Libras", "Pounds") + " · lb"],
      ],
    ],
  ];
  return (
    <main className="intro">
      <svg
        className="intro-line"
        viewBox="0 0 1000 760"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d="M-50 165H178Q264 165 264 251V497Q264 580 185 580H105Q40 580 40 674V820M720 -60V105Q720 185 814 185H861Q952 185 952 272V355Q952 445 862 445H790Q711 445 711 545V670Q711 744 840 744H1050"
          fill="none"
          stroke="currentColor"
          strokeWidth="13"
        />
        {[
          [170, 165],
          [264, 418],
          [944, 230],
          [711, 614],
        ].map(([x, y]) => (
          <circle
            key={x}
            cx={x}
            cy={y}
            r="18"
            fill="white"
            stroke="currentColor"
            strokeWidth="10"
          />
        ))}
      </svg>
      {drawing ? (
        <div className="greeting" role="status">
          <Route size={102} strokeWidth={1.6} />
          <h1>
            {t("Bienvenido a", "Welcome to")} <strong>Wayline</strong>
          </h1>
        </div>
      ) : (
        <form
          className="setup"
          onSubmit={(e) => {
            e.preventDefault();
            const saved = { ...prefs, configured: true };
            try {
              localStorage.setItem("wayline", JSON.stringify(saved));
            } catch {}
            set(saved);
            draw(true);
          }}
        >
          <div className="flex items-center gap-2 text-[22px] font-extrabold tracking-tight">
            <Route size={28} className="accent" />
            Wayline
          </div>
          <h1>{t("Prepará tu viaje", "Set up your trip")}</h1>
          <p className="muted text-sm">
            {t(
              "Podés cambiar estas preferencias en Ajustes.",
              "You can change these preferences in Settings.",
            )}
          </p>
          {rows.map(([key, Icon, label, options]) => (
            <section key={key}>
              <h2 className="flex items-center gap-2 text-sm font-bold mb-2">
                <Icon size={17} />
                {label}
              </h2>
              <Choices
                {...{ label, options }}
                value={prefs[key]}
                change={(id) => set({ ...prefs, [key]: id })}
              />
            </section>
          ))}
          <button className="btn primary w-full mt-6" type="submit">
            {t("Continuar", "Continue")}
            <ArrowRight size={17} />
          </button>
        </form>
      )}
    </main>
  );
}
