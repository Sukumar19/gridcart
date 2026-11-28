import type { Metadata } from "next";
import { Suspense } from "react";
import { InventoryScreen } from "@/components/admin/inventory/inventory-screen";

export const metadata: Metadata = { title: "Inventory" };

export const instant = false;

export default function AdminInventoryPage() {
  return (
    <Suspense fallback={null}>
      <InventoryScreen />
    </Suspense>
  );
}
