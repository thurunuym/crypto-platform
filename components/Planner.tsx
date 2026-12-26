"use client";
import { useEffect, useMemo, useState } from "react";
import { averageEntry, buildLadder, buildPlan, validate, type PlanInput, type Side } from "@/lib/calc";
import { base, compact, money, price as fmt, round, signed } from "@/lib/format";
import { useLivePrice, useTiers, type Ticker } from "@/lib/live";
import type { Trade } from "@/lib/journal";
import type { Settings } from "@/lib/store";
import Chart, { type Level } from "./Chart";

type Row = { price: string; share: string };
const SETUPS = ["Trend pullback", "Breakout", "Range edge", "Reversal", "News", "Other"];
const EMOTIONS = ["Calm", "Unsure", "FOMO", "Revenge", "Bored"];
const CHECKS = [
  "I am trading with the higher-timeframe trend, or I know why not",
  "The stop is where my idea is proven wrong",
  "I will not add entries beyond this plan or move the stop further away",
];

export default function Planner({ symbol, ticker, settings, blocks, onSave }: {
  symbol: string; ticker?: Ticker; settings: Settings; blocks: string[]; onSave: (t: Trade) => void;
}) {
  const live = useLivePrice(symbol);
  const { tiers, error: tierError } = useTiers(symbol);
  const last = live.last ?? ticker?.last;
  const mark = live.mark ?? ticker?.mark;

  const [side, setSide] = useState<Side>("long");
  const [leverage, setLeverage] = useState("5");
  const [mode, setMode] = useState<"risk" | "margin">("risk");
  const [riskPct, setRiskPct] = useState(String(settings.maxRiskPct));
  const [margin, setMargin] = useState("100");
  const [quick, setQuick] = useState({ count: "3", spacing: "2", scale: "1.5", stop: "2" });
  const [entries, setEntries] = useState<Row[]>([]);
  const [stop, setStop] = useState("");
  const [targets, setTargets] = useState<Row[]>([]);
  const [setup, setSetup] = useState(SETUPS[0]);
  const [emotion, setEmotion] = useState(EMOTIONS[0]);
  const [notes, setNotes] = useState("");
  const [checks, setChecks] = useState<boolean[]>(CHECKS.map(() => false));

  /** Fill entries, stop and 1.5R / 3R targets from the quick settings. */
  function generate(first: number, s: Side = side) {
    const count = Math.min(10, Math.max(1, Math.round(+quick.count) || 1));
    const ladder = buildLadder(s, first, count, Math.max(0.01, +quick.spacing || 1), Math.max(0.1, +quick.scale || 1));
    const d = s === "long" ? 1 : -1;
    const stopPrice = ladder[ladder.length - 1].price * (1 - (d * Math.max(0.01, +quick.stop || 1)) / 100);
    const avg = averageEntry(ladder);
    const total = ladder.reduce((sum, e) => sum + e.weight, 0);
    setEntries(ladder.map((e) => ({ price: String(round(e.price)), share: String(+((e.weight / total) * 100).toFixed(1)) })));
    setStop(String(round(stopPrice)));
    setTargets([1.5, 3].map((r) => ({ price: String(round(avg + r * (avg - stopPrice))), share: "50" })));
  }

  // First price for this symbol: start from a fresh ladder.
  const ready = last !== undefined;
  useEffect(() => { if (ready) generate(last); }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  const input: PlanInput = useMemo(() => ({
    side, leverage: +leverage, stop: +stop, tiers,
    entries: entries.map((e) => ({ price: +e.price, weight: +e.share })),
    targets: targets.map((t) => ({ price: +t.price, percent: +t.share })),
    sizing: mode === "risk" ? { mode, amount: (settings.balance * +riskPct) / 100 } : { mode, amount: +margin },
    feeRate: settings.feePct / 100, balance: settings.balance, maxRiskPct: settings.maxRiskPct,
  }), [side, leverage, stop, tiers, entries, targets, mode, riskPct, margin, settings]);

  const errors = useMemo(() => validate(input), [input]);
  const plan = useMemo(() => (errors.length ? null : buildPlan(input)), [errors, input]);
  const full = plan?.stages.at(-1);

  const levels = useMemo<Level[]>(() => {
    if (!plan) return [];
    const end = plan.stages.at(-1)!;
    return [
      ...plan.stages.map((s) => ({ price: s.price, label: `Entry ${s.fill}`, color: "#5b9dff" })),
      { price: end.average, label: "Average", color: "#c3cad5", dashed: true },
      { price: input.stop, label: "Stop", color: "#f5a524" },
      ...input.targets.map((t, i) => ({ price: t.price, label: `Target ${i + 1}`, color: "#2fbf71" })),
      ...(end.liquidation ? [{ price: end.liquidation, label: "Liquidation", color: "#ff5c5c", dashed: true }] : []),
    ];
  }, [plan, input]);

  const dangers = plan?.notices.filter((n) => n.level === "danger") ?? [];
  const canSave = plan && !dangers.length && checks.every(Boolean) && !blocks.length;

  function save() {
    if (!plan) return;
    onSave({
      id: crypto.randomUUID(), createdAt: Date.now(), symbol, side, leverage: input.leverage,
      fills: plan.stages.map((s) => ({ price: s.price, qty: s.value / s.price, average: s.average, totalQty: s.qty, liquidation: s.liquidation })),
      filled: 1, stop: input.stop, targets: input.targets, risk: plan.loss, setup, emotion, notes,
    });
    setChecks(CHECKS.map(() => false));
    setNotes("");
  }

  const edit = (set: typeof setEntries, i: number, patch: Partial<Row>) => set((rows) => rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const rows = (label: string, list: Row[], set: typeof setEntries, max: number) => (
    <fieldset>
      <legend>{label}</legend>
      <div className="rows">
        <span className="hint">Price</span><span className="hint">{label === "Entries" ? "Share of size" : "Close %"}</span><span />
        {list.map((r, i) => [
          <input key={`p${i}`} type="number" step="any" aria-label={`${label} ${i + 1} price`} value={r.price} onChange={(e) => edit(set, i, { price: e.target.value })} />,
          <input key={`s${i}`} type="number" step="any" aria-label={`${label} ${i + 1} share`} value={r.share} onChange={(e) => edit(set, i, { share: e.target.value })} />,
          <button key={`x${i}`} className="ghost" aria-label={`Remove ${label} ${i + 1}`} disabled={list.length === 1} onClick={() => set(list.filter((_, j) => j !== i))}>×</button>,
        ])}
      </div>
      {list.length < max && <button className="ghost add" onClick={() => set([...list, { price: list.at(-1)?.price ?? "", share: "10" }])}>+ Add</button>}
    </fieldset>
  );
  const quickField = (key: keyof typeof quick, label: string) => (
    <label>{label}<input type="number" step="any" min="0" value={quick[key]} onChange={(e) => setQuick({ ...quick, [key]: e.target.value })} /></label>
  );

  return (
    <div className="planner">
      <div className="main">
        <header className="market">
          <h1>{base(symbol)}<small>USDT perpetual</small></h1>
          <strong className="big">{last ? fmt(last) : "…"}</strong>
          <dl>
            <div><dt>24h</dt><dd className={(ticker?.change ?? 0) < 0 ? "down" : "up"}>{ticker ? `${signed(ticker.change)}%` : "…"}</dd></div>
            <div><dt>Mark</dt><dd>{mark ? fmt(mark) : "…"}</dd></div>
            <div><dt>Funding</dt><dd>{ticker ? `${ticker.funding.toFixed(4)}%` : "…"}</dd></div>
            <div><dt>Volume</dt><dd>{ticker ? compact(ticker.turnover) : "…"}</dd></div>
          </dl>
          <span className={live.live ? "status on" : "status"}>{live.live ? "Live" : "Connecting"}</span>
        </header>

        <Chart symbol={symbol} levels={levels} />

        <section className="card">
          <h2>What happens at each fill</h2>
          {plan ? (
            <div className="scroll"><table>
              <thead><tr><th>Fill</th><th>Price</th><th>Adds</th><th>Margin used</th><th>Average entry</th><th>Liquidation</th><th>Loss at stop</th><th>Profit at targets</th></tr></thead>
              <tbody>{plan.stages.map((s) => (
                <tr key={s.fill}>
                  <td>{s.fill}</td><td>{fmt(s.price)}</td><td>{money(s.value)}</td><td>{money(s.totalMargin)}</td><td>{fmt(s.average)}</td>
                  <td className="liq">{s.liquidation ? fmt(s.liquidation) : "None"}</td><td>{money(s.lossAtStop)}</td><td>{money(s.profitAtTargets)}</td>
                </tr>
              ))}</tbody>
            </table></div>
          ) : <p className="empty">Fix the plan to see the numbers.</p>}
          <p className="hint">USDT, isolated margin, fees included. If price turns after the first fill, you earn only the first row.</p>
        </section>
      </div>

      <aside className="side">
        <section className="card form">
          <div className="segmented wide" role="group" aria-label="Direction">
            {(["long", "short"] as const).map((s) => (
              <button key={s} className={s} aria-pressed={side === s} onClick={() => { setSide(s); if (s !== side && last) generate(last, s); }}>{s === "long" ? "Long" : "Short"}</button>
            ))}
          </div>
          <div className="grid2">
            <label>Leverage<input type="number" min="1" step="1" value={leverage} onChange={(e) => setLeverage(e.target.value)} /></label>
            <label>Size by<select value={mode} onChange={(e) => setMode(e.target.value as "risk" | "margin")}><option value="risk">Risk %</option><option value="margin">Total margin</option></select></label>
          </div>
          {mode === "risk"
            ? <label>Risk, % of {money(settings.balance)} USDT<input type="number" step="any" min="0" value={riskPct} onChange={(e) => setRiskPct(e.target.value)} /></label>
            : <label>Total margin, USDT<input type="number" step="any" min="0" value={margin} onChange={(e) => setMargin(e.target.value)} /></label>}

          <fieldset>
            <legend>DCA ladder</legend>
            <div className="grid2">
              {quickField("count", "Entries")}{quickField("spacing", "Spacing %")}{quickField("scale", "Size multiplier")}{quickField("stop", "Stop past last, %")}
            </div>
            <button disabled={!last} onClick={() => last && generate(last)}>Build from live price</button>
          </fieldset>
          {rows("Entries", entries, setEntries, 10)}
          <label>Stop loss<input type="number" step="any" value={stop} onChange={(e) => setStop(e.target.value)} /></label>
          {rows("Targets", targets, setTargets, 5)}
        </section>
      </aside>

      <aside className="side">
        <section className="card">
          <h2>Result if every entry fills</h2>
          {tierError && <p className="notice danger">Margin tiers unavailable: {tierError}</p>}
          {errors.map((e) => <p key={e} className="notice warn">{e}</p>)}
          {plan && full && <>
            <dl className="results">
              <div className="lead"><dt>Liquidation</dt><dd className="liq">{full.liquidation ? fmt(full.liquidation) : "None"}</dd></div>
              <div><dt>Average entry</dt><dd>{fmt(full.average)}</dd></div>
              <div><dt>Quantity</dt><dd>{round(full.qty)} {base(symbol)}</dd></div>
              <div><dt>Position value</dt><dd>{money(full.totalValue)}</dd></div>
              <div><dt>Margin needed</dt><dd>{money(full.totalMargin)}</dd></div>
              <div><dt>Loss at stop</dt><dd>{money(plan.loss)} ({plan.riskPct.toFixed(2)}%)</dd></div>
              <div><dt>Profit at targets</dt><dd>{money(plan.reward)}</dd></div>
              <div><dt>Reward to risk</dt><dd>{plan.rr.toFixed(2)}</dd></div>
              <div><dt>Win rate to break even</dt><dd>{(plan.breakevenWinRate * 100).toFixed(0)}%</dd></div>
              <div><dt>Highest safe leverage</dt><dd>{plan.safeLeverage ? `${plan.safeLeverage}x` : "None"}</dd></div>
              {ticker && <div><dt>Funding, next payment</dt><dd>{((side === "long" ? -1 : 1) * full.totalValue * ticker.funding / 100).toFixed(4)}</dd></div>}
            </dl>
            {plan.notices.map((n) => <p key={n.text} className={`notice ${n.level}`}>{n.text}</p>)}
          </>}
        </section>

        <section className="card form">
          <h2>Before you enter</h2>
          {blocks.map((b) => <p key={b} className="notice danger">{b} Stop for today.</p>)}
          {emotion !== "Calm" && <p className="notice warn">You marked this as {emotion.toLowerCase()}. Consider skipping it or halving the size.</p>}
          <div className="grid2">
            <label>Setup<select value={setup} onChange={(e) => setSetup(e.target.value)}>{SETUPS.map((s) => <option key={s}>{s}</option>)}</select></label>
            <label>Feeling<select value={emotion} onChange={(e) => setEmotion(e.target.value)}>{EMOTIONS.map((s) => <option key={s}>{s}</option>)}</select></label>
          </div>
          <label>Why this trade?<textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
          {CHECKS.map((c, i) => (
            <label key={c} className="check"><input type="checkbox" checked={checks[i]} onChange={() => setChecks(checks.map((v, j) => (j === i ? !v : v)))} />{c}</label>
          ))}
          <button className="primary" disabled={!canSave} onClick={save}>Save to journal</button>
          <p className="hint">{dangers.length ? "Fix the red warnings to save this plan." : "This records the plan. It does not place an order."}</p>
        </section>
      </aside>
    </div>
  );
}
