import type { Metadata } from "next";
import { Suspense } from "react";
import { ListingView } from "@/components/shop/listing-view";
import { Breadcrumbs, Container, ListingSkeleton, PageTitle } from "@/components/shop/page-parts";
import { parseFilters } from "@/lib/shop/query";

export const metadata: Metadata = {
  title: "Shop all gifts",
  description: "Lamps, photo frames, crystal gifts and more. Many can be personalised with your own photo.",
};

export default function ProductsPage({ searchParams }: PageProps<"/products">) {
  return (
    <Container>
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Shop" }]} />
      <PageTitle title="All gifts" description="Choose a gift, or personalise one with your own photo." />
      <Suspense fallback={<ListingSkeleton />}>{searchParams.then((sp) => <ListingView basePath="/products" filters={parseFilters(sp)} />)}</Suspense>
    </Container>
  );
}
