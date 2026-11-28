"use client";

import Image from "next/image";
import { useRef, useState, type DragEvent } from "react";
import { api, errorMessage } from "@/lib/api";
import type { ProductDetail, ProductImage } from "@/lib/admin-types";
import { variantLabel } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog, DialogActions } from "@/components/ui/dialog";
import { Banner, Chip, useToast } from "@/components/ui/feedback";
import { SelectField, TextAreaField } from "@/components/ui/fields";
import { AlertIcon, CheckIcon, ChevronLeftIcon, ChevronRightIcon, Spinner, StarIcon, UploadIcon } from "@/components/ui/icons";
import { Section } from "@/components/ui/layout";

const MAX_IMAGES = 12;
const MAX_BYTES = 8 * 1024 * 1024;
const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];

interface UploadItem {
  id: number;
  name: string;
  status: "waiting" | "uploading" | "done" | "error";
  message?: string;
}

function DetailsForm({ product, image, onClose, onSaved }: { product: ProductDetail; image: ProductImage; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [altText, setAltText] = useState(image.altText ?? "");
  const [variantId, setVariantId] = useState(image.variantId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api.patch(`/admin/products/${product.id}/images/${image.id}`, { altText, variantId: variantId || null });
      toast.success("Photo details saved");
      onSaved();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {error && <Banner tone="danger">{error}</Banner>}
      <TextAreaField
        label="Description of the photo"
        value={altText}
        rows={3}
        maxLength={255}
        help="Read aloud to people who cannot see the photo. Leave blank to use the product name."
        onChange={(e) => setAltText(e.target.value)}
      />
      <SelectField label="Shown for" value={variantId} help="Link the photo to one colour or size, or leave it for all." onChange={(e) => setVariantId(e.target.value)}>
        <option value="">All variants</option>
        {product.variants.map((v) => (
          <option key={v.id} value={v.id}>
            {variantLabel(v)} ({v.sku})
          </option>
        ))}
      </SelectField>
      <DialogActions>
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button onClick={save} loading={busy}>
          Save
        </Button>
      </DialogActions>
    </div>
  );
}

export function ImagesSection({ product, refresh }: { product: ProductDetail; refresh: () => void }) {
  const toast = useToast();
  const images = [...product.images].sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));

  const [busy, setBusy] = useState(false);
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [editing, setEditing] = useState<ProductImage | null>(null);
  const [deleting, setDeleting] = useState<ProductImage | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropActive, setDropActive] = useState(false);
  const counter = useRef(0);
  const uploading = uploads.some((u) => u.status === "waiting" || u.status === "uploading");
  const full = images.length >= MAX_IMAGES;

  // The first photo is always the main one, so every reorder also makes the new first photo the main photo.
  async function reorder(ids: string[]) {
    setBusy(true);
    try {
      await api.put(`/admin/products/${product.id}/images/order`, { imageIds: ids });
      const first = images.find((i) => i.id === ids[0]);
      if (first && !first.isPrimary) await api.patch(`/admin/products/${product.id}/images/${first.id}`, { isPrimary: true });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      refresh();
      setBusy(false);
    }
  }

  function move(index: number, delta: number) {
    const ids = images.map((i) => i.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    void reorder(ids);
  }

  function makeMain(image: ProductImage) {
    void reorder([image.id, ...images.filter((i) => i.id !== image.id).map((i) => i.id)]);
  }

  function drop(event: DragEvent, target: ProductImage) {
    event.preventDefault();
    if (!dragId || dragId === target.id) return;
    const ids = images.map((i) => i.id);
    ids.splice(ids.indexOf(dragId), 1);
    ids.splice(images.findIndex((i) => i.id === target.id), 0, dragId);
    setDragId(null);
    void reorder(ids);
  }

  async function remove(image: ProductImage) {
    try {
      await api.delete(`/admin/products/${product.id}/images/${image.id}`);
      toast.success("Photo deleted");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setDeleting(null);
      refresh();
    }
  }

  async function upload(selected: File[]) {
    if (selected.length === 0 || uploading) return;
    let room = MAX_IMAGES - images.length;
    const items: UploadItem[] = [];
    const queue: { id: number; file: File }[] = [];

    for (const file of selected) {
      const id = ++counter.current;
      let problem: string | undefined;
      if (!ACCEPTED.includes(file.type)) problem = "Only JPG, PNG or WebP photos";
      else if (file.size > MAX_BYTES) problem = "Larger than 8 MB";
      else if (room <= 0) problem = `A product can have at most ${MAX_IMAGES} photos`;

      if (problem) items.push({ id, name: file.name, status: "error", message: problem });
      else {
        room -= 1;
        items.push({ id, name: file.name, status: "waiting" });
        queue.push({ id, file });
      }
    }
    setUploads(items);

    const patch = (id: number, change: Partial<UploadItem>) => setUploads((list) => list.map((u) => (u.id === id ? { ...u, ...change } : u)));
    let done = 0;
    for (const { id, file } of queue) {
      patch(id, { status: "uploading" });
      try {
        const form = new FormData();
        form.append("images", file);
        await api.upload(`/admin/products/${product.id}/images`, form);
        patch(id, { status: "done" });
        done += 1;
      } catch (err) {
        patch(id, { status: "error", message: errorMessage(err) });
      }
    }
    if (done > 0) {
      refresh();
      toast.success(done === 1 ? "Photo uploaded" : `${done} photos uploaded`);
    }
  }

  return (
    <Section title="Photos" description={`The first photo is the main photo. ${images.length} of ${MAX_IMAGES} used.`}>
      <div className="flex flex-col gap-5">
        <label
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes("Files")) {
              e.preventDefault();
              setDropActive(true);
            }
          }}
          onDragLeave={() => setDropActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDropActive(false);
            void upload(Array.from(e.dataTransfer.files));
          }}
          className={`flex cursor-pointer flex-col items-center gap-2 rounded-card border-2 border-dashed px-4 py-8 text-center transition-colors has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-brown ${
            dropActive ? "border-action bg-peach" : "border-line bg-cream"
          } ${full || uploading ? "cursor-not-allowed opacity-60" : "hover:bg-peach"}`}
        >
          <UploadIcon width={28} height={28} className="text-brown" />
          <span className="font-semibold text-brown">{full ? "Photo limit reached" : "Drag photos here or choose files"}</span>
          <span className="text-sm text-muted">JPG, PNG or WebP, up to 8 MB each</span>
          <input
            type="file"
            multiple
            accept={ACCEPTED.join(",")}
            disabled={full || uploading}
            className="sr-only"
            onChange={(e) => {
              const chosen = Array.from(e.target.files ?? []);
              e.target.value = "";
              void upload(chosen);
            }}
          />
        </label>

        {uploads.length > 0 && (
          <ul aria-live="polite" className="flex flex-col gap-2 rounded-control bg-peach/60 p-3">
            {uploads.map((u) => (
              <li key={u.id} className="flex items-start gap-2 text-sm">
                {u.status === "done" ? (
                  <CheckIcon width={18} height={18} className="mt-0.5 shrink-0 text-success" />
                ) : u.status === "error" ? (
                  <AlertIcon width={18} height={18} className="mt-0.5 shrink-0 text-danger" />
                ) : (
                  <Spinner className="mt-0.5 size-4.5 shrink-0 text-brown" />
                )}
                <span className="min-w-0 flex-1 break-words">
                  <span className="font-medium">{u.name}</span>
                  {u.status === "waiting" && " – waiting"}
                  {u.status === "uploading" && " – uploading"}
                  {u.status === "error" && <span className="text-danger"> – {u.message}</span>}
                </span>
              </li>
            ))}
          </ul>
        )}

        {images.length === 0 ? (
          <p className="text-muted">No photos yet. A product needs at least one photo before it can go live.</p>
        ) : (
          <ul className={`grid grid-cols-2 gap-4 md:grid-cols-3 ${busy ? "opacity-70" : ""}`} aria-busy={busy}>
            {images.map((image, index) => {
              const linked = product.variants.find((v) => v.id === image.variantId);
              return (
                <li
                  key={image.id}
                  draggable={!busy}
                  onDragStart={() => setDragId(image.id)}
                  onDragEnd={() => setDragId(null)}
                  onDragOver={(e) => {
                    if (dragId) e.preventDefault();
                  }}
                  onDrop={(e) => drop(e, image)}
                  className={`flex flex-col overflow-hidden rounded-card border bg-white ${dragId === image.id ? "border-action opacity-50" : "border-line/40"}`}
                >
                  <div className="relative aspect-square bg-peach">
                    <Image src={image.url} alt={image.altText ?? `${product.name}, photo ${index + 1}`} fill unoptimized sizes="(min-width: 768px) 20vw, 45vw" className="object-cover" />
                    {index === 0 && (
                      <span className="absolute left-2 top-2">
                        <Chip tone="highlight" icon={<StarIcon width={16} height={16} />}>
                          Main
                        </Chip>
                      </span>
                    )}
                  </div>
                  <div className="flex flex-col gap-2 p-3">
                    <p className="text-sm text-muted">
                      Photo {index + 1} of {images.length}
                      {linked && <span> · {variantLabel(linked)}</span>}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <Button variant="secondary" size="sm" className="px-2" disabled={busy || index === 0} onClick={() => move(index, -1)} aria-label={`Move photo ${index + 1} earlier`}>
                        <ChevronLeftIcon width={18} height={18} />
                      </Button>
                      <Button variant="secondary" size="sm" className="px-2" disabled={busy || index === images.length - 1} onClick={() => move(index, 1)} aria-label={`Move photo ${index + 1} later`}>
                        <ChevronRightIcon width={18} height={18} />
                      </Button>
                      {index !== 0 && (
                        <Button variant="secondary" size="sm" disabled={busy} onClick={() => makeMain(image)}>
                          Make main
                        </Button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Button variant="ghost" size="sm" onClick={() => setEditing(image)} aria-label={`Edit details of photo ${index + 1}`}>
                        Details
                      </Button>
                      <Button variant="ghost" size="sm" className="text-danger hover:bg-danger-tint" onClick={() => setDeleting(image)} aria-label={`Delete photo ${index + 1}`}>
                        Delete
                      </Button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <Dialog open={editing !== null} onClose={() => setEditing(null)} title="Photo details">
        {editing && <DetailsForm key={editing.id} product={product} image={editing} onClose={() => setEditing(null)} onSaved={refresh} />}
      </Dialog>
      <ConfirmDialog
        open={deleting !== null}
        title="Delete this photo?"
        message={<p>The photo is removed from this product and its file is deleted.</p>}
        confirmLabel="Delete photo"
        danger
        onConfirm={() => (deleting ? remove(deleting) : Promise.resolve())}
        onClose={() => setDeleting(null)}
      />
    </Section>
  );
}
