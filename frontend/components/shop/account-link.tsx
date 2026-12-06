"use client";

import Link from "next/link";
import { UserIcon } from "@/components/ui/icons";
import { useMe } from "./shop-providers";

// Phones use the menu drawer for this, which keeps the header from getting crowded.
export function AccountLink() {
  const me = useMe();
  return (
    <Link
      href={me ? "/account" : "/login"}
      aria-label={me ? "My account" : "Sign in"}
      className="hidden size-11 shrink-0 items-center justify-center rounded-control hover:bg-cream/15 md:flex"
    >
      <UserIcon width={24} height={24} />
    </Link>
  );
}
