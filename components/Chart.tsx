"use client";
import { useEffect, useRef, useState } from "react";
import { CandlestickSeries, ColorType, createChart, LineStyle, type IChartApi, type IPriceLine, type ISeriesApi, type UTCTimestamp } from "lightweight-charts";
import { getJson, subscribe } from "@/lib/live";
import { decimals } from "@/lib/format";

export interface Level { price: number; label: string; color: string; dashed?: boolean }
interface Candle { time: UTCTimestamp; open: number; high: number; low: number; close: number }

const INTERVALS = [["5", "5m"], ["15", "15m"], ["60", "1h"], ["240", "4h"], ["D", "1D"]];

export default function Chart({ symbol, levels }: { symbol: string; levels: Level[] }) {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi>(null);
  const series = useRef<ISeriesApi<"Candlestick">>(null);
  const lines = useRef<IPriceLine[]>([]);
  const [interval, setInterval] = useState("60");
  const [error, setError] = useState("");

  useEffect(() => {
    const c = createChart(box.current!, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "#14181f" }, textColor: "#9aa4b2" },
      grid: { vertLines: { color: "#1e242d" }, horzLines: { color: "#1e242d" } },
      rightPriceScale: { borderColor: "#2a313c" },
      timeScale: { borderColor: "#2a313c", timeVisible: true },
    });
    chart.current = c;
    series.current = c.addSeries(CandlestickSeries, {
      upColor: "#26a69a", downColor: "#ef5350", wickUpColor: "#26a69a", wickDownColor: "#ef5350", borderVisible: false,
    });
    return () => { c.remove(); lines.current = []; };
  }, []);

  useEffect(() => {
    let active = true;
    let stop = () => {};
    setError("");
    series.current!.setData([]);
    getJson<Candle[]>(`/api/market?kind=klines&symbol=${symbol}&interval=${interval}`).then((candles) => {
      if (!active) return;
      const s = series.current!;
      const digits = decimals(candles.at(-1)?.close ?? 1);
      s.applyOptions({ priceFormat: { type: "price", precision: digits, minMove: 10 ** -digits } });
      s.setData(candles);
      chart.current!.timeScale().setVisibleLogicalRange({ from: candles.length - 120, to: candles.length + 8 });
      stop = subscribe(`kline.${interval}.${symbol}`, (raw) => {
        for (const k of raw as Record<string, string | number>[])
          s.update({ time: (+k.start / 1000) as UTCTimestamp, open: +k.open, high: +k.high, low: +k.low, close: +k.close });
      });
    }).catch((e: Error) => active && setError(e.message));
    return () => { active = false; stop(); };
  }, [symbol, interval]);

  useEffect(() => {
    const s = series.current!;
    lines.current.forEach((l) => s.removePriceLine(l));
    lines.current = levels.map((l) => s.createPriceLine({
      price: l.price, color: l.color, title: l.label, lineWidth: 1, axisLabelVisible: true,
      lineStyle: l.dashed ? LineStyle.Dashed : LineStyle.Solid,
    }));
    // Keep every planned level in view.
    s.applyOptions({
      autoscaleInfoProvider: (original: () => { priceRange: { minValue: number; maxValue: number } | null } | null) => {
        const info = original();
        if (!info?.priceRange || !levels.length) return info;
        const prices = levels.map((l) => l.price);
        return { ...info, priceRange: { minValue: Math.min(info.priceRange.minValue, ...prices), maxValue: Math.max(info.priceRange.maxValue, ...prices) } };
      },
    });
  }, [levels]);

  return (
    <section className="card chart">
      <div className="segmented" role="group" aria-label="Chart interval">
        {INTERVALS.map(([v, label]) => <button key={v} aria-pressed={v === interval} onClick={() => setInterval(v)}>{label}</button>)}
      </div>
      {error && <p className="notice danger">Chart unavailable: {error}</p>}
      <div ref={box} className="chart-box" />
    </section>
  );
}
