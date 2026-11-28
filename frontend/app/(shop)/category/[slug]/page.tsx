import type { Metadata } from "next";
import { Suspense } from "react";
import { CategoryView, findCategory } from "@/components/shop/category-view";
import { Container, ListingSkeleton } from "@/components/shop/page-parts";

export async function generateMetadata({ params }: PageProps<"/category/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const found = await findCategory(slug).catch(() => null);
  if (!found) return { title: "Collection" };
  return {
    title: found.category.name,
    description: found.category.description ?? `Shop ${found.category.name} gifts, many that you can personalise with your own photo.`,
  };
}

export default function CategoryPage({ params, searchParams }: PageProps<"/category/[slug]">) {
  return (
    <Container>
      <Suspense fallback={<ListingSkeleton />}>
        {Promise.all([params, searchParams]).then(([{ slug }, sp]) => (
          <CategoryView slug={slug} searchParams={sp} />
        ))}
      </Suspense>
    </Container>
  );
}
