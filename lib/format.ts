export const decimals = (n: number) => { const a = Math.abs(n); return a >= 1000 ? 2 : a >= 1 ? 4 : a > 0 ? Math.min(10, 4 - Math.floor(Math.log10(a))) : 2; };
export const price = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: decimals(n) });
export const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const signed = (n: number) => `${n > 0 ? "+" : ""}${money(n)}`;
export const compact = (n: number) => n.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 });
export const round = (n: number) => +n.toFixed(decimals(n));
export const base = (symbol: string) => symbol.replace(/USDT$/, "");
