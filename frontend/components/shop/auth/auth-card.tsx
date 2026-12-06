import type { ReactNode } from "react";
import { Container } from "@/components/shop/page-parts";

// The card every sign-in, sign-up and recovery page sits in.
export function AuthCard({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <Container className="flex justify-center">
      <div className="w-full max-w-md rounded-section bg-white p-6 shadow-md sm:p-8">
        <h1 className="mb-1 text-3xl font-extrabold text-brown">{title}</h1>
        {description && <p className="mb-6 text-muted">{description}</p>}
        {!description && <div className="mb-6" />}
        {children}
      </div>
    </Container>
  );
}
