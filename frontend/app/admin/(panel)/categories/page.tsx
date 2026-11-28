import type { Metadata } from "next";
import { CategoriesScreen } from "@/components/admin/categories/categories-screen";

export const metadata: Metadata = { title: "Categories" };

export const instant = false;

export default function AdminCategoriesPage() {
  return <CategoriesScreen />;
}
