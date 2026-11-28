"use client";

import { useState, type FormEvent } from "react";
import useSWR from "swr";
import { api, ApiError, errorMessage } from "@/lib/api";
import type { StoreSettings } from "@/lib/admin-types";
import { INDIAN_STATES } from "@/lib/india";
import { moneyError, wholeNumberError } from "@/lib/input";
import { useUnsavedWarning } from "@/lib/use-unsaved-warning";
import { Button } from "@/components/ui/button";
import { Banner, ErrorState, Skeleton, useToast } from "@/components/ui/feedback";
import { SelectField, TextField } from "@/components/ui/fields";
import { PageHeader, Section } from "@/components/ui/layout";

type OnSaved = (settings: StoreSettings) => void;

function useSaver(path: string, onSaved: OnSaved) {
  const toast = useToast();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save(body: unknown, message: string) {
    setSaving(true);
    setFormError(null);
    try {
      onSaved(await api.put<StoreSettings>(path, body));
      setErrors({});
      toast.success(message);
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.fieldErrors);
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return { errors, setErrors, formError, saving, save };
}

function SaveRow({ dirty, saving }: { dirty: boolean; saving: boolean }) {
  return (
    <div className="flex items-center gap-4">
      <Button type="submit" loading={saving} disabled={!dirty}>
        Save
      </Button>
      {dirty && <span className="font-medium text-brown">Unsaved changes</span>}
    </div>
  );
}

const textOrNull = (value: string) => value.trim() || null;

function StoreProfileForm({ settings, onSaved }: { settings: StoreSettings; onSaved: OnSaved }) {
  const s = settings.store;
  const initial = {
    displayName: s.displayName,
    legalName: s.legalName ?? "",
    gstin: s.gstin ?? "",
    line1: s.address.line1,
    line2: s.address.line2 ?? "",
    city: s.address.city,
    state: s.address.state,
    postalCode: s.address.postalCode,
    supportEmail: s.supportEmail ?? "",
    supportPhone: s.supportPhone ?? "",
  };
  const [form, setForm] = useState(initial);
  const { errors, setErrors, formError, saving, save } = useSaver("/admin/settings/store", onSaved);
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  useUnsavedWarning(dirty);
  const set = (key: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [key]: value }));

  function submit(event: FormEvent) {
    event.preventDefault();
    const found: Record<string, string> = {};
    if (!form.displayName.trim()) found.displayName = "Enter the shop name";
    if (form.gstin.trim() && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/i.test(form.gstin.trim())) found.gstin = "Enter a valid 15-character GSTIN";
    if (form.postalCode.trim() && !/^[1-9]\d{5}$/.test(form.postalCode.trim())) found["address.postalCode"] = "Enter a 6-digit PIN code";
    if (form.supportEmail.trim() && !/^\S+@\S+\.\S+$/.test(form.supportEmail.trim())) found.supportEmail = "Enter a valid email address";
    if (form.supportPhone.trim() && !/^\+?[0-9][0-9 -]{6,18}[0-9]$/.test(form.supportPhone.trim())) found.supportPhone = "Enter a valid phone number";
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    void save(
      {
        displayName: form.displayName.trim(),
        legalName: form.legalName.trim(),
        gstin: textOrNull(form.gstin),
        address: { line1: form.line1.trim(), line2: form.line2.trim(), city: form.city.trim(), state: form.state, postalCode: form.postalCode.trim(), country: "IN" },
        supportEmail: textOrNull(form.supportEmail),
        supportPhone: textOrNull(form.supportPhone),
      },
      "Business details saved",
    );
  }

  const states: string[] = [...INDIAN_STATES];
  if (form.state && !states.includes(form.state)) states.unshift(form.state);

  return (
    <Section title="Business details" description="Shown in the shop footer and printed on invoices.">
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && <Banner tone="danger">{formError}</Banner>}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Shop name" required value={form.displayName} error={errors.displayName} maxLength={80} onChange={(e) => set("displayName")(e.target.value)} />
          <TextField label="Legal business name" value={form.legalName} error={errors.legalName} help="As registered for GST. Appears on invoices." maxLength={200} onChange={(e) => set("legalName")(e.target.value)} />
        </div>
        <TextField label="GSTIN" value={form.gstin} error={errors.gstin} help="15 characters. Needed for GST invoices." className="uppercase sm:max-w-xs" onChange={(e) => set("gstin")(e.target.value)} />
        <TextField label="Address line 1" value={form.line1} error={errors["address.line1"]} onChange={(e) => set("line1")(e.target.value)} />
        <TextField label="Address line 2" value={form.line2} error={errors["address.line2"]} onChange={(e) => set("line2")(e.target.value)} />
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label="City" value={form.city} error={errors["address.city"]} onChange={(e) => set("city")(e.target.value)} />
          <SelectField label="State" value={form.state} error={errors["address.state"]} help="Decides CGST and SGST or IGST on invoices." onChange={(e) => set("state")(e.target.value)}>
            <option value="">Choose a state</option>
            {states.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </SelectField>
          <TextField label="PIN code" inputMode="numeric" value={form.postalCode} error={errors["address.postalCode"]} maxLength={6} onChange={(e) => set("postalCode")(e.target.value)} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Support email" type="email" value={form.supportEmail} error={errors.supportEmail} onChange={(e) => set("supportEmail")(e.target.value)} />
          <TextField label="Support phone" type="tel" value={form.supportPhone} error={errors.supportPhone} onChange={(e) => set("supportPhone")(e.target.value)} />
        </div>
        <SaveRow dirty={dirty} saving={saving} />
      </form>
    </Section>
  );
}

function ShippingForm({ settings, onSaved }: { settings: StoreSettings; onSaved: OnSaved }) {
  const initial = { flatFee: String(settings.shipping.flatFee), freeAbove: settings.shipping.freeAbove === null ? "" : String(settings.shipping.freeAbove) };
  const [form, setForm] = useState(initial);
  const { errors, setErrors, formError, saving, save } = useSaver("/admin/settings/shipping", onSaved);
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  useUnsavedWarning(dirty);

  function submit(event: FormEvent) {
    event.preventDefault();
    const found: Record<string, string> = {};
    const fee = moneyError(form.flatFee);
    if (fee) found.flatFee = fee;
    else if (Number(form.flatFee) > 10_000) found.flatFee = "Use an amount up to ₹10,000";
    const free = moneyError(form.freeAbove, false);
    if (free) found.freeAbove = free;
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    void save({ flatFee: Number(form.flatFee), freeAbove: form.freeAbove.trim() ? Number(form.freeAbove) : null }, "Shipping saved");
  }

  return (
    <Section title="Shipping" description="Charged on every order within India. Customers see these amounts at checkout.">
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && <Banner tone="danger">{formError}</Banner>}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Shipping fee" prefix="₹" inputMode="decimal" value={form.flatFee} error={errors.flatFee} help="Use 0 for free shipping on all orders." onChange={(e) => setForm((f) => ({ ...f, flatFee: e.target.value }))} />
          <TextField label="Free shipping from" prefix="₹" inputMode="decimal" value={form.freeAbove} error={errors.freeAbove} help="Orders at or above this amount ship free. Leave blank for no free shipping." onChange={(e) => setForm((f) => ({ ...f, freeAbove: e.target.value }))} />
        </div>
        <SaveRow dirty={dirty} saving={saving} />
      </form>
    </Section>
  );
}

function DeliveryForm({ settings, onSaved }: { settings: StoreSettings; onSaved: OnSaved }) {
  const d = settings.delivery;
  const text = (n: number | null) => (n === null ? "" : String(n));
  const initial = { minDays: text(d.minDays), maxDays: text(d.maxDays), productionDays: text(d.productionDays) };
  const [form, setForm] = useState(initial);
  const { errors, setErrors, formError, saving, save } = useSaver("/admin/settings/delivery", onSaved);
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  useUnsavedWarning(dirty);

  function submit(event: FormEvent) {
    event.preventDefault();
    const found: Record<string, string> = {};
    for (const key of ["minDays", "maxDays", "productionDays"] as const) {
      const problem = form[key].trim() ? wholeNumberError(form[key], 0, 120) : undefined;
      if (problem) found[key] = problem;
    }
    if (!found.minDays && !found.maxDays && form.minDays.trim() && form.maxDays.trim() && Number(form.minDays) > Number(form.maxDays)) {
      found.minDays = "The fastest time cannot be longer than the slowest";
    }
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    const num = (value: string) => (value.trim() ? Number(value) : null);
    void save({ minDays: num(form.minDays), maxDays: num(form.maxDays), productionDays: num(form.productionDays) }, "Delivery times saved");
  }

  const field = (key: keyof typeof form, label: string, help: string) => (
    <TextField label={label} inputMode="numeric" value={form[key]} error={errors[key]} help={help} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))} />
  );

  return (
    <Section title="Delivery time" description="Shown on product pages and at checkout. Confirm whether the delivery days include making personalised items.">
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && <Banner tone="danger">{formError}</Banner>}
        <div className="grid gap-4 sm:grid-cols-3">
          {field("minDays", "Fastest delivery (days)", "For example 3.")}
          {field("maxDays", "Slowest delivery (days)", "For example 5.")}
          {field("productionDays", "Time to make personalised items (days)", "Optional.")}
        </div>
        <SaveRow dirty={dirty} saving={saving} />
      </form>
    </Section>
  );
}

export function SettingsScreen() {
  const { data, error, mutate } = useSWR<StoreSettings>("/admin/settings");

  if (error && !data) return <ErrorState message={error.message} onRetry={() => void mutate()} />;

  // Each form restarts from the saved values only when its own section was saved.
  const saved: OnSaved = (settings) => void mutate(settings, { revalidate: false });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Settings" description="Business details, shipping and delivery times." />
      {!data ? (
        <div className="space-y-4" aria-busy="true" aria-label="Loading settings">
          <Skeleton className="h-72 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : (
        <>
          <StoreProfileForm key={JSON.stringify(data.store)} settings={data} onSaved={saved} />
          <ShippingForm key={JSON.stringify(data.shipping)} settings={data} onSaved={saved} />
          <DeliveryForm key={JSON.stringify(data.delivery)} settings={data} onSaved={saved} />
        </>
      )}
    </div>
  );
}
