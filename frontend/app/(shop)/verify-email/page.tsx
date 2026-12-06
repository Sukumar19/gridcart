import type { Metadata } from "next";
import { AuthCard } from "@/components/shop/auth/auth-card";
import { VerifyEmailView } from "@/components/shop/auth/verify-email-view";

export const metadata: Metadata = { title: "Confirm your email", robots: { index: false }, referrer: "no-referrer" };

export const instant = false;

export default function VerifyEmailPage() {
  return (
    <AuthCard title="Confirm your email">
      <VerifyEmailView />
    </AuthCard>
  );
}
