import type { ReactNode } from "react";
import { Breadcrumbs, Container, PageTitle } from "./page-parts";

// A plain, readable layout for the About, Contact, policy and terms pages.
export function InfoPage({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
  return (
    <Container>
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: title }]} />
      <PageTitle title={title} description={intro} />
      <div className="flex max-w-3xl flex-col gap-8 leading-7 text-ink">{children}</div>
    </Container>
  );
}

export function InfoSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-bold text-brown">{title}</h2>
      {children}
    </section>
  );
}

export function List({ children }: { children: ReactNode }) {
  return <ul className="flex list-disc flex-col gap-1.5 pl-6">{children}</ul>;
}
