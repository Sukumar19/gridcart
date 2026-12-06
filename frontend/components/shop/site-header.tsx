import Image from "next/image";
import Link from "next/link";
import { getCategories } from "@/lib/shop/api";
import type { CategoryGroup } from "@/lib/shop/types";
import { SearchIcon } from "@/components/ui/icons";
import { MobileMenu, type MenuSection } from "./mobile-menu";
import { NavMenu, type MenuItem } from "./nav-menu";
import { CartLink } from "./cart-link";
import { AccountLink } from "./account-link";
import { SearchBox } from "./search-box";

const linksOf = (groups: CategoryGroup[], slug: string): MenuItem[] =>
  groups.find((g) => g.slug === slug)?.categories.map((c) => ({ href: `/category/${c.slug}`, label: c.name })) ?? [];

export async function SiteHeader() {
  // The shop must still open when the catalogue cannot be reached, so the menus just come up empty.
  const groups = await getCategories().catch((): CategoryGroup[] => []);
  const types = linksOf(groups, "type");
  const occasions = linksOf(groups, "occasion");
  const recipients = linksOf(groups, "recipient");

  const sections: MenuSection[] = [
    { title: "Collections", items: types },
    { title: "Occasions", items: occasions },
    { title: "Gifts for", items: recipients },
  ].filter((s) => s.items.length > 0);

  return (
    <header className="sticky top-0 z-40 rounded-b-section bg-brown text-cream shadow-md">
      <div className="mx-auto flex w-full max-w-7xl items-center gap-3 px-4 py-3 md:gap-6 md:px-6">
        <MobileMenu sections={sections} />

        <Link href="/" aria-label="Gridcart home" className="mx-auto shrink-0 rounded-control lg:mx-0">
          <Image src="/brand/logo-horizontal-light.png" alt="Gridcart" width={727} height={224} loading="eager" className="h-10 w-auto md:h-12" />
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          <Link href="/" className="flex min-h-11 items-center rounded-control px-3 font-semibold hover:bg-cream/15">
            Home
          </Link>
          <Link href="/products" className="flex min-h-11 items-center rounded-control px-3 font-semibold hover:bg-cream/15">
            Shop
          </Link>
          <NavMenu label="Collections" items={types} />
          <NavMenu label="Occasions" items={occasions} />
          <Link href="/about" className="flex min-h-11 items-center rounded-control px-3 font-semibold hover:bg-cream/15">
            About us
          </Link>
          <Link href="/contact" className="flex min-h-11 items-center rounded-control px-3 font-semibold hover:bg-cream/15">
            Contact
          </Link>
        </nav>

        <SearchBox className="hidden max-w-md flex-1 md:block lg:ml-auto" />

        <Link href="/search" aria-label="Search" className="flex size-11 items-center justify-center rounded-control hover:bg-cream/15 md:hidden">
          <SearchIcon />
        </Link>

        <AccountLink />
        <CartLink />
      </div>
    </header>
  );
}
