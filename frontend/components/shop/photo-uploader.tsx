"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { AlertIcon, CloseIcon, UploadIcon } from "@/components/ui/icons";

const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 10 * 1024 * 1024;
const MIN_SIDE = 1000;

interface Item {
  id: number;
  name: string;
  url: string;
  warning?: string;
}

// Photos are only held in this browser tab for now; they are sent to the server when the cart is built.
export function PhotoUploader({ max, note }: { max: number; note: string | null }) {
  const [items, setItems] = useState<Item[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const counter = useRef(0);
  const created = useRef<string[]>([]);

  useEffect(() => {
    const urls = created.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  async function add(files: File[]) {
    const found: string[] = [];
    const accepted: Item[] = [];
    let room = max - items.length;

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
        accepted.push({ id: ++counter.current, name: file.name, url });
      }
    }

    await Promise.all(
      accepted.map(
        (item) =>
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

    setItems((list) => [...list, ...accepted]);
    setProblems(found);
  }

  function remove(item: Item) {
    URL.revokeObjectURL(item.url);
    setItems((list) => list.filter((i) => i.id !== item.id));
    setProblems([]);
  }

  const full = items.length >= max;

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
                <button
                  type="button"
                  onClick={() => remove(item)}
                  aria-label={`Remove ${item.name}`}
                  className="absolute right-1 top-1 flex size-9 items-center justify-center rounded-full bg-ink/75 text-cream hover:bg-ink"
                >
                  <CloseIcon width={18} height={18} />
                </button>
              </div>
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
