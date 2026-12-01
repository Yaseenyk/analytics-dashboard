"use client";

import { useMemo, useState } from "react";
import { Icon } from "./ui";

/**
 * Search, sort and direction for any list (owner, 2 Dec 2026: "every list should have search, filter, sort, asc and desc").
 * One row: a search box, a sort picker and an up/down button. The list itself stays as it was; `useListTools` filters and
 * sorts its rows.
 */
export interface SortOption<T> { id: string; label: string; key: (r: T) => string | number; dir?: 1 | -1 }

export function useListTools<T>(rows: T[] | null | undefined, opts: { text: (r: T) => string; sorts: SortOption<T>[] }) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState(opts.sorts[0]?.id ?? "");
  const first = opts.sorts.find((s) => s.id === sort);
  const [dir, setDir] = useState<1 | -1>(first?.dir ?? -1);
  const pick = (id: string) => { setSort(id); setDir(opts.sorts.find((s) => s.id === id)?.dir ?? -1); };
  const out = useMemo(() => {
    if (!rows) return null;
    const t = q.trim().toLowerCase();
    const list = t ? rows.filter((r) => opts.text(r).toLowerCase().includes(t)) : rows.slice();
    const s = opts.sorts.find((x) => x.id === sort);
    if (s) list.sort((a, b) => { const x = s.key(a), y = s.key(b); return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y))) * dir; });
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, q, sort, dir]);
  return { rows: out, q, setQ, sort, pick, dir, setDir, sorts: opts.sorts };
}

export function ListTools<T>({ t, label, className = "" }: { t: ReturnType<typeof useListTools<T>>; label: string; className?: string }) {
  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      <input type="search" value={t.q} onChange={(e) => t.setQ(e.target.value)} placeholder="Search" aria-label={`Search ${label}`} className="min-h-10 min-w-0 flex-1 basis-40 !rounded-xl" inputMode="search" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      {t.sorts.length > 1 && (
        <select aria-label={`Sort ${label}`} value={t.sort} onChange={(e) => t.pick(e.target.value)} className="min-h-10 !rounded-xl">
          {t.sorts.map((s) => <option key={s.id} value={s.id}>Sort: {s.label}</option>)}
        </select>
      )}
      <button type="button" onClick={() => t.setDir(t.dir === 1 ? -1 : 1)} aria-label={t.dir === 1 ? "Ascending, tap for descending" : "Descending, tap for ascending"} title={t.dir === 1 ? "Ascending" : "Descending"}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-card2 px-3 text-[13px] font-semibold text-ink">
        <Icon name="chevron" className={`h-4 w-4 transition-transform ${t.dir === 1 ? "rotate-180" : ""}`} />{t.dir === 1 ? "Asc" : "Desc"}
      </button>
    </div>
  );
}
