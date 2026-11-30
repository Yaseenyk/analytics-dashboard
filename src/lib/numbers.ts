import { isFailed, isOnPurpose, isWaiting } from "./indexing";
import { reasonOf, sourceGroups } from "./home";
import type { HealthSite } from "./types";

/**
 * Every headline number on Home and Watch is worked out here, once, so the same metric has the same value on every screen.
 * One source per number:
 *   our tracker (Pulse)   people, visits, sources, AI visits, goals, downloads, WhatsApp, online now, visited today
 *   Search Console        Google clicks, impressions, position
 *   Google index check    pages in Google (health.json, saved nightly)
 *   form inbox            forms submitted (needs the key)
 * Google Analytics never feeds a Home or Watch tile; it has its own screen (All visitor numbers).
 */

type StatusRow = { status: string; people?: number; hits?: number; sessions?: number; n?: number };
type SummaryLike = {
  status: StatusRow[];
  kinds: { ref_kind: string; n: number }[];
  hosts: { ref_kind: string; ref_host: string; n: number }[];
};

const peopleIn = (r: StatusRow | undefined) => (r ? r.people ?? r.n ?? r.hits ?? 0 : 0);

export interface TrackerTotals {
  /** Real people = interacted + only looked. Bots are never in it. */
  people: number;
  acted: number;
  looked: number;
  bots: number;
  /** Visits (browser tabs) by real people. */
  visits: number;
}

/** People and visits for the period, from the tracker's summary. */
export function trackerTotals(sum: { status: StatusRow[] } | null | undefined): TrackerTotals {
  const row = (s: string) => sum?.status.find((x) => x.status === s);
  const acted = peopleIn(row("real")), looked = peopleIn(row("unclear")), bots = peopleIn(row("bot"));
  const visits = (row("real")?.sessions ?? 0) + (row("unclear")?.sessions ?? 0);
  return { people: acted + looked, acted, looked, bots, visits };
}

export interface Sources {
  chatgpt: number;
  google: number;
  bing: number;
  otherAi: number;
  otherSearch: number;
  direct: number;
  social: number;
  own: number;
  other: number;
  /** ChatGPT + other AI: the one "AI visits" number used on Home and Watch. */
  ai: number;
  /** Every arrival from outside the site (moves inside a site are left out). Equals the sum of the boxes above. */
  total: number;
}

/** Arrivals by source, real people only, from the tracker's summary. */
export function sources(sum: SummaryLike | null | undefined): Sources | null {
  if (!sum) return null;
  const g = Object.fromEntries(sourceGroups(sum.kinds, sum.hosts).map((x) => [x.key, x.n])) as Record<string, number>;
  const out = {
    chatgpt: g.chatgpt, google: g.google, bing: g.bing, otherAi: g.ai, otherSearch: g.search,
    direct: g.direct, social: g.social, own: g.own, other: g.other,
  };
  const total = Object.values(out).reduce((a, x) => a + x, 0);
  return { ...out, ai: out.chatgpt + out.otherAi, total };
}

type GoalsLike = { sites: { people: number; converters: number }[]; types: { goal: string; n: number; people: number; prevN: number }[] };

/**
 * "Reached a goal": real people who completed any goal (WhatsApp, email, phone, form, download, app store, product site, GitHub,
 * a goal a page reported). One definition, one word, everywhere. Summed per site, as the tracker counts them.
 */
export function reachedGoal(goals: GoalsLike | null | undefined): number | null {
  return goals ? goals.sites.reduce((a, s) => a + s.converters, 0) : null;
}

/** One goal type: times and people. Zero when the tracker answered without it. */
export function goalOf(goals: GoalsLike | null | undefined, key: string): { n: number; people: number; prevN: number } | null {
  if (!goals) return null;
  const t = goals.types.find((x) => x.goal === key);
  return { n: t?.n ?? 0, people: t?.people ?? 0, prevN: t?.prevN ?? 0 };
}

/** Forms submitted = rows saved in the form inbox (/v/leads, needs the key). The tracker's own "form sent" count is a different thing. */
export function inboxForms(leads: { bySite: { n: number }[] } | null | undefined): number | null {
  return leads ? leads.bySite.reduce((a, s) => a + s.n, 0) : null;
}

export interface IndexBreakdown {
  /** Every sitemap page the nightly check asked Google about. */
  sitemap: number;
  indexed: number;
  /** Google knows the page, or looked, and has not indexed it. The number to act on. Equals crawled + discovered + unknown + otherNot. */
  notIndexed: number;
  crawled: number;
  discovered: number;
  unknown: number;
  /** Not indexed for another reason Google gave (a 404, a redirect, blocked). */
  otherNot: number;
  /** Pages that say noindex on purpose (for example translated copies). Not a problem. */
  onPurpose: number;
  /** New pages Google has not checked yet. */
  waiting: number;
  /** Pages the last check could not get an answer for. */
  failed: number;
}

/**
 * Pages in Google, reconciled: indexed + notIndexed + onPurpose + waiting + failed = sitemap, always. Built from each site's full
 * per-state totals (byState), never from the shortened URL list.
 */
export function indexBreakdown(list: (HealthSite | null | undefined)[]): IndexBreakdown {
  const o: IndexBreakdown = { sitemap: 0, indexed: 0, notIndexed: 0, crawled: 0, discovered: 0, unknown: 0, otherNot: 0, onPurpose: 0, waiting: 0, failed: 0 };
  for (const s of list) {
    if (!s) continue;
    o.sitemap += s.inspected;
    o.indexed += s.indexed;
    let counted = 0;
    for (const [state, n] of Object.entries(s.byState ?? {})) {
      if (/submitted and indexed|^indexed/i.test(state)) continue;
      counted += n;
      if (isOnPurpose(state)) o.onPurpose += n;
      else if (isWaiting(state)) o.waiting += n;
      else if (isFailed(state)) o.failed += n;
      else { const r = reasonOf(state); if (r) o[r] += n; else o.otherNot += n; }
    }
    // anything checked that byState does not explain (older saved copies) is a "not indexed" without a stated reason
    const rest = s.inspected - s.indexed - counted;
    if (rest > 0) o.otherNot += rest;
  }
  o.notIndexed = o.crawled + o.discovered + o.unknown + o.otherNot;
  return o;
}

/** True when the buckets add up to the sitemap total. The tests hold every saved shape to this. */
export const reconciles = (b: IndexBreakdown) => b.indexed + b.notIndexed + b.onPurpose + b.waiting + b.failed === b.sitemap;

/** Pages left out of "not indexed" on purpose: noindex, new and not checked yet, and checks that failed. */
export const notCounted = (b: IndexBreakdown) => b.onPurpose + b.waiting + b.failed;
