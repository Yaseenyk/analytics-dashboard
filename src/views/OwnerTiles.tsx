"use client";

import Link from "next/link";
import { useMemo, type ReactNode } from "react";
import { SITES } from "@/lib/config";
import { useGA } from "@/lib/data";
import { group, hasGA, n, rep, sourcesAgg } from "@/lib/derive";
import { useFilters } from "@/lib/filters";
import { useKey, usePulse, type Goals, type LeadsFile, type Summary } from "@/lib/pulse";
import { ACCENT, tint, type Accent } from "@/lib/home";
import { Icon, Sk } from "@/components/ui";

// the same day counts the Leads page uses, so a tile and its page show the same period (and share the saved answer)
const DAYS: Record<string, number> = { "7d": 7, "28d": 28, "3m": 90, "6m": 182, "12m": 365, "16m": 486 };
const APP_SITE = "streamerosai.com";
const ESPORTS = "esports.streamerosai.com";

interface EsportsFile {
  inPeriod: { n: number; verified: number | null };
  feedback: { created_at: number }[];
  contacts: { created_at: string }[];
}

const AI_NAME: [RegExp, string][] = [[/chatgpt|openai/i, "ChatGPT"], [/perplexity/i, "Perplexity"], [/gemini|bard/i, "Gemini"], [/copilot/i, "Copilot"], [/claude/i, "Claude"], [/deepseek/i, "DeepSeek"], [/grok/i, "Grok"], [/meta\.ai/i, "Meta AI"]];
const aiName = (host: string) => AI_NAME.find(([re]) => re.test(host))?.[1] ?? host;

function Tile({ href, accent, icon, title, big, small, note }: { href: string; accent: Accent; icon: string; title: string; big: ReactNode; small: ReactNode; note?: string }) {
  return (
    <div style={tint(accent)} className="min-w-0">
      <Link href={href} className="tint card flex h-full min-h-[118px] flex-col !p-3.5" aria-label={`${title}: ${typeof big === "string" ? big : ""}. ${note ?? ""}`}>
        <span className="tint-ink flex items-center gap-1.5 text-[12.5px] font-semibold"><Icon name={icon} className="h-[15px] w-[15px] flex-none" /><span className="truncate">{title}</span></span>
        <span className="mt-2 text-[24px] font-semibold leading-none tracking-tight">{big}</span>
        <span className="mt-auto pt-2 text-[11.5px] leading-snug text-dim">{small}</span>
      </Link>
    </div>
  );
}
const Wait = () => <Sk w={44} h={22} />;
const Muted = ({ children }: { children: ReactNode }) => <span className="text-[15px] font-medium text-mute">{children}</span>;

/**
 * The owner's own numbers: visits from AI answers, forms, feedback, app downloads, WhatsApp taps and esports sign-ups.
 * All follow the date range and the site picker. Tracker numbers come from the summary and goals Home already loaded;
 * the form inbox and esports numbers are read once (no repeat) and only when this phone holds the key.
 */
export default function OwnerTiles({ sum, goals }: { sum: Summary | null; goals: Goals | null }) {
  const f = useFilters();
  const ga = useGA(f.range).data;
  const [keyStr] = useKey();
  const all = f.site === "all";
  const leadParams = useMemo(() => ({ days: DAYS[f.range] ?? 365, site: all ? "" : f.site, b: 0 }), [f.range, f.site, all]);
  const leads = usePulse<LeadsFile>("/v/leads", leadParams, { key: keyStr, enabled: !!keyStr });
  const esOn = !!keyStr && (all || f.site === ESPORTS);
  const esParams = useMemo(() => ({ days: DAYS[f.range] ?? 90 }), [f.range]);
  const es = usePulse<EsportsFile>("/v/esports", esParams, { key: keyStr, enabled: esOn });
  const locked = !keyStr || leads.err === "key";

  // AI answers: our tracker's arrivals from AI assistants (people only), with Google Analytics as a second opinion
  const ai = useMemo(() => {
    const pulseN = sum ? sum.kinds.filter((k) => k.ref_kind === "ai").reduce((a, k) => a + k.n, 0) : null;
    const names = sum ? sum.hosts.filter((h) => h.ref_kind === "ai").slice(0, 2).map((h) => `${aiName(h.ref_host)} ${n(h.n)}`) : [];
    const gaN = ga && hasGA(ga) ? sourcesAgg(ga, f.site).filter((x) => x.cat === "AI assistants").reduce((a, x) => a + x.sessions, 0) : null;
    return { pulseN, names, gaN };
  }, [sum, ga, f.site]);

  const goal = (g: string) => goals?.types.find((t) => t.goal === g);
  // streamerOS installer clicks: the tracker files any .exe/.msi link as a download; the app's only download links are on streamerosai.com
  const appDl = goals ? (all ? goals.sites.find((s) => s.site === APP_SITE)?.byGoal.download ?? 0 : f.site === APP_SITE ? goal("download")?.n ?? 0 : null) : undefined;

  const formsInbox = leads.data ? leads.data.bySite.reduce((a, s) => a + s.n, 0) : null;
  const formsTracker = goal("form")?.n ?? null;
  const gaLeads = ga && hasGA(ga) ? group(rep(ga, "events"), [1], f.site).find((g) => g.k[0] === "generate_lead")?.m[0] ?? 0 : null;

  const since = Date.now() - (DAYS[f.range] ?? 90) * 864e5;
  const feedbackForms = leads.data ? leads.data.byForm.filter((x) => /feedback/i.test(x.form)).reduce((a, x) => a + x.n, 0) : 0;
  const esFeedback = es.data ? es.data.feedback.length : 0;
  const esContacts = es.data ? es.data.contacts.filter((c) => Date.parse(c.created_at) >= since).length : 0;
  let feedback: number | null = null; // null: locked or still loading
  if (!locked && leads.data && (!esOn || es.data)) feedback = esFeedback + esContacts + feedbackForms;
  const capped = !!es.data && es.data.feedback.length >= 50; // the tracker sends the newest 50

  const wa = goal("whatsapp");
  const lockNote = "Unlock on the Leads page";

  return (
    <section className="space-y-2.5" aria-label="Your numbers">
      <div className="flex items-baseline justify-between gap-3 px-1"><h2 className="m-0 text-[15px] font-semibold tracking-tight">Your numbers</h2><span className="text-[12px] text-dim">{all ? "All sites" : SITES[f.site]}</span></div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Tile href="/sources/" accent={ACCENT.violet} icon="sources" title="Visits from AI answers"
          big={ai.pulseN !== null ? n(ai.pulseN) : ai.gaN !== null ? n(ai.gaN) : <Wait />}
          small={ai.pulseN !== null ? `${ai.names.length ? ai.names.join(", ") : "ChatGPT, Gemini, Perplexity…"}${ai.gaN !== null ? ` · Google Analytics ${n(ai.gaN)}` : ""}` : "Links clicked in ChatGPT, Gemini, Perplexity…"}
          note="People who clicked a link inside an AI answer. Searches inside ChatGPT itself cannot be seen." />
        <Tile href="/forms/" accent={ACCENT.cyan} icon="leads" title="Forms submitted"
          big={formsInbox !== null ? n(formsInbox) : formsTracker !== null ? n(formsTracker) : <Wait />}
          small={formsInbox !== null ? `Saved in your form inbox, all sites${gaLeads !== null ? ` · GA ${n(gaLeads)}` : ""}` : locked ? `Sends the tracker saw · ${lockNote} for the inbox` : "Loading the inbox…"} />
        <Tile href="/feedback/" accent={locked ? ACCENT.neutral : ACCENT.violet} icon="help" title="Feedback sent"
          big={locked ? <Muted>Locked</Muted> : feedback === null ? <Wait /> : `${n(feedback)}${capped ? "+" : ""}`}
          small={locked ? lockNote : esOn ? `Esports app ${n(esFeedback)}${capped ? "+" : ""} · esports contact ${n(esContacts)}${feedbackForms ? ` · forms ${n(feedbackForms)}` : ""}` : feedbackForms ? `Feedback forms ${n(feedbackForms)}` : "Only Esports Hub collects feedback"} />
        <Tile href="/watch/" accent={ACCENT.indigo} icon="pages" title="streamerOS downloads"
          big={appDl === undefined ? <Wait /> : appDl === null ? <Muted>–</Muted> : n(appDl)}
          small={appDl === null ? "Pick All sites or streamerOS" : "Installer clicks (.exe, .msi) on the download page"}
          note="Counted when a real person clicks the Windows installer link. A click, not a finished install." />
        <Tile href="/leads/" accent={ACCENT.teal} icon="leads" title="WhatsApp taps"
          big={wa ? n(wa.n) : goals ? "0" : <Wait />}
          small={wa ? `${n(wa.people)} ${wa.people === 1 ? "person" : "people"} · before: ${n(wa.prevN)}` : "Real people only"} />
        {(all || f.site === ESPORTS) && (
          <Tile href="/leads/" accent={!keyStr || es.err === "key" ? ACCENT.neutral : ACCENT.cyan} icon="audience" title="Esports sign-ups"
            big={!keyStr || es.err === "key" ? <Muted>Locked</Muted> : es.data ? n(es.data.inPeriod.n) : <Wait />}
            small={!keyStr || es.err === "key" ? lockNote : es.data ? `${n(es.data.inPeriod.verified ?? 0)} confirmed their email` : "Loading…"} />
        )}
      </div>
    </section>
  );
}
