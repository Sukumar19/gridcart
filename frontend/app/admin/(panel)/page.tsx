import type { Metadata } from "next";
import { DashboardScreen } from "@/components/admin/dashboard/dashboard-screen";

export const metadata: Metadata = { title: "Dashboard" };

export const instant = false;

export default function AdminHomePage() {
  return <DashboardScreen />;
}
