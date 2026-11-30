"use client";

import Link from "next/link";
import { useMemo } from "react";
import { SITES } from "@/lib/config";
import { useGSC } from "@/lib/data";
import { gscTotals, n } from "@/lib/derive";
import { useFilters } from "@/lib/filters";
import { daysFor, useKey, usePulse, type Goals, type LeadsFile, type Live, type Summary } from "@/lib/pulse";
import { dayPeople, istToday, splitPeople } from "@/lib/home";
import { goalOf, inboxForms, reachedGoal, sources, trackerTotals } from "@/lib/numbers";
import { Grid, Section, Tile, Why } from "./homekit";
import { IndexingSection, SiteIndexTable } from "./HomeIndex";

const ESPORTS = "esports.streamerosai.com";
const APP_SITE = "streamerosai.com";
// the same day counts the Leads page uses, so a tile and its page show the same period (and share the saved answer)
const LEAD_DAYS: Record<string, number> = { "7d": 7, "28d": 28, "3m": 90, "6m": 182, "12m": 365, "16m": 486 };

interface EsportsFile { inPeriod: { n: number; verified: number | null }; feedback: { created_at: number }[]; contacts: { created_at: string }[] }

/**
 * Home, built for a phone and for exact numbers (owner's brief, 30 Nov 2026). Four blocks, nothing else:
 *   1. Today        real people now, real people today          (our tracker)
 *   2. This period  people, visits, Google clicks, AI visits     (our tracker; Google clicks from Search Console)
 *   3. Your actions reached a goal, forms, feedback, sign-ups, downloads, WhatsApp
 *   4. Google indexing, reconciled, with the per-site table
 * Every number comes from src/lib/numbers.ts, so Watch shows the same value. Google Analytics is not used here.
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
  const gsc = useGSC(f.range).data;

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
  const clicks = gsc ? gscTotals(gsc, f.site, false).clicks : null;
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
  const where = all ? "All sites" : SITES[f.site];
  const lockSub = "Enter your key on the Leads page";

  return (
    <>
      {sumQ.err && !sum && <p className="m-0 rounded-xl border border-warn/40 px-4 py-3 text-[13.5px] text-ink">Our tracker is not answering right now, so the visitor numbers are empty. Search Console and indexing still show.</p>}

      <Section title="Today" note={where} id="h-today">
        <Grid cols={2}>
          <Tile href="/live/" icon="live" title="Online now" value={now ? n(now.people) : null} sub="Real people on your sites this minute" src="Our tracker · live" />
          <Tile href="/watch/" icon="audience" title="Visited today" value={today ? n(today.people) : null} sub={today ? `${n(today.acted)} interacted, ${n(today.looked)} only looked` : "Real people since midnight"} src="Our tracker · today (India)" />
        </Grid>
      </Section>

      <Section title={`Last ${days} days`} note={leadDays > 90 ? "The tracker keeps 90 days" : where} id="h-period">
        <Grid>
          <Tile href="/watch/" icon="audience" title="People" value={t ? n(t.people) : null} sub={t ? `${n(t.acted)} interacted, ${n(t.looked)} only looked` : "Real people, bots left out"} src={tr} />
          <Tile href="/watch/" icon="pages" title="Visits" value={t ? n(t.visits) : null} sub="Visits by those real people" src={tr} />
          <Tile href="/search/" icon="search" title="Google clicks" value={clicks === null ? null : n(clicks)} sub="Clicks on your pages in Google search" src={`Search Console · ${gsc?.days ?? days} days`} />
          <Tile href="/watch/" icon="sources" title="AI visits" value={src ? n(src.ai) : null} sub="From links in ChatGPT, Gemini, Perplexity and other AI" src={tr} />
        </Grid>
        <Why>
          People, visits and AI visits are from our own tracker, which leaves bots out{t?.bots ? ` (${n(t.bots)} this period)` : ""}. Google Analytics counts bots and every device, so its numbers are higher; they are on{" "}
          <Link href="/visitors/" className="font-medium text-brand">All visitor numbers</Link>. Search Console runs 2 to 3 days behind.
        </Why>
      </Section>

      <Section title="Your actions" note={`Last ${days} days`} id="h-actions">
        <Grid cols={3}>
          <Tile href="/watch/" icon="check" title="Reached a goal" value={reached === null ? null : n(reached)} sub={t ? `Real people who completed any goal, out of ${n(t.people)}` : "Real people who completed any goal"} src={tr} />
          <Tile href="/forms/" icon="leads" title="Forms submitted" value={locked ? "Locked" : forms === null ? null : n(forms)} sub={locked ? lockSub : "Saved in your form inbox"} src={inbox} />
          <Tile href="/feedback/" icon="help" title="Feedback" value={locked ? "Locked" : feedback === null ? null : `${n(feedback)}${capped ? "+" : ""}`} sub={locked ? lockSub : esOn ? `App ${n(esFeedback)}, contact ${n(esContacts)}, forms ${n(feedbackForms)}` : "Feedback forms"} src={inbox} />
          <Tile href="/leads/" icon="audience" title="Esports sign-ups" value={!esSite ? "–" : esLocked ? "Locked" : es.data ? n(es.data.inPeriod.n) : null} sub={!esSite ? "Only Esports Hub has sign-ups" : esLocked ? lockSub : es.data ? `${n(es.data.inPeriod.verified ?? 0)} confirmed their email` : "New accounts"} src={`Esports app · ${leadDays} days`} />
          <Tile href="/watch/" icon="pages" title="Downloads" value={dl ? n(dl.n) : null} sub={appDl !== null ? `${n(appDl)} of them the streamerOS installer` : "File download clicks by real people"} src={tr} />
          <Tile href="/leads/" icon="leads" title="WhatsApp taps" value={wa ? n(wa.n) : null} sub={wa ? `${n(wa.people)} ${wa.people === 1 ? "person" : "people"}; ${n(wa.prevN)} the ${days} days before` : "Taps on a WhatsApp link"} src={tr} />
        </Grid>
        <Why>
          A goal is a form sent, a WhatsApp, email or phone tap, a download, or a click to an app store, GitHub or a product site. Forms submitted counts what reached your inbox; the tracker&apos;s own count of form sends{sends ? ` (${n(sends.n)})` : ""} is in Watch under Goals and can be higher, because a repeated or failed send is still a send.
        </Why>
      </Section>

      <IndexingSection />
      <SiteIndexTable />
    </>
  );
}
