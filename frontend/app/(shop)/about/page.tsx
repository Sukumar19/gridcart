import type { Metadata } from "next";
import Link from "next/link";
import { InfoPage, InfoSection } from "@/components/shop/info-page";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "About us",
  description: "Gridcart makes gifts you can personalise with your own photo, made to order in Chennai and delivered across India.",
};

export const instant = false;

export default function AboutPage() {
  return (
    <InfoPage title="About us" intro="Gifts you can make your own, with a photo that matters to you.">
      <InfoSection title="What we do">
        <p>
          Gridcart is an online gift shop in Chennai. Many of our gifts, such as photo lamps, frames and crystal keepsakes, can be personalised with your own photo. You choose the gift, upload your photo, and we make it for you.
        </p>
        <p>We deliver across India.</p>
      </InfoSection>

      <InfoSection title="How it works">
        <ol className="flex list-decimal flex-col gap-1.5 pl-6">
          <li>Choose a gift. Gifts that can be personalised say so on the product page.</li>
          <li>Upload the photo you want on it. Your photo is used only to make your order and is never shown to other customers.</li>
          <li>Pay securely online. Card, UPI and net banking are handled by Razorpay, so we never see your card details.</li>
          <li>We make your gift and ship it. You can follow it on your order page.</li>
        </ol>
      </InfoSection>

      <InfoSection title="Questions?">
        <p>
          Read about <Link href="/shipping" className="font-semibold text-action underline underline-offset-4">shipping</Link> and{" "}
          <Link href="/returns" className="font-semibold text-action underline underline-offset-4">returns and refunds</Link>, or get in touch.
        </p>
        <div>
          <Link href="/contact" className={buttonClass("primary")}>
            Contact us
          </Link>
        </div>
      </InfoSection>
    </InfoPage>
  );
}
