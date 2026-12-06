import type { Metadata } from "next";
import Link from "next/link";
import { InfoPage, InfoSection } from "@/components/shop/info-page";
import { getStoreSettings } from "@/lib/shop/api";
import type { StoreSettings } from "@/lib/shop/types";

export const metadata: Metadata = { title: "Contact us", description: "How to reach Gridcart about an order or a question." };

export const instant = false;

export default async function ContactPage() {
  const settings = await getStoreSettings().catch((): StoreSettings | null => null);
  const store = settings?.store;
  const address = store ? [store.address.line1, store.address.line2, [store.address.city, store.address.postalCode].filter(Boolean).join(" - "), store.address.state].filter(Boolean) : [];

  return (
    <InfoPage title="Contact us" intro="We are happy to help with an order or a question.">
      <InfoSection title="Get in touch">
        {store?.supportEmail || store?.supportPhone ? (
          <ul className="flex flex-col gap-1.5">
            {store.supportPhone && (
              <li>
                Phone:{" "}
                <a href={`tel:${store.supportPhone.replace(/\s/g, "")}`} className="font-semibold text-action underline underline-offset-4">
                  {store.supportPhone}
                </a>
              </li>
            )}
            {store.supportEmail && (
              <li>
                Email:{" "}
                <a href={`mailto:${store.supportEmail}`} className="font-semibold text-action underline underline-offset-4">
                  {store.supportEmail}
                </a>
              </li>
            )}
          </ul>
        ) : (
          <p>Our phone number and email address will be shown here.</p>
        )}
        <p>
          If your question is about an order, please include the order number (it looks like GC-1001). You can find it on your{" "}
          <Link href="/track" className="font-semibold text-action underline underline-offset-4">
            order page
          </Link>
          .
        </p>
      </InfoSection>

      {address.length > 0 && store && (
        <InfoSection title="Our address">
          <address className="flex flex-col not-italic">
            <span className="font-semibold">{store.legalName ?? store.displayName}</span>
            {address.map((line) => (
              <span key={line}>{line}</span>
            ))}
            {store.gstin && <span className="mt-2">GSTIN: {store.gstin}</span>}
          </address>
        </InfoSection>
      )}

      <InfoSection title="Before you write">
        <p>
          Many answers are on our{" "}
          <Link href="/shipping" className="font-semibold text-action underline underline-offset-4">
            shipping
          </Link>{" "}
          and{" "}
          <Link href="/returns" className="font-semibold text-action underline underline-offset-4">
            returns and refunds
          </Link>{" "}
          pages.
        </p>
      </InfoSection>
    </InfoPage>
  );
}
