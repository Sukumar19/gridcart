"use client";

import useSWR from "swr";
import type { AdminCategoryGroup } from "@/lib/admin-types";
import { CheckboxField } from "@/components/ui/fields";
import { ErrorState, Skeleton } from "@/components/ui/feedback";

export function CategoryPicker({ selected, onChange }: { selected: string[]; onChange: (ids: string[]) => void }) {
  const { data, error, mutate } = useSWR<{ groups: AdminCategoryGroup[] }>("/admin/categories");

  if (error && !data) return <ErrorState message={error.message} onRetry={() => void mutate()} />;
  if (!data) return <Skeleton className="h-40 w-full" />;

  const toggle = (id: string, on: boolean) => onChange(on ? [...selected, id] : selected.filter((s) => s !== id));

  return (
    <div className="grid gap-6 md:grid-cols-3">
      {data.groups.map((group) => (
        <fieldset key={group.id} className="min-w-0">
          <legend className="mb-3 text-sm font-semibold text-brown">{group.name}</legend>
          {group.categories.length === 0 ? (
            <p className="text-sm text-muted">No categories yet.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {group.categories.map((c) => (
                <CheckboxField
                  key={c.id}
                  label={c.isActive ? c.name : `${c.name} (hidden)`}
                  checked={selected.includes(c.id)}
                  onChange={(e) => toggle(c.id, e.target.checked)}
                />
              ))}
            </div>
          )}
        </fieldset>
      ))}
    </div>
  );
}
