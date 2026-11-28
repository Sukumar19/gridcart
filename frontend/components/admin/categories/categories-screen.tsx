"use client";

import { useState, type FormEvent } from "react";
import useSWR from "swr";
import { api, ApiError, errorMessage } from "@/lib/api";
import type { AdminCategory, AdminCategoryGroup } from "@/lib/admin-types";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog, DialogActions } from "@/components/ui/dialog";
import { Banner, Chip, EmptyState, ErrorState, Skeleton, useToast } from "@/components/ui/feedback";
import { TextAreaField, TextField, Toggle } from "@/components/ui/fields";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon } from "@/components/ui/icons";
import { PageHeader, Section } from "@/components/ui/layout";

type Editing = { group: AdminCategoryGroup; category: AdminCategory | null } | { group: AdminCategoryGroup; category: AdminCategoryGroup; isGroup: true };

function CategoryForm({ editing, onClose, onSaved }: { editing: Editing; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const isGroup = "isGroup" in editing;
  const existing = editing.category;
  const [name, setName] = useState(existing?.name ?? "");
  const [slug, setSlug] = useState(existing?.slug ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [isActive, setIsActive] = useState(existing?.isActive ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return setErrors({ name: "Enter a name" });
    if (slug.trim() && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug.trim())) return setErrors({ slug: "Use lowercase letters, numbers and hyphens only" });
    setErrors({});
    setFormError(null);
    setBusy(true);
    try {
      if (existing) {
        await api.patch(`/admin/categories/${existing.id}`, {
          name: name.trim(),
          description,
          ...(!isGroup && { slug: slug.trim() || existing.slug, isActive }),
        });
      } else {
        await api.post("/admin/categories", {
          parentId: editing.group.id,
          name: name.trim(),
          ...(slug.trim() && { slug: slug.trim() }),
          description,
          isActive,
        });
      }
      toast.success(existing ? "Category saved" : "Category added");
      onSaved();
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.code === "SLUG_TAKEN" ? { slug: err.message } : err.fieldErrors);
        if (err.code !== "SLUG_TAKEN") setFormError(err.message);
      } else setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {formError && <Banner tone="danger">{formError}</Banner>}
      <TextField label="Name" required value={name} error={errors.name} maxLength={120} onChange={(e) => setName(e.target.value)} />
      {!isGroup && (
        <TextField
          label="Link in the shop"
          value={slug}
          error={errors.slug}
          prefix="/"
          placeholder={existing ? undefined : "Made from the name"}
          help={existing ? "Changing it breaks links that were already shared." : "Leave blank to make it from the name."}
          onChange={(e) => setSlug(e.target.value.toLowerCase())}
        />
      )}
      <TextAreaField label="Description" value={description} error={errors.description} rows={3} maxLength={1000} onChange={(e) => setDescription(e.target.value)} />
      {!isGroup && <Toggle label="Shown in the shop" help="Hidden categories disappear from the menu. Products keep their assignment." checked={isActive} onChange={setIsActive} />}
      <DialogActions>
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" loading={busy}>
          {existing ? "Save" : "Add category"}
        </Button>
      </DialogActions>
    </form>
  );
}

export function CategoriesScreen() {
  const toast = useToast();
  const { data, error, mutate } = useSWR<{ groups: AdminCategoryGroup[] }>("/admin/categories");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<AdminCategory | null>(null);
  const [busy, setBusy] = useState(false);

  async function move(group: AdminCategoryGroup, index: number, delta: number) {
    const list = [...group.categories];
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];

    setBusy(true);
    try {
      // Positions are rewritten as 1, 2, 3... so equal values from older data cannot cause confusing orders.
      await Promise.all(
        list.flatMap((c, i) => (c.sortOrder === i + 1 ? [] : [api.patch(`/admin/categories/${c.id}`, { sortOrder: i + 1 })])),
      );
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      await mutate();
      setBusy(false);
    }
  }

  async function remove(category: AdminCategory) {
    try {
      await api.delete(`/admin/categories/${category.id}`);
      toast.success("Category deleted");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setDeleting(null);
      await mutate();
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Categories" description="Groups the shop menu and filters are built from. Use the arrows to change the order." />

      {error && !data ? (
        <ErrorState message={error.message} onRetry={() => void mutate()} />
      ) : !data ? (
        <div className="space-y-4" aria-busy="true" aria-label="Loading categories">
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : (
        data.groups.map((group) => (
          <Section
            key={group.id}
            title={group.name}
            description={group.description ?? undefined}
            actions={
              <>
                <Button variant="secondary" size="sm" onClick={() => setEditing({ group, category: group, isGroup: true })} aria-label={`Rename ${group.name}`}>
                  Rename
                </Button>
                <Button size="sm" onClick={() => setEditing({ group, category: null })}>
                  <PlusIcon width={18} height={18} /> Add category
                </Button>
              </>
            }
          >
            {group.categories.length === 0 ? (
              <EmptyState title={`No ${group.name.toLowerCase()} categories yet`} message="Add one to use it for filtering products." />
            ) : (
              <ul className={`divide-y divide-line/20 ${busy ? "opacity-70" : ""}`} aria-busy={busy}>
                {group.categories.map((category, index) => (
                  <li key={category.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 font-semibold">
                        {category.name}
                        {!category.isActive && <Chip tone="neutral">Hidden</Chip>}
                      </p>
                      <p className="text-sm text-muted">
                        {category.slug} · {category.productCount} {category.productCount === 1 ? "product" : "products"}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button variant="secondary" size="sm" className="px-2" disabled={busy || index === 0} onClick={() => void move(group, index, -1)} aria-label={`Move ${category.name} up`}>
                        <ArrowUpIcon width={18} height={18} />
                      </Button>
                      <Button variant="secondary" size="sm" className="px-2" disabled={busy || index === group.categories.length - 1} onClick={() => void move(group, index, 1)} aria-label={`Move ${category.name} down`}>
                        <ArrowDownIcon width={18} height={18} />
                      </Button>
                      <Button variant="secondary" size="sm" onClick={() => setEditing({ group, category })} aria-label={`Edit ${category.name}`}>
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-danger hover:bg-danger-tint"
                        disabled={category.productCount > 0}
                        title={category.productCount > 0 ? "Products use this category. Hide it instead." : undefined}
                        onClick={() => setDeleting(category)}
                        aria-label={`Delete ${category.name}`}
                      >
                        Delete
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        ))
      )}

      <Dialog open={editing !== null} onClose={() => setEditing(null)} title={editing ? ("isGroup" in editing ? `Rename ${editing.category.name}` : editing.category ? "Edit category" : "Add category") : ""}>
        {editing && <CategoryForm key={editing.category?.id ?? `new-${editing.group.id}`} editing={editing} onClose={() => setEditing(null)} onSaved={() => void mutate()} />}
      </Dialog>
      <ConfirmDialog
        open={deleting !== null}
        title="Delete this category?"
        message={<p>{deleting ? `"${deleting.name}" will be removed. This cannot be undone.` : ""}</p>}
        confirmLabel="Delete category"
        danger
        onConfirm={() => (deleting ? remove(deleting) : Promise.resolve())}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}
