"use client";

import Link from "next/link";
import { useMemo } from "react";
import { SITES, SITE_HOSTS, gscProperty } from "@/lib/config";
import { useGA, useGSC } from "@/lib/data";
import { dailyTotal, gscDaily, gscMerge, gscTotals, group, hasGA, n, rep, sum } from "@/lib/derive";
import { useFilters } from "@/lib/filters";
import { metricByHost } from "@/lib/today";
import { GLOSSARY } from "@/lib/glossary";
import type { GAFile, GSCFile } from "@/lib/types";
import { peopleOf, type Goals, type Summary } from "@/lib/pulse";
import { ACCENT, tint, type Accent } from "@/lib/home";
import { PopBox } from "@/components/Pop";
import { Delta, Icon, Sk, Spark } from "@/components/ui";

type Key = "people" | "visits" | "leads" | "clicks";
const META: Record<Key, { title: string; help: string; accent: Accent; link: [string, string]; met?: string }> = {
  people: { title: "People", help: "people", accent: ACCENT.violet, link: ["/sources/", "See where they came from"], met: "activeUsers" },
  visits: { title: "Visits", help: "visits", accent: ACCENT.blue, link: ["/pages/", "See the most visited pages"], met: "sessions" },
  leads: { title: "Leads and clicks", help: "leads", accent: ACCENT.pink, link: ["/leads/", "See every action"], met: "keyEvents" },
  clicks: { title: "Google clicks", help: "clicks", accent: ACCENT.orange, link: ["/search/", "Open Search Console numbers"] },
};
const DOT_ICON: Record<Key, string> = { people: "audience", visits: "pages", leads: "leads", clicks: "search" };

function Bar({ label, value, max }: { label: string; value: number; max: number }) {
  return (
    <li className="py-1.5">
      <div className="flex items-baseline justify-between gap-3 text-[14px]"><span className="min-w-0 truncate">{label}</span><b className="font-mono text-[13px]">{n(value)}</b></div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/5"><i className="block h-full rounded-full bg-brand" style={{ width: `${max ? Math.max(4, (100 * value) / max) : 0}%` }} /></div>
    </li>
  );
}
const H = ({ children }: { children: React.ReactNode }) => <h3 className="m-0 mb-1 mt-5 text-[12.5px] font-semibold uppercase tracking-wider text-dim">{children}</h3>;

interface Calc { value: number; prev: number; spark: number[]; by: { name: string; v: number }[]; extra?: { title: string; rows: [string, number][] } }

function calc(k: Key, ga: GAFile | null | undefined, gsc: GSCFile | null | undefined, site: string): Calc | null {
  if (k === "clicks") {
    if (!gsc) return null;
    const a = gscTotals(gsc, site, false), b = gscTotals(gsc, site, true);
    const hosts = site === "all" ? SITE_HOSTS : [site];
    const by = hosts.map((h) => ({ name: SITES[h], v: gsc.search?.[gscProperty(h)]?.ok ? +(gsc.search[gscProperty(h)].total?.[0] ?? 0) : 0 })).filter((x) => x.v > 0).sort((x, y) => y.v - x.v);
    const q = gscMerge(gsc, site, "queries", 1).slice(0, 6).map((r) => [String(r[0]), +r[1] || 0] as [string, number]);
    return { value: a.clicks, prev: b.clicks, spark: gscDaily(gsc, site).map((x) => x.clicks), by, extra: { title: "Top searches", rows: q } };
  }
  if (!ga || !hasGA(ga)) return null;
  const m = META[k].met!;
  const t = rep(ga, "totals"), tp = rep(ga, "totalsPrev");
  const by = Object.entries(metricByHost(ga, m)).filter(([h]) => SITES[h] && (site === "all" || h === site)).map(([h, v]) => ({ name: SITES[h], v })).filter((x) => x.v > 0).sort((x, y) => y.v - x.v);
  const out: Calc = { value: sum(t, m, site), prev: sum(tp, m, site), spark: dailyTotal(rep(ga, "daily"), m, site), by };
  if (k === "leads") out.extra = { title: "What they did", rows: group(rep(ga, "events"), [1], site).slice(0, 6).map((x) => [x.k[0].replace(/_/g, " "), x.m[0]] as [string, number]) };
  return out;
}

function Sheet({ k, c, days }: { k: Key; c: Calc; days: number }) {
  const meta = META[k];
  const change = c.prev > 0 ? Math.round((100 * (c.value - c.prev)) / c.prev) : null;
  return (
    <div>
      <p className="m-0 text-[15px] leading-relaxed text-mute">
        <b className="text-[30px] text-ink">{n(c.value)}</b>{" "}
        {change === null ? `in the last ${days} days.` : change === 0 ? `in the last ${days} days, the same as before.` : `in the last ${days} days, ${change > 0 ? "up" : "down"} ${Math.abs(change)}% on the ${days} days before.`}
      </p>
      <p className="m-0 mt-3 rounded-2xl bg-white/[.04] p-3.5 text-[14px] leading-relaxed text-mute"><b className="text-ink">What it means. </b>{GLOSSARY[meta.help].plain}</p>
      <H>By site</H>
      <ul className="m-0 list-none p-0">{c.by.length ? c.by.map((x) => <Bar key={x.name} label={x.name} value={x.v} max={c.by[0].v} />) : <li className="text-[14px] text-dim">Nothing yet.</li>}</ul>
      {c.extra && c.extra.rows.length > 0 && (<><H>{c.extra.title}</H><ul className="m-0 list-none p-0">{c.extra.rows.map(([name, v]) => <Bar key={name} label={name} value={v} max={c.extra!.rows[0][1] || 1} />)}</ul></>)}
      <Link href={meta.link[0]} className="mt-5 inline-flex min-h-11 w-full items-center justify-center rounded-2xl bg-brand/10 text-[14px] font-semibold text-brand">{meta.link[1]}</Link>
    </div>
  );
}

/** The four big numbers on Home, each in its own colour. Tap one to see which site it came from and what is behind it. */
function GoogleKpis() {
  const f = useFilters();
  const ga = useGA(f.range).data;
  const gsc = useGSC(f.range).data;
  const days = ga?.days ?? gsc?.days ?? 28;
  const all = useMemo(() => (["people", "visits", "leads", "clicks"] as Key[]).map((k) => [k, calc(k, ga, gsc, f.site)] as const), [ga, gsc, f.site]);
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {all.map(([k, c]) => {
        const meta = META[k];
        const head = (
          <div className="tint-ink flex items-center gap-1.5 text-[12.5px] font-semibold">
            <Icon name={DOT_ICON[k]} className="h-[15px] w-[15px] flex-none" />
            <span className="truncate">{meta.title}</span>
          </div>
        );
        return (
          <div key={k} style={tint(meta.accent)} className="min-w-0">
            {!c ? (
              <div className="tint card !p-3.5">{head}<Sk w={50} h={26} className="mt-2" /></div>
            ) : (
              <PopBox id={`kpi-${k}`} title={meta.title} className="tint card w-full !p-3.5" label={`${meta.title}: ${n(c.value)}`} render={() => <Sheet k={k} c={c} days={days} />}>
                {head}
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-[24px] font-semibold leading-none tracking-tight sm:text-[26px]">{n(c.value)}</span>
                  <Delta show={f.cmp} cur={c.value} prev={c.prev} />
                </div>
                <Spark vals={c.spark} color={meta.accent.line} id={`hk-${k}`} />
              </PopBox>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Our own tracker in one card: real people (everyone without bot evidence: interacted + only looked), who reached a goal, and the
    bots, as one split bar. Tap to open Watch. Uses the summary and goals Home already loaded (no extra tracker requests). */
function WatchKpis({ sum, goals }: { sum: Summary | null; goals: Goals | null }) {
  if (!sum) return <div style={tint(ACCENT.emerald)}><div className="tint card !p-4"><Sk w={120} h={12} /><Sk w={80} h={28} className="mt-3" /><Sk w="100%" h={10} className="mt-4" /></div></div>;
  const acted = peopleOf(sum.status, "real"), looked = peopleOf(sum.status, "unclear"), bot = peopleOf(sum.status, "bot");
  const people = acted + looked, all = Math.max(1, people + bot);
  const wins = goals ? goals.sites.reduce((a, s) => a + s.converters, 0) : null;
  const parts = [
    { k: "acted", label: "Interacted", v: acted, color: "#34d399" },
    { k: "looked", label: "Only looked", v: looked, color: "#a7f3d0" }, // still a person: a lighter shade of the same colour, not grey
    { k: "bot", label: "Bots (not counted)", v: bot, color: "var(--bad)" },
  ];
  return (
    <div style={tint(ACCENT.emerald)}>
      <Link href="/watch/" className="tint card block !p-4" aria-label={`Real people: ${n(people)} (${n(acted)} interacted, ${n(looked)} only looked), ${n(bot)} bots left out. Open Watch`}>
        <div className="flex items-center justify-between gap-3">
          <span className="tint-ink flex items-center gap-1.5 text-[12.5px] font-semibold"><Icon name="live" className="h-[15px] w-[15px]" />Real people · our tracker</span>
          <span className="text-[12px] text-dim">Open Watch</span>
        </div>
        <div className="mt-1.5 flex items-end justify-between gap-3">
          <div><span className="text-[28px] font-semibold leading-none tracking-tight">{n(people)}</span><span className="ml-2 text-[12px] text-dim">interacted or looked, no bots</span></div>
          {wins !== null && <div className="text-right"><div className="text-[20px] font-semibold leading-none tabular-nums">{n(wins)}</div><div className="mt-1 text-[11.5px] text-dim">reached a goal</div></div>}
        </div>
        <div className="mt-3 flex h-2.5 gap-[2px] overflow-hidden rounded-full" role="img" aria-label={parts.map((p) => `${p.label} ${p.v}`).join(", ")}>
          {parts.filter((p) => p.v > 0).map((p) => <i key={p.k} title={`${p.label}: ${n(p.v)}`} className="block h-full first:rounded-l-full last:rounded-r-full" style={{ width: `${(100 * p.v) / all}%`, background: p.color }} />)}
        </div>
        <ul className="m-0 mt-2.5 grid list-none grid-cols-3 gap-2 p-0">
          {parts.map((p) => (
            <li key={p.k} className="min-w-0">
              <span className="flex items-center gap-1.5 text-[11.5px] text-dim"><i className="h-2 w-2 flex-none rounded-full" style={{ background: p.color }} aria-hidden="true" /><span className="truncate">{p.label}</span></span>
              <span className="mt-0.5 block font-mono text-[14px] font-semibold tabular-nums">{n(p.v)}</span>
            </li>
          ))}
        </ul>
      </Link>
    </div>
  );
}

/** The four big numbers on Home, then the same idea from our own tracker. */
export default function HomeKpis({ sum, goals }: { sum: Summary | null; goals: Goals | null }) {
  return (
    <div className="space-y-4">
      <GoogleKpis />
      <WatchKpis sum={sum} goals={goals} />
    </div>
  );
}
