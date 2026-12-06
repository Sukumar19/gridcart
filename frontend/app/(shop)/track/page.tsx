import type { Metadata } from "next";
import { Breadcrumbs, Container } from "@/components/shop/page-parts";
import { TrackLanding } from "@/components/shop/account/track-landing";

export const metadata: Metadata = { title: "Track your order" };

export const instant = false;

export default function TrackPage() {
  return (
    <Container>
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Track your order" }]} />
      <h1 className="mb-6 text-3xl font-extrabold text-brown md:text-4xl">Track your order</h1>
      <TrackLanding />
    </Container>
  );
}
