import type { Metadata } from "next";
import { Suspense } from "react";
import { ProductEditor } from "@/components/admin/products/product-editor";
import { Skeleton } from "@/components/ui/feedback";

export const metadata: Metadata = { title: "Edit product" };

export const instant = false;

export default function AdminEditProductPage({ params }: PageProps<"/admin/products/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>{params.then(({ id }) => <ProductEditor id={id} />)}</Suspense>
  );
}
