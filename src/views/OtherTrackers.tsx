"use client";

import Link from "next/link";
import { useMemo } from "react";
import { SITES, SITE_HOSTS, STREAMS } from "@/lib/config";
import { useClarity, useGA, useLive } from "@/lib/data";
import { group, hasGA, n, rep, sum } from "@/lib/derive";
import { useFilters } from "@/lib/filters";
import { liveAge } from "@/lib/today";
import { Grid, Tile, Why } from "./homekit";
import GaSources from "./Sources";

/**
 * Google Analytics and Microsoft Clarity, kept apart from our tracker (owner, 30 Nov 2026: the Overview and Sources screens were
 * merged here). Shown only inside Watch's folded "Other trackers" section, so it loads only when opened, from the saved copies:
 * opening it never asks Google.
 */
export default function OtherTrackers() {
  const f = useFilters();
  const ga = useGA(f.range).data;
  const clarity = useClarity().data;
  const live = useLive().data;
  const run = clarity?.runs[clarity.runs.length - 1];
  const hosts = f.site === "all" ? SITE_HOSTS : [f.site];
  const m = useMemo(() => {
    const ok = hasGA(ga);
    const t = rep(ga, "totals");
    const top = ok ? group(rep(ga, "pages"), [1], f.site)[0] : undefined;
    return {
      people: ok ? sum(t, "activeUsers", f.site) : null,
      visits: ok ? sum(t, "sessions", f.site) : null,
      leads: ok ? sum(t, "keyEvents", f.site) : null,
      top: top ? { path: String(top.k[0]), views: top.m[0] } : null,
      online: live ? live.streams.rows.filter((r) => f.site === "all" || STREAMS[String(r[0])] === SITES[f.site]).reduce((a, r) => a + (+r[1] || 0), 0) : null,
      clarity: run ? hosts.reduce((a, h) => a + (run.sites[h]?.sessions ?? 0), 0) : null,
    };
  }, [ga, live, run, hosts, f.site]);
  const gaTag = `Google Analytics · ${ga?.days ?? 28} days`;
  const v = (x: number | null) => (ga ? (x === null ? "–" : n(x)) : null);
  return (
    <>
      <Why>
        These are other companies&apos; counts, not ours. Google Analytics counts bots and every device as a person, so its People number is higher than Watch&apos;s real people. Clarity records sessions it chose to keep. Use them to cross-check, not as the main number.
      </Why>
      <Grid cols={3}>
        <Tile icon="audience" title="People (Google Analytics)" value={v(m.people)} sub={m.visits !== null ? `${n(m.visits)} visits` : "Every device counted"} src={gaTag} />
        <Tile icon="leads" title="Key events (Google Analytics)" value={v(m.leads)} sub="WhatsApp, email, phone and form events it saw" src={gaTag} />
        <Tile icon="pages" title="Top page (Google Analytics)" value={ga ? (m.top ? `${n(m.top.views)} views` : "–") : null} sub={m.top ? m.top.path : "Most viewed page"} src={gaTag} />
        <Tile href="/live/" icon="live" title="Online now (Google Analytics)" value={live ? n(m.online ?? 0) : null} sub={`Last 30 minutes, bots included · ${liveAge(live?.generatedAt)}`} src="Google Analytics · realtime" />
        <Tile href="/clarity/" icon="live" title="Sessions recorded (Clarity)" value={clarity ? (m.clarity === null ? "–" : n(m.clarity)) : null} sub="How people scroll, click and get stuck" src="Microsoft Clarity · last 3 days" />
        <Tile href="/pages/" icon="pages" title="All top pages" value="Open" sub="Every page by views, from Google Analytics" src={gaTag} />
      </Grid>
      <div className="px-1 pt-2">
        <h3 className="m-0 text-[15px] font-semibold text-ink">Google Analytics: where visitors came from</h3>
        <p className="m-0 mt-1 text-[12.5px] leading-snug text-dim">Its own source and campaign breakdown. Our tracker&apos;s sources are at the top of Watch. <Link href="/search/" className="font-medium text-brand">Search</Link> has what people typed into Google and Bing.</p>
      </div>
      <GaSources />
    </>
  );
}
