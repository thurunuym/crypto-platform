"use client";
import { useEffect, useState } from "react";
import { getJson } from "@/lib/live";
import { base } from "@/lib/format";
import type { Article } from "@/lib/rss";

interface Feed { articles: Article[]; failed: string[]; mood: { value: number; label: string } | null }
const NAMES: Record<string, string> = { BTC: "bitcoin", ETH: "ethereum|ether", SOL: "solana", XRP: "xrp|ripple", DOGE: "dogecoin", BNB: "bnb|binance coin", ADA: "cardano", AVAX: "avalanche", LINK: "chainlink", LTC: "litecoin", SUI: "sui", TON: "toncoin", DOT: "polkadot" };

const ago = (time: number) => {
  const m = Math.max(0, Math.round((Date.now() - time) / 60_000));
  return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};

export default function News({ symbol }: { symbol: string }) {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [onlyCoin, setOnlyCoin] = useState(false);
  useEffect(() => {
    const load = () => getJson<Feed>("/api/news").then((f) => { setFeed(f); setError(""); }).catch((e: Error) => setError(e.message));
    load();
    const id = setInterval(load, 300_000);
    return () => clearInterval(id);
  }, []);

  const coin = base(symbol).replace(/^10+/, "");
  const pattern = new RegExp(`\\b(${coin}${NAMES[coin] ? `|${NAMES[coin]}` : ""})\\b`, "i");
  const list = (feed?.articles ?? []).filter((a) => {
    const text = `${a.title} ${a.summary}`;
    return (!onlyCoin || pattern.test(text)) && text.toLowerCase().includes(query.trim().toLowerCase());
  });

  return (
    <div className="page">
      <h1>News</h1>
      <div className="bar">
        <input type="search" placeholder="Search headlines" aria-label="Search headlines" value={query} onChange={(e) => setQuery(e.target.value)} />
        <label className="check"><input type="checkbox" checked={onlyCoin} onChange={() => setOnlyCoin(!onlyCoin)} />Only {coin}</label>
        {feed?.mood && <span>Fear &amp; Greed: <strong>{feed.mood.value}</strong> ({feed.mood.label})</span>}
      </div>
      {error && <p className="notice danger">News unavailable: {error}</p>}
      {feed && feed.failed.length > 0 && <p className="notice warn">Could not load: {feed.failed.join(", ")}.</p>}
      {!feed && !error && <p className="empty">Loading news…</p>}
      {feed && !list.length && <p className="empty">No matching headlines.</p>}
      <div className="articles">{list.map((a) => (
        <a key={a.link} className="card" href={a.link} target="_blank" rel="noopener noreferrer">
          <small>{a.source} · {ago(a.time)}</small><strong>{a.title}</strong><p>{a.summary}</p>
        </a>
      ))}</div>
    </div>
  );
}
