"use client";
import { useMemo, useState, type FormEvent } from "react";
import { computeStats, groupBy, insights, isClosed, type Trade } from "@/lib/journal";
import { base, money, price, signed } from "@/lib/format";
import type { Ticker } from "@/lib/live";

const MISTAKES = ["None", "Moved stop", "Closed too early", "Oversized", "Chased entry", "Added outside plan", "No clear setup"];

function OpenTrade({ trade, mark, onChange, onDelete }: { trade: Trade; mark?: number; onChange: (t: Trade) => void; onDelete: () => void }) {
  const [closing, setClosing] = useState(false);
  const f = trade.fills[trade.filled - 1];
  const d = trade.side === "long" ? 1 : -1;
  const pnl = mark ? d * f.totalQty * (mark - f.average) : undefined;
  const past = (level: number) => mark !== undefined && d * (mark - level) <= 0;

  function close(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    onChange({ ...trade, closedAt: Date.now(), pnl: Number(data.get("pnl")), mistake: String(data.get("mistake")) });
  }

  return (
    <article className="card open">
      <header>
        <h3>{base(trade.symbol)} <span className={trade.side === "long" ? "up" : "down"}>{trade.side} {trade.leverage}x</span></h3>
        <strong className={pnl === undefined ? "" : pnl < 0 ? "down" : "up"}>{pnl === undefined ? "…" : `${signed(pnl)} USDT`}</strong>
      </header>
      {f.liquidation !== null && past(f.liquidation) ? <p className="notice danger">Mark price is past the estimated liquidation price.</p>
        : past(trade.stop) && <p className="notice danger">Price is past your stop. If you are still in, you are off plan.</p>}
      <dl className="results">
        <div><dt>Mark</dt><dd>{mark ? price(mark) : "…"}</dd></div>
        <div><dt>Average entry</dt><dd>{price(f.average)}</dd></div>
        <div><dt>Stop</dt><dd>{price(trade.stop)}</dd></div>
        <div><dt>Liquidation</dt><dd className="liq">{f.liquidation ? `${price(f.liquidation)}${mark ? ` (${(Math.abs(mark - f.liquidation) / mark * 100).toFixed(1)}% away)` : ""}` : "None"}</dd></div>
        <div><dt>Targets</dt><dd>{trade.targets.map((t) => price(t.price)).join(" / ") || "None"}</dd></div>
      </dl>
      {closing ? (
        <form onSubmit={close} className="form">
          <label>Realised PnL after fees, USDT<input name="pnl" type="number" step="any" required autoFocus /></label>
          <label>Mistake<select name="mistake">{MISTAKES.map((m) => <option key={m}>{m}</option>)}</select></label>
          <div className="actions"><button className="primary">Close trade</button><button type="button" className="ghost" onClick={() => setClosing(false)}>Cancel</button></div>
        </form>
      ) : (
        <div className="actions">
          <label className="inline">Entries filled
            <select value={trade.filled} onChange={(e) => onChange({ ...trade, filled: +e.target.value })}>
              {trade.fills.map((_, i) => <option key={i} value={i + 1}>{i + 1} of {trade.fills.length}</option>)}
            </select>
          </label>
          <button onClick={() => setClosing(true)}>Record result</button>
          <button className="ghost" onClick={() => confirm("Delete this trade from the journal?") && onDelete()}>Delete</button>
        </div>
      )}
    </article>
  );
}

export default function Journal({ trades, tickers, onChange }: { trades: Trade[]; tickers: Ticker[]; onChange: (t: Trade[]) => void }) {
  const [by, setBy] = useState<"setup" | "emotion" | "mistake" | "side">("setup");
  const closed = useMemo(() => trades.filter(isClosed).sort((a, b) => b.closedAt - a.closedAt), [trades]);
  const open = trades.filter((t) => !isClosed(t));
  const s = useMemo(() => computeStats(closed), [closed]);
  const update = (t: Trade) => onChange(trades.map((x) => (x.id === t.id ? t : x)));
  const remove = (id: string) => onChange(trades.filter((t) => t.id !== id));

  return (
    <div className="page">
      <h1>Journal</h1>
      <section className="tiles">
        {[
          ["Total PnL", closed.length ? signed(s.total) : "–"],
          ["Win rate", closed.length ? `${(s.winRate * 100).toFixed(0)}%` : "–"],
          ["Average per trade", closed.length ? `${s.expectancyR.toFixed(2)}R` : "–"],
          ["Profit factor", closed.length ? s.profitFactor?.toFixed(2) ?? "No losses" : "–"],
          ["Average win / loss", closed.length ? `${money(s.averageWin)} / ${money(s.averageLoss)}` : "–"],
          ["Max drawdown", closed.length ? money(s.maxDrawdown) : "–"],
        ].map(([k, v]) => <div key={k} className="card tile"><span>{k}</span><strong>{v}</strong></div>)}
      </section>
      <p className="hint">1R is the loss you planned for a trade. Profit factor is total wins divided by total losses.</p>

      <section className="card"><h2>What your trades say</h2><ul>{insights(closed).map((i) => <li key={i}>{i}</li>)}</ul></section>

      <h2>Open</h2>
      {open.length ? <div className="cards">{open.map((t) => (
        <OpenTrade key={t.id} trade={t} mark={tickers.find((x) => x.symbol === t.symbol)?.mark} onChange={update} onDelete={() => remove(t.id)} />
      ))}</div> : <p className="empty">No open trades. Save a plan to track it here.</p>}

      {closed.length > 0 && <>
        <section className="card">
          <div className="bar"><h2>Results by</h2>
            <select aria-label="Group results by" value={by} onChange={(e) => setBy(e.target.value as typeof by)}>
              <option value="setup">Setup</option><option value="emotion">Feeling</option><option value="mistake">Mistake</option><option value="side">Direction</option>
            </select>
          </div>
          <div className="scroll"><table>
            <thead><tr><th>Group</th><th>Trades</th><th>Win rate</th><th>Average</th><th>PnL</th></tr></thead>
            <tbody>{groupBy(closed, (t) => t[by] ?? "None").map((g) => (
              <tr key={g.name}><td>{g.name}</td><td>{g.count}</td><td>{(g.winRate * 100).toFixed(0)}%</td><td>{g.expectancyR.toFixed(2)}R</td><td className={g.total < 0 ? "down" : "up"}>{signed(g.total)}</td></tr>
            ))}</tbody>
          </table></div>
        </section>
        <section className="card">
          <h2>Closed</h2>
          <div className="scroll"><table>
            <thead><tr><th>Trade</th><th>Closed</th><th>Setup</th><th>Mistake</th><th>Result</th><th>PnL</th><th /></tr></thead>
            <tbody>{closed.map((t) => (
              <tr key={t.id} title={t.notes}><td>{base(t.symbol)} {t.side} {t.leverage}x</td><td>{new Date(t.closedAt).toLocaleDateString()}</td><td>{t.setup}</td><td>{t.mistake}</td>
                <td>{(t.pnl / t.risk).toFixed(2)}R</td><td className={t.pnl < 0 ? "down" : "up"}>{signed(t.pnl)}</td>
                <td><button className="ghost" aria-label="Delete trade" onClick={() => confirm("Delete this trade from the journal?") && remove(t.id)}>×</button></td></tr>
            ))}</tbody>
          </table></div>
        </section>
      </>}
    </div>
  );
}
