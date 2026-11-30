"use client";

import Link from "next/link";
import { useMemo } from "react";
import { SITES, SITE_HOSTS, gscProperty } from "@/lib/config";
import { useGSC } from "@/lib/data";
import { gscDaily, gscMerge, gscTotals, n } from "@/lib/derive";
import { useFilters } from "@/lib/filters";
import { ACCENT, tint, type Accent } from "@/lib/home";
import { Delta, Sk, Spark } from "@/components/ui";
import { GscRank } from "./kit";

const path = (u: string) => u.replace(/^https?:\/\//, "");

/**
 * Google search for the chosen range and site, from the saved Search Console copy: clicks, impressions, click rate and average
 * position with the compare arrows, then top searches, top pages and a site-by-site table. Opening it never calls Google.
 */
export function GoogleSearchBlock() {
  const f = useFilters();
  const g = useGSC(f.range).data;
  const v = useMemo(() => {
    if (!g) return null;
    const a = gscTotals(g, f.site, false), b = gscTotals(g, f.site, true), d = gscDaily(g, f.site);
    const hosts = f.site === "all" ? SITE_HOSTS : [f.site];
    const sites = hosts.map((h) => {
      const s = g.search?.[gscProperty(h)];
      const t = s?.ok ? s.total : undefined;
      return { h, ok: !!s?.ok, clicks: t ? +t[0] : 0, impr: t ? +t[1] : 0, ctr: t && +t[1] ? (100 * +t[0]) / +t[1] : 0, pos: t ? +t[3] : 0 };
    }).sort((x, y) => y.clicks - x.clicks || y.impr - x.impr);
    return { a, b, d, sites };
  }, [g, f.site]);
  const tiles: [string, Accent, (x: NonNullable<typeof v>) => { value: string; cur: number; prev: number; spark: number[]; invert?: boolean }][] = [
    ["Clicks", ACCENT.blue, (x) => ({ value: n(x.a.clicks), cur: x.a.clicks, prev: x.b.clicks, spark: x.d.map((r) => r.clicks) })],
    ["Impressions", ACCENT.indigo, (x) => ({ value: n(x.a.impr), cur: x.a.impr, prev: x.b.impr, spark: x.d.map((r) => r.impr) })],
    ["Click rate", ACCENT.cyan, (x) => ({ value: `${x.a.ctr.toFixed(1)}%`, cur: x.a.ctr, prev: x.b.ctr, spark: x.d.map((r) => r.ctr) })],
    ["Avg position", ACCENT.indigo, (x) => ({ value: x.a.pos ? x.a.pos.toFixed(1) : "–", cur: x.a.pos, prev: x.b.pos, spark: x.d.map((r) => -r.pos), invert: true })],
  ];
  return (
    <section className="space-y-4" aria-label="Google search">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="m-0 text-[15px] font-semibold tracking-tight">Google search · {f.site === "all" ? "all sites" : SITES[f.site]}</h2>
        <Link href="/search/" className="text-[12.5px] font-semibold text-brand">Search Console</Link>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map(([title, accent, calc]) => {
          const c = v ? calc(v) : null;
          return (
            <div key={title} style={tint(accent)} className="min-w-0">
              <div className="tint card !p-3.5">
                <div className="tint-ink text-[12.5px] font-semibold">{title}</div>
                {c ? (
                  <>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1"><span className="text-[24px] font-semibold leading-none tracking-tight">{c.value}</span><Delta show={f.cmp} cur={c.cur} prev={c.prev} invert={c.invert} /></div>
                    <Spark vals={c.spark} color={accent.line} id={`gs-${title}`} />
                  </>
                ) : <Sk w={50} h={24} className="mt-2" />}
              </div>
            </div>
          );
        })}
      </div>
      <p className="sub !mt-0">Google reports Search Console 2 to 3 days late. Position: lower is better, so its arrow turns green when it falls. Turn on Compare to see the change on the period before.</p>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <GscRank title="Top Google searches" max={8} empty="No searches in this range yet." build={(gs, site) => gscMerge(gs, site, "queries", 1).map((r) => [String(r[0]), +r[1] + +r[2] / 1e6, `${n(r[1])} ${+r[1] === 1 ? "click" : "clicks"} · ${n(r[2])} shown`])} />
        <GscRank title="Top pages in Google" max={8} empty="No pages in this range yet." build={(gs, site) => gscMerge(gs, site, "pages", 1).map((r) => [path(String(r[0])), +r[1] + +r[2] / 1e6, `${n(r[1])} ${+r[1] === 1 ? "click" : "clicks"} · ${n(r[2])} shown`])} />
      </div>
      {v && v.sites.length > 1 && (
        <div className="card !p-0 overflow-hidden">
          <div className="grid grid-cols-[minmax(0,1fr)_50px_62px_48px_40px] gap-x-2 border-b border-fg/[.08] px-4 py-2 text-[11.5px] text-dim">
            <span>Site</span><span className="text-right">Clicks</span><span className="text-right">Shown</span><span className="text-right">CTR</span><span className="text-right">Pos.</span>
          </div>
          <ul className="m-0 list-none p-0">
            {v.sites.map((s) => (
              <li key={s.h}>
                <button type="button" onClick={() => f.setSite(s.h)} className="grid w-full grid-cols-[minmax(0,1fr)_50px_62px_48px_40px] items-center gap-x-2 border-b border-fg/[.04] px-4 py-2.5 text-left last:border-0 active:bg-fg/[.04]">
                  <span className="[overflow-wrap:anywhere] text-[13.5px] font-medium">{SITES[s.h]}</span>
                  <span className="text-right font-mono text-[13px] font-semibold tabular-nums text-brand">{s.ok ? n(s.clicks) : "–"}</span>
                  <span className="text-right font-mono text-[13px] tabular-nums text-mute">{s.ok ? n(s.impr) : "–"}</span>
                  <span className="text-right font-mono text-[13px] tabular-nums text-mute">{s.ok && s.impr ? `${s.ctr.toFixed(1)}%` : "–"}</span>
                  <span className="text-right font-mono text-[13px] tabular-nums text-mute">{s.ok && s.pos ? s.pos.toFixed(0) : "–"}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="m-0 border-t border-fg/[.06] px-4 py-2 text-[12px] text-dim">Tap a site to see only its numbers.</p>
        </div>
      )}
    </section>
  );
}
