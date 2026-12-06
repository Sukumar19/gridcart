import type { Metadata } from "next";
import Link from "next/link";
import { InfoPage, InfoSection, List } from "@/components/shop/info-page";

export const metadata: Metadata = { title: "Returns and refunds", description: "What to do if your Gridcart order arrives damaged, defective or wrong." };

export const instant = false;

export default function ReturnsPage() {
  return (
    <InfoPage title="Returns and refunds" intro="Our gifts are made for you, so please read this before you order.">
      <InfoSection title="Our returns policy">
        <p>
          Many of our gifts are made to order, some with your own photo, so we cannot take them back if you change your mind. We make an exception when something is wrong with what you received.
        </p>
        <p>You can ask for a replacement or a refund if your order arrives:</p>
        <List>
          <li>damaged,</li>
          <li>defective, or</li>
          <li>not what you ordered (a wrong item).</li>
        </List>
      </InfoSection>

      <InfoSection title="How to report a problem">
        <ol className="flex list-decimal flex-col gap-1.5 pl-6">
          <li>
            <strong>Within 48 hours of delivery</strong>, contact us with your order number.
          </li>
          <li>Send clear photos of the item and of the packaging.</li>
          <li>We will look at the photos and offer a replacement or a refund.</li>
        </ol>
        <p>
          Reports made after 48 hours may not be accepted. <Link href="/contact" className="font-semibold text-action underline underline-offset-4">Contact us</Link>
        </p>
      </InfoSection>

      <InfoSection title="Refunds">
        <p>
          A refund goes back to the way you paid, through Razorpay. Banks and card issuers usually take a few working days to show it. Your order page shows when a refund has been sent.
        </p>
      </InfoSection>

      <InfoSection title="Cancelling an order">
        <p>
          To cancel an order, contact us with your order number as soon as you can. Because gifts are made to order, we can only say whether it can still be cancelled after we look at where your order is.
        </p>
      </InfoSection>
    </InfoPage>
  );
}
