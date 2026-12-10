"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ListTools, useListTools } from "@/components/ListTools";
import { Icon, Sk } from "@/components/ui";
import { SITES } from "@/lib/config";
import { n } from "@/lib/derive";
import { useFilters } from "@/lib/filters";
import { type Lead, type LeadStatus, type LeadsFile, pulsePost, regionName as regionOf, usePulse, useKey } from "@/lib/pulse";
import { Locked } from "./FormInbox";
import { istTime } from "./inboxkit";
import { KIND_LABEL } from "./watchkit";

/**
 * Leads (owner, 10 Dec 2026: "a full-fledged dashboard for a lead generator"). One place for everyone who showed intent:
 *   Overview   contact forms, waiting for a reply, résumé downloads, app (beta) downloads, other files, contact taps
 *   Forms      every contact form with one-tap copy, email, WhatsApp, call, status and a private note
 *   Downloads  every file a real person downloaded (résumé, app installers, other files), with where they came from
 *   Taps       every email, phone and WhatsApp tap
 * Forms come from the form inbox (/v/leads); downloads and taps from the tracker (/v/moments, last 90 days). Both need the key.
 */

const LEAD_DAYS: Record<string, number> = { "7d": 7, "28d": 28, "3m": 90, "6m": 182, "12m": 365, "16m": 486 };
const STATUS: { id: LeadStatus; label: string; tone: string }[] = [
  { id: "new", label: "New", tone: "bg-brand/15 text-brand" },
  { id: "replied", label: "Replied", tone: "bg-[rgb(var(--purple-rgb)/.16)] text-[var(--purple-ink)]" },
  { id: "won", label: "Won", tone: "bg-good/15 text-good" },
  { id: "lost", label: "Lost", tone: "bg-fg/[.08] text-dim" },
  { id: "spam", label: "Spam", tone: "bg-bad/15 text-bad" },
];
const toneOf = (s: LeadStatus) => STATUS.find((x) => x.id === s)?.tone ?? STATUS[0]!.tone;
const siteName = (h: string) => SITES[h] ?? h;

export interface Moment {
  ts: number; site: string; path: string; kind: string; label: string; href: string; sid: string;
  country: string; device: string; browser: string; os: string; ref_host: string; ref_kind: string; landing: string;
  utm_source: string; utm_campaign: string; status: string;
}
export type MomentType = "resume" | "app" | "file" | "email" | "phone" | "whatsapp";
/** What a tracked moment was: a résumé, an app installer (the betas), another file, or a contact tap. */
export function typeOf(m: Pick<Moment, "kind" | "label" | "href">): MomentType {
  if (m.kind === "mail") return "email";
  if (m.kind === "tel") return "phone";
  if (m.kind === "out") return "whatsapp";
  const f = `${m.label} ${m.href}`;
  if (/resume|résumé|\bcv\b|curriculum/i.test(f)) return "resume";
  if (/\.(exe|msi|dmg|pkg|apk|aab|appimage|deb|rpm)(\?|$|\s)/i.test(f) || /setup|installer|download for (windows|android|mac)/i.test(m.label)) return "app";
  return "file";
}
export const fileOf = (href: string) => decodeURIComponent((href.split(/[?#]/)[0] || "").split("/").pop() || href);
const from = (host: string, kind: string) => (host ? host.replace(/^www\./, "") : KIND_LABEL[kind] ?? (kind === "direct" ? "Typed or saved" : kind || "Unknown"));

/** Rows to a CSV the browser downloads. */
function downloadCsv(name: string, head: string[], rows: (string | number)[][]) {
  const cell = (v: string | number) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const blob = new Blob([[head, ...rows].map((r) => r.map(cell).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function CopyBtn({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* the text is selectable below */ } }}
      aria-label={`Copy ${label}`} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-fg/[.06] px-3 text-[12.5px] font-semibold text-ink hover:bg-fg/[.1]">
      <Icon name={done ? "check" : "pages"} className="h-3.5 w-3.5" />{done ? "Copied" : "Copy"}
    </button>
  );
}
const ACT = "inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-brand/15 px-3 text-[12.5px] font-semibold text-brand hover:bg-brand/25";

function Part({ id, title, note, right, children }: { id: string; title: string; note?: ReactNode; right?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <h2 id={`${id}-h`} className="label m-0 text-dim">{title}</h2>
          {note && <p className="m-0 mt-1 text-[12.5px] leading-snug text-dim">{note}</p>}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}
function Stat({ label, value, sub, tone = "text-ink", href }: { label: string; value: ReactNode; sub: string; tone?: string; href?: string }) {
  const inner = (
    <>
      <p className="label m-0 whitespace-nowrap text-brand">{label}</p>
      <div className={`mt-2.5 flex h-[30px] items-center text-[30px] font-black leading-none tabular-nums ${tone}`}>{value}</div>
      <p className="m-0 mt-2 line-clamp-2 min-h-[2.8em] text-[12.5px] leading-[1.4] text-dim">{sub}</p>
    </>
  );
  return href ? <a href={href} className="card flex flex-col !rounded-[22px] !p-4 transition-colors hover:border-line2">{inner}</a> : <div className="card flex flex-col !rounded-[22px] !p-4">{inner}</div>;
}

/* ------------------------------------------------------------------ one contact form ------------------------------------- */

function LeadCard({ l, keyStr, onChange }: { l: Lead; keyStr: string; onChange: () => void }) {
  const [open, setOpen] = useState(l.status === "new");
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState(l.note);
  const save = async (body: { status?: LeadStatus; note?: string }) => { setBusy(true); await pulsePost("/v/leads/update", { id: l.id, ...body }, keyStr); setBusy(false); onChange(); };
  const wa = (l.phone || "").replace(/[^\d]/g, "");
  const subject = encodeURIComponent(`Re: your message on ${siteName(l.site)}`);
  return (
    <li className="card !rounded-[22px] !p-0">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-start gap-3 p-4 text-left">
        <span className="grid h-10 w-10 flex-none place-items-center rounded-full bg-brand/15 text-[15px] font-bold text-brand">{(l.name || l.email || "?").trim().charAt(0).toUpperCase()}</span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <b className="text-[15px] font-bold text-ink [overflow-wrap:anywhere]">{l.name || l.email || "No name"}</b>
            <span className={`rounded-full px-2 py-0.5 text-[11.5px] font-bold ${toneOf(l.status)}`}>{STATUS.find((x) => x.id === l.status)?.label}</span>
          </span>
          <span className="mt-0.5 block text-[12.5px] text-dim">{siteName(l.site)} · {l.form || "form"} · {istTime(l.ts)}</span>
          {!open && l.message && <span className="mt-1 block truncate text-[13px] text-mute">{l.message}</span>}
        </span>
        <Icon name="chevron" className={`mt-1 h-4 w-4 flex-none text-dim transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="space-y-3.5 border-t border-line p-4">
          {l.email && (
            <div>
              <p className="m-0 text-[12px] text-dim">Email</p>
              <p className="m-0 mt-0.5 select-all break-all text-[14.5px] font-semibold text-ink">{l.email}</p>
              <div className="mt-2 flex flex-wrap gap-2"><CopyBtn text={l.email} label="email" /><a className={ACT} href={`mailto:${l.email}?subject=${subject}`}>Email</a></div>
            </div>
          )}
          {l.phone && (
            <div>
              <p className="m-0 text-[12px] text-dim">Phone</p>
              <p className="m-0 mt-0.5 select-all whitespace-nowrap text-[14.5px] font-semibold tabular-nums text-ink">{l.phone}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <CopyBtn text={l.phone} label="phone" />
                {wa.length >= 10 && <a className={ACT} href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
                <a className={ACT} href={`tel:${l.phone.replace(/\s/g, "")}`}>Call</a>
              </div>
            </div>
          )}
          {l.message ? (
            <div className="rounded-xl bg-fg/[.04] p-3.5">
              <p className="m-0 whitespace-pre-wrap text-[14px] leading-relaxed text-ink">{l.message}</p>
              <div className="mt-2.5"><CopyBtn text={l.message} label="message" /></div>
            </div>
          ) : <p className="m-0 text-[13px] text-dim">No message, only contact details.</p>}
          <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-2 text-[12.5px] sm:grid-cols-4">
            <div><dt className="text-dim">Sent from</dt><dd className="m-0 text-ink [overflow-wrap:anywhere]">{l.path || "/"}</dd></div>
            <div><dt className="text-dim">Came from</dt><dd className="m-0 text-ink [overflow-wrap:anywhere]">{from(l.ref_host, l.ref_kind)}</dd></div>
            <div><dt className="text-dim">Landed on</dt><dd className="m-0 text-ink [overflow-wrap:anywhere]">{l.landing || "–"}</dd></div>
            <div><dt className="text-dim">Country</dt><dd className="m-0 text-ink">{l.country ? regionOf(l.country) : "–"}</dd></div>
            {Object.entries(l.extra || {}).map(([k, v]) => <div key={k}><dt className="text-dim">{k.charAt(0).toUpperCase() + k.slice(1)}</dt><dd className="m-0 text-ink [overflow-wrap:anywhere]">{v}</dd></div>)}
          </dl>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Status">
            {STATUS.map((x) => (
              <button key={x.id} type="button" disabled={busy || x.id === l.status} onClick={() => save({ status: x.id })} aria-pressed={x.id === l.status}
                className={`min-h-9 rounded-lg px-3 text-[12.5px] font-semibold ${x.id === l.status ? x.tone : "bg-fg/[.05] text-mute hover:text-ink"}`}>{x.label}</button>
            ))}
          </div>
          <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); save({ note: text }); }}>
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Private note: what you replied, next step" aria-label="Private note" className="min-h-10 min-w-0 flex-1 !rounded-xl" />
            <button type="submit" disabled={busy || text === l.note} className="min-h-10 rounded-xl bg-fg/[.08] px-4 text-[13px] font-semibold text-ink disabled:opacity-40">Save note</button>
          </form>
        </div>
      )}
    </li>
  );
}

/* --------------------------------------------------------------------- the page ------------------------------------------ */

const TYPE_LABEL: Record<MomentType, string> = { resume: "Résumé", app: "App (beta)", file: "Other file", email: "Email tap", phone: "Phone tap", whatsapp: "WhatsApp tap" };

export default function LeadHub() {
  const f = useFilters();
  const [keyStr, setKey] = useKey();
  const [bump, setBump] = useState(0);
  const all = f.site === "all";
  const leadDays = LEAD_DAYS[f.range] ?? 90;
  const mDays = Math.min(90, leadDays);
  const leads = usePulse<LeadsFile>("/v/leads", useMemo(() => ({ days: leadDays, site: all ? "" : f.site, b: bump }), [leadDays, all, f.site, bump]), { key: keyStr, enabled: !!keyStr });
  const mom = usePulse<Moment[]>("/v/moments", useMemo(() => ({ days: mDays, site: all ? undefined : f.site }), [mDays, all, f.site]), { key: keyStr, enabled: !!keyStr });

  const [show, setShow] = useState<LeadStatus | "open" | "all">("open");
  const formRows = useMemo(() => {
    const r = leads.data?.rows ?? null;
    if (!r) return null;
    return show === "all" ? r : show === "open" ? r.filter((x) => x.status === "new" || x.status === "replied") : r.filter((x) => x.status === show);
  }, [leads.data, show]);
  const ft = useListTools(formRows, {
    text: (l) => [l.name, l.email, l.phone, l.message, l.site, l.form, l.path, l.note, l.ref_host].join(" "),
    sorts: [{ id: "time", label: "Date", key: (l) => l.ts }, { id: "name", label: "Name", key: (l) => l.name || l.email || "", dir: 1 }, { id: "site", label: "Site", key: (l) => siteName(l.site), dir: 1 }],
  });

  const typed = useMemo(() => (mom.data ?? []).map((m) => ({ ...m, type: typeOf(m), file: fileOf(m.href) })), [mom.data]);
  const [dlTab, setDlTab] = useState<"resume" | "app" | "file">("resume");
  const dlRows = useMemo(() => (mom.data ? typed.filter((m) => m.type === dlTab) : null), [typed, dlTab, mom.data]);
  const dt = useListTools(dlRows, {
    text: (m) => [m.file, m.label, siteName(m.site), m.path, m.ref_host, m.landing, m.country, m.device, m.browser].join(" "),
    sorts: [{ id: "time", label: "Date", key: (m) => m.ts }, { id: "file", label: "File", key: (m) => m.file, dir: 1 }, { id: "from", label: "Came from", key: (m) => from(m.ref_host, m.ref_kind), dir: 1 }],
  });
  const tapRows = useMemo(() => (mom.data ? typed.filter((m) => m.type === "email" || m.type === "phone" || m.type === "whatsapp") : null), [typed, mom.data]);
  const tt = useListTools(tapRows, {
    text: (m) => [m.type, m.href, siteName(m.site), m.path, m.ref_host].join(" "),
    sorts: [{ id: "time", label: "Date", key: (m) => m.ts }, { id: "type", label: "Kind", key: (m) => m.type, dir: 1 }],
  });

  if (!keyStr || leads.err === "key" || mom.err === "key") return <Locked setKey={setKey} wrong={leads.err === "key" || mom.err === "key"} />;

  const count = (s: LeadStatus) => leads.data?.byStatus.find((x) => x.status === s)?.n ?? 0;
  const forms = (leads.data?.byStatus ?? []).reduce((a, x) => a + (x.status === "spam" ? 0 : x.n), 0);
  const nOf = (t: MomentType) => typed.filter((m) => m.type === t).length;
  const taps = nOf("email") + nOf("phone") + nOf("whatsapp");
  const v = (x: number, ready: unknown) => (ready ? n(x) : <Sk w={40} h={26} />);
  const appFiles = [...new Set(typed.filter((m) => m.type === "app").map((m) => m.file))];
  const latest = typed.slice(0, 6);

  return (
    <>
      <Part id="overview" title={leadDays === mDays ? `Overview · last ${leadDays} days` : `Overview · forms ${leadDays} days, downloads ${mDays}`}>
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-3">
          <Stat label="Contact forms" value={v(forms, leads.data)} sub={leads.data ? `${n(count("won"))} won · ${n(count("spam"))} spam left out` : "Saved in your form inbox"} href="#forms" />
          <Stat label="Waiting for you" value={v(count("new"), leads.data)} tone={count("new") ? "text-warn" : "text-ink"} sub="New forms you have not replied to" href="#forms" />
          <Stat label="Résumé downloads" value={v(nOf("resume"), mom.data)} sub="Real people, your own visits left out" href="#downloads" />
          <Stat label="Beta downloads" value={v(nOf("app"), mom.data)} sub={appFiles.length ? appFiles.slice(0, 2).join(", ") : "App installers (Windows, Android)"} href="#downloads" />
          <Stat label="Other files" value={v(nOf("file"), mom.data)} sub="PDFs and samples from the sites" href="#downloads" />
          <Stat label="Contact taps" value={v(taps, mom.data)} sub={mom.data ? `${n(nOf("email"))} email · ${n(nOf("phone"))} phone · ${n(nOf("whatsapp"))} WhatsApp` : "Email, phone and WhatsApp taps"} href="#taps" />
        </div>
        {latest.length > 0 && (
          <div className="card !rounded-[22px] !p-4">
            <p className="label m-0 text-dim">Latest activity</p>
            <ul className="m-0 mt-2 list-none p-0">
              {latest.map((m, i) => (
                <li key={i} className="flex items-start gap-3 border-t border-line py-2.5 first:border-t-0">
                  <span className={`mt-0.5 w-[86px] flex-none rounded-full px-2 py-0.5 text-center text-[11.5px] font-bold ${m.type === "resume" ? "bg-brand/15 text-brand" : m.type === "app" ? "bg-[rgb(var(--purple-rgb)/.16)] text-[var(--purple-ink)]" : "bg-fg/[.07] text-mute"}`}>{TYPE_LABEL[m.type]}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-all text-[13.5px] font-semibold text-ink">{m.type === "email" || m.type === "phone" || m.type === "whatsapp" ? siteName(m.site) : m.file}</span>
                    <span className="mt-0.5 block text-[12px] text-dim">{siteName(m.site)} · from {from(m.ref_host, m.ref_kind)} · {istTime(m.ts)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Part>

      <Part id="forms" title="Contact forms" note="Tap a person to copy their email or phone, reply, set a status and keep a private note."
        right={leads.data && <button type="button" onClick={() => downloadCsv("contact-forms.csv", ["Received", "Site", "Form", "Status", "Name", "Email", "Phone", "Message", "Page", "Came from", "Country", "Note"], (ft.rows ?? []).map((l) => [new Date(l.ts).toISOString(), siteName(l.site), l.form, l.status, l.name, l.email, l.phone, l.message, l.path, from(l.ref_host, l.ref_kind), l.country, l.note]))} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-fg/[.06] px-3 text-[12.5px] font-semibold text-ink">Export CSV</button>}>
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto" role="group" aria-label="Show">
          {([["open", "Open", count("new") + count("replied")], ...STATUS.map((x) => [x.id, x.label, count(x.id)]), ["all", "All", (leads.data?.rows ?? []).length]] as [typeof show, string, number][]).map(([id, lab, c]) => (
            <button key={id} type="button" aria-pressed={show === id} onClick={() => setShow(id)} className={`min-h-9 flex-none rounded-full border px-3.5 text-[13px] font-semibold ${show === id ? "border-brand/40 bg-brand/10 text-brand" : "border-line bg-card text-mute"}`}>{lab} <span className="tabular-nums opacity-80">{c}</span></button>
          ))}
        </div>
        <ListTools t={ft} label="contact forms" />
        {!leads.data ? <div className="space-y-2.5"><Sk w="100%" h={84} /><Sk w="100%" h={84} /></div>
          : (ft.rows ?? []).length === 0 ? <p className="m-0 text-[13.5px] text-dim">{ft.q ? "Nobody matches that search." : "No contact forms here in this period."}</p>
          : <ul className="scrollbox scrollbox-tall m-0 list-none space-y-2.5 p-0">{(ft.rows ?? []).map((l) => <LeadCard key={l.id} l={l} keyStr={keyStr} onChange={() => setBump((b) => b + 1)} />)}</ul>}
      </Part>

      <Part id="downloads" title={`Downloads · last ${mDays} days`} note="Every file a real person downloaded, and where that visit came from. Downloads are anonymous: no name or email."
        right={mom.data && <button type="button" onClick={() => downloadCsv(`downloads-${dlTab}.csv`, ["Time", "Kind", "File", "Site", "Page", "Came from", "Landed on", "Country", "Device"], (dt.rows ?? []).map((m) => [new Date(m.ts).toISOString(), TYPE_LABEL[m.type], m.file, siteName(m.site), m.path, from(m.ref_host, m.ref_kind), m.landing, m.country, `${m.device} ${m.browser}`]))} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-fg/[.06] px-3 text-[12.5px] font-semibold text-ink">Export CSV</button>}>
        <div className="flex rounded-2xl bg-fg/[.06] p-1" role="group" aria-label="Which downloads">
          {(["resume", "app", "file"] as const).map((k) => (
            <button key={k} type="button" aria-pressed={dlTab === k} onClick={() => setDlTab(k)} className={`min-h-10 flex-1 rounded-xl text-[13px] font-bold ${dlTab === k ? "bg-card text-ink shadow-[var(--shadow)] [html:not(.light)_&]:bg-[#eeeeff] [html:not(.light)_&]:text-[#0c0a24]" : "text-mute"}`}>{TYPE_LABEL[k]} <span className="tabular-nums opacity-70">{nOf(k)}</span></button>
          ))}
        </div>
        <ListTools t={dt} label="downloads" />
        <MomentList rows={dt.rows} loading={!mom.data} empty={dt.q ? "Nothing matches that search." : `No ${TYPE_LABEL[dlTab].toLowerCase()} downloads in this period.`} />
      </Part>

      <Part id="taps" title={`Contact taps · last ${mDays} days`} note="Someone tapped your email, phone number or a WhatsApp link. They may or may not have sent the message.">
        <ListTools t={tt} label="contact taps" />
        <MomentList rows={tt.rows} loading={!mom.data} empty={tt.q ? "Nothing matches that search." : "No email, phone or WhatsApp taps in this period."} />
      </Part>
    </>
  );
}

function MomentList({ rows, loading, empty }: { rows: (Moment & { type: MomentType; file: string })[] | null; loading: boolean; empty: string }) {
  if (loading || !rows) return <div className="space-y-2.5"><Sk w="100%" h={64} /><Sk w="100%" h={64} /></div>;
  if (!rows.length) return <p className="m-0 text-[13.5px] text-dim">{empty}</p>;
  return (
    <ul className="card scrollbox m-0 list-none !rounded-[22px] !py-1.5 px-4">
      {rows.map((m, i) => {
        const contact = m.type === "email" || m.type === "phone" || m.type === "whatsapp";
        const target = contact ? m.href.replace(/^mailto:|^tel:/, "").split("?")[0] : m.file;
        return (
          <li key={`${m.ts}-${i}`} className="border-t border-line py-3 first:border-t-0">
            <div className="flex items-start gap-3">
              <span className="min-w-0 flex-1">
                <b className="block text-[14px] font-semibold text-ink [overflow-wrap:anywhere]">{contact ? `${TYPE_LABEL[m.type]}: ${target}` : m.file}</b>
                <span className="mt-0.5 block text-[12.5px] text-dim">{siteName(m.site)} {m.path} · {istTime(m.ts)}</span>
                <span className="mt-0.5 block text-[12.5px] text-mute">From {from(m.ref_host, m.ref_kind)}{m.landing && m.landing !== m.path ? `, landed on ${m.landing}` : ""} · {m.country ? regionOf(m.country) : "Unknown country"} · {m.device}, {m.browser}</span>
              </span>
              <CopyBtn text={contact ? target : m.href} label={contact ? "contact" : "file link"} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
