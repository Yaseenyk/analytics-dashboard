"use client";

import { ListTools, useListTools } from "@/components/ListTools";
import { useEffect, useMemo, useState } from "react";
import { n } from "@/lib/derive";
import { useFilters } from "@/lib/filters";
import { daysFor, regionName, usePulse, type FeedRow } from "@/lib/pulse";
import { groupOf } from "@/lib/home";
import { Icon, Sk } from "@/components/ui";
import Boundary from "@/components/Boundary";
import { Journeys, Unlock } from "./Watch";
import { Badge, secs, site } from "./watchkit";

/** "30 Nov, 14:05" in India time, the tracker's day. */
const ist = (ms: number) => new Date(ms).toLocaleString("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", hour12: true, minute: "2-digit" });

const NAME: Record<string, string> = { chatgpt: "ChatGPT", google: "Google search", bing: "Bing", direct: "Direct (typed, bookmark or an app)" };
/** Where a visit came from, in the same groups as the Watch source boxes. */
function cameFrom(kind: string, host: string): string {
  const g = groupOf(kind, host);
  if (g && NAME[g]) return NAME[g];
  if (g === "own") return `your site ${host}`;
  if (g === "ai") return `AI: ${host}`;
  if (g === "social") return `social: ${host}`;
  if (g === "search") return `search: ${host}`;
  if (kind === "internal") return "another page of the same site";
  return host || "another website";
}

// 30 at first inside a scrolling box; scrolling near its end loads 30 more, up to the tracker's 200
const FIRST = 30;
const STEP = 30;

/**
 * Every visit, inside Watch (owner, 30 Nov 2026: Watch is the one place for all tracker data). Newest first, real people only unless
 * "Show bots" is on, following the site picker and date range. The newest 10 show, then "Show more". It loads with the screen and on
 * Refresh only: no background polling. One-by-one visits need the Watch key, as before.
 */
export function EveryVisit({ keyStr, setKey }: { keyStr: string; setKey: (k: string) => void }) {
  const f = useFilters();
  const days = daysFor(f.range);
  const [bots, setBots] = useState(false);
  const [shown, setShown] = useState(FIRST);
  const [bump, setBump] = useState(0);
  const [open, setOpen] = useState("");
  useEffect(() => { setShown(FIRST); setOpen(""); }, [f.site, f.range, bots]);
  // ask for a few more than shown, so "Show more" knows whether there are more
  const limit = Math.min(200, Math.max(30, shown + STEP));
  const params = useMemo(() => ({ limit, site: f.site === "all" ? undefined : f.site, who: bots ? undefined : "people", r: bump || undefined }), [limit, f.site, bots, bump]);
  const { data, err, detail } = usePulse<FeedRow[]>("/v/feed", params, { key: keyStr, enabled: !!keyStr });
  const since = Date.now() - days * 864e5;
  // newest first by the time the visit started, which is the time each card shows (the tracker sends them by last activity)
  const lt = useListTools(data ? data.filter((r) => r.last >= since) : null, {
    text: (r) => [site(r.site), r.path, r.ref_host, r.ref_kind, regionName(r.country), r.device, r.browser, r.status].join(" "),
    sorts: [
      { id: "time", label: "Date", key: (r) => r.ts },
      { id: "pages", label: "Pages opened", key: (r) => r.pages ?? 1 },
      { id: "seen", label: "Time on screen", key: (r) => r.seen ?? 0 },
      { id: "site", label: "Site", key: (r) => site(r.site), dir: 1 },
    ],
  });
  const inRange = lt.rows;
  const rows = inRange ? inRange.slice(0, shown) : null;
  const more = !!inRange && (inRange.length > shown || (data!.length >= limit && inRange.length === data!.length && limit < 200));

  const head = (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
      <h2 className="m-0 text-[15px] font-semibold tracking-tight text-ink">Every visit</h2>
      <span className="text-[12px] text-dim">Our tracker · newest first · India time</span>
    </div>
  );

  if (!keyStr || err === "key") {
    return (
      <section id="every-visit" className="space-y-2.5" aria-label="Every visit">
        {head}
        {err === "key" && <p className="m-0 rounded-xl border border-bad/40 px-4 py-3 text-[13.5px] text-ink">That key was not accepted. Paste it again.</p>}
        <Unlock keyStr={err === "key" ? "" : keyStr} setKey={setKey} />
      </section>
    );
  }

  const chip = (on: boolean) => `inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 text-[13px] font-medium ${on ? "border-brand/40 bg-brand/10 text-ink" : "border-line bg-card text-mute"}`;
  return (
    <section id="every-visit" className="space-y-2.5" aria-label="Every visit">
      {head}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" role="switch" aria-checked={bots} onClick={() => setBots(!bots)} className={chip(bots)}>
          <span className={`relative h-[16px] w-[28px] rounded-full ${bots ? "bg-brand" : "bg-fg/20"}`}><i className={`absolute top-[2px] h-[12px] w-[12px] rounded-full bg-bg transition-all ${bots ? "left-[14px]" : "left-[2px]"}`} /></span>
          Show bots
        </button>
        <button type="button" onClick={() => setBump((b) => b + 1)} className={chip(false)}><Icon name="refresh" className="h-4 w-4" />Refresh</button>
      </div>
      <p className="m-0 text-[12.5px] leading-snug text-dim">
        One card per visit (a browser tab) in the last {days} days. {bots ? "Bots are shown." : "Bots are left out."} Tap a visit to see each page it opened, in order, with the time on each and what was tapped.
      </p>

      {err === "server" && <p className="m-0 text-[13.5px] text-bad">The visits could not be loaded{detail ? ` (${detail})` : ""}. Tap Refresh to try again.</p>}
      {err === "offline" && <p className="m-0 text-[13.5px] text-bad">Could not reach the tracker. Check the connection and tap Refresh.</p>}
      {!data && !err && <div className="space-y-2.5"><Sk w="100%" h={96} /><Sk w="100%" h={96} /><Sk w="100%" h={96} /></div>}
      {rows && rows.length === 0 && <p className="m-0 text-[14px] text-mute">No visits like this in the last {days} days.</p>}

      {data && <ListTools t={lt} label="visits" />}
      {rows && rows.length > 0 && (
        <ul className="m-0 max-h-[55vh] list-none space-y-2 overflow-y-auto rounded-2xl p-0 pr-1 sm:max-h-[520px]" onScroll={(e) => { const el = e.currentTarget; if (more && el.scrollTop + el.clientHeight > el.scrollHeight - 240) setShown((x) => (x < (inRange?.length ?? 0) || (data?.length ?? 0) >= limit ? x + STEP : x)); }}>
          {rows.map((r) => {
            const isOpen = open === r.id;
            return (
              <li key={r.id} className="card !p-0 overflow-hidden">
                <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? "" : r.id)} className="block w-full px-4 py-3 text-left active:bg-card2">
                  <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <span className="text-[14.5px] font-semibold text-ink">{ist(r.ts)}</span>
                    <span className="text-[13px] font-medium text-brand">{site(r.site)}</span>
                  </span>
                  <span className="mt-1 block text-[13px] leading-snug text-mute">From {cameFrom(r.ref_kind, r.ref_host)} · {regionName(r.country)} · {r.device}, {r.browser}</span>
                  <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12.5px] text-dim">
                    <Badge s={r.status} />
                    <span>{n(r.pages ?? 1)} page{(r.pages ?? 1) === 1 ? "" : "s"} · {secs(r.seen ?? 0)} on screen</span>
                    {(r.ndl ?? 0) > 0 && <span className="font-semibold text-brand">{r.ndl} download{r.ndl === 1 ? "" : "s"}</span>}
                    {(r.nout ?? 0) > 0 && <span className="font-semibold text-brand">{r.nout} contact or exit</span>}
                  </span>
                  <span className="mt-1.5 flex items-start gap-1.5 text-[12.5px] text-dim">
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">First page {r.path}{(r.pages ?? 1) > 1 ? " · tap for the rest" : ""}</span>
                    <Icon name="chevron" className={`mt-0.5 h-4 w-4 flex-none transition-transform ${isOpen ? "rotate-180" : ""}`} />
                  </span>
                </button>
                {isOpen && <Boundary label="This visit's steps"><Journeys row={r} keyStr={keyStr} onMarked={() => { setOpen(""); setBump((b) => b + 1); }} /></Boundary>}
              </li>
            );
          })}
        </ul>
      )}
      {rows && rows.length > 0 && <p className="m-0 text-[12.5px] text-dim">Showing the newest {n(rows.length)}{more ? ". Scroll the list for more." : "."}</p>}
      {more && <button type="button" onClick={() => setShown((s) => s + STEP)} className="min-h-11 w-full rounded-xl border border-line bg-card text-[13.5px] font-semibold text-brand">Show {STEP} more</button>}
      {inRange && !more && data!.length >= 200 && <p className="m-0 text-[12.5px] text-dim">The tracker sends at most the newest 200 visits at once.</p>}
    </section>
  );
}
