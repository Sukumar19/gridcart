"use client";

import Link from "next/link";
import { Button, buttonClass } from "@/components/ui/button";
import { Container } from "@/components/shop/page-parts";

export default function ShopError({ reset }: { error: Error; reset: () => void }) {
  return (
    <Container className="flex flex-col items-center gap-4 py-20 text-center">
      <h1 className="text-3xl font-extrabold text-brown">Something went wrong</h1>
      <p className="max-w-md text-muted">We could not load this page. Please try again in a moment.</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Button onClick={reset}>Try again</Button>
        <Link href="/" className={buttonClass("secondary")}>
          Go to the home page
        </Link>
      </div>
    </Container>
  );
}
