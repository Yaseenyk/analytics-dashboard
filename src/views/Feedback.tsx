"use client";

import { useMemo } from "react";
import { type LeadsFile, usePulse, useKey } from "@/lib/pulse";
import { useFilters } from "@/lib/filters";
import Boundary from "@/components/Boundary";
import { Card } from "@/components/ui";
import { EsportsCard } from "./EsportsCard";
import { Locked } from "./FormInbox";
import { site } from "./watchkit";

const DAYS: Record<string, number> = { "7d": 7, "28d": 28, "3m": 90, "6m": 182, "12m": 365, "16m": 486 };
const ESPORTS = "esports.streamerosai.com";
const when = (ts: number) => new Date(ts).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

/**
 * Everything people sent from inside the apps: Esports Hub's report button and contact form (its own database), plus any site
 * form named "feedback" in the form inbox. Private: needs the dashboard key. Read once per open, no repeat.
 */
export default function Feedback() {
  const f = useFilters();
  const [keyStr, setKey] = useKey();
  const params = useMemo(() => ({ days: DAYS[f.range] ?? 365, site: f.site === "all" ? "" : f.site, b: 0 }), [f.range, f.site]);
  const { data, err } = usePulse<LeadsFile>("/v/leads", params, { key: keyStr, enabled: !!keyStr });
  if (!keyStr || err === "key") return <Locked setKey={setKey} wrong={err === "key"} />;
  const forms = (data?.rows ?? []).filter((r) => /feedback/i.test(r.form));
  const esports = f.site === "all" || f.site === ESPORTS;
  return (
    <>
      {esports ? <Boundary label="Esports feedback"><EsportsCard part="feedback" /></Boundary> : <Card title="Esports Hub feedback"><p className="sub mt-2">Only Esports Hub has an in-app feedback button. Pick All sites or Esports Hub to see it.</p></Card>}
      <Card title="Feedback forms on the sites" note="Forms in the form inbox whose name says feedback. Newest first.">
        {forms.length ? (
          <ul className="m-0 mt-2 list-none divide-y divide-white/[.06] p-0">
            {forms.map((r) => (
              <li key={r.id} className="py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-white/[.07] px-2 py-0.5 text-[11.5px] font-semibold capitalize text-mute">{r.status}</span>
                  <b className="text-[14px]">{site(r.site)}</b>
                  <span className="min-w-0 [overflow-wrap:anywhere] font-mono text-[12px] text-dim">{r.path}</span>
                  <span className="ml-auto flex-none text-[12px] text-dim">{when(r.ts)}</span>
                </div>
                <p className="m-0 mt-1.5 whitespace-pre-wrap text-[14px] leading-relaxed text-ink">{r.message || "(no message)"}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="sub mt-2">{data ? "No site form named feedback has been sent in this period. Site contact forms are on Form submissions." : "Loading…"}</p>
        )}
      </Card>
    </>
  );
}
