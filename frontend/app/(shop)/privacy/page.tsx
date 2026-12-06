import type { Metadata } from "next";
import Link from "next/link";
import { InfoPage, InfoSection, List } from "@/components/shop/info-page";
import { getStoreSettings } from "@/lib/shop/api";
import type { StoreSettings } from "@/lib/shop/types";

export const metadata: Metadata = { title: "Privacy policy", description: "What personal information Gridcart collects, why, and how you can control it." };

export const instant = false;

export default async function PrivacyPage() {
  const settings = await getStoreSettings().catch((): StoreSettings | null => null);
  const store = settings?.store;
  const name = store?.legalName ?? store?.displayName ?? "Gridcart";

  return (
    <InfoPage title="Privacy policy" intro={`How ${name} handles your personal information.`}>
      <InfoSection title="What we collect">
        <List>
          <li>
            <strong>Your account:</strong> your name, email address and, if you give it, your mobile number. Your password is never stored as typed; only a scrambled version that cannot be turned back into it.
          </li>
          <li>
            <strong>Your orders:</strong> the items, the delivery address and phone number, any note you write, and whether and how the order was paid.
          </li>
          <li>
            <strong>Your photos:</strong> the pictures you upload to personalise a gift.
          </li>
          <li>
            <strong>Saved addresses:</strong> if you choose to save them in your account.
          </li>
        </List>
        <p>We never see or store your card number, UPI PIN or net banking details. Payments are taken in a window run by Razorpay.</p>
      </InfoSection>

      <InfoSection title="Why we use it">
        <List>
          <li>To make your gift, deliver it and tell you about your order.</li>
          <li>To take payment, give refunds and keep the records the law requires, such as invoices.</li>
          <li>To keep your account and our shop secure, and to answer your questions.</li>
        </List>
        <p>We do not sell your information, and we do not use it for advertising.</p>
      </InfoSection>

      <InfoSection title="Your photos">
        <p>
          Your photos are stored privately. They are not shown on the shop and are not visible to other customers. Only the people who make and pack your order can open them. We use them only to make your order, and we keep them with that order so we can sort out any problem with it.
        </p>
      </InfoSection>

      <InfoSection title="Who else sees it">
        <List>
          <li>
            <strong>Razorpay</strong> processes your payment and has its own privacy policy.
          </li>
          <li>
            <strong>Couriers</strong> receive the recipient&apos;s name, address and phone number so they can deliver.
          </li>
          <li>Our hosting and email services handle data for us under our instructions.</li>
          <li>Authorities, when the law requires us to share information.</li>
        </List>
      </InfoSection>

      <InfoSection title="Cookies and your browser">
        <p>We use only the small files the shop needs to work:</p>
        <List>
          <li>a sign-in cookie, so you stay signed in;</li>
          <li>a cart cookie, so your cart is still there when you come back;</li>
          <li>a small secret kept in your browser after you order without an account, so you can open that order on the same device.</li>
        </List>
        <p>We do not use advertising or tracking cookies.</p>
      </InfoSection>

      <InfoSection title="How long we keep it">
        <List>
          <li>Your account and saved addresses stay until you delete your account.</li>
          <li>Order records, including the delivery details you gave and the invoice, are kept for as long as the law requires for tax and accounting.</li>
        </List>
      </InfoSection>

      <InfoSection title="Your choices">
        <List>
          <li>
            You can change your details and addresses in <Link href="/account" className="font-semibold text-action underline underline-offset-4">your account</Link> at any time.
          </li>
          <li>
            You can delete your account there too. We remove your sign-in, saved addresses and cart, and keep only the order records we must keep. You can delete it once your orders in progress are finished.
          </li>
          <li>
            For a copy of your information, or to correct something you cannot change yourself,{" "}
            <Link href="/contact" className="font-semibold text-action underline underline-offset-4">
              contact us
            </Link>
            .
          </li>
        </List>
      </InfoSection>

      <InfoSection title="Keeping it safe">
        <p>We use an encrypted connection, keep passwords scrambled, and limit who can see orders and photos. No system is perfectly safe, so please choose a password you do not use anywhere else.</p>
      </InfoSection>

      <InfoSection title="Changes">
        <p>If we change this policy, the new version will be on this page.</p>
      </InfoSection>
    </InfoPage>
  );
}
