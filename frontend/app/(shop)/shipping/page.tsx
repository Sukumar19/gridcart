import type { Metadata } from "next";
import { InfoPage, InfoSection, List } from "@/components/shop/info-page";
import { formatRupees } from "@/lib/format";
import { getStoreSettings } from "@/lib/shop/api";
import type { StoreSettings } from "@/lib/shop/types";

export const metadata: Metadata = { title: "Shipping", description: "Delivery areas, shipping charges and delivery time at Gridcart." };

export const instant = false;

export default async function ShippingPage() {
  const settings = await getStoreSettings().catch((): StoreSettings | null => null);
  const shipping = settings?.shipping;
  const delivery = settings?.delivery;

  const days =
    delivery && delivery.minDays !== null && delivery.maxDays !== null
      ? delivery.minDays === delivery.maxDays
        ? `${delivery.minDays} days`
        : `${delivery.minDays} to ${delivery.maxDays} days`
      : null;

  return (
    <InfoPage title="Shipping" intro="Where we deliver, what it costs and how long it takes.">
      <InfoSection title="Where we deliver">
        <p>We deliver to addresses across India. We do not ship outside India.</p>
      </InfoSection>

      <InfoSection title="Shipping charges">
        {shipping ? (
          shipping.flatFee === 0 ? (
            <p>Shipping is free.</p>
          ) : shipping.freeAbove !== null ? (
            <p>
              Shipping is {formatRupees(shipping.flatFee)} on orders below {formatRupees(shipping.freeAbove)}, and free on orders of {formatRupees(shipping.freeAbove)} and above. You see the exact amount in your cart before you pay.
            </p>
          ) : (
            <p>Shipping is {formatRupees(shipping.flatFee)} per order. You see the exact amount in your cart before you pay.</p>
          )
        ) : (
          <p>You see the exact shipping charge in your cart before you pay.</p>
        )}
        <p>All prices include GST.</p>
      </InfoSection>

      <InfoSection title="How long it takes">
        {days && <p>Delivery usually takes {days}.</p>}
        <p>
          Gifts that you personalise with your photo are made after you order them.
          {delivery?.productionDays ? ` Making takes about ${delivery.productionDays} ${delivery.productionDays === 1 ? "day" : "days"} before the gift is handed to the courier.` : ""}
        </p>
        <p>Delivery times can be longer in some areas, or around festivals and public holidays.</p>
      </InfoSection>

      <InfoSection title="Tracking your order">
        <List>
          <li>Your order page shows each step: payment received, confirmed, packed, shipped and delivered.</li>
          <li>When your order ships, the courier name and tracking number appear on that page, with a link to follow the parcel.</li>
          <li>If you ordered without an account, open your order from the link you were given after paying.</li>
        </List>
      </InfoSection>

      <InfoSection title="Before you order">
        <p>Please check the address, the PIN code and the phone number. The courier may need to call the person receiving the gift.</p>
      </InfoSection>
    </InfoPage>
  );
}
