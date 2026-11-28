import type { Metadata } from "next";
import Image from "next/image";
import { Suspense } from "react";
import { LoginForm } from "@/components/admin/login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function AdminLoginPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-card bg-white p-6 shadow-md sm:p-8">
        <Image src="/brand/logo-horizontal-dark.png" alt="Gridcart" width={717} height={200} loading="eager" className="mx-auto mb-6 h-14 w-auto" />
        <h1 className="mb-1 text-center text-2xl font-extrabold text-brown">Admin sign in</h1>
        <p className="mb-6 text-center text-muted">For the Gridcart owner and staff only.</p>
        <Suspense fallback={null}>
          <LoginForm />
        </Suspense>
      </div>
    </main>
  );
}
