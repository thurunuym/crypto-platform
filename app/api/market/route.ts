import { NextResponse } from "next/server";

const BYBIT = "https://api.bybit.com/v5/market";
const INTERVALS = ["5", "15", "60", "240", "D"];

async function bybit(path: string, revalidate: number) {
  const res = await fetch(`${BYBIT}/${path}`, { next: { revalidate }, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`Bybit returned HTTP ${res.status}`);
  const body = await res.json();
  if (body.retCode !== 0) throw new Error(`Bybit: ${body.retMsg}`);
  return body.result.list as unknown[];
}

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const kind = q.get("kind");
  const symbol = q.get("symbol") ?? "";
  const interval = q.get("interval") ?? "";
  if (kind !== "tickers" && !/^[A-Z0-9]{2,30}$/.test(symbol)) return NextResponse.json({ error: "Invalid symbol" }, { status: 400 });

  try {
    if (kind === "tickers") {
      const list = (await bybit("tickers?category=linear", 5)) as Record<string, string>[];
      return NextResponse.json(list.filter((t) => /^[A-Z0-9]+USDT$/.test(t.symbol)).map((t) => ({
        symbol: t.symbol, last: +t.lastPrice, mark: +t.markPrice, change: +t.price24hPcnt * 100, turnover: +t.turnover24h,
        funding: +t.fundingRate * 100, nextFunding: +t.nextFundingTime,
      })).sort((a, b) => b.turnover - a.turnover));
    }
    if (kind === "tiers") {
      const list = (await bybit(`risk-limit?category=linear&symbol=${symbol}`, 3600)) as Record<string, string>[];
      return NextResponse.json(list.map((t) => ({
        cap: +t.riskLimitValue, mmr: +t.maintenanceMargin, deduction: +(t.mmDeduction || 0), maxLeverage: +t.maxLeverage,
      })).sort((a, b) => a.cap - b.cap));
    }
    if (kind === "klines" && INTERVALS.includes(interval)) {
      const list = (await bybit(`kline?category=linear&symbol=${symbol}&interval=${interval}&limit=500`, 5)) as string[][];
      return NextResponse.json(list.reverse().map(([t, open, high, low, close]) => ({
        time: +t / 1000, open: +open, high: +high, low: +low, close: +close,
      })));
    }
    return NextResponse.json({ error: "Unknown request" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Market data unavailable" }, { status: 502 });
  }
}
