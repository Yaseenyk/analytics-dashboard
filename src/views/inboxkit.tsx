"use client";

import type { ReactNode } from "react";

/** Date and time in India time, e.g. "30 Nov 2026, 14:05". */
export const istTime = (d: Date | number) =>
  new Date(d).toLocaleString("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", hour12: true, minute: "2-digit" }) + " IST";

/** Status colours inside the one palette: cyan new, teal replied, amber pending, rose spam; won reads as done, lost is grey. */
const TONE: Record<string, string> = {
  new: "border-brand/40 bg-brand/10 text-brand",
  replied: "border-[#2dd4bf]/40 bg-[#2dd4bf]/10 text-[#5eead4]",
  pending: "border-warn/40 bg-warn/10 text-warn",
  open: "border-warn/40 bg-warn/10 text-warn",
  won: "border-brand/40 bg-brand/20 text-ink",
  lost: "border-line2 bg-white/[.04] text-mute",
  spam: "border-bad/40 bg-bad/10 text-bad",
};
export const toneOf = (status: string) => TONE[status.toLowerCase()] ?? "border-line2 bg-white/[.04] text-mute";

export function StatusChip({ status }: { status: string }) {
  if (!status) return null;
  return <span className={`inline-flex flex-none items-center rounded-full border px-2 py-0.5 text-[11.5px] font-semibold capitalize ${toneOf(status)}`}>{status}</span>;
}

/**
 * One submission, one card, built for a 390px phone: what and where on top with the status chip at the right, the time in India
 * time, the (shortened) contact, then the message in full, wrapped. Nothing is cut off.
 */
export function SubmissionCard({ title, sub, status, at, contact, message, foot }: { title: ReactNode; sub?: ReactNode; status?: string; at: Date | number; contact?: ReactNode; message?: string; foot?: ReactNode }) {
  return (
    <li className="card !p-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[14.5px] font-semibold leading-snug text-ink [overflow-wrap:anywhere]">{title}</div>
          {sub && <div className="mt-0.5 text-[12.5px] leading-snug text-mute [overflow-wrap:anywhere]">{sub}</div>}
        </div>
        {status && <StatusChip status={status} />}
      </div>
      <div className="mt-1.5 text-[12px] text-dim">{istTime(at)}</div>
      {contact && <div className="mt-1.5 text-[13px] text-mute [overflow-wrap:anywhere]">{contact}</div>}
      {message ? <p className="m-0 mt-2 whitespace-pre-wrap text-[14px] leading-relaxed text-ink [overflow-wrap:anywhere]">{message}</p> : null}
      {foot && <div className="mt-2 text-[12px] text-dim [overflow-wrap:anywhere]">{foot}</div>}
    </li>
  );
}
