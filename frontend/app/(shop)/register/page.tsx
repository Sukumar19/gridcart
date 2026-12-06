import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthCard } from "@/components/shop/auth/auth-card";
import { RegisterForm } from "@/components/shop/auth/register-form";

export const metadata: Metadata = { title: "Create an account", robots: { index: false } };

export const instant = false;

export default function RegisterPage() {
  return (
    <AuthCard title="Create an account" description="Save your addresses and follow your orders. You can also buy without an account.">
      <Suspense fallback={null}>
        <RegisterForm />
      </Suspense>
    </AuthCard>
  );
}
