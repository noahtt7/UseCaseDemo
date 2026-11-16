export const pct = (v: number, digits = 1): string => `${(v * 100).toFixed(digits)}%`;

export function money(v: number): string {
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `$${(v / 1_000).toFixed(0)}K`;
  return `$${v.toFixed(0)}`;
}

// "2026-11" -> Date at the start of that month (UTC, so time zones can't shift the month)
const monthDate = (m: string) => new Date(`${m}-01T00:00:00Z`);

export const axisMonth = (m: string): string =>
  `${monthDate(m).toLocaleString("en-US", { month: "short", timeZone: "UTC" })} \u2019${m.slice(2, 4)}`;

export const longMonth = (m: string): string =>
  monthDate(m).toLocaleString("en-US", { month: "long", timeZone: "UTC" });

export const monthYear = (m: string): string =>
  monthDate(m).toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

export const shortDate = (iso: string): string =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export type RiskLevel = "high" | "medium" | "low";
export const riskLevel = (score: number): RiskLevel => (score >= 70 ? "high" : score >= 40 ? "medium" : "low");
export const riskLabel: Record<RiskLevel, string> = { high: "High", medium: "Medium", low: "Low" };
