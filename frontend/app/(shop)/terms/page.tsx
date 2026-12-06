import type { Metadata } from "next";
import Link from "next/link";
import { InfoPage, InfoSection, List } from "@/components/shop/info-page";
import { getStoreSettings } from "@/lib/shop/api";
import type { StoreSettings } from "@/lib/shop/types";

export const metadata: Metadata = { title: "Terms of use", description: "The terms for using the Gridcart website and buying from us." };

export const instant = false;

const link = "font-semibold text-action underline underline-offset-4";

export default async function TermsPage() {
  const settings = await getStoreSettings().catch((): StoreSettings | null => null);
  const store = settings?.store;
  const name = store?.legalName ?? store?.displayName ?? "Gridcart";

  return (
    <InfoPage title="Terms of use" intro="Please read these terms before you use the shop or place an order.">
      <InfoSection title="About these terms">
        <p>
          This website is run by {name}
          {store?.address.city ? `, ${store.address.city}` : ""}, India. By using the website or placing an order you agree to these terms and to our{" "}
          <Link href="/privacy" className={link}>
            privacy policy
          </Link>
          .
        </p>
      </InfoSection>

      <InfoSection title="Orders and prices">
        <List>
          <li>All prices are in Indian rupees and include GST. Shipping, if any, is shown before you pay.</li>
          <li>An order is confirmed when we have received your payment.</li>
          <li>We may cancel an order, for example if an item is no longer available or a price was shown wrongly. If we do, you get a full refund of what you paid.</li>
        </List>
      </InfoSection>

      <InfoSection title="Payment">
        <p>Payments are taken securely by Razorpay. We never see your card details. If a payment does not go through, you can try again while we hold your order for you.</p>
      </InfoSection>

      <InfoSection title="Personalised gifts and your photos">
        <List>
          <li>You confirm that you own the photos you upload or have permission to use them, and that they do not break the law or anyone&apos;s rights.</li>
          <li>We may refuse or cancel an order if a photo is unlawful, offensive or not yours to use. You would be refunded.</li>
          <li>Your gift is made from the photo you upload. A small or blurry photo can look blurry on the gift, so please upload the clearest picture you have.</li>
        </List>
      </InfoSection>

      <InfoSection title="Delivery, returns and cancellations">
        <p>
          Delivery is explained on our{" "}
          <Link href="/shipping" className={link}>
            shipping page
          </Link>{" "}
          and returns, refunds and cancellations on our{" "}
          <Link href="/returns" className={link}>
            returns and refunds page
          </Link>
          . Delivery times are estimates, not promises.
        </p>
      </InfoSection>

      <InfoSection title="Your account">
        <p>Keep your password to yourself. You are responsible for what happens under your account. You can delete your account at any time from your account page.</p>
      </InfoSection>

      <InfoSection title="Using the website">
        <p>Please do not misuse the website, for example by trying to break into it, overloading it or copying it in bulk. We may block access if this happens.</p>
      </InfoSection>

      <InfoSection title="Our responsibility">
        <p>We take care to describe our gifts accurately and to make them well. As far as the law allows, our responsibility for an order is limited to the amount you paid for it. Nothing here limits your rights under Indian consumer law.</p>
      </InfoSection>

      <InfoSection title="Changes and law">
        <p>We may change these terms, and the version on this page is the one that applies. These terms are governed by the laws of India.</p>
      </InfoSection>

      <InfoSection title="Contact">
        <p>
          Questions about these terms?{" "}
          <Link href="/contact" className={link}>
            Contact us
          </Link>
          .
        </p>
      </InfoSection>
    </InfoPage>
  );
}
