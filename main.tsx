import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import React, { useState as state, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { useReducedMotion } from "motion/react";
import type { Map as Atlas } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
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
const Trend = React.lazy(() => import("./Trend"));
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import {
  client,
  useApi,
  useProducts,
  normalized,
  dates,
  shortDate,
  type Quote,
  type Region,
  type Mandi,
  type Items,
} from "./client";
import { bbox } from "@turf/bbox";
import { booleanPointInPolygon } from "@turf/boolean-point-in-polygon";
const q = new URLSearchParams(location.search);
type Feature = {
  type: "Feature";
  id: number;
  properties: { name: string; parent: number };
  geometry: any;
};
type Geo = { features: Feature[]; type: "FeatureCollection" };
type Catalog = {
  india: Geo;
  districts: Geo;
  crops: string[];
  calendar: string[];
  updated: string | null;
  Atlas: typeof Atlas;
  statesInDb: Set<string>;
};
function Startup() {
  const status = useApi<{
    first: string;
    last: string;
    updated_at: string | null;
  }>("data-status");
  const revision = useRef<string | null>(null);
  useEffect(() => {
    const latest = status.data?.updated_at;
    if (!latest) return;
    if (revision.current && latest !== revision.current)
      void client.invalidateQueries({
        predicate: (query) =>
          !["geometry", "data-status", "atlas"].includes(
            String(query.queryKey[0]),
          ),
      });
    revision.current = latest;
  }, [status.data?.updated_at]);
  const atlas = useQuery({
    queryKey: ["atlas"],
    staleTime: Infinity,
    queryFn: async () => {
      const atlas = await import("maplibre-gl");
      atlas.setWorkerUrl(workerUrl);
      return atlas;
    },
  });
  const crops = useApi<Items<{ crop: string }>>("crops");
  const states = useApi<{ state_key: string }[]>("states");
  const geo = useQuery({
    queryKey: ["geometry"],
    staleTime: Infinity,
    queryFn: () =>
      Promise.all(
        ["soi", "dist"].map(async (k) => {
          const res = await fetch("/" + k + ".json");
          if (!res.ok) throw Error("Missing boundary data");
          return res.json() as Promise<Geo>;
        }),
      ),
  });
  if (!atlas.data || !status.data || !crops.data || !states.data || !geo.data) {
    const failed = [status, crops, states, geo, atlas].some((x) => x.isError);
    return (
      <main className="start">
        <h1>MandiLens</h1>
        <p role="status">
          {failed
            ? "The price service or map data is unavailable."
            : "Waking the server… Reading the latest mandi reports."}
        </p>
        {failed && (
          <button className="gold" onClick={() => location.reload()}>
            Retry
          </button>
        )}
      </main>
    );
  }
  const data = crops.data.items.map((x) => x.crop);
  return (
    <App
      Atlas={atlas.data.Map}
      updated={status.data.updated_at}
      india={geo.data[0]}
      districts={geo.data[1]}
      crops={["Tomato", "Onion", "Wheat", "Rice"].filter((x) =>
        data.includes(x),
      )}
      calendar={dates(status.data.first, status.data.last)}
      statesInDb={new Set(states.data.map((x) => x.state_key))}
    />
  );
}
const colors = ["#d1e7c4", "#98c79f", "#56a184", "#23765f", "#084738"],
  grey = "#c6c9ca";
const fmt = (v: number | null) =>
  v == null
    ? "—"
    : "₹" + v.toLocaleString("en-IN", { maximumFractionDigits: 2 });
const shade = (v: number | null) =>
  !v ? grey : colors[[1000, 1500, 2000, 2500].filter((n) => v >= n).length];
function App({
  Atlas,
  updated,
  india,
  districts,
  crops,
  calendar,
  statesInDb,
}: Catalog) {
  const all = districts.features;
  const features = new Map([...india.features, ...all].map((f) => [f.id, f]));
  const name = (i: number) => features.get(i)?.properties.name || "India";
  const key = (i: number) => normalized(name(i));
  const sorted = (a: number, b: number) => name(a).localeCompare(name(b));
  const states = india.features
    .map((f) => f.id)
    .filter((i) => !name(i).startsWith("Disputed"))
    .sort(sorted);
  const stateIds = new Map(states.map((i) => [key(i), i]));
  const districtIds = new Map(
    all.map((f) => [key(f.properties.parent) + "/" + key(f.id), f.id]),
  );
  const children = (s: number) =>
    all
      .filter((f) => f.properties.parent === s)
      .map((f) => f.id)
      .sort(sorted);
  const scope = (i: number) =>
    i > 40
      ? { state: key(features.get(i)!.properties.parent), district: key(i) }
      : { state: i ? key(i) : "", district: "" };
  const [crop, setCrop] = state(
    crops.find((c) => c === q.get("crop")) || crops[0],
  );
  const [variety, setVariety] = state(q.get("variety") || "*"),
    [grade, setGrade] = state(q.get("grade") || "*");
  const [period, setPeriod] = state(
    [14, 30, 90, 366].includes(Number(q.get("range")))
      ? Number(q.get("range"))
      : 14,
  );
  const [when, setWhen] = state(() => {
    const d = (q.get("day") || "").split("/").reverse().join("-");
    return calendar.includes(d) ? d : calendar.at(-1)!;
  });
  const endIndex = Math.min(
    calendar.length,
    Math.max(
      period,
      calendar.indexOf(when) + 1,
      Math.min(
        calendar.indexOf(when) + period,
        Math.floor(Number(q.get("end")) || 0),
      ),
    ),
  );
  const [windowEnd, setWindowEnd] = state(
    q.has("day") ? endIndex : calendar.length,
  );
  const days = calendar.slice(Math.max(0, windowEnd - period), windowEnd);
  const day = days.indexOf(when);
  const date = (i: number) => shortDate(days[i]);
  const [play, toggle] = state(false);
  const [area, choose] = state(
    states.includes(Number(q.get("region"))) ? Number(q.get("region")) : 0,
  );
  const [dist, pick] = state(
    children(area).includes(Number(q.get("district")))
      ? Number(q.get("district"))
      : 0,
  );
  const [mode, open] = state(q.has("compare") ? "compare" : "");
  const [pair, setPair] = state(
    ["left", "compare"].map((k) =>
      features.has(Number(q.get(k))) ? Number(q.get(k)) : 0,
    ),
  );
  const [near, setNear] = state(area),
    [msg, say] = state("");
  const [ready, setReady] = state(false),
    [copied, copy] = state(false),
    [tab, show] = state(
      q.get("tab") === "markets" || (!q.has("tab") && !!dist),
    );
  const reduced = useReducedMotion(),
    map = useRef<Atlas | null>(null),
    modal = useRef<HTMLDialogElement>(null),
    list = useRef<HTMLDivElement>(null);
  const subs = children(area),
    selected = dist || area,
    ids = area ? subs : states;
  const filter = { crop, variety, grade },
    daily = { ...filter, date: when },
    loc = scope(selected);
  const products = useProducts(crop);
  const hasState = !area || statesInDb.has(key(area));
  const directory = useApi<{ district_key: string }[]>(
    "districts",
    { state: loc.state },
    !!area && hasState,
  );
  const available =
    hasState &&
    (!dist || !!directory.data?.some((d) => d.district_key === key(dist)));
  const historyData = useApi<Items<Quote>>(
    "history",
    { ...filter, ...loc, start: days[0], end: days.at(-1)! },
    available,
  );
  const mapData = useApi<Items<Region>>(
    "map",
    { ...daily, state: loc.state },
    hasState,
  );
  const ranking = useApi<Items<Region>>(
    "rankings",
    { ...daily, state: loc.state, limit: 200 },
    hasState && !tab && !dist,
  );
  const needMarkets = tab || !!dist;
  const [offset, setOffset] = state(
    Math.max(
      0,
      Math.min(200, Math.floor(Number(q.get("offset")) / 50) || 0) * 50,
    ),
  );
  const pageKey = [crop, variety, grade, when, selected, tab].join("/");
  const [lastKey, setKey] = state(pageKey);
  if (lastKey !== pageKey) {
    setKey(pageKey);
    setOffset(0);
  }
  const marketData = useApi<Items<Mandi> & Quote>(
    "mandis/latest",
    { ...daily, ...loc, limit: 50, offset },
    available && needMarkets,
  );
  const [a, b] = pair.map(scope);
  const comparison = useApi<Items<Quote>>(
    "compare",
    {
      ...daily,
      left: a.state || "india",
      right: b.state || "india",
      left_district: a.district,
      right_district: b.district,
    },
    mode === "compare" && pair[0] !== pair[1],
  );
  const regions = new Map(mapData.data?.items.map((r) => [r.region, r]));
  const series = historyData.data?.items || [];
  function quote(i: number): Quote | undefined {
    return i === selected ? series[day] : regions.get(key(i));
  }
  const price = (i: number) => quote(i)?.median ?? null,
    count = (i: number) => quote(i)?.market_count ?? 0;
  function delta(v?: number | null) {
    if (v == null) return "No prior comparison";
    return (
      (v > 0 ? "+" : "") +
      v.toFixed(1) +
      "% vs " +
      shortDate(
        new Date(Date.parse(when) - 86400000).toISOString().slice(0, 10),
      )
        .split(" ")
        .slice(0, 2)
        .join(" ")
    );
  }
  const change = (i: number) => {
    if (i !== selected) return delta(regions.get(key(i))?.change_pct);
    const prev = series[day - 1]?.median,
      cur = price(i);
    return delta(
      prev && cur ? (cur / prev - 1) * 100 : regions.get(key(i))?.change_pct,
    );
  };
  const ranks = (
    ranking.data?.items ||
    mapData.data?.items.filter((r) => r.market_count) ||
    []
  )
    .map((r) =>
      area
        ? districtIds.get(loc.state + "/" + r.region)
        : stateIds.get(r.region),
    )
    .filter((i): i is number => !!i);
  const unmapped =
    mapData.data?.items
      .filter((r) => area && !districtIds.has(loc.state + "/" + r.region))
      .reduce((sum, r) => sum + r.market_count, 0) || 0;
  const rows = marketData.data?.items || [];
  useEffect(() => {
    if (marketData.data && offset && offset >= marketData.data.market_count)
      setOffset(0);
  }, [marketData.data, offset]);
  const requests = [
    historyData,
    mapData,
    ranking,
    marketData,
    products,
    directory,
  ].filter((r) => r.isEnabled);
  const failed = requests.find((r) => r.isError),
    loading = requests.some((r) => r.isLoading);
  const [painted, setPainted] = state(false);
  const [waking, setWaking] = state(false);
  useEffect(() => {
    if (!loading) {
      setWaking(false);
      return;
    }
    const timer = window.setTimeout(() => setWaking(true), 1200);
    return () => window.clearTimeout(timer);
  }, [loading]);
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || loading || failed || painted) return;
    const visible = () => setPainted(true);
    m.once("idle", visible);
    m.triggerRepaint();
    return () => {
      m.off("idle", visible);
    };
  }, [ready, loading, failed, painted]);
  const pool =
    [
      variety === "*" ? "All varieties" : variety,
      grade === "*" ? "all grades" : grade,
    ].join(" · ") + (variety === "*" || grade === "*" ? " pooled" : "");
  const varieties = [...new Set(products.data?.map((x) => x.variety))];
  const grades = [
    ...new Set(
      products.data
        ?.filter((x) => variety === "*" || x.variety === variety)
        .map((x) => x.grade),
    ),
  ];
  function reset() {
    setVariety("*");
    setGrade("*");
    toggle(false);
  }
  function go(s: number, d = 0) {
    choose(s);
    pick(d);
    show(!!d);
    open("");
    say("");
    document.getElementById("tip")!.hidden = true;
  }
  const latest = useRef({ go, area, price, change, count, day, date, quote });
  latest.current = { go, area, price, change, count, day, date, quote };
  useEffect(() => {
    const url = new URLSearchParams({
      crop,
      day: when,
      range: String(period),
      end: String(windowEnd),
      variety,
      grade,
      region: String(area),
      district: String(dist),
      tab: tab ? "markets" : "rank",
    });
    if (needMarkets && offset) url.set("offset", String(offset));
    if (mode === "compare") {
      url.set("left", String(pair[0]));
      url.set("compare", String(pair[1]));
    }
    history.replaceState(null, "", "?" + url);
  }, [
    area,
    dist,
    crop,
    when,
    tab,
    mode,
    pair,
    period,
    windowEnd,
    offset,
    variety,
    grade,
  ]);
  useEffect(() => {
    if (mode) {
      toggle(false);
      modal.current?.showModal();
    } else modal.current?.close();
  }, [mode]);
  useEffect(() => {
    if (play && !loading && !failed) {
      let id = setInterval(() => setWhen(days[(day + 1) % days.length]), 1250);
      return () => clearInterval(id);
    }
  }, [play, day, loading, failed, period]);
  useEffect(() => {
    list.current?.scrollTo(0, 0);
  }, [pageKey, offset]);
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
          a.count(i) + " mandis · " + a.date(a.day),
          a.quote(i)?.coverage || "none",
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
    if (!ready || mapData.isLoading) return;
    document.getElementById("tip")!.hidden = true;
    ids.forEach((i) =>
      map.current!.setFeatureState(
        { source: "regions", id: i },
        { color: shade(price(i)), active: selected === i, hover: false },
      ),
    );
  }, [
    ready,
    area,
    selected,
    crop,
    day,
    districts,
    mapData.data,
    historyData.data,
  ]);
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
              onClick={() => {
                reset();
                setCrop(c);
              }}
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
          {(!painted || waking) && (
            <div className="waking" role="status">
              {failed
                ? "Price service unavailable. Retry in the reports panel."
                : loading
                  ? "Waking the server…"
                  : "Drawing the atlas…"}
            </div>
          )}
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
            <input
              type="date"
              aria-label="Jump to date"
              min={calendar[0]}
              max={calendar.at(-1)}
              value={when}
              onChange={(e) => {
                const i = calendar.indexOf(e.target.value);
                if (i >= 0) {
                  toggle(false);
                  setWhen(calendar[i]);
                  setWindowEnd(
                    Math.min(calendar.length, Math.max(i + 1, period)),
                  );
                }
              }}
            />
            <input
              aria-label="Reporting date"
              aria-valuetext={date(day)}
              type="range"
              min="0"
              max={days.length - 1}
              value={day}
              onChange={(e) => {
                toggle(false);
                setWhen(days[+e.target.value]);
              }}
            />
          </div>
        </section>
        <aside>
          <article>
            <small>{name(selected)} · Median price</small>
            <select
              className="period"
              aria-label="History range"
              value={period}
              onChange={(e) => {
                toggle(false);
                const n = +e.target.value;
                setPeriod(n);
                setWindowEnd(
                  Math.min(
                    calendar.length,
                    Math.max(n, calendar.indexOf(when) + 1),
                  ),
                );
              }}
            >
              {[14, 30, 90, 366].map((n) => (
                <option key={n} value={n}>
                  {n === 366 ? "1 year" : n + " days"}
                </option>
              ))}
            </select>
            <h2>{crop}</h2>
            {updated && (
              <time
                className="updated"
                dateTime={updated}
                title="Latest successful import that changed prices"
              >
                Last updated{" "}
                {new Date(updated).toLocaleString("en-GB", {
                  timeZone: "Asia/Kolkata",
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}{" "}
                IST
              </time>
            )}
            <div className="price">
              {fmt(price(selected))} <span>/ quintal</span>
            </div>
            <p>
              <b>{change(selected)}</b> · {count(selected)} mandis ·{" "}
              {quote(selected)?.coverage || "none"}
            </p>
            <div className="product">
              <select
                aria-label="Variety"
                value={variety}
                onChange={(e) => {
                  reset();
                  setVariety(e.target.value);
                }}
              >
                <option value="*">All varieties</option>
                {varieties.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
              <select
                aria-label="Grade"
                value={grade}
                onChange={(e) => {
                  toggle(false);
                  setGrade(e.target.value);
                }}
              >
                <option value="*">All grades</option>
                {grades.map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
              {(variety === "*" || grade === "*") && <small>Pooled</small>}
            </div>
            {failed && (
              <p role="alert">
                {failed.error?.message}{" "}
                <button
                  onClick={() => {
                    reset();
                    client.invalidateQueries();
                  }}
                >
                  Reset & retry
                </button>
              </p>
            )}
            <React.Suspense fallback={<div className="trend" />}>
              <Trend days={days} day={day} series={series} fmt={fmt} />
            </React.Suspense>
            <small className="flex justify-between">
              <span>{date(0)}</span>
              <span>{date(days.length - 1)}</span>
            </small>
          </article>
          <div className="switch">
            <button aria-pressed={!tab} onClick={() => show(false)}>
              {selected > 40
                ? "Within district"
                : area
                  ? "Districts"
                  : "States & UTs"}{" "}
              · {selected > 40 ? count(selected) : ranks.length}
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
            {needMarkets
              ? rows.map((r) => (
                  <div className="row" key={r.market_id}>
                    <details>
                      <summary>
                        {r.name}
                        <p>
                          {features.get(
                            districtIds.get(
                              r.state_key + "/" + r.district_key,
                            ) ?? -1,
                          )?.properties.name ||
                            r.district_key + " · Unmapped"}{" "}
                          · {name(stateIds.get(r.state_key) ?? 0)}
                        </p>
                      </summary>
                      {r.reports.map((v, i) => (
                        <p key={i}>
                          {v.variety} · {v.grade}
                          <br />
                          Modal {fmt(v.modal)} · Min {fmt(v.low)} · Max{" "}
                          {fmt(v.high)}
                          {v.quality === "modal_only"
                            ? " · Disputed range"
                            : ""}
                        </p>
                      ))}
                    </details>
                    <strong>{fmt(r.median)}</strong>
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
            {loading ? (
              <p role="status">Loading reports…</p>
            ) : (
              !failed &&
              !count(selected) && <p>No reports for this selection.</p>
            )}
            {needMarkets &&
              marketData.data &&
              marketData.data.market_count > 50 && (
                <div className="pages">
                  <button
                    disabled={!offset}
                    onClick={() => setOffset(offset - 50)}
                  >
                    Previous
                  </button>
                  {offset + 1}–{offset + rows.length} of{" "}
                  {marketData.data.market_count}
                  <button
                    disabled={
                      offset + rows.length >= marketData.data.market_count
                    }
                    onClick={() => setOffset(offset + 50)}
                  >
                    Next
                  </button>
                </div>
              )}
            {!!area && !tab && !dist && unmapped > 0 && (
              <p>{unmapped} mandis lack a district match. See Mandis.</p>
            )}
          </div>
        </aside>
      </div>
      <footer>
        AGMARKNET · data.gov.in / Source: Survey of India, Government of India.
        via DataMeet · ramSeraph <span>Median of mandi modal prices</span>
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
                  <h3>{fmt(comparison.data?.items[j]?.median ?? null)}</h3>
                  <p>
                    {comparison.data?.items[j]?.market_count ?? 0} mandis ·{" "}
                    {comparison.data?.items[j]?.coverage || "none"}
                  </p>
                  <p>{delta(comparison.data?.items[j]?.change_pct)}</p>
                </div>
              ))}
            </div>
            <p>
              {pool} ·{" "}
              {pair[0] === pair[1]
                ? "Choose two different regions"
                : comparison.isLoading
                  ? "Loading…"
                  : comparison.isError
                    ? "Region unavailable"
                    : comparison.data?.items.every((r) => r.median != null)
                      ? fmt(
                          Math.abs(
                            comparison.data.items[0].median! -
                              comparison.data.items[1].median!,
                          ),
                        ) + " absolute difference"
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
createRoot(document.querySelector("#root")!).render(
  <QueryClientProvider client={client}>
    <Startup />
  </QueryClientProvider>,
);
