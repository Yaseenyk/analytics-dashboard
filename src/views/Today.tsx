"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { SITES, SITE_HOSTS } from "@/lib/config";
import { useGSC, useHealth } from "@/lib/data";
import { gscDaily, gscMerge, gscTotals, n } from "@/lib/derive";
import { useFilters } from "@/lib/filters";
import { daysFor, useKey, usePulse, type Goals, type LeadsFile, type Live, type Summary } from "@/lib/pulse";
import { dayPeople, istToday, splitPeople } from "@/lib/home";
import { goalOf, indexBreakdown, inboxForms, notCounted, sources, trackerTotals } from "@/lib/numbers";
import { PopBox } from "@/components/Pop";
import { Delta, Icon, Sk } from "@/components/ui";
import { SitePages } from "./HomeIndex";
import { ListTools, useListTools } from "@/components/ListTools";

/**
 * Home, "Your sites today" (owner's brief, 30 Nov 2026: keep only what I need to see, add something of our own).
 *   Right now   the day in one sentence, real people today with the last 7 days, AI visits, streamerOS downloads
 *   Google      clicks with the trend line, times shown, click rate, position, top searches or top pages
 *   Waiting     new forms, feedback, sign-ups and WhatsApp taps: the things that need a reply
 *   Sources     where real people came from, as one bar
 *   Indexed     how many sitemap pages are in Google, per site
 * Every number is read from the same helpers as before (lib/numbers.ts), so Visitors and Google show the same values.
 */

const ESPORTS = "esports.streamerosai.com";
const APP_SITE = "streamerosai.com";
const LEAD_DAYS: Record<string, number> = { "7d": 7, "28d": 28, "3m": 90, "6m": 182, "12m": 365, "16m": 486 };
const pathOf = (u: string) => u.replace(/^https?:\/\/[^/]+/, "") || "/";

/** A part of the page: an id the round buttons jump to, a small spaced label, and an optional link on the right. */
function Part({ id, label, more, children }: { id: string; label: string; more?: [string, string]; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="space-y-2.5">
      <div className="flex min-h-[20px] items-center justify-between gap-3">
        <h2 id={`${id}-h`} className="label m-0 text-dim">{label}</h2>
        {more && <Link href={more[0]} className="inline-flex items-center gap-0.5 text-[13px] font-semibold text-brand">{more[1]}<Icon name="chevron" className="h-3.5 w-3.5 -rotate-90" /></Link>}
      </div>
      {children}
    </section>
  );
}

/** The one card that carries the gradient edge on each part. */
const HERO = "hero-card rounded-[22px] p-4";
const BOX = "card !rounded-[22px] !p-4";
const BIG = "text-[40px] font-black leading-none tracking-[-.03em] tabular-nums";

/**
 * One small number box. Every box has the same three rows at the same heights (a one-line label, the number, a two-line note),
 * so the numbers in a row of boxes sit on one line whatever the notes say.
 */
function Tile({ label, value, sub }: { label: string; value: ReactNode; sub: string }) {
  return (
    <div className={`${BOX} flex flex-col`}>
      <p className="label m-0 whitespace-nowrap text-brand">{label}</p>
      <div className="mt-2.5 flex h-[30px] items-center text-[30px] font-black leading-none tabular-nums">{value}</div>
      <p className="m-0 mt-2 line-clamp-2 min-h-[2.8em] text-[12.5px] leading-[1.4] text-dim">{sub}</p>
    </div>
  );
}

/** Three numbers side by side in equal columns, with a hairline between them: the second line of every big card. */
function Stats({ items }: { items: [ReactNode, string, string?][] }) {
  return (
    <div className="mt-4 grid grid-cols-3 border-t border-line pt-3">
      {items.map(([v, l, tone], i) => (
        <div key={l} className={`min-w-0 ${i ? "border-l border-line pl-3" : "pr-3"}`}>
          <div className={`text-[18px] font-bold leading-none tabular-nums ${tone ?? "text-ink"}`}>{v}</div>
          <div className="mt-1.5 truncate text-[11.5px] leading-tight text-dim">{l}</div>
        </div>
      ))}
    </div>
  );
}

/** Real people per day for the last 7 days (India time), today drawn in the accent. */
function Week({ rows }: { rows: { day: string; status: string; n: number }[] }) {
  const today = istToday();
  const days = Array.from({ length: 7 }, (_, i) => istToday(Date.now() - (6 - i) * 864e5));
  const vals = days.map((d) => dayPeople(rows, d).people);
  const max = Math.max(1, ...vals);
  return (
    <div className="flex h-[54px] items-end gap-1.5" role="img" aria-label={`Real people per day, last 7 days: ${vals.join(", ")}`}>
      {days.map((d, i) => (
        <span key={d} className="flex flex-1 flex-col items-center gap-1">
          <span className={`block w-full rounded-[5px] ${d === today ? "bg-brand" : "bg-fg/[.12]"}`} style={{ height: `${Math.max(6, (34 * vals[i]) / max)}px` }} />
          <span className="text-[10px] font-semibold text-dim">{new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "narrow" })}</span>
        </span>
      ))}
    </div>
  );
}

/** A thin trend line for a run of numbers. */
function Trend({ vals }: { vals: number[] }) {
  if (vals.length < 2) return null;
  const max = Math.max(...vals), min = Math.min(...vals), W = 300, H = 50;
  const pt = (v: number, i: number) => `${(i * W) / (vals.length - 1)},${H - 4 - ((v - min) / (max - min || 1)) * (H - 10)}`;
  const line = vals.map(pt).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="mt-3 block h-[50px] w-full" aria-hidden="true">
      <polygon points={`0,${H} ${line} ${W},${H}`} fill="rgb(var(--brand-rgb) / .12)" />
      <polyline points={line} fill="none" stroke="var(--brand)" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Row({ label, sub, value, tone, href }: { label: string; sub?: string; value: ReactNode; tone?: "brand" | "warn" | "dim"; href?: string }) {
  const inner = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block text-[14.5px] font-semibold leading-snug text-ink">{label}</span>
        {sub && <span className="mt-0.5 block text-[12.5px] leading-snug text-dim">{sub}</span>}
      </span>
      <span className={`min-w-12 flex-none text-right font-extrabold tabular-nums ${typeof value === "string" && !/^[\d,.…]+$/.test(value) ? "text-[13px]" : "text-[20px]"} ${tone === "brand" ? "text-brand" : tone === "warn" ? "text-warn" : tone === "dim" ? "text-dim" : "text-ink"}`}>{value}</span>
      <span className="w-4 flex-none">{href && <Icon name="chevron" className="h-4 w-4 -rotate-90 text-dim" />}</span>
    </>
  );
  const cls = "flex items-center gap-3 border-t border-line py-3 first:border-t-0";
  return href ? <Link href={href} className={cls}>{inner}</Link> : <div className={cls}>{inner}</div>;
}

export default function Today() {
  const f = useFilters();
  const all = f.site === "all";
  const days = daysFor(f.range);
  const siteParam = all ? undefined : f.site;
  const params = useMemo(() => ({ days, site: siteParam }), [days, siteParam]);
  const sum = usePulse<Summary>("/v/summary", params).data;
  const goals = usePulse<Goals>("/v/goals", params).data;
  // the sky asks for "online now" every 20 s; this reads the same answer once
  const live = usePulse<Live>("/v/live", useMemo(() => ({ site: siteParam }), [siteParam])).data;

  const [keyStr] = useKey();
  const leadDays = LEAD_DAYS[f.range] ?? 365;
  const leads = usePulse<LeadsFile>("/v/leads", useMemo(() => ({ days: leadDays, site: all ? "" : f.site, b: 0 }), [leadDays, f.site, all]), { key: keyStr, enabled: !!keyStr });
  const esSite = all || f.site === ESPORTS;
  const es = usePulse<{ inPeriod: { n: number; verified: number | null }; feedback: { created_at: number }[]; contacts: { created_at: string }[] }>(
    "/v/esports", useMemo(() => ({ days: leadDays }), [leadDays]), { key: keyStr, enabled: !!keyStr && esSite });
  const locked = !keyStr || leads.err === "key";

  const g = useGSC(f.range).data;
  const h = useHealth().data;
  const [list, setList] = useState<"queries" | "pages">("queries");

  const today = sum ? dayPeople(sum.daily, istToday()) : null;
  const yesterday = sum ? dayPeople(sum.daily, istToday(Date.now() - 864e5)) : null;
  const online = live ? splitPeople(live.status).people : null;
  const src = sources(sum);
  const t = sum ? trackerTotals(sum) : null;
  const dl = goalOf(goals, "download");
  const appDl = goals ? goals.sites.find((s) => s.site === APP_SITE)?.byGoal.download ?? 0 : null;
  const wa = goalOf(goals, "whatsapp");
  const fresh = leads.data?.byStatus.find((x) => x.status === "new")?.n ?? 0;
  const forms = inboxForms(leads.data);
  const since = Date.now() - leadDays * 864e5;
  const fbForms = leads.data ? leads.data.byForm.filter((x) => /feedback/i.test(x.form)).reduce((a, x) => a + x.n, 0) : 0;
  const fb = es.data ? es.data.feedback.length + es.data.contacts.filter((c) => Date.parse(c.created_at) >= since).length + fbForms : leads.data ? fbForms : null;

  const a = g ? gscTotals(g, f.site, false) : null;
  const b = g ? gscTotals(g, f.site, true) : null;
  const trend = g ? gscDaily(g, f.site).map((d) => d.clicks) : [];
  const allRows = useMemo(() => (g ? gscMerge(g, f.site, list, 1) : null), [g, f.site, list]);
  const lt = useListTools(allRows, {
    text: (r) => String(r[0]),
    sorts: [
      { id: "clicks", label: "Clicks", key: (r) => +r[1] + +r[2] / 1e7 },
      { id: "shown", label: "Times shown", key: (r) => +r[2] },
      { id: "pos", label: "Position", key: (r) => +r[4] || 999, dir: 1 },
      { id: "az", label: "A to Z", key: (r) => String(r[0]), dir: 1 },
    ],
  });
  const allTop = lt.rows;
  const top = allTop ? allTop.slice(0, 50) : null;
  const topMax = top && top.length ? Math.max(1, ...top.map((r) => +r[1])) : 1;

  const hosts = all ? SITE_HOSTS : [f.site];
  const ix = h ? indexBreakdown(hosts.map((x) => h.index?.[x])) : null;
  const siteRows = useMemo(() => (h ? hosts.map((x) => ({ host: x, s: h.index?.[x] })).filter((x) => x.s && x.s.inspected) : null), [h, hosts.join()]);
  const st = useListTools(siteRows, {
    text: (r) => `${SITES[r.host] ?? ""} ${r.host}`,
    sorts: [
      { id: "in", label: "In Google", key: (r) => r.s!.indexed + r.s!.inspected / 1e5 },
      { id: "pct", label: "% in Google", key: (r) => r.s!.indexed / r.s!.inspected },
      { id: "not", label: "Not in Google", key: (r) => r.s!.inspected - r.s!.indexed },
      { id: "name", label: "Site name", key: (r) => SITES[r.host] ?? r.host, dir: 1 },
    ],
  });
  const perSite = st.rows;

  // the day in one plain sentence, built only from numbers on this page
  const story = (() => {
    if (!today) return null;
    const bits = [`${n(today.people)} real ${today.people === 1 ? "person" : "people"} so far today`];
    if (yesterday && yesterday.people) bits[0] += today.people >= yesterday.people ? `, already ${today.people === yesterday.people ? "level with" : "past"} yesterday's ${n(yesterday.people)}` : ` (yesterday ${n(yesterday.people)})`;
    if (!locked && fresh) bits.push(`${n(fresh)} new ${fresh === 1 ? "form is" : "forms are"} waiting for you`);
    return bits.join(". ") + ".";
  })();

  const SRC: [string, number, string][] = src ? ([
    ["Google", src.google, "var(--s1)"],
    ["ChatGPT", src.chatgpt, "#a78bfa"],
    ["Other AI", src.otherAi, "#7c3aed"],
    ["Bing and others", src.bing + src.otherSearch, "var(--s5)"],
    ["Typed or saved", src.direct, "var(--s2)"],
    ["Social", src.social, "var(--s3)"],
    ["Other sites", src.other + src.own, "var(--s7)"],
  ] as [string, number, string][]).filter((x) => x[1] > 0) : [];

  return (
    <>
      <Part id="now" label="Right now">
        <div className={HERO}>
          <p className="label m-0 flex items-center gap-2 text-brand"><span className="live-dot" />Today, India time</p>
          <div className="mt-3 flex items-end justify-between gap-4">
            <div className="min-w-0">
              <div className={BIG}>{today ? n(today.people) : <Sk w={70} h={38} />}</div>
              <p className="m-0 mt-1.5 text-[13.5px] text-mute">{today ? `real people · ${n(today.acted)} interacted, ${n(today.looked)} only looked` : "real people today"}</p>
            </div>
            <div className="w-[46%] max-w-[220px] flex-none">{sum ? <Week rows={sum.daily} /> : <Sk w={100} h={54} />}</div>
          </div>
          {story && <p className="m-0 mt-4 border-t border-line pt-3 text-[14px] leading-snug text-ink">{story}</p>}
        </div>
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <Tile label="AI chats" value={src ? n(src.ai) : <Sk w={50} h={28} />} sub={src ? `${n(src.chatgpt)} from ChatGPT · ${days} days` : "ChatGPT, Gemini, Perplexity"} />
          <Tile label="Online now" value={online === null ? <Sk w={40} h={28} /> : n(online)} sub="Real people this minute" />
          <Tile label="Downloads" value={appDl === null ? <Sk w={40} h={28} /> : n(appDl)} sub={dl ? `streamerOS app · ${n(dl.n)} files on all sites` : "streamerOS app"} />
          <Tile label="Visits" value={t ? n(t.visits) : <Sk w={50} h={28} />} sub={t ? `By ${n(t.people)} real people · ${days} days` : `Last ${days} days`} />
        </div>
      </Part>

      <Part id="google" label={`Google · ${g?.days ?? days} days`} more={["/search/", "Everything"]}>
        <div className={HERO}>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className={BIG}>{a ? n(a.clicks) : <Sk w={70} h={38} />}</span>
            <span className="text-[17px] font-extrabold">clicks</span>
            {a && b && <Delta show={f.cmp} cur={a.clicks} prev={b.clicks} />}
          </div>
          <p className="m-0 mt-1.5 text-[13.5px] text-mute">{a ? `From ${n(a.impr)} times your pages were shown in Google search.` : "Clicks on your pages in Google search."}</p>
          <Trend vals={trend} />
          {a && <Stats items={[[`${a.ctr.toFixed(1)}%`, "Click rate"], [a.pos ? a.pos.toFixed(1) : "–", "Avg position"], [b ? n(b.clicks) : "–", `Prev. ${g?.days ?? days} days`]]} />}
        </div>
        <div className={BOX}>
          <div className="flex rounded-2xl bg-fg/[.06] p-1" role="group" aria-label="Show">
            {([["queries", "What people searched"], ["pages", "Pages they opened"]] as const).map(([k, l]) => (
              <button key={k} type="button" aria-pressed={list === k} onClick={() => setList(k)} className={`min-h-10 flex-1 rounded-xl text-[13.5px] font-bold transition-colors ${list === k ? "bg-card text-ink shadow-[var(--shadow)] [html:not(.light)_&]:bg-[#eeeeff] [html:not(.light)_&]:text-[#0c0a24]" : "text-mute"}`}>{l}</button>
            ))}
          </div>
          <ListTools t={lt} label={list === "pages" ? "pages" : "searches"} className="mt-3" />
          {top && top.length > 0 && <p className="m-0 mt-3 text-[12px] text-dim">{allTop!.length > top.length ? `First ${n(top.length)} of ${n(allTop!.length)}` : `All ${n(top.length)}`} · scroll the list · position {"<"}10 is page one of Google</p>}
          <div className="mt-1 max-h-[340px] overflow-y-auto">
            {!top ? <div className="space-y-3 py-2"><Sk h={14} /><Sk h={14} /><Sk h={14} /></div> : top.length === 0 ? <p className="m-0 py-3 text-[13.5px] text-dim">Nothing in this range yet.</p> : top.map((r) => (
              <div key={String(r[0])} className="border-t border-line py-2.5 first:border-t-0">
                <div className="flex items-baseline gap-3">
                  <span className={`min-w-0 flex-1 [overflow-wrap:anywhere] ${list === "pages" ? "font-mono text-[12.5px]" : "text-[14px] font-medium"}`}>{list === "pages" ? pathOf(String(r[0])) : String(r[0])}</span>
                  <span className="flex-none text-[12.5px] tabular-nums text-mute"><b className="text-[14px] text-ink">{n(r[1])}</b> {+r[1] === 1 ? "click" : "clicks"} · {n(r[2])} shown</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-fg/[.07]"><i className="block h-full rounded-full bg-brand" style={{ width: `${Math.max(2, (100 * +r[1]) / topMax)}%` }} /></div>
              </div>
            ))}
          </div>
        </div>
      </Part>

      <Part id="inbox" label={`Waiting for you · ${leadDays} days`} more={["/leads/", "Leads"]}>
        <div className={BOX}>
          {locked ? (
            <Row label="Forms and feedback" sub="Enter your key once on Visitors, under Every visit" value="Locked" tone="dim" href="/watch/#visits" />
          ) : (
            <>
              <Row label="New forms" sub={forms === null ? "Loading" : `${n(forms)} forms in all; new means you have not replied`} value={leads.data ? n(fresh) : "…"} tone={fresh ? "warn" : "dim"} href="/leads/#forms" />
              <Row label="Feedback" sub={esSite ? "From the apps, the contact page and feedback forms" : "Feedback forms"} value={fb === null ? "…" : n(fb)} href="/feedback/" />
            </>
          )}
          {esSite && !locked && <Row label="Esports sign-ups" sub={es.data ? `${n(es.data.inPeriod.verified ?? 0)} confirmed their email` : "New accounts"} value={es.data ? n(es.data.inPeriod.n) : "…"} href="/leads/" />}
          <Row label="WhatsApp taps" sub={wa ? `${n(wa.people)} ${wa.people === 1 ? "person" : "people"} · ${n(wa.prevN)} the ${days} days before` : "Taps on a WhatsApp link"} value={wa ? n(wa.n) : "…"} />
        </div>
      </Part>

      <Part id="from" label={`Where people came from · ${days} days`} more={["/watch/", "Visitors"]}>
        <div className={BOX}>
          {!src ? <Sk h={12} /> : src.total === 0 ? <p className="m-0 text-[13.5px] text-dim">No visits from outside in this range yet.</p> : (
            <>
              <div className="flex h-3 gap-[3px] overflow-hidden rounded-full" role="img" aria-label={SRC.map(([l, v]) => `${l} ${v}`).join(", ")}>
                {SRC.map(([l, v, c]) => <i key={l} className="block h-full rounded-[3px]" style={{ flex: v, background: c }} />)}
              </div>
              <ul className="m-0 mt-3 grid list-none grid-cols-2 gap-x-4 gap-y-2 p-0 sm:grid-cols-4">
                {SRC.map(([l, v, c]) => (
                  <li key={l} className="flex min-w-0 items-center gap-2 text-[13px]">
                    <i className="h-2.5 w-2.5 flex-none rounded-full" style={{ background: c }} />
                    <span className="min-w-0 flex-1 truncate text-mute">{l}</span>
                    <b className="tabular-nums">{n(v)}</b>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </Part>

      <Part id="indexed" label="In Google's index" more={["/fix/", "Not in Google"]}>
        <div className={HERO}>
          {!ix ? <Sk h={40} /> : (
            <>
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className={BIG}>{n(ix.indexed)}</span>
                <span className="text-[14px] font-semibold text-mute">of {n(ix.sitemap)} sitemap pages are in Google</span>
              </div>
              <div className="mt-3 flex h-2.5 gap-[2px] overflow-hidden rounded-full" role="img" aria-label={`${ix.indexed} in Google, ${ix.notIndexed} not, ${notCounted(ix)} left out on purpose`}>
                <i className="block h-full bg-brand" style={{ flex: ix.indexed }} />
                <i className="block h-full bg-warn" style={{ flex: ix.notIndexed }} />
                <i className="block h-full bg-fg/20" style={{ flex: notCounted(ix) }} />
              </div>
              <Stats items={[[n(ix.indexed), "In Google", "text-brand"], [n(ix.notIndexed), "Not in yet", "text-warn"], [n(notCounted(ix)), "Left out"]]} />
            </>
          )}
        </div>
        {siteRows && siteRows.length > 1 && perSite && (
          <div className={`${BOX} !py-1.5`}>
            <ListTools t={st} label="sites" className="py-2.5" />
            {perSite.length === 0 && <p className="m-0 py-3 text-[13.5px] text-dim">No site matches that search.</p>}
            {perSite.map(({ host, s }) => {
              const pct = (100 * s!.indexed) / s!.inspected;
              return (
                <PopBox key={host} id={`today-ix-${host}`} title={SITES[host] ?? host} radius={0} className="flex w-full items-center gap-3 border-t border-line py-2.5 text-left first:border-t-0" label={`${SITES[host]}: ${s!.indexed} of ${s!.inspected} in Google`} render={() => <SitePages host={host} />}>
                  <span className="w-[38%] min-w-0 flex-none truncate text-[13.5px] font-semibold">{SITES[host] ?? host}</span>
                  <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-fg/[.08]"><i className="block h-full rounded-full bg-brand" style={{ width: `${Math.max(2, pct)}%` }} /></span>
                  <span className="w-[64px] flex-none text-right text-[12.5px] tabular-nums text-mute"><b className="text-ink">{n(s!.indexed)}</b>/{n(s!.inspected)}</span>
                </PopBox>
              );
            })}
          </div>
        )}
      </Part>
    </>
  );
}
