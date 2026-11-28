import type { Metadata } from "next";
import { Suspense } from "react";
import { CustomersScreen } from "@/components/admin/customers/customers-screen";

export const metadata: Metadata = { title: "Customers" };

export const instant = false;

export default function AdminCustomersPage() {
  return (
    <Suspense fallback={null}>
      <CustomersScreen />
    </Suspense>
  );
}
