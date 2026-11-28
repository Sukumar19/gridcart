import type { Metadata } from "next";
import { Suspense } from "react";
import { Breadcrumbs, Container, ListingSkeleton } from "@/components/shop/page-parts";
import { SearchResults } from "@/components/shop/search-results";

export const metadata: Metadata = { title: "Search", robots: { index: false } };

export default function SearchPage({ searchParams }: PageProps<"/search">) {
  return (
    <Container>
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Search" }]} />
      <Suspense fallback={<ListingSkeleton />}>{searchParams.then((sp) => <SearchResults searchParams={sp} />)}</Suspense>
    </Container>
  );
}
