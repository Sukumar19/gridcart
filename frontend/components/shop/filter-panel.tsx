"use client";

import { useState, type FormEvent } from "react";
import { GROUPS, activeFilterCount } from "@/lib/shop/query";
import type { CategoryGroup } from "@/lib/shop/types";
import { Button } from "@/components/ui/button";
import { CheckboxField } from "@/components/ui/fields";
import { useListing } from "./listing-provider";

function PriceForm() {
  const { filters, update } = useListing();
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    let min = String(data.get("min") ?? "").trim();
    let max = String(data.get("max") ?? "").trim();
    if ((min && !/^\d{1,7}$/.test(min)) || (max && !/^\d{1,7}$/.test(max))) {
      setError("Use whole rupees, for example 500");
      return;
    }
    if (min && max && Number(min) > Number(max)) [min, max] = [max, min];
    setError(null);
    update({ minPrice: min || null, maxPrice: max || null });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
      <div className="grid grid-cols-2 gap-3">
        {(
          [
            ["min", "Lowest price", filters.minPrice],
            ["max", "Highest price", filters.maxPrice],
          ] as const
        ).map(([name, label, value]) => (
          <label key={`${name}-${value}`} className="flex flex-col gap-1 text-sm font-semibold text-brown">
            {label}
            <span className="relative">
              <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted">₹</span>
              <input
                name={name}
                inputMode="numeric"
                defaultValue={value}
                aria-invalid={error ? true : undefined}
                className="min-h-11 w-full rounded-control border border-line bg-white pl-7 pr-2 font-normal text-ink"
              />
            </span>
          </label>
        ))}
      </div>
      {error && <p className="text-sm font-medium text-danger">{error}</p>}
      <Button type="submit" variant="secondary" size="sm">
        Apply price
      </Button>
    </form>
  );
}

export function FilterPanel({ groups, lockedSlug }: { groups: CategoryGroup[]; lockedSlug?: string }) {
  const { filters, update, clear } = useListing();
  const active = activeFilterCount(filters);

  const toggle = (group: (typeof GROUPS)[number], slug: string, on: boolean) => {
    const next = on ? [...filters[group], slug] : filters[group].filter((s) => s !== slug);
    update({ [group]: next.join(",") || null });
  };

  return (
    <div className="flex flex-col gap-7">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-brown">Filters</h2>
        {active > 0 && (
          <button type="button" onClick={clear} className="min-h-11 px-1 font-semibold text-action underline underline-offset-4 hover:text-action-hover">
            Clear all
          </button>
        )}
      </div>

      {GROUPS.map((slug) => {
        const group = groups.find((g) => g.slug === slug);
        if (!group || group.categories.length === 0) return null;
        return (
          <fieldset key={slug} className="min-w-0">
            <legend className="mb-3 font-bold text-brown">{group.name}</legend>
            <div className="flex flex-col gap-2.5">
              {group.categories.map((c) => {
                const locked = c.slug === lockedSlug;
                return (
                  <CheckboxField
                    key={c.id}
                    label={`${c.name} (${c.productCount})`}
                    checked={locked || filters[slug].includes(c.slug)}
                    disabled={locked}
                    onChange={(e) => toggle(slug, c.slug, e.target.checked)}
                  />
                );
              })}
            </div>
          </fieldset>
        );
      })}

      <fieldset className="min-w-0">
        <legend className="mb-3 font-bold text-brown">Show only</legend>
        <div className="flex flex-col gap-2.5">
          <CheckboxField label="Personalised with your photo" checked={filters.personalised} onChange={(e) => update({ personalised: e.target.checked ? "true" : null })} />
          <CheckboxField label="In stock" checked={filters.inStock} onChange={(e) => update({ inStock: e.target.checked ? "true" : null })} />
        </div>
      </fieldset>

      <fieldset className="min-w-0">
        <legend className="mb-3 font-bold text-brown">Price</legend>
        <PriceForm />
      </fieldset>
    </div>
  );
}
