"use client";

import { useState, type FormEvent } from "react";
import useSWR from "swr";
import { ApiError, api, errorMessage } from "@/lib/api";
import { formatPhone } from "@/lib/format";
import { INDIAN_STATES } from "@/lib/india";
import { normalisePhone } from "@/lib/shop/checkout-form";
import type { SavedAddress } from "@/lib/shop/account-types";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog, DialogActions } from "@/components/ui/dialog";
import { Banner, Chip, EmptyState, ErrorState, Skeleton, useToast } from "@/components/ui/feedback";
import { CheckboxField, SelectField, TextField } from "@/components/ui/fields";
import { PlusIcon } from "@/components/ui/icons";

const LABELS = [
  { value: "HOME", label: "Home" },
  { value: "WORK", label: "Work" },
  { value: "OTHER", label: "Other" },
] as const;

interface Form {
  label: SavedAddress["label"];
  recipientName: string;
  phone: string;
  line1: string;
  line2: string;
  landmark: string;
  city: string;
  state: string;
  postalCode: string;
  isDefault: boolean;
}

type Errors = Partial<Record<keyof Form, string>>;

const blank: Form = { label: "HOME", recipientName: "", phone: "", line1: "", line2: "", landmark: "", city: "", state: "", postalCode: "", isDefault: false };

const fromAddress = (a: SavedAddress): Form => ({
  label: a.label,
  recipientName: a.recipientName,
  phone: a.phone,
  line1: a.line1,
  line2: a.line2 ?? "",
  landmark: a.landmark ?? "",
  city: a.city,
  state: a.state,
  postalCode: a.postalCode,
  isDefault: a.isDefault,
});

function validate(form: Form): Errors {
  const errors: Errors = {};
  if (!form.recipientName.trim()) errors.recipientName = "Enter the name of the person receiving the gift";
  if (!form.phone.trim()) errors.phone = "Enter a mobile number";
  else if (!normalisePhone(form.phone)) errors.phone = "Enter a valid 10-digit mobile number";
  if (!form.line1.trim()) errors.line1 = "Enter the house number and street";
  if (!form.city.trim()) errors.city = "Enter the city";
  if (!form.state) errors.state = "Choose a state";
  if (!/^[1-9][0-9]{5}$/.test(form.postalCode.trim())) errors.postalCode = "Enter a valid 6-digit PIN code";
  return errors;
}

function AddressForm({ editing, onClose, onSaved }: { editing: SavedAddress | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState<Form>(editing ? fromAddress(editing) : blank);
  const [errors, setErrors] = useState<Errors>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    if (key in errors) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found = validate(form);
    setErrors(found);
    setBanner(null);
    if (Object.keys(found).length > 0) return;

    const body = {
      label: form.label,
      recipientName: form.recipientName.trim(),
      phone: form.phone.trim(),
      line1: form.line1.trim(),
      line2: form.line2.trim() || undefined,
      landmark: form.landmark.trim() || undefined,
      city: form.city.trim(),
      state: form.state,
      postalCode: form.postalCode.trim(),
    };

    setBusy(true);
    try {
      if (editing) await api.put(`/account/addresses/${editing.id}`, body);
      else await api.post("/account/addresses", { ...body, isDefault: form.isDefault });
      toast.success(editing ? "Address updated" : "Address saved");
      onSaved();
      onClose();
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length > 0) setErrors(err.fieldErrors as Errors);
      else setBanner(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      {banner && <Banner tone="danger">{banner}</Banner>}

      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-brown">Save as</legend>
        <div className="flex flex-wrap gap-2">
          {LABELS.map((l) => (
            <button
              key={l.value}
              type="button"
              aria-pressed={form.label === l.value}
              onClick={() => set("label", l.value)}
              className={`min-h-11 rounded-full border-2 px-5 font-semibold transition-colors ${
                form.label === l.value ? "border-brown bg-brown text-cream" : "border-line bg-white text-brown hover:bg-peach"
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>
      </fieldset>

      <TextField label="Recipient name" autoComplete="name" required value={form.recipientName} error={errors.recipientName} help="The person who will receive the gift. This can be someone else." onChange={(e) => set("recipientName", e.target.value)} />
      <TextField label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" required value={form.phone} error={errors.phone} onChange={(e) => set("phone", e.target.value)} />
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
      {!editing && <CheckboxField label="Use this as my default address" checked={form.isDefault} onChange={(e) => set("isDefault", e.target.checked)} />}

      <DialogActions>
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" loading={busy}>
          {editing ? "Save changes" : "Save address"}
        </Button>
      </DialogActions>
    </form>
  );
}

export function AddressesView() {
  const toast = useToast();
  const { data, error, isLoading, mutate } = useSWR<{ addresses: SavedAddress[] }>("/account/addresses");
  const [dialog, setDialog] = useState<{ editing: SavedAddress | null } | null>(null);
  const [removing, setRemoving] = useState<SavedAddress | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function makeDefault(address: SavedAddress) {
    setBusyId(address.id);
    try {
      await api.post(`/account/addresses/${address.id}/default`);
      await mutate();
      toast.success("Default address changed");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  async function remove(address: SavedAddress) {
    try {
      await api.delete(`/account/addresses/${address.id}`);
      await mutate();
      toast.success("Address deleted");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setRemoving(null);
    }
  }

  if (error && !data) return <ErrorState message={error.message} onRetry={() => void mutate()} />;
  if (isLoading || !data) return <Skeleton className="h-64 w-full rounded-section" />;

  const addresses = data.addresses;
  const addButton = (
    <Button onClick={() => setDialog({ editing: null })}>
      <PlusIcon width={18} height={18} /> Add an address
    </Button>
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-muted">Saved addresses fill in the checkout for you. You can keep up to 10.</p>
        {addresses.length > 0 && addButton}
      </div>

      {addresses.length === 0 ? (
        <EmptyState title="No saved addresses yet" message="Add one now, or tick “Save this address” at your next checkout." action={addButton} />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {addresses.map((a) => (
            <li key={a.id} className="flex flex-col gap-3 rounded-card bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Chip tone="neutral">{LABELS.find((l) => l.value === a.label)?.label}</Chip>
                {a.isDefault && <Chip tone="highlight">Default</Chip>}
              </div>
              <address className="flex flex-col not-italic">
                <span className="font-semibold text-brown">{a.recipientName}</span>
                <span>{a.line1}</span>
                {a.line2 && <span>{a.line2}</span>}
                {a.landmark && <span>Landmark: {a.landmark}</span>}
                <span>
                  {a.city}, {a.state} {a.postalCode}
                </span>
                <span className="text-muted">{formatPhone(a.phone)}</span>
              </address>
              <div className="mt-auto flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" onClick={() => setDialog({ editing: a })} aria-label={`Edit the address for ${a.recipientName}`}>
                  Edit
                </Button>
                {!a.isDefault && (
                  <Button variant="secondary" size="sm" loading={busyId === a.id} onClick={() => void makeDefault(a)} aria-label={`Make the address for ${a.recipientName} the default`}>
                    Make default
                  </Button>
                )}
                <Button variant="ghost" size="sm" className="text-danger hover:bg-danger-tint" onClick={() => setRemoving(a)} aria-label={`Delete the address for ${a.recipientName}`}>
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={dialog !== null} onClose={() => setDialog(null)} title={dialog?.editing ? "Edit address" : "Add an address"}>
        {dialog && <AddressForm key={dialog.editing?.id ?? "new"} editing={dialog.editing} onClose={() => setDialog(null)} onSaved={() => void mutate()} />}
      </Dialog>

      <ConfirmDialog
        open={removing !== null}
        title="Delete this address?"
        message={<p>{removing ? `${removing.recipientName}, ${removing.line1}, ${removing.city}` : ""} will be removed from your saved addresses. Orders you already placed are not affected.</p>}
        confirmLabel="Delete address"
        danger
        onConfirm={async () => {
          if (removing) await remove(removing);
        }}
        onClose={() => setRemoving(null)}
      />
    </div>
  );
}
