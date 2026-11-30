"use client";

import Link from "next/link";
import { useEffect } from "react";

/** An old address that moved (30 Nov 2026): it sends old bookmarks on to the new place at once, keeping the filters. */
export default function Moved({ to, what }: { to: string; what: string }) {
  useEffect(() => {
    const [path, hash] = to.split("#");
    location.replace(path + location.search + (hash ? `#${hash}` : ""));
  }, [to]);
  return <p className="m-0 px-1 text-[14px] text-mute">This screen moved to <Link href={to} className="font-semibold text-brand">{what}</Link>. Taking you there…</p>;
}
