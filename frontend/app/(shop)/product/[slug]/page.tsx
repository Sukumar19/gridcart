import type { Metadata } from "next";
import { Suspense } from "react";
import { Container } from "@/components/shop/page-parts";
import { ProductView } from "@/components/shop/product-view";
import { getProduct } from "@/lib/shop/api";

export async function generateMetadata({ params }: PageProps<"/product/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProduct(slug).catch(() => null);
  if (!product) return { title: "Gift not found" };

  const description = product.description?.replace(/\s+/g, " ").trim().slice(0, 160) || `${product.name} from Gridcart.`;
  const image = product.images[0]?.url;
  return {
    title: product.name,
    description,
    openGraph: { title: product.name, description, ...(image && { images: [image] }) },
  };
}

function ProductSkeleton() {
  return (
    <Container>
      <div className="grid gap-8 lg:grid-cols-2" aria-busy="true" aria-label="Loading gift">
        <div className="aspect-square animate-pulse rounded-card bg-peach motion-reduce:animate-none" />
        <div className="space-y-4">
          <div className="h-10 w-3/4 animate-pulse rounded bg-peach motion-reduce:animate-none" />
          <div className="h-8 w-1/3 animate-pulse rounded bg-peach motion-reduce:animate-none" />
          <div className="h-40 animate-pulse rounded bg-peach motion-reduce:animate-none" />
        </div>
      </div>
    </Container>
  );
}

export default function ProductPage({ params }: PageProps<"/product/[slug]">) {
  return <Suspense fallback={<ProductSkeleton />}>{params.then(({ slug }) => <ProductView slug={slug} />)}</Suspense>;
}
