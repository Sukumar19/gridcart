import type { Metadata } from "next";
import { AuthCard } from "@/components/shop/auth/auth-card";
import { ForgotPasswordForm } from "@/components/shop/auth/forgot-password-form";

export const metadata: Metadata = { title: "Forgot your password", robots: { index: false } };

export const instant = false;

export default function ForgotPasswordPage() {
  return (
    <AuthCard title="Forgot your password?" description="Enter your email and we will send you a link to choose a new one.">
      <ForgotPasswordForm />
    </AuthCard>
  );
}
