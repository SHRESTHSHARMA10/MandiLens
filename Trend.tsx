import { useRef, useEffect } from "react";
import { shortDate, type Quote } from "./client";
import * as ec from "echarts/core";
import { LineChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
ec.use([LineChart, GridComponent, TooltipComponent, CanvasRenderer]);
export default function Trend({
  days,
  day,
  series,
  fmt,
}: {
  days: string[];
  day: number;
  series: Quote[];
  fmt: (n: number | null) => string;
}) {
  const chart = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = chart.current!,
      c = ec.init(el),
      color = "#156649";
    c.setOption({
      animation: false,
      grid: { left: 6, right: 6, top: 10, bottom: 8 },
      tooltip: {
        trigger: "axis",
        valueFormatter: (v: number | null) => fmt(v) + " / quintal",
      },
      xAxis: {
        type: "category",
        data: days.map(shortDate),
        show: false,
        boundaryGap: false,
      },
      yAxis: { type: "value", show: false, scale: true },
      series: [
        {
          type: "line",
          data: series.map((d: any, j: number) => ({
            value: d.median ?? null,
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
  }, [days.join(","), day, series]);
  return (
    <div
      ref={chart}
      className="trend"
      role="img"
      aria-label={series
        .map((t: any, i: number) => shortDate(days[i]) + " " + fmt(t.median))
        .join(", ")}
    />
  );
}
