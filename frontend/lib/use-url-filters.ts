"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

// Filters live in the URL so a filtered view can be bookmarked; replaceState updates it without a server round trip.
export function useUrlFilters() {
  const pathname = usePathname();
  const search = useSearchParams();

  function update(changes: Record<string, string | null>) {
    const next = new URLSearchParams(search.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (!("page" in changes)) next.delete("page");
    const query = next.toString();
    window.history.replaceState(null, "", query ? `${pathname}?${query}` : pathname);
  }

  const reset = () => window.history.replaceState(null, "", pathname);

  return { search, update, reset };
}

// A search box whose text reaches the URL after a short pause, so each keystroke does not trigger a request.
export function useSearchText(committed: string, commit: (text: string) => void) {
  const [text, setText] = useState(committed);
  const [seen, setSeen] = useState(committed);
  if (committed !== seen) {
    setSeen(committed);
    setText(committed);
  }

  const latest = useRef(commit);
  useEffect(() => {
    latest.current = commit;
  });

  useEffect(() => {
    if (text.trim() === committed) return;
    const timer = window.setTimeout(() => latest.current(text.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [text, committed]);

  return [text, setText] as const;
}
