import type { Metadata } from "next";
import { CartView } from "@/components/shop/cart-view";
import { Breadcrumbs, Container } from "@/components/shop/page-parts";

export const metadata: Metadata = { title: "Your cart", robots: { index: false } };

export const instant = false;

export default function CartPage() {
  return (
    <Container>
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Your cart" }]} />
      <h1 className="mb-6 text-3xl font-extrabold text-brown md:text-4xl">Your cart</h1>
      <CartView />
    </Container>
  );
}
