"use client";
import { useState, type ChangeEvent } from "react";
import { guard, type Trade } from "@/lib/journal";
import { base, price, signed } from "@/lib/format";
import { useTickers } from "@/lib/live";
import { DEFAULT_SETTINGS, useStored, type Settings } from "@/lib/store";
import Journal from "./Journal";
import News from "./News";
import Planner from "./Planner";

const TABS = ["Plan", "Journal", "News", "Settings"] as const;
const FIELDS: [keyof Settings, string, string][] = [
  ["balance", "Account balance, USDT", "Used to size trades. Update it as your account changes."],
  ["maxRiskPct", "Max risk per trade, %", "Plans above this cannot be saved."],
  ["dailyLossPct", "Daily loss limit, %", "New plans are blocked for the day once you hit it."],
  ["maxLossStreak", "Max losses in a row per day", "New plans are blocked for the day once you hit it."],
  ["feePct", "Taker fee, %", "Check your exchange's fee page for your tier."],
];

export default function App() {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Plan");
  const [symbol, setSymbol] = useStored("desk.symbol", "BTCUSDT");
  const [settings, setSettings] = useStored<Settings>("desk.settings", DEFAULT_SETTINGS);
  const [trades, setTrades] = useStored<Trade[]>("desk.trades", []);
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const { tickers, error } = useTickers();
  const matches = tickers.filter((t) => t.symbol.includes(search.trim().toUpperCase())).slice(0, 25);

  function exportTrades() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(trades, null, 2)], { type: "application/json" }));
    Object.assign(document.createElement("a"), { href: url, download: "trade-journal.json" }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function importTrades(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const data = JSON.parse(await file.text()) as Trade[];
      if (!Array.isArray(data) || data.some((t) => !t?.id || !t.symbol || !(t.risk > 0) || !t.fills?.length || !Array.isArray(t.targets))) throw new Error();
      const known = new Set(trades.map((t) => t.id));
      const added = data.filter((t) => !known.has(t.id));
      setTrades([...trades, ...added]);
      setMessage(`Added ${added.length} trades.`);
    } catch { setMessage("That file is not a journal export."); }
  }

  return (
    <>
      <nav className="top">
        <strong>Trade Desk</strong>
        <div className="tabs">{TABS.map((t) => <button key={t} aria-current={t === tab ? "page" : undefined} onClick={() => { setTab(t); setMessage(""); }}>{t}</button>)}</div>
      </nav>
      {error && <p className="notice danger">Market data unavailable: {error}</p>}

      {tab === "Plan" && (
        <div className="desk">
          <aside className="card watch">
            <input type="search" placeholder="Search coins" aria-label="Search coins" value={search} onChange={(e) => setSearch(e.target.value)} />
            <ul>{matches.map((t) => (
              <li key={t.symbol}><button aria-current={t.symbol === symbol ? "true" : undefined} onClick={() => setSymbol(t.symbol)}>
                <span>{base(t.symbol)}</span><span>{price(t.last)}</span><span className={t.change < 0 ? "down" : "up"}>{signed(t.change)}%</span>
              </button></li>
            ))}</ul>
          </aside>
          <Planner key={symbol} symbol={symbol} ticker={tickers.find((t) => t.symbol === symbol)} settings={settings} blocks={guard(trades, settings)}
            onSave={(t) => { setTrades([...trades, t]); setTab("Journal"); }} />
        </div>
      )}
      {tab === "Journal" && <Journal trades={trades} tickers={tickers} onChange={setTrades} />}
      {tab === "News" && <News symbol={symbol} />}
      {tab === "Settings" && (
        <div className="page narrow">
          <h1>Settings</h1>
          <section className="card form">{FIELDS.map(([key, label, hint]) => (
            <label key={key}>{label}
              <input type="number" step="any" min="0" defaultValue={settings[key]} onChange={(e) => +e.target.value > 0 && setSettings({ ...settings, [key]: +e.target.value })} />
              <span className="hint">{hint}</span>
            </label>
          ))}</section>
          <section className="card form">
            <h2>Journal backup</h2>
            <p className="hint">Trades are stored only in this browser. Export them regularly.</p>
            <div className="actions"><button onClick={exportTrades}>Export</button><label className="file">Import<input type="file" accept="application/json" onChange={importTrades} /></label></div>
            {message && <p role="status">{message}</p>}
          </section>
        </div>
      )}
    </>
  );
}
