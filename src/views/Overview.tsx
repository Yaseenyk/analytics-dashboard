"use client";

import Link from "next/link";
import { useMemo } from "react";
import { SITES } from "@/lib/config";
import { useGSC } from "@/lib/data";
import { gscMerge, gscTotals, n } from "@/lib/derive";
import { useFilters } from "@/lib/filters";
import { daysFor, useKey, usePulse, type Goals, type LeadsFile, type Live, type Summary } from "@/lib/pulse";
import { dayPeople, istToday, splitPeople } from "@/lib/home";
import { goalOf, inboxForms, reachedGoal, sources, trackerTotals } from "@/lib/numbers";
import { Delta, Icon } from "@/components/ui";
import { Grid, Section, Tile, Why } from "./homekit";
import { GscRank, cols2 } from "./kit";
import { IndexingSection, SiteIndexTable } from "./HomeIndex";

const ESPORTS = "esports.streamerosai.com";
const APP_SITE = "streamerosai.com";
// the same day counts the Leads page uses, so a tile and its page show the same period (and share the saved answer)
const LEAD_DAYS: Record<string, number> = { "7d": 7, "28d": 28, "3m": 90, "6m": 182, "12m": 365, "16m": 486 };
const path = (u: string) => u.replace(/^https?:\/\//, "");

interface EsportsFile { inPeriod: { n: number; verified: number | null }; feedback: { created_at: number }[]; contacts: { created_at: string }[] }

/** A number with its compare arrow (shown only when Compare is on). */
const WithDelta = ({ v, cur, prev, invert, show }: { v: string; cur: number; prev: number; invert?: boolean; show: boolean }) => (
  <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">{v}<Delta show={show} cur={cur} prev={prev} invert={invert} /></span>
);

/** Google Search Console for the range: four numbers, then the top 5 searches and top 5 pages. Read from the saved copy. */
function SearchBlock() {
  const f = useFilters();
  const g = useGSC(f.range).data;
  const a = g ? gscTotals(g, f.site, false) : null;
  const b = g ? gscTotals(g, f.site, true) : null;
  const src = `Search Console · ${g?.days ?? daysFor(f.range)} days`;
  return (
    <Section title="Google Search Console" note={f.site === "all" ? "All sites" : SITES[f.site]} id="h-search">
      <Grid>
        <Tile href="/search/" icon="search" title="Clicks" value={a && b ? <WithDelta v={n(a.clicks)} cur={a.clicks} prev={b.clicks} show={f.cmp} /> : null} sub="Clicks on your pages in Google search" src={src} />
        <Tile href="/search/" icon="search" title="Impressions" value={a && b ? <WithDelta v={n(a.impr)} cur={a.impr} prev={b.impr} show={f.cmp} /> : null} sub="Times your pages were shown in Google" src={src} />
        <Tile href="/search/" icon="search" title="Click rate" value={a && b ? <WithDelta v={`${a.ctr.toFixed(1)}%`} cur={a.ctr} prev={b.ctr} show={f.cmp} /> : null} sub="Clicks out of times shown" src={src} />
        <Tile href="/search/" icon="search" title="Average position" value={a && b ? <WithDelta v={a.pos ? a.pos.toFixed(1) : "–"} cur={a.pos} prev={b.pos} invert show={f.cmp} /> : null} sub="Lower is better; 1 is the top result" src={src} />
      </Grid>
      <div className={cols2}>
        <GscRank title="Top searches" max={5} empty="No searches in this range yet." build={(gs, site) => gscMerge(gs, site, "queries", 1).map((r) => [String(r[0]), +r[1] + +r[2] / 1e6, `${n(r[1])} ${+r[1] === 1 ? "click" : "clicks"} · ${n(r[2])} shown`])} />
        <GscRank title="Top pages" max={5} empty="No pages in this range yet." build={(gs, site) => gscMerge(gs, site, "pages", 1).map((r) => [path(String(r[0])), +r[1] + +r[2] / 1e6, `${n(r[1])} ${+r[1] === 1 ? "click" : "clicks"} · ${n(r[2])} shown`])} />
      </div>
      <Why>
        Google reports Search Console 2 to 3 days late. Turn on Compare to see each number against the {g?.days ?? daysFor(f.range)} days before.{" "}
        <Link href="/search/" className="inline-flex items-center gap-0.5 font-semibold text-brand">Every search and page<Icon name="chevron" className="h-3.5 w-3.5 -rotate-90" /></Link>
      </Why>
    </Section>
  );
}

/**
 * Home (owner's order, 30 Nov 2026), nothing else:
 *   1. Google Search Console       clicks, impressions, click rate, position, top 5 searches and pages
 *   2. Our tracker (our script)    online now, visited today, people, visits, AI visits, reached a goal, then the actions
 *   3. Not indexed in Google       the reconciled card
 *   4. Pages in Google, by site
 * Tracker numbers come from src/lib/numbers.ts, so Watch shows the same values; Watch holds all the tracker's detail.
 * The tracker's summary and goals are asked for once (no polling); only "online now" repeats, as it always has.
 */
export default function Overview() {
  const f = useFilters();
  const all = f.site === "all";
  const days = daysFor(f.range);
  const siteParam = all ? undefined : f.site;
  const params = useMemo(() => ({ days, site: siteParam }), [days, siteParam]);
  const sumQ = usePulse<Summary>("/v/summary", params);
  const sum = sumQ.data;
  const goals = usePulse<Goals>("/v/goals", params).data;
  const live = usePulse<Live>("/v/live", useMemo(() => ({ site: siteParam }), [siteParam]), { poll: 10000 }).data;

  const [keyStr] = useKey();
  const leadDays = LEAD_DAYS[f.range] ?? 365;
  const leadParams = useMemo(() => ({ days: leadDays, site: all ? "" : f.site, b: 0 }), [leadDays, f.site, all]);
  const leads = usePulse<LeadsFile>("/v/leads", leadParams, { key: keyStr, enabled: !!keyStr });
  const esSite = all || f.site === ESPORTS;
  const esOn = !!keyStr && esSite;
  const es = usePulse<EsportsFile>("/v/esports", useMemo(() => ({ days: leadDays }), [leadDays]), { key: keyStr, enabled: esOn });
  const locked = !keyStr || leads.err === "key";
  const esLocked = !keyStr || es.err === "key";

  const t = sum ? trackerTotals(sum) : null;
  const src = sum ? sources(sum) : null;
  const now = live ? splitPeople(live.status) : null;
  const today = sum ? dayPeople(sum.daily, istToday()) : null;
  const reached = reachedGoal(goals);
  const dl = goalOf(goals, "download");
  const appDl = all && goals ? goals.sites.find((s) => s.site === APP_SITE)?.byGoal.download ?? 0 : null;
  const wa = goalOf(goals, "whatsapp");
  const sends = goalOf(goals, "form");
  const forms = inboxForms(leads.data);
  const feedbackForms = leads.data ? leads.data.byForm.filter((x) => /feedback/i.test(x.form)).reduce((a, x) => a + x.n, 0) : 0;
  const since = Date.now() - leadDays * 864e5;
  const esFeedback = es.data?.feedback.length ?? 0;
  const esContacts = es.data ? es.data.contacts.filter((c) => Date.parse(c.created_at) >= since).length : 0;
  const feedback = !locked && leads.data && (!esOn || es.data) ? esFeedback + esContacts + feedbackForms : null;
  const capped = esFeedback >= 50; // the tracker sends the newest 50

  const tr = `Our tracker · ${days} days`;
  const inbox = `Form inbox · ${leadDays} days`;
  const lockSub = "Enter your key on Watch, under Every visit";

  return (
    <>
      <SearchBlock />

      <Section title="Our tracker" note={`Our own script on every site · last ${days} days${leadDays > 90 ? " (it keeps 90)" : ""}`} id="h-tracker">
        {sumQ.err && !sum && <p className="m-0 rounded-xl border border-warn/40 px-4 py-3 text-[13.5px] text-ink">Our tracker is not answering right now, so these numbers are empty.</p>}
        <Grid cols={3}>
          <Tile href="/live/" icon="live" title="Online now" value={now ? n(now.people) : null} sub="Real people on your sites this minute" src="Our tracker · live" />
          <Tile href="/watch/" icon="audience" title="Visited today" value={today ? n(today.people) : null} sub={today ? `${n(today.acted)} interacted, ${n(today.looked)} only looked` : "Real people since midnight"} src="Our tracker · today (India)" />
          <Tile href="/watch/" icon="audience" title="People" value={t ? n(t.people) : null} sub={t ? `${n(t.acted)} interacted, ${n(t.looked)} only looked` : "Real people, bots left out"} src={tr} />
          <Tile href="/watch/" icon="pages" title="Visits" value={t ? n(t.visits) : null} sub="Visits by those real people" src={tr} />
          <Tile href="/watch/" icon="sources" title="AI visits" value={src ? n(src.ai) : null} sub="From links in ChatGPT, Gemini, Perplexity and other AI" src={tr} />
          <Tile href="/watch/" icon="check" title="Reached a goal" value={reached === null ? null : n(reached)} sub={t ? `Real people who completed any goal, out of ${n(t.people)}` : "Real people who completed any goal"} src={tr} />
        </Grid>
        <h3 className="m-0 pt-1 text-[13px] font-semibold text-mute">Actions</h3>
        <Grid cols={3}>
          <Tile href="/forms/" icon="leads" title="Forms submitted" value={locked ? "Locked" : forms === null ? null : n(forms)} sub={locked ? lockSub : "Saved in your form inbox"} src={inbox} />
          <Tile href="/feedback/" icon="help" title="Feedback" value={locked ? "Locked" : feedback === null ? null : `${n(feedback)}${capped ? "+" : ""}`} sub={locked ? lockSub : esOn ? `App ${n(esFeedback)}, contact ${n(esContacts)}, forms ${n(feedbackForms)}` : "Feedback forms"} src={inbox} />
          <Tile href="/leads/" icon="audience" title="Esports sign-ups" value={!esSite ? "–" : esLocked ? "Locked" : es.data ? n(es.data.inPeriod.n) : null} sub={!esSite ? "Only Esports Hub has sign-ups" : esLocked ? lockSub : es.data ? `${n(es.data.inPeriod.verified ?? 0)} confirmed their email` : "New accounts"} src={`Esports app · ${leadDays} days`} />
          <Tile href="/watch/" icon="pages" title="Downloads" value={dl ? n(dl.n) : null} sub={appDl !== null ? `${n(appDl)} of them the streamerOS installer` : "File download clicks by real people"} src={tr} />
          <Tile href="/leads/" icon="leads" title="WhatsApp taps" value={wa ? n(wa.n) : null} sub={wa ? `${n(wa.people)} ${wa.people === 1 ? "person" : "people"}; ${n(wa.prevN)} the ${days} days before` : "Taps on a WhatsApp link"} src={tr} />
        </Grid>
        <Why>
          Our tracker leaves bots out{t?.bots ? ` (${n(t.bots)} this period)` : ""}. A goal is a form sent, a WhatsApp, email or phone tap, a download, or a click to an app store, GitHub or a product site. Forms submitted counts what reached your inbox; the tracker&apos;s count of form sends{sends ? ` (${n(sends.n)})` : ""} can be higher, because a repeated or failed send is still a send.{" "}
          <Link href="/watch/" className="font-semibold text-brand">Everything in Watch</Link>
        </Why>
      </Section>

      <IndexingSection />
      <SiteIndexTable />
    </>
  );
}
