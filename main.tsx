import React, { useState as state, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { useReducedMotion } from "motion/react";
import { Map as Atlas } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import * as ec from "echarts/core";
import { LineChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import {
  Plus,
  Minus,
  Play,
  Pause,
  Scan,
  ArrowUpRight,
  MapPin,
  ChevronRight,
  Columns2,
  Copy,
  Check,
  X,
  LocateFixed,
} from "lucide-react";
import "./style.css";
ec.use([LineChart, GridComponent, TooltipComponent, CanvasRenderer]);
const [db, india] = await Promise.all(
  ["data", "soi"].map((f) => fetch("/" + f + ".json").then((r) => r.json())),
);
import { bbox } from "@turf/bbox";
import { booleanPointInPolygon } from "@turf/boolean-point-in-polygon";
const q = new URLSearchParams(location.search),
  crops = Object.keys(db.data);
const colors = ["#d1e7c4", "#98c79f", "#56a184", "#23765f", "#084738"],
  grey = "#c6c9ca";
const fmt = (v: number) =>
  v == null
    ? "—"
    : "₹" + v.toLocaleString("en-IN", { maximumFractionDigits: 2 });
const name = (i: number) => (i ? db.names[i] : "India");
const date = (i: number) => String(13 + i) + " Dec 2026";
const shade = (v: number) =>
  !v ? grey : colors[[1000, 1500, 2000, 2500].filter((n) => v >= n).length];
const sorted = (a: number, b: number) => name(a).localeCompare(name(b));
const states: number[] = india.features
  .map((f: any) => f.id)
  .filter((i: number) => !name(i).startsWith("Disputed"))
  .sort(sorted);
const getDistricts = () => fetch("/dist.json").then((r) => r.json());
const cache: Record<string, any> = {};
type Market = [number, number, string, string, number];
function App() {
  const [crop, setCrop] = state(
      crops.find((c) => c === q.get("crop")) || "Tomato",
    ),
    [day, setDay] = state<number>(
      db.days.includes(q.get("day")) ? db.days.indexOf(q.get("day")) : 13,
    ),
    [play, toggle] = state(false);
  const [area, choose] = state(
      states.includes(Number(q.get("region"))) ? Number(q.get("region")) : 0,
    ),
    [dist, pick] = state(Number(q.get("district")) || 0),
    [districts, setDistricts] = state<any>(null);
  const [mode, open] = state(q.has("compare") ? "compare" : ""),
    [pair, setPair] = state([
      Number(q.get("left")) || 0,
      Number(q.get("compare")) || 0,
    ]),
    [near, setNear] = state(area),
    [msg, say] = state("");
  const [ready, setReady] = state(false),
    [copied, copy] = state(false),
    [markets, setMarkets] = state<Market[][]>([]),
    [tab, show] = state(q.get("tab") === "markets" || !!dist);
  const reduced = useReducedMotion(),
    map = useRef<Atlas | null>(null),
    chart = useRef<HTMLDivElement>(null),
    modal = useRef<HTMLDialogElement>(null),
    list = useRef<HTMLDivElement>(null);
  const all = districts?.features || [],
    children = (s: number): number[] =>
      all
        .filter((f: any) => f.properties.parent === s)
        .map((f: any) => f.id)
        .sort(sorted);
  const subs = children(area),
    selected = subs.includes(dist) ? dist : area,
    series = db.data[crop],
    table = series[day],
    price = (i: number) => table[i]?.[0],
    count = (i: number) => table[i]?.[1] || 0;
  const change = (i: number) => {
    const prev = series[day - 1]?.[i]?.[0];
    if (!prev || !price(i)) return "No prior comparison";
    const v = 100 * (price(i) / prev - 1);
    return (v > 0 ? "+" : "") + v.toFixed(1) + "% vs " + (12 + day) + " Dec";
  };
  const ids = area ? subs : states;
  const ranks = ids.filter((i) => price(i)).sort((a, b) => price(b) - price(a));
  const rows = (markets[day] || [])
    .filter(
      ([s, d]) =>
        !area || (s === area && (selected === area || d === selected)),
    )
    .sort((a, b) => b[4] - a[4]);
  function go(s: number, d = 0) {
    choose(s);
    pick(d);
    show(!!d);
    open("");
    say("");
    document.getElementById("tip")!.hidden = true;
  }
  const latest = useRef({ go, area, price, change, count, day });
  latest.current = { go, area, price, change, count, day };
  useEffect(() => {
    getDistricts().then(setDistricts);
  }, []);
  useEffect(() => {
    let live = true;
    setMarkets(cache[crop] || []);
    if (!cache[crop])
      fetch("/" + crop + ".json")
        .then((r) => r.json())
        .then((v) => {
          cache[crop] = v;
          if (live) setMarkets(v);
        });
    return () => {
      live = false;
    };
  }, [crop]);
  useEffect(() => {
    const url = new URLSearchParams({
      crop,
      day: db.days[day],
      region: String(area),
      district: String(dist),
      tab: tab ? "markets" : "rank",
    });
    if (mode === "compare") {
      url.set("left", String(pair[0]));
      url.set("compare", String(pair[1]));
    }
    history.replaceState(null, "", "?" + url);
  }, [area, dist, crop, day, tab, mode, pair]);
  useEffect(() => {
    if (mode) {
      toggle(false);
      modal.current?.showModal();
    } else modal.current?.close();
  }, [mode]);
  useEffect(() => {
    if (play) {
      let id = setInterval(() => setDay((i) => (i + 1) % 14), 1250);
      return () => clearInterval(id);
    }
  }, [play]);
  useEffect(() => {
    list.current?.scrollTo(0, 0);
  }, [selected, crop, tab]);
  useEffect(() => {
    const m = (map.current = new Atlas({
      container: "map",
      style: { version: 8, sources: {}, layers: [] },
      center: [81, 22],
      zoom: 2,
      attributionControl: false,
      renderWorldCopies: false,
      dragRotate: false,
      pitchWithRotate: false,
      maxPitch: 0,
    }));
    m.touchZoomRotate.disableRotation();
    m.on("load", () => {
      m.addSource("regions", { type: "geojson", data: india });
      m.addLayer({
        id: "land",
        type: "fill",
        source: "regions",
        paint: {
          "fill-color": ["coalesce", ["feature-state", "color"], grey],
          "fill-opacity": [
            "case",
            ["boolean", ["feature-state", "hover"], false],
            0.77,
            1,
          ],
        },
      });
      m.addLayer({
        id: "border",
        type: "line",
        source: "regions",
        paint: {
          "line-color": [
            "case",
            ["boolean", ["feature-state", "active"], false],
            "#f2ad24",
            "#fffef7",
          ],
          "line-width": [
            "case",
            ["boolean", ["feature-state", "active"], false],
            3,
            1.1,
          ],
        },
      });
      const tip = document.getElementById("tip")!;
      let hovered = 0;
      function clear() {
        if (hovered)
          m.setFeatureState(
            { source: "regions", id: hovered },
            { hover: false },
          );
        hovered = 0;
        tip.hidden = true;
        m.getCanvas().style.cursor = "";
      }
      m.on("click", "land", (e) => {
        const i = Number(e.features?.[0].id),
          a = latest.current;
        if (i > 40) a.go(a.area, i);
        else if (states.includes(i)) a.go(i);
      });
      m.on("mousemove", "land", (e) => {
        clear();
        const i = (hovered = Number(e.features?.[0].id)),
          a = latest.current;
        m.setFeatureState({ source: "regions", id: i }, { hover: true });
        m.getCanvas().style.cursor = "pointer";
        tip.hidden = false;
        tip.innerText = [
          name(i),
          a.price(i) ? fmt(a.price(i)) + " / quintal" : "No report",
          a.change(i),
          a.count(i) + " mandis · " + date(a.day),
        ].join("\n");
        tip.style.left =
          Math.max(
            4,
            Math.min(m.getContainer().clientWidth - 215, e.point.x + 12),
          ) + "px";
        tip.style.top = Math.max(4, e.point.y - 108) + "px";
      });
      m.on("mouseleave", "land", clear);
      m.on("movestart", clear);
      setReady(true);
    });
    return () => {
      m.remove();
    };
  }, []);
  function frame() {
    const m = map.current;
    if (!ready || !m) return;
    const f =
      selected > 40
        ? all.find((f: any) => f.id === selected)
        : india.features.find((f: any) => f.id === area);
    const bounds = f ? bbox(f).slice(0, 4) : [67, 6, 98, 37];
    m.fitBounds(bounds as [number, number, number, number], {
      padding: area ? 48 : 20,
      duration: reduced ? 0 : 720,
      maxZoom: 10,
    });
  }
  useEffect(() => {
    if (!ready) return;
    const m = map.current!;
    if (area && !districts) return;
    (m.getSource("regions") as any).setData(
      area
        ? {
            type: "FeatureCollection",
            features: all.filter((f: any) => f.properties.parent === area),
          }
        : india,
    );
  }, [area, ready, !!districts]);
  useEffect(() => {
    frame();
    const obs = new ResizeObserver(() => {
      map.current?.resize();
      frame();
    });
    obs.observe(document.querySelector("#map")!);
    return () => obs.disconnect();
  }, [ready, area, selected]);
  useEffect(() => {
    if (!ready) return;
    document.getElementById("tip")!.hidden = true;
    ids.forEach((i) =>
      map.current!.setFeatureState(
        { source: "regions", id: i },
        { color: shade(price(i)), active: selected === i, hover: false },
      ),
    );
  }, [ready, area, selected, crop, day, districts]);
  useEffect(() => {
    const el = chart.current!,
      c = ec.init(el),
      color = "#156649";
    c.setOption({
      animation: false,
      grid: { left: 6, right: 6, top: 10, bottom: 8 },
      tooltip: {
        trigger: "axis",
        valueFormatter: (v: number) => fmt(v) + " / quintal",
      },
      xAxis: {
        type: "category",
        data: db.days,
        show: false,
        boundaryGap: false,
      },
      yAxis: { type: "value", show: false, scale: true },
      series: [
        {
          type: "line",
          data: series.map((d: any, j: number) => ({
            value: d[selected]?.[0] ?? null,
            symbolSize: j === day ? 10 : 0,
          })),
          symbol: "circle",
          lineStyle: { width: 2, color },
          itemStyle: { color: "#d49718", borderColor: "#fff", borderWidth: 2 },
          areaStyle: {
            color: new ec.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: color + "45" },
              { offset: 1, color: color + "00" },
            ]),
          },
        },
      ],
    });
    const ro = new ResizeObserver(() => c.resize());
    ro.observe(el);
    return () => {
      ro.disconnect();
      c.dispose();
    };
  }, [crop, day, selected]);
  function locate() {
    const fail = () =>
      say("Location unavailable or ambiguous. Choose a district below.");
    if (!navigator.geolocation) return fail();
    say("Checking your district…");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const matches = all.filter((f: any) => {
          const g = f.geometry;
          return (g.geometries || [g]).some(
            (p: any) =>
              ["Polygon", "MultiPolygon"].includes(p.type) &&
              booleanPointInPolygon([coords.longitude, coords.latitude], p),
          );
        });
        if (matches.length !== 1) return fail();
        setNear(matches[0].properties.parent);
        say(
          "Suggested district: " +
            name(matches[0].id) +
            ". Select it below to confirm.",
        );
      },
      fail,
      { timeout: 9000 },
    );
  }
  function share() {
    navigator.clipboard.writeText(location.href).then(() => {
      copy(true);
      setTimeout(() => copy(false), 1800);
    });
  }
  const options = (arr: number[]) =>
    arr.map((i) => (
      <option key={i} value={i}>
        {name(i)}
      </option>
    ));
  return (
    <main>
      <header className="flex items-center justify-between">
        <strong>
          <svg
            width="34"
            height="34"
            viewBox="0 0 34 34"
            fill="none"
            stroke="#e2b656"
            strokeWidth="2.4"
          >
            <path d="M3 30V5l14 12L31 5v25M3 13l14 12 14-12M3 21l10 9m8 0 10-9" />
          </svg>
          MandiLens
        </strong>
        <nav>
          {crops.map((c) => (
            <button
              key={c}
              aria-pressed={crop === c}
              onClick={() => setCrop(c)}
            >
              {c}
            </button>
          ))}
        </nav>
        <div className="flex items-center gap-4">
          <button
            onClick={() => {
              setPair([
                selected || ranks[0] || 21,
                ranks.find(
                  (i) => i !== selected && i !== (selected || ranks[0]),
                ) || 25,
              ]);
              open("compare");
            }}
          >
            <Columns2 />
            Compare
          </button>
          <button
            onClick={() => {
              setNear(area);
              say("");
              open("near");
            }}
          >
            <MapPin />
            Near me
          </button>
          <button aria-label="Copy link" onClick={share}>
            {copied ? <Check /> : <Copy />}
          </button>
        </div>
      </header>
      <div className="layout">
        <section>
          <div className="crumb">
            <button onClick={() => go(0)}>India</button>
            <ChevronRight />
            {dist > 0 ? (
              <button onClick={() => go(area)}>{name(area)}</button>
            ) : (
              <select
                aria-label="State or union territory"
                value={area}
                onChange={(e) => go(+e.target.value)}
              >
                <option value="0">All states & UTs</option>
                {options(states)}
              </select>
            )}
            {area > 0 && (
              <>
                <ChevronRight />
                <select
                  aria-label="District"
                  value={dist}
                  onChange={(e) => go(area, +e.target.value)}
                >
                  <option value="0">All districts</option>
                  {options(subs)}
                </select>
              </>
            )}
          </div>
          <div id="map" />
          <div id="tip" hidden />
          <div className="heading">
            <small>WHOLESALE PRICES</small>
            <h1>{area ? "District atlas" : "Price atlas"}</h1>
          </div>
          <div className="tools">
            <button
              aria-label="Zoom in"
              onClick={() =>
                map.current?.zoomIn({ duration: reduced ? 0 : 250 })
              }
            >
              <Plus />
            </button>
            <button
              aria-label="Zoom out"
              onClick={() =>
                map.current?.zoomOut({ duration: reduced ? 0 : 250 })
              }
            >
              <Minus />
            </button>
            <button aria-label="Reset view" onClick={frame}>
              <Scan />
            </button>
          </div>
          <div className="legend">
            <small>₹ / quintal</small>
            {[...colors, grey].map((c, i) => (
              <div key={c}>
                <b style={{ background: c }} />
                {
                  [
                    "< 1,000",
                    "1,000 – <1,500",
                    "1,500 – <2,000",
                    "2,000 – <2,500",
                    "≥ 2,500",
                    "No data",
                  ][i]
                }
              </div>
            ))}
          </div>
          <div className="time">
            <button
              aria-label={play ? "Pause" : "Play"}
              onClick={() => toggle(!play)}
            >
              {play ? <Pause /> : <Play fill="currentColor" />}
            </button>
            <em>{date(day)}</em>
            <input
              aria-label="Reporting date"
              aria-valuetext={date(day)}
              type="range"
              min="0"
              max="13"
              value={day}
              onChange={(e) => {
                toggle(false);
                setDay(+e.target.value);
              }}
            />
          </div>
        </section>
        <aside>
          <article>
            <small>{name(selected)} · Median price</small>
            <h2>{crop}</h2>
            <div className="price">
              {fmt(price(selected))} <span>/ quintal</span>
            </div>
            <p>
              <b>{change(selected)}</b> · {count(selected)} mandis
            </p>
            <p>All varieties & grades pooled</p>
            <div
              ref={chart}
              className="trend"
              role="img"
              aria-label={series
                .map(
                  (t: any, i: number) => date(i) + " " + fmt(t[selected]?.[0]),
                )
                .join(", ")}
            />
            <small className="flex justify-between">
              <span>13 DEC</span>
              <span>26 DEC 2026</span>
            </small>
          </article>
          <div className="switch">
            <button aria-pressed={!tab} onClick={() => show(false)}>
              {selected > 40
                ? "Within district"
                : area
                  ? "Districts"
                  : "States & UTs"}{" "}
              · {selected > 40 ? rows.length : ranks.length}
            </button>
            <button aria-pressed={tab} onClick={() => show(true)}>
              Mandis · {count(selected)}
            </button>
          </div>
          <div className="list" ref={list}>
            <small className="flex justify-between">
              <span>
                {tab
                  ? "Reporting markets"
                  : selected > 40
                    ? "Mandi ranking"
                    : "Highest first"}
              </span>
              ₹ / quintal
            </small>
            {tab || selected > 40
              ? [...rows]
                  .sort((a, b) =>
                    tab ? a[3].localeCompare(b[3]) : b[4] - a[4],
                  )
                  .map(([s, d, label, m, v], j) => (
                    <div className="row" key={j}>
                      <span>
                        {m}
                        <p>
                          {label} · {name(s)}
                          {!d ? " · Unmapped" : ""}
                        </p>
                      </span>
                      <strong>{fmt(v)}</strong>
                    </div>
                  ))
              : ranks.map((i, j) => (
                  <button key={i} onClick={() => (area ? go(area, i) : go(i))}>
                    <em>{String(j + 1).padStart(2, "0")}</em>
                    <i style={{ background: shade(price(i)) }} />
                    {name(i)}
                    <strong>{fmt(price(i))}</strong>
                    <ArrowUpRight />
                  </button>
                ))}
            {!count(selected) && <p>No reports for this selection.</p>}
            {!!area && !tab && selected === area && rows.some((r) => !r[1]) && (
              <p>
                {rows.filter((r) => !r[1]).length} mandis lack a district match.
                See Mandis.
              </p>
            )}
          </div>
        </aside>
      </div>
      <footer>
        AGMARKNET · data.gov.in / Survey of India via DataMeet · ramSeraph{" "}
        <span>Median of mandi modal prices</span>
      </footer>
      <dialog ref={modal} onCancel={() => open("")}>
        <button className="close" aria-label="Close" onClick={() => open("")}>
          <X />
        </button>
        {mode === "compare" ? (
          <>
            <small>
              {crop} · {date(day)} · ₹ / quintal
            </small>
            <h2>Compare regions</h2>
            <div className="compare">
              {pair.map((i, j) => (
                <div key={j}>
                  <select
                    aria-label={"Region " + (j + 1)}
                    value={i}
                    onChange={(e) =>
                      setPair(
                        pair.map((v, k) => (k === j ? +e.target.value : v)),
                      )
                    }
                  >
                    <optgroup label="States & UTs">
                      {options([0, ...states])}
                    </optgroup>
                    {states.map((s: number) => (
                      <optgroup key={s} label={name(s) + " districts"}>
                        {options(children(s))}
                      </optgroup>
                    ))}
                  </select>
                  <h3>{fmt(price(i))}</h3>
                  <p>{count(i)} mandis</p>
                  <p>{change(i)}</p>
                </div>
              ))}
            </div>
            <p>
              All varieties & grades pooled ·{" "}
              {pair[0] === pair[1]
                ? "Choose two different regions"
                : pair.every(price)
                  ? fmt(Math.abs(price(pair[0]) - price(pair[1]))) +
                    " absolute difference"
                  : "Insufficient reports"}
            </p>
            <button className="gold" onClick={share}>
              {copied ? "Copied" : "Copy comparison link"}
            </button>
          </>
        ) : (
          <>
            <small>District finder</small>
            <h2>Near me</h2>
            <p>
              Choose a district to see its reporting mandis. Your location stays
              in this browser. No estimated market distances.
            </p>
            <button className="gold" onClick={locate}>
              <LocateFixed /> Use my location
            </button>
            <p role="status">{msg}</p>
            <select
              aria-label="Choose state"
              value={near}
              onChange={(e) => setNear(+e.target.value)}
            >
              <option value="0">Choose state</option>
              {options(states)}
            </select>
            <select
              aria-label="Choose district"
              value={0}
              disabled={!near}
              onChange={(e) => go(near, +e.target.value)}
            >
              <option value="0">Choose district</option>
              {options(children(near))}
            </select>
            {!!near && (
              <button
                onClick={() => {
                  go(near);
                  show(true);
                }}
              >
                All reporting mandis in {name(near)} →
              </button>
            )}
          </>
        )}
      </dialog>
    </main>
  );
}
createRoot(document.querySelector("#root")!).render(<App />);
