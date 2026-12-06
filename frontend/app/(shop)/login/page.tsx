import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthCard } from "@/components/shop/auth/auth-card";
import { LoginForm } from "@/components/shop/auth/login-form";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export const instant = false;

export default function LoginPage() {
  return (
    <AuthCard title="Sign in" description="Welcome back. Sign in to see your orders and save time at checkout.">
      <Suspense fallback={null}>
        <LoginForm />
      </Suspense>
    </AuthCard>
  );
}
