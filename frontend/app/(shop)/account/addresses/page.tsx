import type { Metadata } from "next";
import { AddressesView } from "@/components/shop/account/addresses-view";

export const metadata: Metadata = { title: "My addresses", robots: { index: false } };

export const instant = false;

export default function AddressesPage() {
  return <AddressesView />;
}
