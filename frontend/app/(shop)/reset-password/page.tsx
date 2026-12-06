import type { Metadata } from "next";
import { AuthCard } from "@/components/shop/auth/auth-card";
import { ResetPasswordForm } from "@/components/shop/auth/reset-password-form";

// The reset secret sits after the # in the link, so this page must never be indexed or cached with it.
export const metadata: Metadata = { title: "Choose a new password", robots: { index: false }, referrer: "no-referrer" };

export const instant = false;

export default function ResetPasswordPage() {
  return (
    <AuthCard title="Choose a new password">
      <ResetPasswordForm />
    </AuthCard>
  );
}
