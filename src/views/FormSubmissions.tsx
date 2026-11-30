"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { type LeadsFile, usePulse, useKey } from "@/lib/pulse";
import { useFilters } from "@/lib/filters";
import { ACCENT, tint, type Accent } from "@/lib/home";
import { Card, Empty, Sk } from "@/components/ui";
import { Locked } from "./FormInbox";
import { site } from "./watchkit";

const DAYS: Record<string, number> = { "7d": 7, "28d": 28, "3m": 90, "6m": 182, "12m": 365, "16m": 486 };
const STATUS_TONE: Record<string, Accent> = { new: ACCENT.cyan, replied: ACCENT.violet, won: ACCENT.teal, lost: ACCENT.neutral, spam: ACCENT.rose };
const when = (ts: number) => new Date(ts).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
/** Contact details are shown in part here; the full ones stay on the Leads page, behind the same key. */
const maskEmail = (e: string) => { const [u, d] = e.split("@"); return d ? `${u.slice(0, 2)}${u.length > 2 ? "…" : ""}@${d}` : e ? "…" : ""; };
const maskPhone = (p: string) => (p ? `…${p.replace(/\D/g, "").slice(-3)}` : "");

/** Every form sent on any site (the tracker's form inbox), newest first. Private: needs the dashboard key. Read once per open. */
export default function FormSubmissions() {
  const f = useFilters();
  const [keyStr, setKey] = useKey();
  const [q, setQ] = useState("");
  // same address and period as the Leads page, so both share one saved answer
  const params = useMemo(() => ({ days: DAYS[f.range] ?? 365, site: f.site === "all" ? "" : f.site, b: 0 }), [f.range, f.site]);
  const { data, err } = usePulse<LeadsFile>("/v/leads", params, { key: keyStr, enabled: !!keyStr });
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (data?.rows ?? []).filter((r) => !t || [r.site, r.form, r.name, r.message, r.path, r.status].some((x) => String(x || "").toLowerCase().includes(t)));
  }, [data, q]);
  if (!keyStr || err === "key") return <Locked setKey={setKey} wrong={err === "key"} />;
  const total = (data?.byStatus ?? []).reduce((a, x) => a + (x.status === "spam" ? 0 : x.n), 0);
  const spam = data?.byStatus.find((x) => x.status === "spam")?.n ?? 0;
  const forms = data ? new Set(data.byForm.map((x) => `${x.site}|${x.form}`)).size : 0;
  const tile = (label: string, value: string, sub: string, a: Accent) => (
    <div style={tint(a)} className="min-w-0"><div className="tint card !p-3.5"><div className="tint-ink text-[12.5px] font-semibold">{label}</div><div className="mt-1.5 text-[24px] font-semibold leading-none">{value}</div><div className="mt-1.5 [overflow-wrap:anywhere] text-[11.5px] text-dim">{sub}</div></div></div>
  );
  return (
    <>
      <div className="grid grid-cols-3 gap-3">
        {tile("Forms sent", data ? String(total) : "–", "spam left out", ACCENT.cyan)}
        {tile("Sites", data ? String(data.bySite.length) : "–", `${forms} different forms`, ACCENT.violet)}
        {tile("Spam", data ? String(spam) : "–", "kept 30 days", ACCENT.rose)}
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search forms, sites, names, messages" aria-label="Search form submissions" className="min-h-11 w-full !rounded-xl" inputMode="search" />
      <Card title={`Every submission${data ? ` (${rows.length})` : ""}`} note={<>Newest first. Email and phone are shortened here; the full details, replies and notes are on <Link href="/leads/" className="text-brand underline">Leads</Link>.</>}>
        {!data ? (
          err ? <Empty msg="Could not reach the form inbox. Reload to try again." /> : <div className="mt-3 space-y-3"><Sk h={14} /><Sk h={14} /><Sk h={14} /></div>
        ) : rows.length ? (
          <ul className="m-0 mt-2 list-none divide-y divide-white/[.06] p-0">
            {rows.map((r) => {
              const a = STATUS_TONE[r.status] ?? ACCENT.cyan;
              return (
                <li key={r.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span style={tint(a)} className="tint-chip rounded-full px-2 py-0.5 text-[11.5px] font-semibold capitalize">{r.status}</span>
                    <b className="min-w-0 [overflow-wrap:anywhere] text-[14px]">{site(r.site)}</b>
                    <span className="min-w-0 [overflow-wrap:anywhere] text-[12.5px] text-mute">{r.form || "form"}</span>
                    <span className="ml-auto flex-none text-[12px] text-dim">{when(r.ts)}</span>
                  </div>
                  <div className="mt-1 text-[13px] text-mute">{[r.name, maskEmail(r.email), maskPhone(r.phone)].filter(Boolean).join(" · ") || "No contact details"}</div>
                  {r.message && <p className="m-0 mt-1 line-clamp-2 text-[13.5px] leading-relaxed text-ink">{r.message}</p>}
                  {r.path && <div className="mt-1 [overflow-wrap:anywhere] font-mono text-[11.5px] text-dim">{r.path}</div>}
                </li>
              );
            })}
          </ul>
        ) : (
          <Empty msg={q ? "Nothing matches that search." : "No forms sent in this period."} />
        )}
      </Card>
    </>
  );
}
