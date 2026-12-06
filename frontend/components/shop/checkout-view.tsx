"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import useSWR from "swr";
import { ApiError, api, errorMessage } from "@/lib/api";
import { formatPhone, formatRupees, variantLabel } from "@/lib/format";
import { INDIAN_STATES } from "@/lib/india";
import type { SavedAddress } from "@/lib/shop/account-types";
import type { Cart, Order } from "@/lib/shop/cart-types";
import { buildCheckoutBody, emptyForm, fromApiErrors, validateCheckout, type CheckoutForm, type FieldErrors } from "@/lib/shop/checkout-form";
import { saveOrderToken } from "@/lib/shop/order-token";
import { payForOrder } from "@/lib/shop/pay";
import { Button, buttonClass } from "@/components/ui/button";
import { Banner, EmptyState, ErrorState, Skeleton, useToast } from "@/components/ui/feedback";
import { CheckboxField, SelectField, TextAreaField, TextField } from "@/components/ui/fields";
import { PriceSummary } from "./price-summary";
import { useCart, useMeState } from "./shop-providers";

function Card({ title, step, children }: { title: string; step: number; children: React.ReactNode }) {
  return (
    <section aria-labelledby={`step-${step}`} className="rounded-card bg-white p-5 shadow-sm md:p-6">
      <h2 id={`step-${step}`} className="mb-4 flex items-center gap-3 text-xl font-bold text-brown">
        <span aria-hidden="true" className="flex size-8 items-center justify-center rounded-full bg-brown text-base text-cream">
          {step}
        </span>
        {title}
      </h2>
      <div className="grid gap-4">{children}</div>
    </section>
  );
}

function SummaryBody({ cart }: { cart: Cart }) {
  return (
    <>
      <ul className="mb-5 flex flex-col gap-4" aria-label="Items in your order">
        {cart.items.map((item) => (
          <li key={item.id} className="flex gap-3">
            <div className="relative size-16 shrink-0 overflow-hidden rounded-control bg-peach">
              {item.product.imageUrl && <Image src={item.product.imageUrl} alt="" fill sizes="64px" className="object-cover" />}
              <span aria-hidden="true" className="absolute right-0 top-0 rounded-bl-control bg-brown px-1.5 text-xs font-bold leading-5 text-cream">
                {item.quantity}
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-brown">{item.product.name}</p>
              <p className="text-sm text-muted">
                {variantLabel(item.variant) !== "Standard" && `${variantLabel(item.variant)} · `}Quantity {item.quantity}
                {item.photos.length > 0 && ` · ${item.photos.length === 1 ? "1 photo" : `${item.photos.length} photos`}`}
              </p>
            </div>
            <p className="font-semibold">{formatRupees(item.lineTotal)}</p>
          </li>
        ))}
      </ul>
      <PriceSummary {...cart.summary} />
    </>
  );
}

// A saved address fills in every delivery field at once.
const fieldsOf = (a: SavedAddress) => ({
  recipientName: a.recipientName,
  recipientPhone: a.phone,
  line1: a.line1,
  line2: a.line2 ?? "",
  landmark: a.landmark ?? "",
  city: a.city,
  state: a.state,
  postalCode: a.postalCode,
});

const NEW_ADDRESS = "new";

export function CheckoutView() {
  const router = useRouter();
  const toast = useToast();
  const { me, ready } = useMeState();
  const { cart, loading, failed, refresh } = useCart();
  const { data: saved } = useSWR<{ addresses: SavedAddress[] }>(me ? "/account/addresses" : null, { revalidateOnFocus: false });
  const addresses = saved?.addresses ?? [];

  const [form, setForm] = useState<CheckoutForm>(emptyForm);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [banner, setBanner] = useState<{ title: string; text?: string; cartLink?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  // The cart empties the moment the order is placed; this keeps the summary on screen while the payment window is open.
  const [snapshot, setSnapshot] = useState<Cart | null>(null);
  const [prefilled, setPrefilled] = useState(false);
  // null until the saved addresses have arrived; then a saved address's id, or NEW_ADDRESS for typing a different one.
  const [choice, setChoice] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  // Signed-in customers start with what we already know about them. Typing always wins over this.
  if (me && !prefilled) {
    setPrefilled(true);
    setForm((f) => ({
      ...f,
      email: f.email || me.email,
      phone: f.phone || me.phone || "",
      recipientName: f.recipientName || [me.firstName, me.lastName].filter(Boolean).join(" "),
    }));
  }

  // The default saved address is chosen to begin with; typing a different one is one tap away.
  if (saved && choice === null) {
    const first = addresses.find((a) => a.isDefault) ?? addresses[0];
    setChoice(first ? first.id : NEW_ADDRESS);
    if (first) setForm((f) => ({ ...f, ...fieldsOf(first), saveAddress: false }));
  }

  function choose(id: string) {
    setChoice(id);
    setErrors({});
    const address = addresses.find((a) => a.id === id);
    if (address) {
      setForm((f) => ({ ...f, ...fieldsOf(address), saveAddress: false }));
    } else if (me) {
      setForm((f) => ({ ...f, recipientName: [me.firstName, me.lastName].filter(Boolean).join(" "), recipientPhone: "", line1: "", line2: "", landmark: "", city: "", state: "", postalCode: "" }));
    }
  }
  const usingSaved = choice !== null && choice !== NEW_ADDRESS;

  const set = <K extends keyof CheckoutForm>(key: K, value: CheckoutForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    if (key in errors) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const focusFirstError = () =>
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !cart) return;

    const found = validateCheckout(form);
    setErrors(found);
    setBanner(null);
    if (Object.keys(found).length > 0) {
      focusFirstError();
      return;
    }

    setSnapshot(cart);
    setBusy(true);
    let order: Order;
    let token: string | undefined;
    try {
      const placed = await api.post<{ order: Order; trackingToken: string | null }>("/checkout", buildCheckoutBody(form, me !== null));
      order = placed.order;
      token = placed.trackingToken ?? undefined;
      if (token) saveOrderToken(order.id, token);
    } catch (error) {
      setBusy(false);
      await refresh().catch(() => undefined);
      if (error instanceof ApiError && error.code === "VALIDATION_ERROR") {
        setErrors(fromApiErrors(error.fieldErrors));
        setBanner({ title: "Please check the highlighted fields" });
        focusFirstError();
      } else if (error instanceof ApiError && (error.code === "CART_HAS_ISSUES" || error.code === "INSUFFICIENT_STOCK")) {
        setBanner({ title: "Something in your cart changed", text: error.message, cartLink: true });
      } else if (error instanceof ApiError && error.code === "CART_EMPTY") {
        setBanner({ title: "Your cart is empty", cartLink: true });
      } else {
        setBanner({ title: "We could not place your order", text: errorMessage(error) });
      }
      return;
    }

    // The order now exists and holds its stock, so from here every road ends on a page that can take the payment again.
    await refresh().catch(() => undefined);
    try {
      const outcome = await payForOrder(order, token);
      if (outcome.status === "paid") router.push(`/orders/${order.id}/confirmed`);
      else if (outcome.status === "confirming") router.push(`/checkout/processing?order=${order.id}&paid=1`);
      else {
        if (outcome.failure) toast.error(outcome.failure);
        router.push(`/checkout/processing?order=${order.id}`);
      }
    } catch (error) {
      toast.error(errorMessage(error));
      router.push(`/checkout/processing?order=${order.id}`);
    }
  }

  if (loading && !cart) {
    return (
      <div aria-busy="true" aria-label="Loading checkout" className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="flex flex-col gap-4">
          <Skeleton className="h-40 w-full rounded-card" />
          <Skeleton className="h-96 w-full rounded-card" />
        </div>
        <Skeleton className="h-72 w-full rounded-card" />
      </div>
    );
  }
  if (failed || !cart) return <ErrorState message="We could not load your cart. Check your connection and try again." onRetry={() => void refresh()} />;

  if (cart.items.length === 0 && !busy) {
    return (
      <EmptyState
        title="Your cart is empty"
        message="Add something to your cart to check out."
        action={
          <Link href="/products" className={buttonClass("primary")}>
            Browse gifts
          </Link>
        }
      />
    );
  }

  const shown = busy && snapshot ? snapshot : cart;
  const blocked = !shown.summary.canCheckout;

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <details className="rounded-card bg-white p-4 shadow-sm lg:hidden">
        <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 font-bold text-brown">
          Order summary
          <span>{formatRupees(shown.summary.total)}</span>
        </summary>
        <div className="mt-4">
          <SummaryBody cart={shown} />
        </div>
      </details>

      <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-6">
        {blocked && (
          <Banner tone="warning" title="Some items in your cart need attention">
            <Link href="/cart" className="font-semibold text-action underline underline-offset-4">
              Review your cart
            </Link>{" "}
            before you pay.
          </Banner>
        )}
        {banner && (
          <Banner tone="danger" title={banner.title}>
            {banner.text && <p>{banner.text}</p>}
            {banner.cartLink && (
              <Link href="/cart" className="font-semibold underline underline-offset-4">
                Review your cart
              </Link>
            )}
          </Banner>
        )}

        <Card step={1} title="Contact">
          {ready && !me && (
            <p className="text-muted">
              Have an account?{" "}
              <Link href="/login?next=/checkout" className="font-semibold text-action underline underline-offset-4">
                Sign in
              </Link>{" "}
              to use your saved addresses. You can also continue as a guest.
            </p>
          )}
          <TextField label="Email" type="email" autoComplete="email" required value={form.email} error={errors.email} help="We use this for your order updates." onChange={(e) => set("email", e.target.value)} />
          <TextField label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" required value={form.phone} error={errors.phone} help="10 digits, for delivery updates." onChange={(e) => set("phone", e.target.value)} />
        </Card>

        <Card step={2} title="Delivery address">
          {addresses.length > 0 && (
            <fieldset className="grid gap-3">
              <legend className="mb-1 text-sm font-semibold text-brown">Where should we deliver?</legend>
              {addresses.map((a) => (
                <label key={a.id} className={`flex cursor-pointer items-start gap-3 rounded-control border-2 p-3 ${choice === a.id ? "border-brown bg-peach/50" : "border-line bg-white"}`}>
                  <input type="radio" name="saved-address" checked={choice === a.id} onChange={() => choose(a.id)} className="mt-1 size-5 accent-action" />
                  <span className="flex flex-col">
                    <span className="font-semibold text-brown">
                      {a.recipientName}
                      {a.isDefault && <span className="ml-2 rounded-full bg-amber px-2 py-0.5 text-xs font-bold">Default</span>}
                    </span>
                    <span>
                      {[a.line1, a.line2, a.landmark].filter(Boolean).join(", ")}, {a.city}, {a.state} {a.postalCode}
                    </span>
                    <span className="text-sm text-muted">{formatPhone(a.phone)}</span>
                  </span>
                </label>
              ))}
              <label className={`flex cursor-pointer items-center gap-3 rounded-control border-2 p-3 ${choice === NEW_ADDRESS ? "border-brown bg-peach/50" : "border-line bg-white"}`}>
                <input type="radio" name="saved-address" checked={choice === NEW_ADDRESS} onChange={() => choose(NEW_ADDRESS)} className="size-5 accent-action" />
                <span className="font-semibold text-brown">Deliver to a different address</span>
              </label>
            </fieldset>
          )}
          {!usingSaved && (
            <>
          <TextField label="Recipient name" autoComplete="name" required value={form.recipientName} error={errors.recipientName} help="The person receiving the gift. This can be someone else." onChange={(e) => set("recipientName", e.target.value)} />
          <TextField label="Recipient mobile number" type="tel" inputMode="tel" autoComplete="off" value={form.recipientPhone} error={errors.recipientPhone} help="Optional. We use your number above if you leave this empty." onChange={(e) => set("recipientPhone", e.target.value)} />
          <TextField label="House number and street" autoComplete="address-line1" required value={form.line1} error={errors.line1} onChange={(e) => set("line1", e.target.value)} />
          <TextField label="Apartment, area or locality" autoComplete="address-line2" value={form.line2} error={errors.line2} onChange={(e) => set("line2", e.target.value)} />
          <TextField label="Landmark" value={form.landmark} error={errors.landmark} help="Optional, for example near the temple." onChange={(e) => set("landmark", e.target.value)} />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="City" autoComplete="address-level2" required value={form.city} error={errors.city} onChange={(e) => set("city", e.target.value)} />
            <TextField label="PIN code" inputMode="numeric" autoComplete="postal-code" maxLength={6} required value={form.postalCode} error={errors.postalCode} onChange={(e) => set("postalCode", e.target.value.replace(/\D/g, ""))} />
          </div>
          <SelectField label="State" autoComplete="address-level1" required value={form.state} error={errors.state} onChange={(e) => set("state", e.target.value)}>
            <option value="">Choose a state</option>
            {INDIAN_STATES.map((state) => (
              <option key={state} value={state}>
                {state}
              </option>
            ))}
          </SelectField>
          <p className="text-sm text-muted">We deliver across India.</p>
          {me && <CheckboxField label="Save this address for next time" checked={form.saveAddress} onChange={(e) => set("saveAddress", e.target.checked)} />}
            </>
          )}
        </Card>

        <Card step={3} title="Review and pay">
          <TextAreaField label="Note for us" value={form.note} error={errors.note} help="Optional." maxLength={500} onChange={(e) => set("note", e.target.value)} />
          <div>
            <CheckboxField
              label="I understand that gifts are made for me and are not returnable, except if an item arrives damaged, defective or wrong, which I will report within 48 hours."
              checked={form.agree}
              aria-invalid={errors.agree ? true : undefined}
              onChange={(e) => set("agree", e.target.checked)}
            />
            {errors.agree && <p className="mt-1 text-sm font-medium text-danger">{errors.agree}</p>}
          </div>
          <Button type="submit" loading={busy} disabled={blocked} className="min-h-12 w-full text-lg">
            Pay {formatRupees(shown.summary.total)}
          </Button>
          <p className="text-center text-sm text-muted">Secure payments by Razorpay. Card, UPI and netbanking open in Razorpay&apos;s own window. We never see your card details.</p>
        </Card>
      </form>

      <aside aria-label="Order summary" className="hidden rounded-card bg-white p-5 shadow-sm lg:sticky lg:top-28 lg:block">
        <h2 className="mb-4 text-xl font-bold text-brown">Order summary</h2>
        <SummaryBody cart={shown} />
        <Link href="/cart" className="mt-4 flex min-h-11 items-center justify-center font-semibold text-action underline-offset-4 hover:underline">
          Edit cart
        </Link>
      </aside>
    </div>
  );
}
