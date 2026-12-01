"use client";

import Link from "next/link";
import { useMemo } from "react";
import { ListTools, useListTools } from "@/components/ListTools";
import { type LeadsFile, usePulse, useKey } from "@/lib/pulse";
import { useFilters } from "@/lib/filters";
import { n } from "@/lib/derive";
import { Empty, Sk } from "@/components/ui";
import { Locked } from "./FormInbox";
import { Grid, Section, Tile } from "./homekit";
import { SubmissionCard } from "./inboxkit";
import { site } from "./watchkit";

const DAYS: Record<string, number> = { "7d": 7, "28d": 28, "3m": 90, "6m": 182, "12m": 365, "16m": 486 };
/** Contact details are shown in part here; the full ones stay on the Leads page, behind the same key. */
const maskEmail = (e: string) => { const [u, d] = e.split("@"); return d ? `${u.slice(0, 2)}${u.length > 2 ? "…" : ""}@${d}` : e ? "…" : ""; };
const maskPhone = (p: string) => (p ? `…${p.replace(/\D/g, "").slice(-3)}` : "");

/** Every form sent on any site (the tracker's form inbox), newest first, one card each. Private: needs the dashboard key. Read once per open. */
export default function FormSubmissions() {
  const f = useFilters();
  const [keyStr, setKey] = useKey();
  const days = DAYS[f.range] ?? 365;
  // same address and period as the Leads page, so both share one saved answer
  const params = useMemo(() => ({ days, site: f.site === "all" ? "" : f.site, b: 0 }), [days, f.site]);
  const { data, err } = usePulse<LeadsFile>("/v/leads", params, { key: keyStr, enabled: !!keyStr });
  const lt = useListTools(data?.rows ?? null, {
    text: (r) => [r.site, r.form, r.name, r.message, r.path, r.status].join(" "),
    sorts: [{ id: "time", label: "Date", key: (r) => r.ts }, { id: "site", label: "Site", key: (r) => r.site, dir: 1 }, { id: "status", label: "Status", key: (r) => r.status, dir: 1 }],
  });
  const rows = lt.rows ?? [];
  if (!keyStr || err === "key") return <Locked setKey={setKey} wrong={err === "key"} />;
  const total = (data?.byStatus ?? []).reduce((a, x) => a + (x.status === "spam" ? 0 : x.n), 0);
  const spam = data?.byStatus.find((x) => x.status === "spam")?.n ?? 0;
  const forms = data ? new Set(data.byForm.map((x) => `${x.site}|${x.form}`)).size : 0;
  const src = `Form inbox · ${days} days`;
  return (
    <>
      <Grid cols={3}>
        <Tile icon="leads" title="Forms sent" value={data ? n(total) : null} sub="Spam left out" src={src} />
        <Tile icon="overview" title="Sites" value={data ? n(data.bySite.length) : null} sub={`${forms} different form${forms === 1 ? "" : "s"}`} src={src} />
        <Tile icon="help" title="Spam" value={data ? n(spam) : null} sub="Kept 30 days, then deleted" src={src} tone={spam ? "bad" : undefined} />
      </Grid>
      <Section title={`Every submission${data ? ` (${rows.length})` : ""}`} note="India time" id="forms-list">
        <ListTools t={lt} label="form submissions" />
        <p className="m-0 text-[12.5px] leading-snug text-dim">Email and phone are shortened here. The full details, reply buttons and notes are on <Link href="/leads/" className="font-semibold text-brand">Leads</Link>.</p>
        {!data ? (
          err ? <Empty msg="Could not reach the form inbox. Reload to try again." /> : <div className="space-y-2.5"><Sk w="100%" h={110} /><Sk w="100%" h={110} /></div>
        ) : rows.length ? (
          <ul className="scrollbox scrollbox-tall m-0 list-none space-y-2.5 p-0">
            {rows.map((r) => (
              <SubmissionCard key={r.id} title={site(r.site)} sub={r.form || "form"} status={r.status} at={r.ts}
                contact={[r.name, maskEmail(r.email), maskPhone(r.phone)].filter(Boolean).join(" · ") || "No contact details"}
                message={r.message} foot={r.path ? `Sent from ${r.path}` : undefined} />
            ))}
          </ul>
        ) : (
          <Empty msg={lt.q ? "Nothing matches that search." : "No forms sent in this period."} />
        )}
      </Section>
    </>
  );
}
