"use client";

import { useState, type FormEvent } from "react";
import { api, ApiError, errorMessage } from "@/lib/api";
import type { StockChange } from "@/lib/admin-types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { Banner, useToast } from "@/components/ui/feedback";
import { SelectField, TextField } from "@/components/ui/fields";

export interface StockTarget {
  variantId: string;
  title: string;
  stock: number;
}

const REASONS = [
  { value: "RESTOCK", label: "New stock received" },
  { value: "ADJUSTMENT", label: "Correction (count, damage or loss)" },
  { value: "RETURN", label: "Customer return" },
] as const;

function StockForm({ target, onClose, onDone }: { target: StockTarget; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [mode, setMode] = useState<"adjust" | "set">("adjust");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState<(typeof REASONS)[number]["value"]>("RESTOCK");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const amount = Number(quantity);
  const valid = /^-?\d+$/.test(quantity.trim());
  const after = valid ? (mode === "set" ? amount : target.stock + amount) : null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    if (!valid) return setError("Enter a whole number");
    if (mode === "set" && amount < 0) return setError("Stock cannot be below zero");
    if (mode === "adjust" && amount === 0) return setError("Enter how many to add or remove");
    if (after !== null && after < 0) return setError(`Only ${target.stock} in stock, so you cannot remove ${Math.abs(amount)}`);
    setError(undefined);

    setBusy(true);
    try {
      const result = await api.post<StockChange>(`/admin/variants/${target.variantId}/stock`, {
        mode,
        quantity: amount,
        reason: mode === "set" || amount < 0 ? "ADJUSTMENT" : reason,
        note: note.trim() || undefined,
      });
      toast.success(`Stock is now ${result.stockAfter}`);
      onDone();
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors.quantity) setError(err.fieldErrors.quantity);
      else setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <p className="text-ink">
        <span className="font-semibold">{target.title}</span>
        <br />
        In stock now: <span className="font-semibold">{target.stock}</span>
      </p>
      {formError && <Banner tone="danger">{formError}</Banner>}

      <fieldset className="flex flex-wrap gap-x-6 gap-y-2">
        <legend className="mb-2 text-sm font-semibold text-brown">What do you want to do?</legend>
        {(
          [
            ["adjust", "Add or remove"],
            ["set", "Set the exact count"],
          ] as const
        ).map(([value, label]) => (
          <label key={value} className="flex min-h-11 items-center gap-2 font-medium">
            <input type="radio" name="mode" value={value} checked={mode === value} onChange={() => setMode(value)} className="size-5 accent-action" />
            {label}
          </label>
        ))}
      </fieldset>

      <TextField
        label={mode === "set" ? "New stock count" : "Change"}
        inputMode="numeric"
        value={quantity}
        error={error}
        help={mode === "adjust" ? "Use a minus sign to remove stock, for example -2." : undefined}
        onChange={(e) => setQuantity(e.target.value)}
        autoFocus
      />

      {mode === "adjust" && (
        <SelectField label="Reason" value={reason} onChange={(e) => setReason(e.target.value as typeof reason)} help="Removing stock is always recorded as a correction.">
          {REASONS.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </SelectField>
      )}
      <TextField label="Note (optional)" value={note} maxLength={255} onChange={(e) => setNote(e.target.value)} />

      {after !== null && after >= 0 && (
        <p className="rounded-control bg-peach px-3 py-2 font-semibold text-brown">
          Stock will be {after}
        </p>
      )}

      <DialogActions>
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" loading={busy}>
          Save stock
        </Button>
      </DialogActions>
    </form>
  );
}

export function StockDialog({ target, onClose, onDone }: { target: StockTarget | null; onClose: () => void; onDone: () => void }) {
  return (
    <Dialog open={target !== null} onClose={onClose} title="Change stock">
      {target && <StockForm key={target.variantId} target={target} onClose={onClose} onDone={onDone} />}
    </Dialog>
  );
}
