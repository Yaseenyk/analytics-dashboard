"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { BRAND, ICONS } from "@/lib/config";
import { HelpDot } from "./Term";

export function Icon({ name, className = "h-[18px] w-[18px]" }: { name: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`${className} flex-none fill-none stroke-current`} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={ICONS[name] ?? ""} />
    </svg>
  );
}

export function useMedia(q: string): boolean {
  const [m, setM] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const f = () => setM(mq.matches);
    f();
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, [q]);
  return m;
}

/* ---- skeletons: every block draws its own while its data is on the way ---------------- */
export const Sk = ({ w = 100, h = 12, className = "" }: { w?: number | string; h?: number; className?: string }) => (
  <i className={`sk block ${className}`} style={{ width: typeof w === "number" ? `${w}%` : w, height: h }} />
);
export function SkCard({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`card ${className}`} role="status" aria-label="Loading">
      {children}
    </div>
  );
}
export const SkKpi = ({ spark = true }: { spark?: boolean }) => (
  <SkCard className="space-y-3">
    <Sk w={38} h={10} />
    <Sk w={52} h={28} />
    <Sk w={24} h={10} />
    {spark && <Sk w={100} h={26} />}
  </SkCard>
);
export const SkChart = ({ title = true }: { title?: boolean }) => (
  <SkCard>
    {title && <Sk w={30} h={14} className="mb-4" />}
    <div className="flex h-[190px] items-end gap-1.5">
      {[45, 62, 52, 70, 58, 80, 66, 90, 74, 60, 84, 70].map((h, i) => (
        <i key={i} className="sk block flex-1" style={{ height: `${h}%` }} />
      ))}
    </div>
  </SkCard>
);
export const SkTable = ({ rows = 5 }: { rows?: number }) => (
  <SkCard className="space-y-2.5">
    <Sk w={34} h={14} />
    <Sk w={100} h={34} className="!rounded-[10px]" />
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="grid grid-cols-[2fr_1fr_1fr] gap-3">
        <Sk h={12} />
        <Sk h={12} />
        <Sk h={12} />
      </div>
    ))}
  </SkCard>
);
export const SkText = () => (
  <SkCard className="space-y-2.5">
    <Sk w={28} h={14} />
    <Sk w={92} />
    <Sk w={78} />
    <Sk w={86} />
    <Sk w={64} />
  </SkCard>
);

/* ---- small pieces ----------------------------------------------------------------------- */
export function Delta({ cur, prev, invert, show }: { cur: number; prev: number; invert?: boolean; show: boolean }) {
  if (!show || !prev) return null;
  const p = (100 * (cur - prev)) / prev;
  const flat = Math.abs(p) < 1;
  const good = invert ? p < 0 : p > 0;
  const tone = flat ? "bg-white/5 text-dim" : good ? "bg-good/10 text-good" : "bg-bad/10 text-bad";
  return (
    <span className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[11.5px] font-medium ${tone}`}>
      {p > 0 ? "▲ " : p < 0 ? "▼ " : ""}
      {Math.abs(p).toFixed(0)}%
    </span>
  );
}

export function Spark({ vals, color = BRAND, id: rawId }: { vals: number[]; color?: string; id: string }) {
  if (!vals || vals.length < 2) return null;
  const id = rawId.replace(/[^a-zA-Z0-9_-]/g, ""); // a space in the id broke url(#id) and filled the area black
  const mx = Math.max(...vals) || 1;
  const mn = Math.min(...vals);
  const pts = vals.map((v, i) => `${((i * 100) / (vals.length - 1)).toFixed(1)},${(27 - (24 * (v - mn)) / (mx - mn || 1)).toFixed(1)}`);
  return (
    <svg className="mt-2.5 h-[30px] w-full" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" style={{ stopColor: color }} stopOpacity=".22" />
          <stop offset="1" style={{ stopColor: color }} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon className="fade-slow" fill={`url(#${id})`} points={`0,30 ${pts.join(" ")} 100,30`} />
      <polyline className="line-draw" pathLength={1} fill="none" style={{ stroke: color }} strokeWidth="1.6" vectorEffect="non-scaling-stroke" points={pts.join(" ")} />
    </svg>
  );
}

/** Counts a number up from zero when it first appears (and again when it changes). Keeps its suffix: 1.2k, 45.0%, 3m 20s. */
function CountUp({ value }: { value: string }) {
  const m = /^(\d[\d,]*\.?\d*)(.*)$/.exec(value);
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (!m || (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)) {
      setShown(value);
      return;
    }
    const target = parseFloat(m[1].replace(/,/g, ""));
    const dec = m[1].includes(".") ? m[1].split(".")[1].length : 0;
    const comma = m[1].includes(",") || (!m[1].includes(".") && target >= 1000);
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 900);
      const v = target * (1 - Math.pow(1 - k, 3));
      const txt = dec ? v.toFixed(dec) : comma ? Math.round(v).toLocaleString("en-US") : String(Math.round(v));
      setShown(txt + m[2]);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return <>{shown}</>;
}

export function Kpi({ title, value, delta, spark, color, id, note, help }: { title: string; value: ReactNode; delta?: ReactNode; spark?: number[]; color?: string; id: string; note?: ReactNode; help?: string }) {
  return (
    <div className="card animate-fadein !p-3.5 sm:!p-5">
      <div className="flex items-center gap-1.5 text-[12.5px] text-mute"><span className="[overflow-wrap:anywhere]">{title}</span>{help && <HelpDot k={help} />}</div>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-[24px] font-semibold leading-none tracking-tight sm:text-[26px]">{typeof value === "string" ? <CountUp value={value} /> : value}</span>
        {delta}
      </div>
      {note}
      {spark && <Spark vals={spark} color={color} id={`sp-${id}`} />}
    </div>
  );
}

export const Wait = () => <span className="mt-1.5 inline-block font-mono text-[11px] text-dim">Waiting for data</span>;

export function Empty({ msg }: { msg: string }) {
  return <div className="mt-3 rounded-xl border border-dashed border-line px-4 py-6 text-center text-[13px] text-dim">{msg}</div>;
}

export function Banner({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-3 rounded-2xl border border-warn/30 bg-transparent p-4 text-[13px] text-ink">
      <span aria-hidden="true">⏳</span>
      <span>{children}</span>
    </div>
  );
}

/** A card's explanation: the first sentence, with "More" for the rest, so the data stays near the top on a phone. */
function Note({ text }: { text: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (typeof text !== "string") return <p className="sub">{text}</p>;
  const cut = text.search(/[.!?](\s|$)/);
  const first = cut > 0 && cut < text.length - 2 ? text.slice(0, cut + 1) : text;
  if (open || first === text) return <p className="sub">{text}</p>;
  return (
    <p className="sub">
      {first}{" "}
      <button type="button" onClick={() => setOpen(true)} className="font-medium text-brand underline-offset-2 hover:underline">More</button>
    </p>
  );
}

export function Card({ title, note, extra, children, className = "", style, help }: { title?: string; note?: ReactNode; extra?: ReactNode; children: ReactNode; className?: string; style?: CSSProperties; help?: string }) {
  return (
    <section className={`card animate-fadein ${className}`} style={style}>
      {(title || extra) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="h2 flex items-center gap-2">{title}{help && <HelpDot k={help} />}</h2>}
          {extra}
        </div>
      )}
      {note && <Note text={note} />}
      {children}
    </section>
  );
}

export function ErrorCard({ what }: { what: string }) {
  return (
    <div className="card">
      <h2 className="h2">Could not load {what}</h2>
      <p className="sub">That data file is not published yet. The next refresh adds it.</p>
    </div>
  );
}
