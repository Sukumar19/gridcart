import Image from "next/image";
import type { ProductStatus } from "@/lib/admin-types";
import { STATUS_LABEL } from "@/lib/input";
import { Chip } from "@/components/ui/feedback";
import { ArchiveIcon, CheckIcon, EditIcon, ImageIcon } from "@/components/ui/icons";

export function ProductStatusChip({ status }: { status: ProductStatus }) {
  if (status === "ACTIVE") {
    return (
      <Chip tone="success" icon={<CheckIcon width={16} height={16} />}>
        {STATUS_LABEL.ACTIVE}
      </Chip>
    );
  }
  if (status === "DRAFT") {
    return (
      <Chip tone="warning" icon={<EditIcon width={16} height={16} />}>
        {STATUS_LABEL.DRAFT}
      </Chip>
    );
  }
  return (
    <Chip tone="neutral" icon={<ArchiveIcon width={16} height={16} />}>
      {STATUS_LABEL.ARCHIVED}
    </Chip>
  );
}

// Photos are already small WebP files from our own API, so the Next image optimiser is not needed here.
export function Thumb({ src, alt, size = 48 }: { src: string | null; alt: string; size?: number }) {
  if (!src) {
    return (
      <span
        style={{ width: size, height: size }}
        className="flex shrink-0 items-center justify-center rounded-control bg-peach text-muted"
        role="img"
        aria-label="No photo"
      >
        <ImageIcon />
      </span>
    );
  }
  return (
    <Image
      src={src}
      alt={alt}
      width={size}
      height={size}
      unoptimized
      style={{ width: size, height: size }}
      className="shrink-0 rounded-control object-cover"
    />
  );
}
