import type { Metadata } from "next";
import { Suspense } from "react";
import { ProductList } from "@/components/admin/products/product-list";

export const metadata: Metadata = { title: "Products" };

// Admin pages load their data in the browser after the signed-in check, so they cannot be instant.
export const instant = false;

export default function AdminProductsPage() {
  return (
    <Suspense fallback={null}>
      <ProductList />
    </Suspense>
  );
}
