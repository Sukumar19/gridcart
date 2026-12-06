import type { Metadata } from "next";
import { AccountShell } from "@/components/shop/account/account-shell";
import { Breadcrumbs, Container } from "@/components/shop/page-parts";

export const metadata: Metadata = { title: "My account", robots: { index: false } };

export default function AccountLayout({ children }: LayoutProps<"/account">) {
  return (
    <Container>
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "My account" }]} />
      <h1 className="mb-6 text-3xl font-extrabold text-brown md:text-4xl">My account</h1>
      <AccountShell>{children}</AccountShell>
    </Container>
  );
}
