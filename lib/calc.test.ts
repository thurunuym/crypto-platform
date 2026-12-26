import { describe, expect, it } from "vitest";
import { averageEntry, buildLadder, buildPlan, liquidationPrice, validate, type PlanInput, type Tier } from "./calc";

// First three live Bybit BTCUSDT tiers; the last is made up to exercise the open-ended top tier.
const tiers: Tier[] = [
  { cap: 300_000, mmr: 0.0033, deduction: 0, maxLeverage: 150 },
  { cap: 2_000_000, mmr: 0.005, deduction: 510, maxLeverage: 100 },
  { cap: 2_600_000, mmr: 0.0056, deduction: 1_710, maxLeverage: 90 },
];
const base: PlanInput = {
  side: "long", leverage: 5, entries: [{ price: 100, weight: 1 }, { price: 96, weight: 1 }, { price: 92, weight: 2 }],
  stop: 89, targets: [{ price: 105, percent: 50 }, { price: 112, percent: 50 }],
  sizing: { mode: "risk", amount: 100 }, feeRate: 0.00055, balance: 10_000, maxRiskPct: 1, tiers,
};

describe("liquidationPrice", () => {
  it("matches hand-worked values", () => {
    const flat = [{ cap: 1e9, mmr: 0.005, deduction: 0, maxLeverage: 100 }];
    const common = { qty: 1, average: 100, margin: 10, tiers: flat, feeRate: 0 };
    expect(liquidationPrice({ ...common, side: "long" })).toBeCloseTo(90 / 0.995, 8);
    expect(liquidationPrice({ ...common, side: "short" })).toBeCloseTo(110 / 1.005, 8);
  });
  it("leaves exactly maintenance margin at the returned price, across tiers and sides", () => {
    for (const side of ["long", "short"] as const) for (const qty of [1, 6, 30, 45]) for (const lev of [3, 10, 50]) {
      const average = 50_000, feeRate = 0.00055, margin = (qty * average) / lev;
      const L = liquidationPrice({ side, qty, average, margin, tiers, feeRate })!;
      const v = qty * L;
      const t = tiers.find((x) => v <= x.cap) ?? tiers[2];
      const equity = margin + (side === "long" ? 1 : -1) * qty * (L - average);
      expect(equity).toBeCloseTo(v * (t.mmr + feeRate) - t.deduction, 4);
    }
  });
  it("returns null for a 1x long", () => {
    expect(liquidationPrice({ side: "long", qty: 1, average: 100, margin: 100, tiers, feeRate: 0 })).toBeNull();
  });
});

describe("ladder", () => {
  it("steps away from entry in the losing direction", () => {
    expect(buildLadder("long", 100, 3, 2, 2)).toEqual([{ price: 100, weight: 1 }, { price: 98, weight: 2 }, { price: 96, weight: 4 }]);
    expect(buildLadder("short", 100, 2, 2, 1)[1].price).toBe(102);
  });
  it("averages by quantity, not by price", () => {
    expect(averageEntry([{ price: 100, weight: 1 }, { price: 50, weight: 1 }])).toBeCloseTo(66.6667, 3);
  });
});

describe("buildPlan", () => {
  it("sizes so the full ladder loses exactly the risk amount, fees included", () => {
    for (const side of ["long", "short"] as const) {
      const p: PlanInput = side === "long" ? base : {
        ...base, side, entries: [{ price: 100, weight: 1 }, { price: 104, weight: 3 }], stop: 107, targets: [{ price: 90, percent: 100 }],
      };
      const plan = buildPlan(p);
      const d = side === "long" ? 1 : -1;
      const loss = plan.stages.reduce((s, x) => {
        const q = x.value / x.price;
        return s + d * q * (x.price - p.stop) + p.feeRate * (x.value + q * p.stop);
      }, 0);
      expect(loss).toBeCloseTo(100, 6);
      expect(plan.loss).toBeCloseTo(100, 6);
    }
  });
  it("leverage changes margin, not the amount at risk", () => {
    const a = buildPlan(base), b = buildPlan({ ...base, leverage: 10 });
    expect(b.loss).toBeCloseTo(a.loss, 8);
    expect(b.stages[2].totalMargin).toBeCloseTo(a.stages[2].totalMargin / 2, 8);
  });
  it("flags liquidation before the next entry and before the stop", () => {
    const text = buildPlan({ ...base, leverage: 50 }).notices.filter((n) => n.level === "danger").map((n) => n.text).join(" ");
    expect(text).toContain("before entry 2");
    expect(text).toContain("before your stop");
  });
  it("suggests a leverage that clears those dangers", () => {
    const { safeLeverage } = buildPlan({ ...base, leverage: 50 });
    expect(safeLeverage).toBeGreaterThanOrEqual(1);
    expect(buildPlan({ ...base, leverage: safeLeverage }).notices.filter((n) => n.level === "danger")).toEqual([]);
    expect(buildPlan({ ...base, leverage: safeLeverage + 1 }).notices.length).toBeGreaterThan(0);
  });
  it("sizes from margin and flags excess risk", () => {
    const plan = buildPlan({ ...base, sizing: { mode: "margin", amount: 2_000 } });
    expect(plan.stages[2].totalMargin).toBeCloseTo(2_000, 6);
    expect(plan.notices.some((n) => n.text.startsWith("Risks"))).toBe(true);
  });
});

it("rejects a stop on the wrong side and over-allocated targets", () => {
  expect(validate(base)).toEqual([]);
  expect(validate({ ...base, stop: 95 }).join()).toContain("below every entry");
  expect(validate({ ...base, targets: [{ price: 110, percent: 120 }] }).join()).toContain("more than 100%");
});
