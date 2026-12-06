"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { api, errorMessage } from "@/lib/api";
import type { CartPhoto } from "@/lib/shop/cart-types";
import { AlertIcon, CloseIcon, Spinner, UploadIcon } from "@/components/ui/icons";

const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 10 * 1024 * 1024;
const MIN_SIDE = 1000;

interface Item {
  id: number;
  name: string;
  url: string;
  status: "uploading" | "ready" | "error";
  photoId?: string;
  error?: string;
  warning?: string;
}

export interface UploaderState {
  // Photos that are safely on the server and can go into the cart line.
  photoIds: string[];
  busy: boolean;
}

// Each photo goes to the server as soon as it is chosen, where it waits privately until the item is added to the cart.
export function PhotoUploader({ max, note, onChange }: { max: number; note: string | null; onChange: (state: UploaderState) => void }) {
  const [items, setItems] = useState<Item[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const counter = useRef(0);
  const created = useRef<string[]>([]);
  const removed = useRef(new Set<number>());
  // One upload at a time: the first one creates the visitor's cart, and parallel ones would each create their own.
  const queue = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    onChange({ photoIds: items.flatMap((i) => (i.photoId ? [i.photoId] : [])), busy: items.some((i) => i.status === "uploading") });
  }, [items, onChange]);

  useEffect(() => {
    const urls = created.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  function patch(id: number, changes: Partial<Item>) {
    setItems((list) => list.map((i) => (i.id === id ? { ...i, ...changes } : i)));
  }

  function enqueueUpload(item: Item, file: File) {
    queue.current = queue.current.then(async () => {
      if (removed.current.has(item.id)) return;
      try {
        const form = new FormData();
        form.append("photo", file);
        const { photo } = await api.upload<{ photo: CartPhoto }>("/cart/photos", form);
        if (removed.current.has(item.id)) {
          // Removed while it was on its way: do not leave it waiting on the server.
          await api.delete(`/cart/photos/${photo.id}`).catch(() => undefined);
          return;
        }
        patch(item.id, { status: "ready", photoId: photo.id });
      } catch (error) {
        patch(item.id, { status: "error", error: errorMessage(error) });
      }
    });
  }

  async function add(files: File[]) {
    const found: string[] = [];
    const accepted: { item: Item; file: File }[] = [];
    let room = max - items.filter((i) => i.status !== "error").length;

    for (const file of files) {
      if (!ACCEPTED.includes(file.type)) found.push(`${file.name}: please use a JPG, PNG or WebP photo`);
      else if (file.size > MAX_BYTES) found.push(`${file.name}: this photo is larger than 10 MB`);
      else if (room <= 0) {
        found.push(max === 1 ? "You can add one photo. Remove it first to choose another." : `You can add up to ${max} photos.`);
        break;
      } else {
        room -= 1;
        const url = URL.createObjectURL(file);
        created.current.push(url);
        accepted.push({ item: { id: ++counter.current, name: file.name, url, status: "uploading" }, file });
      }
    }

    await Promise.all(
      accepted.map(
        ({ item }) =>
          new Promise<void>((resolve) => {
            const probe = new window.Image();
            probe.onload = () => {
              if (Math.max(probe.naturalWidth, probe.naturalHeight) < MIN_SIDE) item.warning = "This photo is small and may look soft when printed. A larger photo gives a better result.";
              resolve();
            };
            probe.onerror = () => resolve();
            probe.src = item.url;
          }),
      ),
    );

    setItems((list) => [...list, ...accepted.map((a) => a.item)]);
    setProblems(found);
    for (const { item, file } of accepted) enqueueUpload(item, file);
  }

  function remove(item: Item) {
    removed.current.add(item.id);
    URL.revokeObjectURL(item.url);
    if (item.photoId) void api.delete(`/cart/photos/${item.photoId}`).catch(() => undefined);
    setItems((list) => list.filter((i) => i.id !== item.id));
    setProblems([]);
  }

  const full = items.filter((i) => i.status !== "error").length >= max;

  return (
    <section aria-labelledby="personalise-heading" className="rounded-card border-2 border-dashed border-brown/50 bg-peach/50 p-4 md:p-5">
      <h2 id="personalise-heading" className="text-lg font-bold text-brown">
        Personalise it with your photo
      </h2>
      <p className="mt-1 text-sm text-ink">
        {max === 1 ? "Add 1 photo." : `Add up to ${max} photos.`} {note}
      </p>
      <p className="text-sm text-muted">Your photos are used only to make your order.</p>

      {items.length > 0 && (
        <ul className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-4">
          {items.map((item) => (
            <li key={item.id} className="flex flex-col gap-1">
              <div className="relative aspect-square overflow-hidden rounded-control bg-white">
                <Image src={item.url} alt={`Your photo: ${item.name}`} fill unoptimized sizes="120px" className="object-cover" />
                {item.status === "uploading" && (
                  <div role="status" aria-label={`Uploading ${item.name}`} className="absolute inset-0 flex items-center justify-center bg-white/70 text-brown">
                    <Spinner />
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => remove(item)}
                  aria-label={`Remove ${item.name}`}
                  className="absolute right-1 top-1 flex size-9 items-center justify-center rounded-full bg-ink/75 text-cream hover:bg-ink"
                >
                  <CloseIcon width={18} height={18} />
                </button>
              </div>
              {item.status === "error" && (
                <p role="alert" className="text-xs font-medium text-danger">
                  {item.error}
                </p>
              )}
              {item.warning && (
                <p className="flex items-start gap-1 text-xs font-medium text-brown">
                  <AlertIcon width={14} height={14} className="mt-0.5 shrink-0" />
                  Small photo
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      {items.some((i) => i.warning) && <p className="mt-2 text-sm text-brown">A larger photo gives a sharper result. Photos under 1000 pixels on the longest side may look soft.</p>}

      {problems.length > 0 && (
        <ul role="alert" className="mt-3 flex flex-col gap-1 text-sm font-medium text-danger">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}

      <label
        className={`mt-4 flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-control border-2 border-brown bg-white px-4 font-semibold text-brown has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-brown ${
          full ? "cursor-not-allowed opacity-60" : "hover:bg-peach"
        }`}
      >
        <UploadIcon />
        {full ? (max === 1 ? "Photo added" : "Photo limit reached") : items.length === 0 ? "Choose a photo" : "Add another photo"}
        <input
          type="file"
          accept={ACCEPTED.join(",")}
          multiple={max > 1}
          disabled={full}
          className="sr-only"
          onChange={(e) => {
            const chosen = Array.from(e.target.files ?? []);
            e.target.value = "";
            void add(chosen);
          }}
        />
      </label>
      <p className="mt-2 text-xs text-muted">JPG, PNG or WebP, up to 10 MB each.</p>
    </section>
  );
}
