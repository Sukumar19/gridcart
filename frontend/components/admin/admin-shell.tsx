"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ComponentType, type ReactNode, type SVGProps } from "react";
import useSWR, { useSWRConfig } from "swr";
import { api, ApiError } from "@/lib/api";
import type { SessionUser } from "@/lib/admin-types";
import { Button } from "@/components/ui/button";
import { ErrorState, Skeleton } from "@/components/ui/feedback";
import { BoxIcon, CloseIcon, LogoutIcon, MenuIcon, SettingsIcon, StackIcon, TagIcon, UsersIcon } from "@/components/ui/icons";

const NAV: { href: string; label: string; icon: ComponentType<SVGProps<SVGSVGElement>> }[] = [
  { href: "/admin/products", label: "Products", icon: BoxIcon },
  { href: "/admin/categories", label: "Categories", icon: TagIcon },
  { href: "/admin/inventory", label: "Inventory", icon: StackIcon },
  { href: "/admin/customers", label: "Customers", icon: UsersIcon },
  { href: "/admin/settings", label: "Settings", icon: SettingsIcon },
];

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Admin" className="flex flex-col gap-1">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-11 items-center gap-3 rounded-control px-3 font-semibold transition-colors ${
              active ? "bg-peach text-brown" : "text-cream hover:bg-cream/15"
            }`}
          >
            <Icon />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

function Logo() {
  return <Image src="/brand/logo-horizontal-light.png" alt="Gridcart" width={727} height={224} loading="eager" className="h-11 w-auto" />;
}

function Drawer({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label="Admin menu"
      onClose={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="m-0 h-dvh max-h-none w-72 max-w-[85vw] bg-brown p-0 text-cream backdrop:bg-ink/50 md:hidden"
    >
      {open && children}
    </dialog>
  );
}

export function ShellSkeleton() {
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[16rem_1fr]">
      <div className="hidden bg-brown md:block" />
      <div className="space-y-4 p-6 md:p-8">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-64 w-full" />
      </div>
    </div>
  );
}

export function AdminShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { mutate } = useSWRConfig();
  const [menuOpen, setMenuOpen] = useState(false);
  const { data, error, mutate: recheck } = useSWR<{ user: SessionUser }>("/auth/me");

  const signedOut = error instanceof ApiError && error.status === 401;

  useEffect(() => {
    if (signedOut) router.replace(`/admin/login?next=${encodeURIComponent(pathname)}`);
  }, [signedOut, pathname, router]);

  async function signOut() {
    try {
      await api.post("/auth/logout");
    } finally {
      await mutate(() => true, undefined, { revalidate: false });
      router.replace("/admin/login");
    }
  }

  if (error && !signedOut) {
    return (
      <div className="mx-auto max-w-xl p-6">
        <ErrorState message={error.message} onRetry={() => void recheck()} />
      </div>
    );
  }
  if (!data) return <ShellSkeleton />;

  if (data.user.role !== "ADMIN") {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6 text-center">
        <h1 className="text-3xl font-extrabold text-brown">No access</h1>
        <p className="text-muted">This account is not an admin account. Sign out and sign in with the admin account.</p>
        <Button onClick={signOut}>Sign out</Button>
      </main>
    );
  }

  const name = [data.user.firstName, data.user.lastName].filter(Boolean).join(" ");

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[16rem_1fr]">
      <a
        href="#admin-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-control focus:bg-white focus:px-4 focus:py-2 focus:font-semibold focus:text-brown"
      >
        Skip to content
      </a>

      <aside className="sticky top-0 hidden h-dvh flex-col gap-8 bg-brown p-4 md:flex">
        <Logo />
        <NavLinks />
      </aside>

      <Drawer open={menuOpen} onClose={() => setMenuOpen(false)}>
        <div className="flex h-full flex-col gap-8 p-4">
          <div className="flex items-center justify-between">
            <Logo />
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              aria-label="Close menu"
              className="rounded-control p-2 text-cream hover:bg-cream/15"
            >
              <CloseIcon />
            </button>
          </div>
          <NavLinks onNavigate={() => setMenuOpen(false)} />
        </div>
      </Drawer>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-line/30 bg-cream/95 px-4 py-2.5 backdrop-blur md:px-8">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Open menu"
            aria-expanded={menuOpen}
            className="-ml-2 rounded-control p-2.5 text-brown hover:bg-peach md:hidden"
          >
            <MenuIcon />
          </button>
          <div className="flex-1" />
          <span className="hidden text-sm text-muted sm:block">{name}</span>
          <Button variant="ghost" size="sm" onClick={signOut}>
            <LogoutIcon width={18} height={18} /> Sign out
          </Button>
        </header>
        <main id="admin-main" tabIndex={-1} className="flex-1 px-4 py-6 outline-none md:px-8 md:py-8">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
