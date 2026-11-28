"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createContext, useContext, useOptimistic, useTransition, type ReactNode } from "react";
import { parseFilters, type Filters } from "@/lib/shop/query";

interface ListingContext {
  filters: Filters;
  pending: boolean;
  update: (changes: Record<string, string | null>) => void;
  clear: () => void;
}

const Context = createContext<ListingContext | null>(null);

export function useListing(): ListingContext {
  const value = useContext(Context);
  if (!value) throw new Error("useListing must be used inside ListingProvider");
  return value;
}

// Filters live in the URL, so a filtered view can be shared and the back button works. Checkboxes answer
// instantly from the optimistic copy while the server renders the new results.
export function ListingProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [optimistic, setOptimistic] = useOptimistic(search.toString());

  const go = (query: string) => {
    startTransition(() => {
      setOptimistic(query);
      router.push(query ? `${pathname}?${query}` : pathname, { scroll: false });
    });
  };

  const update: ListingContext["update"] = (changes) => {
    const next = new URLSearchParams(optimistic);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (!("page" in changes)) next.delete("page");
    go(next.toString());
  };

  const clear = () => {
    // The search text is not a filter, so it survives "Clear all".
    const q = new URLSearchParams(optimistic).get("q");
    go(q ? new URLSearchParams({ q }).toString() : "");
  };

  const filters = parseFilters(Object.fromEntries(new URLSearchParams(optimistic)));

  return (
    <Context.Provider value={{ filters, pending, update, clear }}>
      <div data-pending={pending ? "" : undefined} className="group/listing">
        {children}
      </div>
    </Context.Provider>
  );
}
