"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { SITES, SITE_HOSTS } from "@/lib/config";
import { useHealth } from "@/lib/data";
import { useFilters } from "@/lib/filters";
import { splitAll, splitIndex } from "@/lib/indexing";
import { plainState } from "@/lib/issues";
import { ACCENT, REASON_HELP, REASON_LABEL, reasonOf, tint, type Accent, type Reason } from "@/lib/home";
import { PopBox } from "@/components/Pop";
import { Icon, Sk } from "@/components/ui";
import { NotIndexedSheet, useRows, type Focus } from "./NotIndexed";

const fmt = (x: number) => x.toLocaleString("en-US");
const path = (u: string) => u.replace(/^https?:\/\/[^/]+/, "") || "/";
const rowCls = "flex w-full items-center gap-3 px-4 py-3 text-left transition-colors active:bg-white/[.04]";

function Row({ accent, icon, title, sub, value }: { accent: Accent; icon: string; title: string; sub: string; value: string }) {
  return (
    <>
      <span style={tint(accent)} className="tint-chip grid h-9 w-9 flex-none place-items-center rounded-xl"><Icon name={icon} className="h-[18px] w-[18px]" /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14.5px] font-semibold leading-tight">{title}</span>
        <span className="mt-0.5 block truncate text-[12.5px] leading-tight text-dim">{sub}</span>
      </span>
      <span className="w-14 flex-none text-right font-mono text-[16px] font-semibold tabular-nums">{value}</span>
      <Icon name="chevron" className="h-4 w-4 flex-none -rotate-90 text-dim" />
    </>
  );
}

const H2 = ({ children, extra }: { children: React.ReactNode; extra?: React.ReactNode }) => (
  <div className="flex items-baseline justify-between gap-3 px-1"><h2 className="m-0 text-[15px] font-semibold tracking-tight">{children}</h2>{extra}</div>
);

/** Only Google-index numbers: how many sitemap pages are not in Google, which dropped out, and why. Each row opens the Not indexed
    list already narrowed to that group. Read from the saved nightly index check (health.json), never from Google on page open. */
export function IndexingSection() {
  const f = useFilters();
  const h = useHealth().data;
  const rows = useRows(f.site);
  const hosts = f.site === "all" ? SITE_HOSTS : [f.site];
  const sp = h ? splitAll(hosts.map((x) => h.index?.[x])) : null;
  const counts = useMemo(() => {
    const c: Record<Focus, number> = { dropped: 0, crawled: 0, discovered: 0, unknown: 0 };
    (rows ?? []).forEach((r) => { if (r.flags.dropped) c.dropped++; const k = reasonOf(r.state); if (k) c[k]++; });
    return c;
  }, [rows]);
  const at = h?.indexAt ? new Date(h.indexAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
  const v = (x: number) => (rows ? fmt(x) : "–");
  const open = (focus?: Focus) => () => <NotIndexedSheet site={f.site} focus={focus} />;
  const REASONS: [Reason, Accent, string][] = [["crawled", ACCENT.rose, "search"], ["discovered", ACCENT.amber, "sources"], ["unknown", ACCENT.amber, "help"]];
  return (
    <section className="space-y-2.5" aria-label="Google indexing">
      <H2 extra={<span className="font-mono text-[11px] text-dim">{at ? `Checked ${at}` : ""}</span>}>Google indexing</H2>
      <div className="card !p-0 divide-y divide-white/[.06] overflow-hidden">
        <PopBox id="ix-all" title="Not indexed" radius={20} className={rowCls} label={`Not indexed: ${rows?.length ?? 0} pages`} render={open()}>
          <Row accent={ACCENT.amber} icon="health" title="Not indexed" sub={sp ? `of ${fmt(sp.checked)} sitemap pages${sp.waiting ? ` · ${fmt(sp.waiting)} new, not checked yet` : ""}` : "Loading…"} value={v(rows?.length ?? 0)} />
        </PopBox>
        <PopBox id="ix-dropped" title="Dropped out of Google" radius={20} className={rowCls} label={`Dropped out of Google: ${counts.dropped} pages`} render={open("dropped")}>
          <Row accent={ACCENT.rose} icon="rankings" title="Dropped out of Google" sub="Were in Google, now are not" value={v(counts.dropped)} />
        </PopBox>
        {REASONS.map(([k, accent, icon]) => (
          <PopBox key={k} id={`ix-${k}`} title={REASON_LABEL[k]} radius={20} className={rowCls} label={`${REASON_LABEL[k]}: ${counts[k]} pages`} render={open(k)}>
            <Row accent={accent} icon={icon} title={REASON_LABEL[k]} sub={REASON_HELP[k]} value={v(counts[k])} />
          </PopBox>
        ))}
      </div>
    </section>
  );
}

/** One site's pages: the ones in Google, or the ones that are not, with Google's reason. */
function SitePages({ host }: { host: string }) {
  const h = useHealth().data;
  const s = h?.index?.[host];
  const [tab, setTab] = useState<"in" | "out">("in");
  const [q, setQ] = useState("");
  if (!s) return <p className="m-0 text-[15px] text-mute">This site has not been checked yet. The next nightly check adds it.</p>;
  const sp = splitIndex(s);
  const inList = s.indexedUrls ?? [];
  const outList = s.urls;
  const t = q.trim().toLowerCase();
  const shownIn = inList.filter((u) => !t || u.toLowerCase().includes(t));
  const shownOut = outList.filter((u) => !t || u[0].toLowerCase().includes(t) || u[1].toLowerCase().includes(t));
  const chip = (on: boolean) => `min-h-10 flex-1 rounded-xl px-3 text-[13.5px] font-semibold ${on ? "bg-brand/15 text-brand" : "bg-white/[.06] text-mute"}`;
  return (
    <div>
      <p className="m-0 text-[15px] leading-relaxed text-mute"><b className="text-[28px] text-ink">{fmt(s.indexed)}</b> of {fmt(s.inspected)} sitemap pages are in Google. {fmt(sp.real)} are not indexed{sp.waiting ? `, ${fmt(sp.waiting)} are new and not checked yet` : ""}{sp.onPurpose ? `, ${fmt(sp.onPurpose)} say noindex on purpose` : ""}.</p>
      <div className="mt-4 flex gap-2" role="group" aria-label="Which pages">
        <button type="button" aria-pressed={tab === "in"} onClick={() => setTab("in")} className={chip(tab === "in")}>In Google {fmt(inList.length)}</button>
        <button type="button" aria-pressed={tab === "out"} onClick={() => setTab("out")} className={chip(tab === "out")}>Not in Google {fmt(outList.length)}</button>
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search these pages" aria-label="Search these pages" className="field mt-3 min-h-11 w-full !rounded-xl" inputMode="search" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      {tab === "in" ? (
        inList.length ? (
          <ul className="m-0 mt-3 list-none p-0">
            {shownIn.map((u) => (
              <li key={u} className="border-t border-white/[.06] py-2.5 first:border-t-0"><a href={u} target="_blank" rel="noreferrer" className="block break-all font-mono text-[12.5px] text-ink">{path(u)}</a></li>
            ))}
          </ul>
        ) : <p className="m-0 mt-3 text-[13.5px] text-dim">The list of indexed pages was not saved by the last check. The counts above are still exact.</p>
      ) : (
        <ul className="m-0 mt-3 list-none p-0">
          {shownOut.map(([u, state, crawled]) => (
            <li key={u} className="border-t border-white/[.06] py-2.5 first:border-t-0">
              <a href={u} target="_blank" rel="noreferrer" className="block break-all font-mono text-[12.5px] text-ink">{path(u)}</a>
              <span className="mt-0.5 block text-[12px] text-dim">{plainState(state)}{crawled ? ` · crawled ${crawled}` : ""}</span>
            </li>
          ))}
        </ul>
      )}
      <Link href="/fix/" className="mt-5 inline-flex min-h-11 w-full items-center justify-center rounded-2xl bg-brand/10 text-[14px] font-semibold text-brand">Open To do to send pages to Google</Link>
    </div>
  );
}

/** Every site in one table: pages in Google, pages in the sitemap, and pages not indexed. Tap a site to see which pages are in. */
export function SiteIndexTable() {
  const f = useFilters();
  const h = useHealth().data;
  const hosts = f.site === "all" ? SITE_HOSTS : [f.site];
  const rows = useMemo(() => hosts.map((host) => {
    const s = h?.index?.[host];
    return { host, s, sp: s ? splitIndex(s) : null };
  }).sort((a, b) => (b.s?.inspected ?? -1) - (a.s?.inspected ?? -1)), [h, hosts]);
  const tot = h ? splitAll(hosts.map((x) => h.index?.[x])) : null;
  const grid = "grid grid-cols-[minmax(0,1fr)_58px_58px_52px] items-center gap-x-2";
  return (
    <section className="space-y-2.5" aria-label="Pages in Google, site by site">
      <H2 extra={<span className="text-[12px] text-dim">Tap a site to see its pages</span>}>Pages in Google, by site</H2>
      <div className="card !p-0 overflow-hidden">
        <div className={`${grid} border-b border-white/[.08] px-4 py-2 text-[11.5px] text-dim`}>
          <span>Site</span><span className="text-right leading-tight">Indexed</span><span className="text-right leading-tight">In sitemap</span><span className="text-right leading-tight">Not indexed</span>
        </div>
        {!h ? (
          <div className="space-y-3 p-4"><Sk h={14} /><Sk h={14} /><Sk h={14} /></div>
        ) : (
          <ul className="m-0 list-none p-0">
            {rows.map(({ host, s, sp }) => {
              const pct = s && s.inspected ? (100 * s.indexed) / s.inspected : 0;
              return (
                <li key={host} className="border-b border-white/[.04] last:border-0">
                  <PopBox id={`site-ix-${host}`} title={SITES[host] ?? host} radius={12} className={`${grid} w-full px-4 py-2.5 text-left active:bg-white/[.04]`} label={s ? `${SITES[host]}: ${s.indexed} of ${s.inspected} sitemap pages in Google` : `${SITES[host]}: not checked yet`} render={() => <SitePages host={host} />}>
                    <span className="min-w-0">
                      <span className="block truncate text-[13.5px] font-medium">{SITES[host] ?? host}</span>
                      <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-white/[.06]" aria-hidden="true"><i className="block h-full rounded-full" style={{ width: `${s?.indexed ? Math.max(3, pct) : 0}%`, background: "#2dd4bf" }} /></span>
                    </span>
                    <span className="text-right font-mono text-[13px] font-semibold tabular-nums text-[#5eead4]">{s ? fmt(s.indexed) : "–"}</span>
                    <span className="text-right font-mono text-[13px] tabular-nums text-mute">{s ? fmt(s.inspected) : "–"}</span>
                    <span className={`text-right font-mono text-[13px] tabular-nums ${sp?.real ? "text-[#fcd34d]" : "text-mute"}`}>{sp ? fmt(sp.real) : "–"}</span>
                  </PopBox>
                </li>
              );
            })}
            {tot && hosts.length > 1 && (
              <li className={`${grid} border-t border-white/[.08] bg-white/[.02] px-4 py-2.5`}>
                <span className="text-[13px] font-semibold">All sites</span>
                <span className="text-right font-mono text-[13px] font-semibold tabular-nums text-[#5eead4]">{fmt(tot.indexed)}</span>
                <span className="text-right font-mono text-[13px] tabular-nums text-mute">{fmt(tot.checked)}</span>
                <span className="text-right font-mono text-[13px] tabular-nums text-[#fcd34d]">{fmt(tot.real)}</span>
              </li>
            )}
          </ul>
        )}
      </div>
      <p className="m-0 px-1 text-[12px] leading-snug text-dim">In sitemap is every sitemap page the nightly check asked Google about. Not indexed leaves out new pages Google has not checked yet and pages that say noindex on purpose.</p>
    </section>
  );
}
