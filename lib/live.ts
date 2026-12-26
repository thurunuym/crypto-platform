"use client";
import { useEffect, useState } from "react";
import type { Tier } from "./calc";

export interface Ticker { symbol: string; last: number; mark: number; change: number; turnover: number; funding: number; nextFunding: number }

export async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  const body = await res.json();
  if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
  return body as T;
}

/** Subscribe to one Bybit public topic, reconnecting until the returned cleanup runs. */
export function subscribe(topic: string, onData: (data: unknown) => void, onStatus?: (live: boolean) => void) {
  let socket: WebSocket;
  let retry: ReturnType<typeof setTimeout>;
  let stopped = false;
  const connect = () => {
    socket = new WebSocket("wss://stream.bybit.com/v5/public/linear");
    socket.onopen = () => socket.send(JSON.stringify({ op: "subscribe", args: [topic] }));
    socket.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.topic === topic && !stopped) { onStatus?.(true); onData(msg.data); }
    };
    socket.onclose = () => {
      if (stopped) return;
      onStatus?.(false);
      retry = setTimeout(connect, 3000);
    };
  };
  connect();
  const ping = setInterval(() => socket.readyState === WebSocket.OPEN && socket.send('{"op":"ping"}'), 20_000);
  return () => { stopped = true; clearInterval(ping); clearTimeout(retry); socket.close(); };
}

export function useTickers() {
  const [tickers, setTickers] = useState<Ticker[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const load = () => getJson<Ticker[]>("/api/market?kind=tickers")
      .then((t) => { if (active) { setTickers(t); setError(""); } })
      .catch((e: Error) => active && setError(e.message));
    load();
    const id = setInterval(load, 10_000);
    return () => { active = false; clearInterval(id); };
  }, []);
  return { tickers, error };
}

/** Streaming last and mark price for one symbol. */
export function useLivePrice(symbol: string) {
  const [state, setState] = useState<{ symbol: string; last?: number; mark?: number; live: boolean }>({ symbol, live: false });
  useEffect(() => {
    setState({ symbol, live: false });
    return subscribe(`tickers.${symbol}`, (raw) => {
      const d = raw as Record<string, string | undefined>;
      setState((s) => ({ ...s, last: d.lastPrice ? +d.lastPrice : s.last, mark: d.markPrice ? +d.markPrice : s.mark }));
    }, (live) => setState((s) => (s.live === live ? s : { ...s, live })));
  }, [symbol]);
  return state.symbol === symbol ? state : { symbol, live: false };
}

export function useTiers(symbol: string) {
  const [state, setState] = useState<{ symbol: string; tiers: Tier[]; error: string }>({ symbol: "", tiers: [], error: "" });
  useEffect(() => {
    let active = true;
    getJson<Tier[]>(`/api/market?kind=tiers&symbol=${symbol}`)
      .then((tiers) => active && setState({ symbol, tiers, error: "" }))
      .catch((e: Error) => active && setState({ symbol, tiers: [], error: e.message }));
    return () => { active = false; };
  }, [symbol]);
  return state.symbol === symbol ? state : { symbol, tiers: [], error: "" };
}
