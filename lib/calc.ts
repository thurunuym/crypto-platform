/** Risk maths for isolated-margin, linear (USDT-margined) perpetuals. No I/O. */

export type Side = "long" | "short";

/** One exchange risk tier. Applies while position value <= cap. */
export interface Tier {
  cap: number;
  /** maintenance margin rate, as a fraction */
  mmr: number;
  /** maintenance margin deduction, in USDT */
  deduction: number;
  maxLeverage: number;
}

export interface Entry { price: number; weight: number }
export interface Target { price: number; percent: number }

export interface PlanInput {
  side: Side;
  leverage: number;
  /** weight = relative share of the total position value */
  entries: Entry[];
  stop: number;
  targets: Target[];
  sizing: { mode: "risk"; amount: number } | { mode: "margin"; amount: number };
  /** taker fee as a fraction, charged on entry and exit */
  feeRate: number;
  balance: number;
  maxRiskPct: number;
  tiers: Tier[];
}

export interface Stage {
  fill: number;
  price: number;
  value: number;
  margin: number;
  totalValue: number;
  totalMargin: number;
  qty: number;
  average: number;
  /** null = cannot be liquidated above zero */
  liquidation: number | null;
  lossAtStop: number;
  profitAtTargets: number;
}

export interface Notice { level: "danger" | "warn"; text: string }

export interface Plan {
  stages: Stage[];
  loss: number;
  riskPct: number;
  reward: number;
  rr: number;
  breakevenWinRate: number;
  safeLeverage: number;
  notices: Notice[];
}

const direction = (side: Side) => (side === "long" ? 1 : -1);

/**
 * Price where margin + unrealised PnL equals maintenance margin plus the fee to close:
 *   margin + d*qty*(L - avg) = qty*L*(mmr + fee) - deduction
 * Solved per tier; the right answer is the one whose position value lies in its own tier.
 */
export function liquidationPrice(
  p: { side: Side; qty: number; average: number; margin: number; tiers: Tier[]; feeRate: number },
): number | null {
  const d = direction(p.side);
  let floor = 0;
  for (const [i, t] of p.tiers.entries()) {
    const rate = t.mmr + p.feeRate;
    const price = (d * p.qty * p.average - p.margin - t.deduction) / (p.qty * (d - rate));
    if (price <= 0) return null;
    const value = p.qty * price;
    const last = i === p.tiers.length - 1;
    if (value >= floor * (1 - 1e-9) && (value <= t.cap || last)) return price;
    floor = t.cap;
  }
  return null;
}

export function tierFor(value: number, tiers: Tier[]): Tier {
  return tiers.find((t) => value <= t.cap) ?? tiers[tiers.length - 1];
}

/** Equal-percentage ladder away from the first entry, each order `scale` times the previous one. */
export function buildLadder(side: Side, first: number, count: number, spacingPct: number, scale: number): Entry[] {
  const d = direction(side);
  return Array.from({ length: count }, (_, i) => ({
    price: first * (1 - (d * i * spacingPct) / 100),
    weight: scale ** i,
  }));
}

export function averageEntry(entries: Entry[]): number {
  const value = entries.reduce((s, e) => s + e.weight, 0);
  return value / entries.reduce((s, e) => s + e.weight / e.price, 0);
}

/** Input problems that make the numbers meaningless. */
export function validate(p: PlanInput): string[] {
  const d = direction(p.side);
  const errors: string[] = [];
  const positive = (n: number) => Number.isFinite(n) && n > 0;
  if (!p.tiers.length) errors.push("Waiting for exchange margin tiers.");
  if (!p.entries.length || p.entries.some((e) => !positive(e.price) || !positive(e.weight)))
    errors.push("Every entry needs a price and a size above zero.");
  if (!positive(p.leverage) || p.leverage < 1) errors.push("Leverage must be 1 or more.");
  if (!positive(p.balance)) errors.push("Set your account balance.");
  if (!positive(p.sizing.amount)) errors.push(p.sizing.mode === "risk" ? "Set the amount to risk." : "Set the margin to use.");
  if (!positive(p.stop)) errors.push("Set a stop loss.");
  else if (p.entries.some((e) => d * (e.price - p.stop) <= 0))
    errors.push(`The stop must be ${p.side === "long" ? "below" : "above"} every entry.`);
  if (p.targets.some((t) => !positive(t.price) || !(t.percent >= 0))) errors.push("Every target needs a price and a percentage.");
  else if (p.targets.reduce((s, t) => s + t.percent, 0) > 100.001) errors.push("Targets close more than 100% of the position.");
  return errors;
}

function buildStages(p: PlanInput, entries: Entry[], totalValue: number, leverage: number): Stage[] {
  const d = direction(p.side);
  const weights = entries.reduce((s, e) => s + e.weight, 0);
  let value = 0;
  let qty = 0;
  return entries.map((e, i) => {
    const v = (totalValue * e.weight) / weights;
    value += v;
    qty += v / e.price;
    const average = value / qty;
    const margin = value / leverage;
    const pnlAt = (price: number, q: number) => d * q * (price - average) - p.feeRate * q * (price + average);
    return {
      fill: i + 1, price: e.price, value: v, margin: v / leverage,
      totalValue: value, totalMargin: margin, qty, average,
      liquidation: liquidationPrice({ side: p.side, qty, average, margin, tiers: p.tiers, feeRate: p.feeRate }),
      lossAtStop: -pnlAt(p.stop, qty),
      profitAtTargets: p.targets.reduce((s, t) => s + pnlAt(t.price, (qty * t.percent) / 100), 0),
    };
  });
}

/** Total position value for the chosen sizing. Risk sizing assumes every entry fills, then the stop hits. */
function positionValue(p: PlanInput, entries: Entry[]): number {
  if (p.sizing.mode === "margin") return p.sizing.amount * p.leverage;
  return p.sizing.amount / buildStages(p, entries, 1, 1).at(-1)!.lossAtStop;
}

/** True when liquidation sits past the stop by at least a quarter of the entry-to-stop distance, at every fill. */
function stopIsProtected(p: PlanInput, stages: Stage[]): boolean {
  const d = direction(p.side);
  return stages.every((s) => {
    if (s.liquidation === null) return true;
    return d * (p.stop - s.liquidation) >= 0.25 * d * (s.average - p.stop);
  });
}

/** Call only when validate() returns no errors. */
export function buildPlan(p: PlanInput): Plan {
  const d = direction(p.side);
  const entries = [...p.entries].sort((a, b) => d * (b.price - a.price));
  const total = positionValue(p, entries);
  const stages = buildStages(p, entries, total, p.leverage);
  const full = stages.at(-1)!;
  const loss = full.lossAtStop;
  const reward = full.profitAtTargets;
  const riskPct = (loss / p.balance) * 100;
  const tier = tierFor(full.totalValue, p.tiers);

  let safeLeverage = 0;
  for (let lev = Math.floor(tier.maxLeverage); lev >= 1; lev--) {
    if (stopIsProtected(p, buildStages(p, entries, total, lev))) { safeLeverage = lev; break; }
  }

  const notices: Notice[] = [];
  const danger = (text: string) => notices.push({ level: "danger", text });
  const warn = (text: string) => notices.push({ level: "warn", text });

  const unprotected = stages.find((s) => s.liquidation !== null && d * (p.stop - s.liquidation) <= 0);
  const skipped = stages.find((s, i) => i < stages.length - 1 && s.liquidation !== null && d * (stages[i + 1].price - s.liquidation) <= 0);
  if (skipped) danger(`Liquidated before entry ${skipped.fill + 1} fills. Lower the leverage or tighten the ladder.`);
  if (unprotected) danger(`After fill ${unprotected.fill}, liquidation comes before your stop, so the stop cannot protect you.`);
  else if (!stopIsProtected(p, stages)) warn("Liquidation is very close to your stop. A fast wick could liquidate you first.");
  if (p.leverage > tier.maxLeverage) danger(`The exchange allows at most ${tier.maxLeverage}x at this position size.`);
  if (full.totalMargin > p.balance) danger("The full ladder needs more margin than your balance.");
  if (riskPct > p.maxRiskPct * 1.0001) danger(`Risks ${riskPct.toFixed(1)}% of your balance. Your limit is ${p.maxRiskPct}%.`);
  if (!p.targets.length) warn("No take-profit targets set.");
  else {
    if (reward / loss < 1.5) warn("Reward is under 1.5x the risk, so you need a high win rate to profit.");
    if (p.targets.some((t) => d * (t.price - full.average) <= 0)) warn("A target is on the losing side of your average entry.");
    if (p.targets.reduce((s, t) => s + t.percent, 0) < 99.999) warn("Targets close less than 100%. The reward shown ignores the rest.");
  }

  return {
    stages, loss, riskPct, reward, rr: reward / loss,
    breakevenWinRate: reward > 0 ? loss / (loss + reward) : 1,
    safeLeverage, notices,
  };
}
