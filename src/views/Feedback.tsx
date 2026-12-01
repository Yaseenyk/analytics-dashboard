"use client";

import { ListTools, useListTools } from "@/components/ListTools";
import { useMemo } from "react";
import { type LeadsFile, usePulse, useKey } from "@/lib/pulse";
import { useFilters } from "@/lib/filters";
import Boundary from "@/components/Boundary";
import { Empty } from "@/components/ui";
import { EsportsCard } from "./EsportsCard";
import { Locked } from "./FormInbox";
import { Section } from "./homekit";
import { SubmissionCard } from "./inboxkit";
import { site } from "./watchkit";

const DAYS: Record<string, number> = { "7d": 7, "28d": 28, "3m": 90, "6m": 182, "12m": 365, "16m": 486 };
const ESPORTS = "esports.streamerosai.com";

/**
 * Everything people sent from inside the apps: Esports Hub's report button and contact form (its own database), plus any site
 * form named "feedback" in the form inbox. One card per message. Private: needs the dashboard key. Read once per open, no repeat.
 */
export default function Feedback() {
  const f = useFilters();
  const [keyStr, setKey] = useKey();
  const params = useMemo(() => ({ days: DAYS[f.range] ?? 365, site: f.site === "all" ? "" : f.site, b: 0 }), [f.range, f.site]);
  const { data, err } = usePulse<LeadsFile>("/v/leads", params, { key: keyStr, enabled: !!keyStr });
  const lt = useListTools((data?.rows ?? []).filter((r) => /feedback/i.test(r.form)), {
    text: (r) => [r.site, r.form, r.message, r.path, r.status].join(" "),
    sorts: [{ id: "time", label: "Date", key: (r) => r.ts }, { id: "site", label: "Site", key: (r) => r.site, dir: 1 }],
  });
  if (!keyStr || err === "key") return <Locked setKey={setKey} wrong={err === "key"} />;
  const forms = lt.rows ?? [];
  const esports = f.site === "all" || f.site === ESPORTS;
  return (
    <>
      {esports ? <Boundary label="Esports feedback"><EsportsCard part="feedback" /></Boundary> : (
        <Section title="Esports Hub app"><p className="m-0 text-[13.5px] text-mute">Only Esports Hub has an in-app feedback button. Pick All sites or Esports Hub to see it.</p></Section>
      )}
      <Section title="Feedback forms on the sites" note="Form inbox" id="fb-forms">
        <ListTools t={lt} label="feedback" />
        {forms.length ? (
          <ul className="scrollbox scrollbox-tall m-0 list-none space-y-2.5 p-0">
            {forms.map((r) => <SubmissionCard key={r.id} title={site(r.site)} sub={r.form} status={r.status} at={r.ts} message={r.message || "(no message)"} foot={r.path ? `Sent from ${r.path}` : undefined} />)}
          </ul>
        ) : (
          <Empty msg={data ? "No site form named feedback was sent in this period. Site contact forms are on Form submissions." : "Loading…"} />
        )}
      </Section>
    </>
  );
}
