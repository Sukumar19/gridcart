import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { Container } from "@/components/shop/page-parts";

export default function ShopNotFound() {
  return (
    <Container className="flex flex-col items-center gap-4 py-20 text-center">
      <p className="text-6xl font-extrabold text-orange" aria-hidden="true">404</p>
      <h1 className="text-3xl font-extrabold text-brown">We could not find that page</h1>
      <p className="max-w-md text-muted">The link may be old, or the gift may no longer be available.</p>
      <Link href="/products" className={buttonClass("primary")}>
        Browse all gifts
      </Link>
    </Container>
  );
}
