"use client";

import { useState } from "react";
import { SORT_OPTIONS, activeFilterCount, defaultSort, GROUPS } from "@/lib/shop/query";
import type { CategoryGroup } from "@/lib/shop/types";
import { formatRupees } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { CloseIcon } from "@/components/ui/icons";
import { FilterPanel } from "./filter-panel";
import { useListing } from "./listing-provider";

function Chip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <button
      type="button"
      onClick={onRemove}
      aria-label={`Remove filter: ${label}`}
      className="inline-flex min-h-10 items-center gap-1.5 rounded-full border-2 border-brown bg-white px-3 text-sm font-semibold text-brown hover:bg-peach"
    >
      {label}
      <CloseIcon width={16} height={16} />
    </button>
  );
}

export function ResultsBar({ total, groups, lockedSlug }: { total: number; groups: CategoryGroup[]; lockedSlug?: string }) {
  const { filters, update, clear } = useListing();
  const [sheet, setSheet] = useState(false);
  const active = activeFilterCount(filters);
  const nameOf = (slug: string) => groups.flatMap((g) => g.categories).find((c) => c.slug === slug)?.name ?? slug;
  const sorts = filters.q ? [{ value: "relevance", label: "Best match" }, ...SORT_OPTIONS] : SORT_OPTIONS;
  const sort = filters.sort || defaultSort(filters);

  const chips: { key: string; label: string; remove: () => void }[] = [];
  for (const group of GROUPS) {
    for (const slug of filters[group]) {
      if (slug === lockedSlug) continue;
      chips.push({ key: `${group}-${slug}`, label: nameOf(slug), remove: () => update({ [group]: filters[group].filter((s) => s !== slug).join(",") || null }) });
    }
  }
  if (filters.personalised) chips.push({ key: "personalised", label: "Personalised", remove: () => update({ personalised: null }) });
  if (filters.inStock) chips.push({ key: "inStock", label: "In stock", remove: () => update({ inStock: null }) });
  if (filters.minPrice || filters.maxPrice) {
    const label = filters.minPrice && filters.maxPrice ? `${formatRupees(filters.minPrice)} to ${formatRupees(filters.maxPrice)}` : filters.minPrice ? `From ${formatRupees(filters.minPrice)}` : `Up to ${formatRupees(filters.maxPrice)}`;
    chips.push({ key: "price", label, remove: () => update({ minPrice: null, maxPrice: null }) });
  }

  return (
    <div className="mb-6 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-medium text-muted" aria-live="polite">
          {total} {total === 1 ? "gift" : "gifts"}
        </p>
        <div className="flex items-center gap-3">
          <Button variant="secondary" size="sm" className="lg:hidden" onClick={() => setSheet(true)}>
            Filters{active > 0 && ` (${active})`}
          </Button>
          <label className="flex items-center gap-2 text-sm font-semibold text-brown">
            <span className="hidden sm:inline">Sort by</span>
            <span className="sr-only sm:hidden">Sort by</span>
            <select
              value={sort}
              onChange={(e) => update({ sort: e.target.value === defaultSort(filters) ? null : e.target.value })}
              className="min-h-10 rounded-control border border-line bg-white px-3 font-normal text-ink"
            >
              {sorts.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {chips.length > 0 && (
        <ul className="flex flex-wrap items-center gap-2" aria-label="Active filters">
          {chips.map((c) => (
            <li key={c.key}>
              <Chip label={c.label} onRemove={c.remove} />
            </li>
          ))}
          <li>
            <button type="button" onClick={clear} className="min-h-10 px-2 font-semibold text-action underline underline-offset-4">
              Clear all
            </button>
          </li>
        </ul>
      )}

      <Drawer open={sheet} onClose={() => setSheet(false)} label="Filters" side="bottom" className="bg-cream text-ink lg:hidden">
        <div className="flex max-h-[88dvh] flex-col">
          <div className="overflow-y-auto p-5">
            <FilterPanel groups={groups} lockedSlug={lockedSlug} />
          </div>
          <div className="border-t border-line/30 bg-cream p-4">
            <Button onClick={() => setSheet(false)} className="w-full">
              Show {total} {total === 1 ? "gift" : "gifts"}
            </Button>
          </div>
        </div>
      </Drawer>
    </div>
  );
}
