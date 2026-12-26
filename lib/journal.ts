import type { Side } from "./calc";

export interface Trade {
  id: string;
  createdAt: number;
  symbol: string;
  side: Side;
  leverage: number;
  /** fills in planned order: price, quantity, and liquidation price once filled */
  fills: { price: number; qty: number; average: number; totalQty: number; liquidation: number | null }[];
  filled: number;
  stop: number;
  targets: { price: number; percent: number }[];
  /** planned loss if the full ladder fills and the stop hits = 1R */
  risk: number;
  setup: string;
  emotion: string;
  notes: string;
  /** set when closed */
  closedAt?: number;
  pnl?: number;
  mistake?: string;
}

export type ClosedTrade = Trade & { closedAt: number; pnl: number };

export const isClosed = (t: Trade): t is ClosedTrade => t.closedAt !== undefined && t.pnl !== undefined;

export interface Stats {
  count: number; winRate: number; total: number; averageWin: number; averageLoss: number;
  /** null when there are no losses */
  profitFactor: number | null;
  /** average result in multiples of planned risk */
  expectancyR: number;
  maxDrawdown: number;
}

export function computeStats(trades: ClosedTrade[]): Stats {
  const sorted = [...trades].sort((a, b) => a.closedAt - b.closedAt);
  const wins = sorted.filter((t) => t.pnl > 0);
  const losses = sorted.filter((t) => t.pnl < 0);
  const sum = (list: ClosedTrade[]) => list.reduce((s, t) => s + t.pnl, 0);
  let equity = 0, peak = 0, maxDrawdown = 0;
  for (const t of sorted) {
    equity += t.pnl;
    peak = Math.max(peak, equity);
    maxDrawdown = Math.max(maxDrawdown, peak - equity);
  }
  const n = sorted.length;
  return {
    count: n,
    winRate: n ? wins.length / n : 0,
    total: sum(sorted),
    averageWin: wins.length ? sum(wins) / wins.length : 0,
    averageLoss: losses.length ? -sum(losses) / losses.length : 0,
    profitFactor: losses.length ? sum(wins) / -sum(losses) : null,
    expectancyR: n ? sorted.reduce((s, t) => s + t.pnl / t.risk, 0) / n : 0,
    maxDrawdown,
  };
}

export function groupBy(trades: ClosedTrade[], key: (t: ClosedTrade) => string) {
  const groups = new Map<string, ClosedTrade[]>();
  for (const t of trades) groups.set(key(t), [...(groups.get(key(t)) ?? []), t]);
  return [...groups].map(([name, list]) => ({ name, ...computeStats(list) })).sort((a, b) => a.total - b.total);
}

/** Plain-language observations about habits. */
export function insights(trades: ClosedTrade[]): string[] {
  if (trades.length < 5) return [`Log ${5 - trades.length} more closed trade${trades.length === 4 ? "" : "s"} to unlock feedback on your habits.`];
  const s = computeStats(trades);
  const out: string[] = [];
  const oversized = trades.filter((t) => t.pnl < -1.1 * t.risk);
  if (oversized.length) out.push(`${oversized.length} of your trades lost more than planned. That usually means a moved stop, no stop, or extra entries.`);
  if (s.averageWin > 0 && s.averageLoss > s.averageWin) out.push("Your average loss is bigger than your average win. Check whether you are closing winners early or holding losers.");
  if (s.expectancyR < 0) out.push(`You lose ${Math.abs(s.expectancyR).toFixed(2)}R per trade on average. Trade the smallest size until this turns positive.`);
  const mistakes = groupBy(trades.filter((t) => t.mistake && t.mistake !== "None"), (t) => t.mistake!);
  if (mistakes[0]?.total < 0) out.push(`Costliest mistake: ${mistakes[0].name.toLowerCase()} (${mistakes[0].total.toFixed(2)} USDT over ${mistakes[0].count}).`);
  const setups = groupBy(trades, (t) => t.setup).filter((g) => g.count >= 3 && g.total < 0);
  if (setups[0]) out.push(`Weakest setup: ${setups[0].name} (${setups[0].total.toFixed(2)} USDT over ${setups[0].count} trades).`);
  if (trades.length < 30) out.push("Under 30 trades is a small sample, so treat these as hints.");
  return out;
}

/** Reasons to stop trading for now, based on the user's own limits. */
export function guard(trades: Trade[], limits: { balance: number; dailyLossPct: number; maxLossStreak: number }, now = Date.now()): string[] {
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  const today = trades.filter(isClosed).filter((t) => t.closedAt >= midnight).sort((a, b) => b.closedAt - a.closedAt);
  const lost = -today.reduce((s, t) => s + t.pnl, 0);
  const cap = (limits.balance * limits.dailyLossPct) / 100;
  const firstNonLoss = today.findIndex((t) => t.pnl >= 0);
  const streak = firstNonLoss === -1 ? today.length : firstNonLoss;
  const out: string[] = [];
  if (cap > 0 && lost >= cap) out.push(`Daily loss limit reached: down ${lost.toFixed(2)} USDT today, limit ${cap.toFixed(2)}.`);
  if (streak >= limits.maxLossStreak) out.push(`${streak} losses in a row today. Your limit is ${limits.maxLossStreak}.`);
  return out;
}
