"use client";
import { useEffect, useState } from "react";

export interface Settings { balance: number; maxRiskPct: number; dailyLossPct: number; maxLossStreak: number; feePct: number }
export const DEFAULT_SETTINGS: Settings = { balance: 1000, maxRiskPct: 1, dailyLossPct: 3, maxLossStreak: 3, feePct: 0.055 };

/** State kept in this browser's localStorage. Client-only components only. */
export function useStored<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : initial;
    } catch { return initial; }
  });
  useEffect(() => localStorage.setItem(key, JSON.stringify(value)), [key, value]);
  return [value, setValue] as const;
}
