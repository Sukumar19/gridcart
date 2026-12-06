import type { Metadata } from "next";
import { CheckoutView } from "@/components/shop/checkout-view";
import { Breadcrumbs, Container } from "@/components/shop/page-parts";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

export const instant = false;

export default function CheckoutPage() {
  return (
    <Container>
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Your cart", href: "/cart" }, { label: "Checkout" }]} />
      <h1 className="mb-6 text-3xl font-extrabold text-brown md:text-4xl">Checkout</h1>
      <CheckoutView />
    </Container>
  );
}
