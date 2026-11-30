"use client";

import { useMemo } from "react";
import { SITES } from "@/lib/config";
import { useCrawl } from "@/lib/data";
import { group, n, nice, pct, rep, type Group } from "@/lib/derive";
import type { CrawlFile } from "@/lib/types";
import { ACCENT, tint } from "@/lib/home";
import { Card, Sk } from "@/components/ui";
import { GaTable, WaitingGate, cols2, useGaMemo } from "./kit";

/** "/hire" and "/hire/" are one page, and a blank or "(not set)" path means GA4 did not record it. */
const clean = (v: string) => (!v || v === "(not set)" ? "" : v.length > 1 && v.endsWith("/") ? v.slice(0, -1) : v);
const site = (h: string) => SITES[h] ?? h;

/** Page titles from the nightly site check, keyed by host + path. The site name after a "|" or "–" is dropped. */
function titlesOf(c: CrawlFile | null | undefined): Map<string, string> {
  const m = new Map<string, string>();
  Object.values(c?.sites ?? {}).forEach((s) => (s.pages ?? []).forEach(([url, title]) => {
    try {
      const u = new URL(url);
      const t = (title || "").split(/\s+[|–—]\s+/)[0].trim();
      if (t) m.set(u.host + (clean(u.pathname) || "/"), t);
    } catch { /* not a full address */ }
  }));
  return m;
}
const nameOf = (titles: Map<string, string>, host: string, p: string) => {
  const c = clean(p);
  if (!c) return "Page not recorded";
  return titles.get(host + c) ?? (c === "/" ? `${site(host)} home page` : c);
};

/** Rows keyed by host and path, with the two spellings of a path merged. */
function merged(gs: Group[], keep: number): Group[] {
  const out = new Map<string, Group>();
  gs.forEach((g) => {
    const k = g.k.map((x, i) => (i === 0 ? x : i < keep ? clean(x) : nice(x)));
    const id = k.join("\u0001");
    const o = out.get(id);
    if (o) g.m.forEach((v, i) => (o.m[i] += v));
    else out.set(id, { k, m: g.m.slice() });
  });
  return [...out.values()];
}

/** A plain-English start: the top page, and the top page on each site. */
function Story({ titles }: { titles: Map<string, string> }) {
  const { v } = useGaMemo((ga, s) => {
    const rows = merged(group(rep(ga, "pages"), [0, 1], s), 2).sort((a, b) => b.m[0] - a.m[0]);
    const perSite = new Map<string, Group>();
    rows.forEach((r) => { if (!perSite.has(r.k[0])) perSite.set(r.k[0], r); });
    const views = rows.reduce((a, r) => a + r.m[0], 0);
    return { top: rows[0], perSite: [...perSite.values()], views, pages: rows.length };
  });
  if (!v) return <Card><Sk w={240} h={16} /><Sk w={180} h={12} className="mt-3" /></Card>;
  if (!v.top) return <Card title="Top pages"><p className="sub mt-2">No page views in this range yet.</p></Card>;
  const t = v.top;
  return (
    <>
      <div style={tint(ACCENT.cyan)}>
        <div className="tint card !p-4">
          <div className="tint-ink text-[12.5px] font-semibold">Your top page</div>
          <p className="m-0 mt-1.5 text-[16px] leading-snug text-ink"><b>{nameOf(titles, t.k[0], t.k[1])}</b> on <b>{site(t.k[0])}</b></p>
          <p className="m-0 mt-1 text-[13.5px] text-mute">{n(t.m[0])} views by {n(t.m[1])} {t.m[1] === 1 ? "person" : "people"}, {v.views ? Math.round((100 * t.m[0]) / v.views) : 0}% of all {n(v.views)} page views across {n(v.pages)} pages.</p>
        </div>
      </div>
      {v.perSite.length > 1 && (
        <Card title="The top page on each site" note="Most viewed page per site in this range, most visited site first.">
          <ul className="scrollbox m-0 mt-2 list-none p-0">
            {v.perSite.map((r) => (
              <li key={r.k[0]} className="border-t border-fg/[.06] py-2.5 first:border-t-0">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0"><span className="block text-[12px] font-semibold text-brand">{site(r.k[0])}</span><span className="block [overflow-wrap:anywhere] text-[14px] text-ink">{nameOf(titles, r.k[0], r.k[1])}</span></span>
                  <span className="flex-none text-right font-mono text-[13px] text-mute">{n(r.m[0])} views<span className="block text-[11.5px] text-dim">{n(r.m[1])} people</span></span>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <p className="sub !mt-0 px-1">Which pages grew or dropped cannot be shown yet: the saved Google Analytics copy keeps one period per page, without the period before. Page names come from the nightly site check; a path is shown when the page has no name there.</p>
    </>
  );
}

export default function Pages() {
  const crawl = useCrawl().data;
  const titles = useMemo(() => titlesOf(crawl), [crawl]);
  const nm = (h: string, p: string) => nameOf(titles, h, p);
  return (
    <WaitingGate>
      <Story key={titles.size} titles={titles} />
      <div className={cols2} key={titles.size /* tables build once; rebuild them when the page names arrive */}>
        <GaTable
          title="Top pages"
          cols={["Page", "Site", "Views", "People", "Time per person", "Leads and clicks", "Address"]}
          bar={2}
          fmt={[0, 0, "n", "n", "dur", "n", 0]}
          max={12}
          build={(ga, s) => merged(group(rep(ga, "pages"), [0, 1], s), 2).map((g) => [nm(g.k[0], g.k[1]), site(g.k[0]), g.m[0], g.m[1], g.m[2] / (g.m[1] || 1), g.m[3], clean(g.k[1]) || "–"])}
        />
        <GaTable
          title="Landing pages (where visits start)"
          cols={["Landing page", "Site", "Visits", "Engaged", "Leads and clicks", "Per visit"]}
          bar={2}
          sort={2}
          fmt={[0, 0, "n", "p", "n", "p"]}
          max={12}
          build={(ga, s) => merged(group(rep(ga, "landing"), [0, 1], s), 2).map((g) => [nm(g.k[0], g.k[1]), site(g.k[0]), g.m[0], Math.min(100, pct(g.m[1], g.m[0])), g.m[2], pct(g.m[2], g.m[0])])}
        />
        <GaTable
          title="How visitors arrive: landing page by source"
          cols={["Landing page", "Site", "Source", "Visits", "Leads and clicks"]}
          bar={3}
          fmt={[0, 0, 0, "n", "n"]}
          max={12}
          note="The entry page, what sent the visitor, and whether it led to a lead or click."
          build={(ga, s) => merged(group(rep(ga, "landingSource"), [0, 1, 2], s), 2).map((g) => [nm(g.k[0], g.k[1]), site(g.k[0]), g.k[2] === "not tagged" ? "unknown" : g.k[2], g.m[0], g.m[1]])}
        />
        <GaTable
          title="Pages that lead to leads and clicks"
          cols={["Page", "Site", "Event", "Count"]}
          bar={3}
          fmt={[0, 0, 0, "n"]}
          max={12}
          build={(ga, s) => merged(group(rep(ga, "keyEventsByPage"), [0, 2, 1], s), 2).map((g) => [nm(g.k[0], g.k[1]), site(g.k[0]), g.k[2].replace(/_/g, " "), g.m[0]])}
        />
      </div>
    </WaitingGate>
  );
}
