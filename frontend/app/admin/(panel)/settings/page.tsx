import type { Metadata } from "next";
import { SettingsScreen } from "@/components/admin/settings/settings-screen";

export const metadata: Metadata = { title: "Settings" };

export const instant = false;

export default function AdminSettingsPage() {
  return <SettingsScreen />;
}
