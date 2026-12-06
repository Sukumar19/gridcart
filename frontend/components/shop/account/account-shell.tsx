"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import useSWR, { useSWRConfig } from "swr";
import { ApiError, api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { ErrorState, Skeleton } from "@/components/ui/feedback";
import { LogoutIcon } from "@/components/ui/icons";
import type { ShopUser } from "../shop-providers";

const TABS = [
  { href: "/account", label: "My details" },
  { href: "/account/orders", label: "My orders" },
  { href: "/account/addresses", label: "Addresses" },
] as const;

// Everything under /account needs a signed-in customer; the API enforces it, this only sends visitors to the right page.
export function AccountShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { mutate } = useSWRConfig();
  const { data, error, mutate: recheck } = useSWR<{ user: ShopUser }>("/auth/me", { revalidateOnFocus: false });

  const signedOut = error instanceof ApiError && error.status === 401;
  useEffect(() => {
    if (signedOut) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [signedOut, pathname, router]);

  async function signOut() {
    try {
      await api.post("/auth/logout");
    } finally {
      await mutate(() => true, undefined, { revalidate: false });
      router.replace("/");
    }
  }

  if (error && !signedOut) return <ErrorState message={error.message} onRetry={() => void recheck()} />;
  if (!data) return <Skeleton className="h-96 w-full rounded-section" />;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="My account" className="flex flex-wrap gap-2">
          {TABS.map((tab) => {
            const active = tab.href === "/account" ? pathname === tab.href : pathname.startsWith(tab.href);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-11 items-center rounded-full border-2 px-4 font-semibold transition-colors ${
                  active ? "border-brown bg-brown text-cream" : "border-line bg-white text-brown hover:bg-peach"
                }`}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>
        <Button variant="ghost" size="sm" onClick={() => void signOut()}>
          <LogoutIcon width={18} height={18} /> Sign out
        </Button>
      </div>
      {children}
    </div>
  );
}
