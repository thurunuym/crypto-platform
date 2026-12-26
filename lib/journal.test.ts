import { expect, it } from "vitest";
import { computeStats, guard, insights, type ClosedTrade } from "./journal";

const now = new Date(2026, 5, 10, 12).getTime();
const trade = (pnl: number, i: number, extra: Partial<ClosedTrade> = {}): ClosedTrade => ({
  id: String(i), createdAt: now, symbol: "BTCUSDT", side: "long", leverage: 5, fills: [], filled: 1, stop: 1, targets: [],
  risk: 10, setup: "Breakout", emotion: "Calm", notes: "", closedAt: now - 60_000 + i, pnl, mistake: "None", ...extra,
});
const limits = { balance: 1000, dailyLossPct: 3, maxLossStreak: 3 };

it("computes stats", () => {
  const s = computeStats([20, -10, -10, 30].map((p, i) => trade(p, i)));
  expect(s).toMatchObject({ count: 4, winRate: 0.5, total: 30, averageWin: 25, averageLoss: 10, profitFactor: 2.5, maxDrawdown: 20 });
  expect(s.expectancyR).toBeCloseTo(0.75);
});
it("trips the guard on daily loss and on a streak, for today only", () => {
  expect(guard([trade(-30, 0)], limits, now)).toHaveLength(1);
  expect(guard([1, 2, 3].map((i) => trade(-1, i)), limits, now)[0]).toContain("3 losses in a row");
  expect(guard([trade(-1, 0), trade(-1, 1), trade(1, 2)], limits, now)).toEqual([]);
  expect(guard([trade(-90, 0, { closedAt: now - 86_400_000 })], limits, now)).toEqual([]);
});
it("spots losses larger than planned", () => {
  expect(insights([-25, 5, 5, 5, 5].map((p, i) => trade(p, i))).join()).toContain("1 of your trades lost more than planned");
});
