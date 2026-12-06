import Image from "next/image";
import Link from "next/link";
import { buttonClass } from "@/components/ui/button";

// Shown for any address that matches no page, including ones outside the shop such as a mistyped admin link.
export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col items-center justify-center gap-4 px-4 py-16 text-center">
      <Image src="/brand/logo-horizontal-dark.png" alt="Gridcart" width={717} height={200} className="h-14 w-auto" />
      <p className="text-6xl font-extrabold text-orange" aria-hidden="true">
        404
      </p>
      <h1 className="text-3xl font-extrabold text-brown">We could not find that page</h1>
      <p className="text-muted">The link may be old or mistyped.</p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link href="/" className={buttonClass("primary")}>
          Go to the home page
        </Link>
        <Link href="/products" className={buttonClass("secondary")}>
          Browse gifts
        </Link>
      </div>
    </main>
  );
}
