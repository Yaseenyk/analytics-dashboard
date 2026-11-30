import type { CSSProperties } from "react";
import { isFailed, isOnPurpose, isWaiting } from "./indexing";

/**
 * One accent only (owner's taste, 30 Nov 2026: "dark, but clean", one cyan). The old names stay so every view keeps compiling, but
 * cyan, teal, blue, indigo and violet are now all the same cyan; amber is only for warnings and rose only for real problems.
 * `ink` is the light shade used for small text (above WCAG AA on the card), `line` the stroke colour.
 */
export interface Accent { rgb: string; ink: string; line: string }
const CYAN: Accent = { rgb: "var(--brand-rgb)", ink: "var(--brand-ink)", line: "var(--brand)" };
export const ACCENT = {
  cyan: CYAN,
  teal: CYAN,
  blue: CYAN,
  indigo: CYAN,
  violet: CYAN,
  amber: { rgb: "var(--warn-rgb)", ink: "var(--warn-ink)", line: "var(--warn)" },
  rose: { rgb: "var(--bad-rgb)", ink: "var(--bad-ink)", line: "var(--bad)" },
  neutral: { rgb: "148 163 184", ink: "var(--mute)", line: "#94a3b8" },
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

/** AI assistants by host name. ChatGPT tags its links with utm_source=chatgpt.com and sends no referrer, so the tracker files
    those visits under "other" with the host chatgpt.com: the host, not the kind, decides. */
export const CHATGPT_HOST = /chatgpt|openai/i;
export const AI_HOST = /chatgpt|openai|perplexity|gemini\.google|bard\.google|claude\.ai|copilot|deepseek|grok|meta\.ai|(^|\.)you\.com|phind|poe\.com/i;
const KIND_GROUP: Record<string, SourceKey | null> = { ai: "ai", search: "search", direct: "direct", social: "social", own: "own", other: "other", email: "other", paid: "other", internal: null };

/** Which box a referrer host belongs in. AI hosts win over their kind; Google and Bing are split out of search. */
export function groupOf(kind: string, host: string): SourceKey | null {
  const base = kind in KIND_GROUP ? KIND_GROUP[kind] : "other";
  if (base === null || base === "own") return base; // moves inside a site, and links from the owner's other sites, stay as they are
  if (CHATGPT_HOST.test(host)) return "chatgpt";
  if (AI_HOST.test(host)) return "ai";
  if (base === "search" && /google/i.test(host)) return "google";
  if (base === "search" && /bing/i.test(host)) return "bing";
  return base;
}

/**
 * Where visitors came from, from the tracker's summary: arrivals (pages opened from outside the site) per box. Moves inside a site
 * are left out. The host split uses the summary's top 15 referrer hosts, so a tiny source can stay inside its kind.
 * The boxes always add up to every arrival: sum of n = sum of kinds without "internal".
 */
export function sourceGroups(kinds: { ref_kind: string; n: number }[], hosts: { ref_kind: string; ref_host: string; n: number }[]): SourceGroup[] {
  const order: SourceKey[] = ["chatgpt", "google", "bing", "ai", "search", "direct", "social", "own", "other"];
  const out = new Map<SourceKey, SourceGroup>(order.map((k) => [k, { key: k, n: 0, hosts: [] }]));
  kinds.forEach((k) => { const g = k.ref_kind in KIND_GROUP ? KIND_GROUP[k.ref_kind] : "other"; if (g) out.get(g)!.n += k.n; });
  hosts.forEach((h) => {
    const from = h.ref_kind in KIND_GROUP ? KIND_GROUP[h.ref_kind] : "other";
    const to = groupOf(h.ref_kind, h.ref_host);
    if (!from || !to) return;
    if (to !== from) { const f = out.get(from)!; const moved = Math.min(f.n, h.n); f.n -= moved; out.get(to)!.n += moved; }
    out.get(to)!.hosts.push({ host: h.ref_host, n: h.n });
  });
  return order.map((k) => out.get(k)!);
}
