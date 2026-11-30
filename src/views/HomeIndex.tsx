"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { SITES, SITE_HOSTS } from "@/lib/config";
import { useHealth } from "@/lib/data";
import { useFilters } from "@/lib/filters";
import { splitIndex } from "@/lib/indexing";
import { indexBreakdown, notCounted, reconciles } from "@/lib/numbers";
import { Section, Why } from "./homekit";
import { inspectLink, plainState } from "@/lib/issues";
import { copyText, markSent } from "@/lib/reviewStore";
import { REASON_HELP, REASON_LABEL, type Reason } from "@/lib/home";
import { PopBox } from "@/components/Pop";
import { Icon, Sk } from "@/components/ui";
import { NotIndexedSheet, useRows, type Focus } from "./NotIndexed";

const fmt = (x: number) => x.toLocaleString("en-US");
const path = (u: string) => u.replace(/^https?:\/\/[^/]+/, "") || "/";

/** One line of the breakdown: a label that wraps, a short plain sub-line, the count. Tappable lines open the page list. */
function Line({ label, sub, value, tone, indent, chevron }: { label: string; sub?: string; value: string; tone?: "warn" | "brand"; indent?: boolean; chevron?: boolean }) {
  return (
    <span className={`flex w-full items-center gap-3 py-2.5 ${indent ? "pl-4" : ""}`}>
      <span className="min-w-0 flex-1">
        <span className={`block break-words leading-snug ${indent ? "text-[13.5px] text-ink" : "text-[14.5px] font-semibold text-ink"}`}>{label}</span>
        {sub && <span className="mt-0.5 block text-[12px] leading-snug text-dim">{sub}</span>}
      </span>
      <span className={`flex-none text-right font-mono tabular-nums ${indent ? "text-[14px]" : "text-[16px] font-semibold"} ${tone === "warn" ? "text-warn" : tone === "brand" ? "text-brand" : "text-ink"}`}>{value}</span>
      <span className="w-4 flex-none">{chevron && <Icon name="chevron" className="h-4 w-4 -rotate-90 text-dim" />}</span>
    </span>
  );
}

/**
 * Google indexing in one card, and it adds up: in Google + not in Google + left out on purpose = pages in your sitemaps.
 * Not in Google is split into Google's three reasons; "dropped out" is a part of it (pages that were in Google before), not an
 * extra bucket. Read from the saved nightly index check (health.json), never from Google on page open.
 */
export function IndexingSection() {
  const f = useFilters();
  const h = useHealth().data;
  const rows = useRows(f.site);
  const hosts = f.site === "all" ? SITE_HOSTS : [f.site];
  const b = h ? indexBreakdown(hosts.map((x) => h.index?.[x])) : null;
  const dropped = rows ? rows.filter((r) => r.flags.dropped).length : null;
  const at = h?.indexAt ? new Date(h.indexAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", hour12: true, minute: "2-digit" }) : "";
  const open = (focus?: Focus) => () => <NotIndexedSheet site={f.site} focus={focus} />;
  const tap = "block w-full text-left active:bg-fg/[.04]";
  const left = b ? notCounted(b) : 0;
  const pct = (x: number) => (b && b.sitemap ? `${(100 * x) / b.sitemap}%` : "0%");
  return (
    <Section title="Not indexed in Google" note={at ? `Google index check · ${at}` : "Google index check"} id="h-index">
      <div className="card !py-3">
        {!b ? <div className="space-y-3 py-2"><Sk h={14} /><Sk h={14} /><Sk h={14} /></div> : (
          <>
            <p className="m-0 text-[14px] leading-snug text-mute"><b className="text-[26px] font-semibold text-ink">{fmt(b.sitemap)}</b> pages in your sitemaps</p>
            <div className="mt-3 flex h-2 gap-[2px] overflow-hidden rounded-full" role="img" aria-label={`${b.indexed} in Google, ${b.notIndexed} not in Google, ${left} left out on purpose`}>
              <i className="block h-full bg-brand" style={{ width: pct(b.indexed) }} />
              <i className="block h-full bg-warn" style={{ width: pct(b.notIndexed) }} />
              <i className="block h-full bg-fg/25" style={{ width: pct(left) }} />
            </div>
            <div className="mt-1 divide-y divide-line">
              <Line label="In Google" sub="Pages Google has in its index" value={fmt(b.indexed)} tone="brand" />
              <div>
                <PopBox id="ix-all" title="Not in Google" radius={10} className={tap} label={`Not in Google: ${b.notIndexed} pages`} render={open()}>
                  <Line label="Not in Google" sub="Google knows or found the page and has not added it" value={fmt(b.notIndexed)} tone="warn" chevron />
                </PopBox>
                {(["crawled", "discovered", "unknown"] as Reason[]).map((k) => (
                  <PopBox key={k} id={`ix-${k}`} title={REASON_LABEL[k]} radius={10} className={tap} label={`${REASON_LABEL[k]}: ${b[k]} pages`} render={open(k)}>
                    <Line indent label={REASON_LABEL[k]} sub={REASON_HELP[k]} value={fmt(b[k])} chevron />
                  </PopBox>
                ))}
                {b.otherNot > 0 && <Line indent label="Another reason" sub="A missing page, a redirect or a block" value={fmt(b.otherNot)} />}
                {dropped !== null && dropped > 0 && (
                  <PopBox id="ix-dropped" title="Dropped out of Google" radius={10} className={tap} label={`Dropped out of Google: ${dropped} pages`} render={open("dropped")}>
                    <Line indent label="Of these, dropped out" sub="Were in Google before; already counted above" value={fmt(dropped)} chevron />
                  </PopBox>
                )}
              </div>
              <div>
                <Line label="Left out, not a problem" sub="Not counted as not in Google" value={fmt(left)} />
                {b.onPurpose > 0 && <Line indent label="Say noindex on purpose" sub="For example translated copies" value={fmt(b.onPurpose)} />}
                {b.waiting > 0 && <Line indent label="New, not checked yet" sub="Google has not looked at them yet" value={fmt(b.waiting)} />}
                {b.failed > 0 && <Line indent label="Check failed" sub="Google did not answer for these pages" value={fmt(b.failed)} />}
              </div>
            </div>
            <p className={`m-0 border-t border-line pt-2.5 font-mono text-[12px] ${reconciles(b) ? "text-dim" : "text-warn"}`}>
              {fmt(b.indexed)} + {fmt(b.notIndexed)} + {fmt(left)} = {fmt(b.indexed + b.notIndexed + left)}{reconciles(b) ? " pages in sitemaps" : ` (sitemaps list ${fmt(b.sitemap)})`}
            </p>
          </>
        )}
      </div>
    </Section>
  );
}

/** One site's pages: the ones in Google, or the ones that are not, with Google's reason. */
export function SitePages({ host }: { host: string }) {
  const h = useHealth().data;
  const s = h?.index?.[host];
  const [tab, setTab] = useState<"in" | "out">("in");
  const [q, setQ] = useState("");
  const [flash, setFlash] = useState("");
  // Google gives no link straight to one page's inspection, so the page address is copied and Search Console opens on its site
  const send = async (u: string) => {
    const ok = await copyText(u);
    markSent(u, host);
    setFlash(ok ? `Link copied: ${path(u)}. Search Console is opening. Paste it into the box at the very top, press Enter, then Request indexing.` : "Search Console is opening. Copy the page address by hand and paste it into the box at the very top.");
    window.open(inspectLink(u), "_blank", "noopener");
  };
  if (!s) return <p className="m-0 text-[15px] text-mute">This site has not been checked yet. The next nightly check adds it.</p>;
  const sp = splitIndex(s);
  const inList = s.indexedUrls ?? [];
  const outList = s.urls;
  const t = q.trim().toLowerCase();
  const shownIn = inList.filter((u) => !t || u.toLowerCase().includes(t));
  const shownOut = outList.filter((u) => !t || u[0].toLowerCase().includes(t) || u[1].toLowerCase().includes(t));
  const chip = (on: boolean) => `min-h-10 flex-1 rounded-xl px-3 text-[13.5px] font-semibold ${on ? "bg-brand/15 text-brand" : "bg-fg/[.06] text-mute"}`;
  return (
    <div>
      <p className="m-0 text-[15px] leading-relaxed text-mute"><b className="text-[28px] text-ink">{fmt(s.indexed)}</b> of {fmt(s.inspected)} sitemap pages are in Google. {fmt(sp.real)} are not indexed{sp.waiting ? `, ${fmt(sp.waiting)} are new and not checked yet` : ""}{sp.onPurpose ? `, ${fmt(sp.onPurpose)} say noindex on purpose` : ""}.</p>
      <div className="mt-4 flex gap-2" role="group" aria-label="Which pages">
        <button type="button" aria-pressed={tab === "in"} onClick={() => setTab("in")} className={chip(tab === "in")}>In Google {fmt(inList.length)}</button>
        <button type="button" aria-pressed={tab === "out"} onClick={() => setTab("out")} className={chip(tab === "out")}>Not in Google {fmt(outList.length)}</button>
      </div>
      {flash && <p role="status" className="m-0 mt-3 rounded-xl bg-brand/10 px-3 py-2.5 text-[13px] leading-snug text-ink">{flash}</p>}
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search these pages" aria-label="Search these pages" className="field mt-3 min-h-11 w-full !rounded-xl" inputMode="search" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      {tab === "in" ? (
        inList.length ? (
          <ul className="scrollbox scrollbox-tall m-0 mt-3 list-none p-0">
            {shownIn.map((u) => (
              <li key={u} className="border-t border-fg/[.06] py-2.5 first:border-t-0"><a href={u} target="_blank" rel="noreferrer" className="block break-all font-mono text-[12.5px] text-ink">{path(u)}</a></li>
            ))}
          </ul>
        ) : <p className="m-0 mt-3 text-[13.5px] text-dim">The list of indexed pages was not saved by the last check. The counts above are still exact.</p>
      ) : (
        <ul className="scrollbox scrollbox-tall m-0 mt-3 list-none p-0">
          {shownOut.map(([u, state, crawled]) => (
            <li key={u} className="border-t border-fg/[.06] py-2.5 first:border-t-0">
              <a href={u} target="_blank" rel="noreferrer" className="block break-all font-mono text-[12.5px] text-ink">{path(u)}</a>
              <span className="mt-0.5 block text-[12px] text-dim">{plainState(state)}{crawled ? ` · crawled ${crawled}` : ""}</span>
              <button type="button" onClick={() => send(u)} className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-brand/15 px-3 text-[13px] font-semibold text-brand active:scale-[.98]">Open in Search Console <Icon name="open" className="h-3.5 w-3.5" /></button>
            </li>
          ))}
        </ul>
      )}
      <Link href="/fix/" className="mt-5 inline-flex min-h-11 w-full items-center justify-center rounded-2xl bg-brand/10 text-[14px] font-semibold text-brand">Open To do to send pages to Google</Link>
    </div>
  );
}

/** Every site in one table. Each row adds up: in Google + not in Google + left out = in sitemap. Tap a site to see its pages. */
export function SiteIndexTable() {
  const f = useFilters();
  const h = useHealth().data;
  const hosts = f.site === "all" ? SITE_HOSTS : [f.site];
  const rows = useMemo(() => hosts.map((host) => {
    const s = h?.index?.[host];
    return { host, s, b: s ? indexBreakdown([s]) : null };
  }).sort((a, b) => (b.s?.inspected ?? -1) - (a.s?.inspected ?? -1)), [h, hosts]);
  const tot = h ? indexBreakdown(hosts.map((x) => h.index?.[x])) : null;
  const grid = "grid grid-cols-[minmax(0,1fr)_44px_44px_44px_50px] items-center gap-x-1.5";
  const num = "text-right font-mono text-[13px] tabular-nums";
  return (
    <Section title="Pages in Google, by site" note="Tap a site to see its pages" id="h-index-sites">
      <div className="card !p-0 overflow-hidden">
        <div className={`${grid} border-b border-line px-3.5 py-2 text-[11.5px] leading-tight text-dim`}>
          <span>Site</span><span className="text-right">In Google</span><span className="text-right">Not in</span><span className="text-right">Left out</span><span className="text-right">In sitemap</span>
        </div>
        {!h ? (
          <div className="space-y-3 p-4"><Sk h={14} /><Sk h={14} /><Sk h={14} /></div>
        ) : (
          <ul className="m-0 list-none p-0">
            {rows.map(({ host, s, b }) => {
              const pct = s && s.inspected ? (100 * s.indexed) / s.inspected : 0;
              return (
                <li key={host} className="border-b border-line last:border-0">
                  <PopBox id={`site-ix-${host}`} title={SITES[host] ?? host} radius={0} className={`${grid} w-full px-3.5 py-2.5 text-left active:bg-fg/[.04]`} label={s ? `${SITES[host]}: ${s.indexed} of ${s.inspected} sitemap pages in Google` : `${SITES[host]}: not checked yet`} render={() => <SitePages host={host} />}>
                    <span className="min-w-0">
                      <span className="block break-words text-[13.5px] font-medium leading-tight text-ink">{SITES[host] ?? host}</span>
                      <span className="mt-1 block h-1 overflow-hidden rounded-full bg-fg/[.07]" aria-hidden="true"><i className="block h-full rounded-full bg-brand" style={{ width: `${s?.indexed ? Math.max(3, pct) : 0}%` }} /></span>
                    </span>
                    <span className={`${num} font-semibold text-brand`}>{b ? fmt(b.indexed) : "–"}</span>
                    <span className={`${num} ${b?.notIndexed ? "text-warn" : "text-mute"}`}>{b ? fmt(b.notIndexed) : "–"}</span>
                    <span className={`${num} text-mute`}>{b ? fmt(notCounted(b)) : "–"}</span>
                    <span className={`${num} text-ink`}>{b ? fmt(b.sitemap) : "–"}</span>
                  </PopBox>
                </li>
              );
            })}
            {tot && hosts.length > 1 && (
              <li className={`${grid} border-t border-line2 px-3.5 py-2.5`}>
                <span className="text-[13px] font-semibold text-ink">All sites</span>
                <span className={`${num} font-semibold text-brand`}>{fmt(tot.indexed)}</span>
                <span className={`${num} text-warn`}>{fmt(tot.notIndexed)}</span>
                <span className={`${num} text-mute`}>{fmt(notCounted(tot))}</span>
                <span className={`${num} font-semibold text-ink`}>{fmt(tot.sitemap)}</span>
              </li>
            )}
          </ul>
        )}
      </div>
      <Why>Each row adds up: in Google + not in Google + left out = in sitemap. Left out is pages that say noindex on purpose and new pages Google has not checked yet.</Why>
    </Section>
  );
}
