import type { Metadata } from "next";
import { ProfileView } from "@/components/shop/account/profile-view";

export const metadata: Metadata = { title: "My details", robots: { index: false } };

export const instant = false;

export default function AccountPage() {
  return <ProfileView />;
}
