"use client";

import Image from "next/image";
import { useRef } from "react";
import type { ProductPageData } from "@/lib/shop/types";
import { ChevronLeftIcon, ChevronRightIcon, ImageIcon } from "@/components/ui/icons";

type GalleryImage = ProductPageData["images"][number];

export function ProductGallery({ images, name, index, onIndex }: { images: GalleryImage[]; name: string; index: number; onIndex: (index: number) => void }) {
  const touchStart = useRef<number | null>(null);

  if (images.length === 0) {
    return (
      <div className="flex aspect-square items-center justify-center rounded-card bg-peach text-muted" role="img" aria-label="No photo yet">
        <ImageIcon width={48} height={48} />
      </div>
    );
  }

  const current = images[index] ?? images[0]!;
  const go = (delta: number) => onIndex((index + delta + images.length) % images.length);

  return (
    <div className="flex min-w-0 flex-col gap-3 lg:flex-row-reverse">
      <div
        className="relative aspect-square flex-1 touch-pan-y overflow-hidden rounded-card bg-white shadow-sm"
        onTouchStart={(e) => {
          touchStart.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          const start = touchStart.current;
          const end = e.changedTouches[0]?.clientX;
          touchStart.current = null;
          if (start === null || end === undefined || images.length < 2) return;
          if (Math.abs(end - start) > 48) go(end < start ? 1 : -1);
        }}
      >
        <Image
          key={current.id}
          src={current.url}
          alt={current.alt}
          fill
          sizes="(min-width: 1024px) 45vw, 100vw"
          preload={index === 0}
          className="object-contain"
        />
        {images.length > 1 && (
          <>
            <button type="button" onClick={() => go(-1)} aria-label="Previous photo" className="absolute left-2 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-brown shadow-sm hover:bg-white">
              <ChevronLeftIcon />
            </button>
            <button type="button" onClick={() => go(1)} aria-label="Next photo" className="absolute right-2 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-brown shadow-sm hover:bg-white">
              <ChevronRightIcon />
            </button>
            <p className="absolute bottom-2 right-3 rounded-full bg-ink/70 px-2.5 py-0.5 text-xs font-semibold text-cream" aria-live="polite">
              {index + 1} / {images.length}
            </p>
          </>
        )}
      </div>

      {images.length > 1 && (
        <ul className="flex gap-2 overflow-x-auto pb-1 lg:w-20 lg:flex-col lg:overflow-visible lg:pb-0" aria-label={`Photos of ${name}`}>
          {images.map((image, i) => (
            <li key={image.id} className="shrink-0">
              <button
                type="button"
                onClick={() => onIndex(i)}
                aria-label={`Show photo ${i + 1} of ${images.length}`}
                aria-current={i === index}
                className={`relative block size-16 overflow-hidden rounded-control border-2 bg-white lg:size-20 ${i === index ? "border-brown" : "border-transparent hover:border-line"}`}
              >
                <Image src={image.url} alt="" fill sizes="80px" className="object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
