"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { buttonClass } from "@/components/ui/button";
import { CloseIcon, MenuIcon } from "@/components/ui/icons";
import { Drawer } from "@/components/ui/drawer";
import { SearchBox } from "./search-box";
import type { MenuItem } from "./nav-menu";
import { useMe } from "./shop-providers";

export interface MenuSection {
  title: string;
  items: MenuItem[];
}

export function MobileMenu({ sections }: { sections: MenuSection[] }) {
  const [open, setOpen] = useState(false);
  const me = useMe();
  const close = () => setOpen(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open menu"
        aria-expanded={open}
        className="-ml-2 flex size-11 items-center justify-center rounded-control hover:bg-cream/15 lg:hidden"
      >
        <MenuIcon />
      </button>
      <Drawer open={open} onClose={close} label="Menu" className="bg-cream text-ink lg:hidden">
        <div className="flex flex-col gap-6 p-4">
          <div className="flex items-center justify-between rounded-control bg-brown p-3">
            <Image src="/brand/logo-horizontal-light.png" alt="Gridcart" width={727} height={224} className="h-9 w-auto" />
            <button type="button" onClick={close} aria-label="Close menu" className="flex size-10 items-center justify-center rounded-control text-cream hover:bg-cream/15">
              <CloseIcon />
            </button>
          </div>
          <SearchBox id="menu-search" className="md:hidden" />
          {me ? (
            <div className="flex flex-col rounded-card bg-white p-2 shadow-sm">
              <p className="px-3 py-2 font-bold text-brown">Hi, {me.firstName}</p>
              {[
                { href: "/account/orders", label: "My orders" },
                { href: "/account", label: "My details" },
                { href: "/account/addresses", label: "My addresses" },
              ].map((link) => (
                <Link key={link.href} href={link.href} onClick={close} className="block min-h-11 rounded-control px-3 py-2.5 font-medium hover:bg-peach">
                  {link.label}
                </Link>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <Link href="/login" onClick={close} className={buttonClass("primary")}>
                Sign in
              </Link>
              <Link href="/register" onClick={close} className={buttonClass("secondary")}>
                Sign up
              </Link>
            </div>
          )}
          <nav aria-label="Menu" className="flex flex-col gap-6">
            <ul className="flex flex-col">
              <li>
                <Link href="/" onClick={close} className="block min-h-11 rounded-control px-3 py-2.5 text-lg font-bold text-brown hover:bg-peach">
                  Home
                </Link>
              </li>
              <li>
                <Link href="/products" onClick={close} className="block min-h-11 rounded-control px-3 py-2.5 text-lg font-bold text-brown hover:bg-peach">
                  Shop everything
                </Link>
              </li>
            </ul>
            {sections.map((section) => (
              <div key={section.title}>
                <h2 className="mb-1 px-3 text-sm font-bold uppercase tracking-wide text-muted">{section.title}</h2>
                <ul>
                  {section.items.map((item) => (
                    <li key={item.href}>
                      <Link href={item.href} onClick={close} className="block min-h-11 rounded-control px-3 py-2.5 font-medium hover:bg-peach">
                        {item.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <div>
              <h2 className="mb-1 px-3 text-sm font-bold uppercase tracking-wide text-muted">Help</h2>
              <ul>
                {[
                  { href: "/about", label: "About us" },
                  { href: "/contact", label: "Contact" },
                  { href: "/shipping", label: "Shipping" },
                  { href: "/returns", label: "Returns and refunds" },
                  { href: "/track", label: "Track your order" },
                ].map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} onClick={close} className="block min-h-11 rounded-control px-3 py-2.5 font-medium hover:bg-peach">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </nav>
        </div>
      </Drawer>
    </>
  );
}
