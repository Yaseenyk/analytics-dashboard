import type { CSSProperties } from "react";
import { isFailed, isOnPurpose, isWaiting } from "./indexing";

/**
 * One accent per Home box. `rgb` tints the box (gradient + border), `ink` is the label and icon colour (a light shade, so small
 * text stays above WCAG AA 4.5:1 on the tinted dark box), `line` draws the sparkline.
 */
export interface Accent { rgb: string; ink: string; line: string }
export const ACCENT = {
  green: { rgb: "34 197 94", ink: "#86efac", line: "#22c55e" },
  cyan: { rgb: "34 211 238", ink: "#67e8f9", line: "#22d3ee" },
  amber: { rgb: "245 158 11", ink: "#fcd34d", line: "#f59e0b" },
  red: { rgb: "248 113 113", ink: "#fca5a5", line: "#f87171" },
  violet: { rgb: "167 139 250", ink: "#c4b5fd", line: "#a78bfa" },
  blue: { rgb: "96 165 250", ink: "#93c5fd", line: "#60a5fa" },
  pink: { rgb: "244 114 182", ink: "#f9a8d4", line: "#f472b6" },
  orange: { rgb: "251 146 60", ink: "#fdba74", line: "#fb923c" },
  emerald: { rgb: "52 211 153", ink: "#6ee7b7", line: "#34d399" },
  fuchsia: { rgb: "232 121 249", ink: "#f0abfc", line: "#e879f9" },
  sky: { rgb: "56 189 248", ink: "#7dd3fc", line: "#38bdf8" },
  yellow: { rgb: "250 204 21", ink: "#fde047", line: "#facc15" },
  indigo: { rgb: "129 140 248", ink: "#a5b4fc", line: "#818cf8" },
  rose: { rgb: "251 113 133", ink: "#fda4af", line: "#fb7185" },
} satisfies Record<string, Accent>;

/** Inline style for a `.tint` box: the CSS reads --a (tint) and --ai (label colour). */
export const tint = (a: Accent): CSSProperties => ({ ["--a" as string]: a.rgb, ["--ai" as string]: a.ink } as CSSProperties);

type StatusCount = { status: string; n: number };
/** Real people = everyone without bot evidence: those who interacted plus those who only looked (owner's rule, 24 Nov 2026). */
export function splitPeople(rows: StatusCount[] | undefined): { people: number; acted: number; looked: number; bots: number } {
  const get = (s: string) => rows?.find((x) => x.status === s)?.n ?? 0;
  const acted = get("real"), looked = get("unclear"), bots = get("bot");
  return { people: acted + looked, acted, looked, bots };
}

/** Today's date in Indian time (the tracker's days are IST), as YYYY-MM-DD. */
export const istToday = (now = Date.now()) => new Date(now + 5.5 * 3600e3).toISOString().slice(0, 10);

/** People on one day from the tracker's daily rows (one row per day and verdict). */
export function dayPeople(rows: { day: string; status: string; n: number }[] | undefined, day: string) {
  return splitPeople((rows ?? []).filter((r) => r.day === day));
}

export type Reason = "crawled" | "discovered" | "unknown";
export const REASON_LABEL: Record<Reason, string> = {
  crawled: "Crawled, not indexed",
  discovered: "Discovered, not indexed",
  unknown: "Unknown to Google",
};
export const REASON_HELP: Record<Reason, string> = {
  crawled: "Google read the page and chose not to keep it",
  discovered: "Google knows the page, has not crawled it",
  unknown: "Google has never seen the page",
};
/** Which of the three Search Console reasons a status is, or null for everything else. */
export function reasonOf(state: string): Reason | null {
  if (isWaiting(state) || isOnPurpose(state) || isFailed(state)) return null;
  if (/crawled/i.test(state)) return "crawled";
  if (/discovered/i.test(state)) return "discovered";
  if (/unknown/i.test(state)) return "unknown";
  return null;
}

export type SourceKey = "chatgpt" | "google" | "bing" | "ai" | "search" | "direct" | "social" | "own" | "other";
export interface SourceGroup { key: SourceKey; n: number; hosts: { host: string; n: number }[] }
/**
 * Where visitors came from, from the tracker's summary: arrivals per referrer kind, with ChatGPT, Google and Bing split out of
 * their kinds by host. The host split uses the summary's top 15 referrer hosts, so a tiny source can stay inside its kind.
 */
export function sourceGroups(kinds: { ref_kind: string; n: number }[], hosts: { ref_kind: string; ref_host: string; n: number }[]): SourceGroup[] {
  const kind = (k: string) => kinds.filter((x) => x.ref_kind === k).reduce((a, x) => a + x.n, 0);
  const pick = (k: string, re: RegExp) => hosts.filter((h) => h.ref_kind === k && re.test(h.ref_host)).map((h) => ({ host: h.ref_host, n: h.n }));
  const sum = (l: { n: number }[]) => l.reduce((a, x) => a + x.n, 0);
  const gpt = pick("ai", /chatgpt|openai/i), google = pick("search", /google/i), bing = pick("search", /bing/i);
  const rest = (k: string, out: RegExp | null) => hosts.filter((h) => h.ref_kind === k && !(out && out.test(h.ref_host))).map((h) => ({ host: h.ref_host, n: h.n }));
  const groups: SourceGroup[] = [
    { key: "chatgpt", n: sum(gpt), hosts: gpt },
    { key: "google", n: sum(google), hosts: google },
    { key: "bing", n: sum(bing), hosts: bing },
    { key: "ai", n: Math.max(0, kind("ai") - sum(gpt)), hosts: rest("ai", /chatgpt|openai/i) },
    { key: "search", n: Math.max(0, kind("search") - sum(google) - sum(bing)), hosts: rest("search", /google|bing/i) },
    { key: "direct", n: kind("direct"), hosts: [] },
    { key: "social", n: kind("social"), hosts: rest("social", null) },
    { key: "own", n: kind("own"), hosts: rest("own", null) },
    { key: "other", n: kind("other") + kind("email") + kind("paid"), hosts: [...rest("other", null), ...rest("email", null), ...rest("paid", null)] },
  ];
  return groups;
}
