import type { Metadata } from "next";
import { Suspense } from "react";
import { SalesScreen } from "@/components/admin/sales/sales-screen";

export const metadata: Metadata = { title: "Sales" };

export const instant = false;

export default function AdminSalesPage() {
  return (
    <Suspense fallback={null}>
      <SalesScreen />
    </Suspense>
  );
}
