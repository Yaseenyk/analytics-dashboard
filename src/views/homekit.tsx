"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Icon, Sk } from "@/components/ui";

/**
 * The one tile used on Home and Watch: a short title that wraps (never cut off), one number, one plain line, and a small source
 * tag with the date range ("Our tracker · 28 days"). Same card surface and hairline as every other box; cyan only for the icon.
 */
export function Tile({ href, icon, title, value, sub, src, wide, tone }: {
  href?: string;
  icon?: string;
  title: string;
  /** null = still loading. A string such as "Locked" is shown smaller than a number. */
  value: ReactNode | null;
  sub: ReactNode;
  src: string;
  wide?: boolean;
  tone?: "warn" | "bad";
}) {
  const muted = typeof value === "string" && !/^[\d,.%+\-–]+$/.test(value);
  const inner = (
    <>
      <span className="flex items-start gap-1.5 text-[13px] font-medium leading-snug text-mute">
        {icon && <Icon name={icon} className="mt-[1px] h-[15px] w-[15px] flex-none text-brand" />}
        <span className="min-w-0 break-words">{title}</span>
      </span>
      <span className={`mt-2 block leading-none tracking-tight tabular-nums ${muted ? "text-[17px] font-medium text-mute" : `text-[28px] font-semibold ${tone === "bad" ? "text-bad" : tone === "warn" ? "text-warn" : "text-ink"}`}`}>
        {value === null ? <Sk w={56} h={26} /> : value}
      </span>
      <span className="mt-2 block text-[12.5px] leading-snug text-dim">{sub}</span>
      <span className="mt-auto block pt-2.5 text-[11px] leading-tight text-dim/90">{src}</span>
    </>
  );
  const cls = `card flex h-full min-w-0 flex-col !p-3.5 ${wide ? "col-span-2" : ""}`;
  return href ? <Link href={href} className={`${cls} transition-colors hover:border-line2 active:bg-card2`}>{inner}</Link> : <div className={cls}>{inner}</div>;
}

/** A section heading with an optional right-hand note. The note wraps under the title on a phone instead of being cut. */
export function Section({ title, note, children, id }: { title: string; note?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section aria-labelledby={id} className="space-y-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-1">
        <h2 id={id} className="m-0 text-[15px] font-semibold tracking-tight text-ink">{title}</h2>
        {note && <span className="text-[12px] text-dim">{note}</span>}
      </div>
      {children}
    </section>
  );
}

/** Two across on a phone, four on a wide screen. */
export const Grid = ({ children, cols = 4 }: { children: ReactNode; cols?: 2 | 3 | 4 }) => (
  // an odd last box takes the full row on a phone, so no box sits alone next to a gap
  <div className={`grid grid-cols-2 gap-2.5 max-lg:[&>*:last-child:nth-child(odd)]:col-span-2 ${cols === 4 ? "lg:grid-cols-4" : cols === 3 ? "lg:grid-cols-3" : ""}`}>{children}</div>
);

/** One plain line under a block that explains why two numbers differ. */
export const Why = ({ children }: { children: ReactNode }) => <p className="m-0 px-1 text-[12.5px] leading-snug text-dim">{children}</p>;

/**
 * A section that stays folded until tapped. Its content is only built (and its data only asked for) once it is opened, so a closed
 * section costs nothing.
 */
export function Fold({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="border-t border-line">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-[56px] w-full items-center gap-3 px-1 py-3 text-left">
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-ink">{title}</span>
          {note && <span className="mt-0.5 block text-[12.5px] leading-snug text-dim">{note}</span>}
        </span>
        <Icon name="chevron" className={`h-4 w-4 flex-none text-mute transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="space-y-4 pb-5">{children}</div>}
    </section>
  );
}
