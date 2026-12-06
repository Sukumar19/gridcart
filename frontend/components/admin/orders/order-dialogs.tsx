"use client";

import { useState, type FormEvent } from "react";
import { api, ApiError, errorMessage } from "@/lib/api";
import type { AdminOrderDetail } from "@/lib/admin-types";
import { formatRupees } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { Banner } from "@/components/ui/feedback";
import { TextAreaField, TextField } from "@/components/ui/fields";

type Done = (result: { order: AdminOrderDetail }, message: string) => void;

interface DialogProps {
  order: AdminOrderDetail;
  open: boolean;
  onClose: () => void;
  onDone: Done;
}

const COURIERS = ["India Post", "DTDC", "Delhivery", "Blue Dart", "Professional Couriers", "Amazon Shipping", "Xpressbees", "Ecom Express"];

// ------------------------------------------------------------ shipping

function ShipForm({ order, onClose, onDone }: Omit<DialogProps, "open">) {
  const [carrier, setCarrier] = useState("");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [trackingUrl, setTrackingUrl] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found: Record<string, string> = {};
    if (!carrier.trim()) found.carrier = "Enter the courier name";
    if (!trackingNumber.trim()) found.trackingNumber = "Enter the tracking number";
    if (trackingUrl.trim() && !/^https?:\/\/\S+$/i.test(trackingUrl.trim())) found.trackingUrl = "Enter a link starting with https://";
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) return;

    setBusy(true);
    try {
      const result = await api.post<{ order: AdminOrderDetail }>(`/admin/orders/${order.id}/advance`, {
        to: "SHIPPED",
        carrier: carrier.trim(),
        trackingNumber: trackingNumber.trim(),
        trackingUrl: trackingUrl.trim(),
      });
      onDone(result, "Marked as shipped");
      onClose();
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length > 0) setErrors(err.fieldErrors);
      else setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <p>
        Enter the courier details for <span className="font-semibold">{order.number}</span>. They are saved with the order.
      </p>
      {formError && <Banner tone="danger">{formError}</Banner>}
      <div className="flex flex-col gap-1.5">
        <TextField label="Courier" list="couriers" value={carrier} error={errors.carrier} maxLength={80} onChange={(e) => setCarrier(e.target.value)} autoFocus required />
        <datalist id="couriers">
          {COURIERS.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </div>
      <TextField label="Tracking number" value={trackingNumber} error={errors.trackingNumber} maxLength={100} onChange={(e) => setTrackingNumber(e.target.value)} required />
      <TextField
        label="Tracking link (optional)"
        type="url"
        inputMode="url"
        value={trackingUrl}
        error={errors.trackingUrl}
        help="A page where the customer can follow the parcel."
        maxLength={500}
        onChange={(e) => setTrackingUrl(e.target.value)}
      />
      <DialogActions>
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" loading={busy}>
          Mark as shipped
        </Button>
      </DialogActions>
    </form>
  );
}

export function ShipDialog({ open, ...rest }: DialogProps) {
  return (
    <Dialog open={open} onClose={rest.onClose} title="Ship this order">
      {open && <ShipForm {...rest} />}
    </Dialog>
  );
}

// ------------------------------------------------------------ cancelling

function CancelForm({ order, onClose, onDone }: Omit<DialogProps, "open">) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const paid = order.actions.cancel === "REFUND";

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    if (!reason.trim()) return setError("Write why the order is being cancelled");
    setError(undefined);

    setBusy(true);
    try {
      const result = await api.post<{ order: AdminOrderDetail }>(`/admin/orders/${order.id}/cancel`, { reason: reason.trim() });
      onDone(result, paid ? "Order cancelled and refund started" : "Order cancelled");
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors.reason) setError(err.fieldErrors.reason);
      else setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {formError && <Banner tone="danger">{formError}</Banner>}
      {paid ? (
        <Banner tone="warning" title={`${formatRupees(order.actions.refundable)} will be refunded`}>
          The customer paid for this order. Cancelling returns the full amount to their original payment method and puts the items back in stock. This cannot be undone.
        </Banner>
      ) : (
        <Banner tone="info">This order has not been paid. Cancelling puts the items back in stock.</Banner>
      )}
      <TextAreaField label="Reason" value={reason} error={error} maxLength={500} help="Kept in the order history." onChange={(e) => setReason(e.target.value)} autoFocus required />
      <DialogActions>
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Keep the order
        </Button>
        <Button type="submit" variant="danger" loading={busy}>
          {paid ? "Cancel and refund" : "Cancel order"}
        </Button>
      </DialogActions>
    </form>
  );
}

export function CancelDialog({ open, ...rest }: DialogProps) {
  return (
    <Dialog open={open} onClose={rest.onClose} title={`Cancel ${rest.order.number}`}>
      {open && <CancelForm {...rest} />}
    </Dialog>
  );
}

// ------------------------------------------------------------ refunding

const BEFORE_SHIPPING = ["PAID", "CONFIRMED", "PACKED"];

function RefundForm({ order, onClose, onDone }: Omit<DialogProps, "open">) {
  const { refundable, fullRefundAllowed } = order.actions;
  const [mode, setMode] = useState<"full" | "part">(fullRefundAllowed ? "full" : "part");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    const found: Record<string, string> = {};
    const text = amount.trim();
    if (mode === "part") {
      if (!/^\d{1,9}(\.\d{1,2})?$/.test(text)) found.amount = "Enter an amount like 150 or 150.50";
      else if (Number(text) <= 0) found.amount = "Enter an amount above zero";
      else if (Number(text) > Number(refundable)) found.amount = `At most ${formatRupees(refundable)} can be refunded`;
    }
    if (!reason.trim()) found.reason = "Write why you are refunding";
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setBusy(true);
    try {
      const result = await api.post<{ order: AdminOrderDetail }>(`/admin/orders/${order.id}/refund`, {
        ...(mode === "part" && { amount: text }),
        reason: reason.trim(),
      });
      onDone(result, "Refund started");
      onClose();
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length > 0) setErrors(err.fieldErrors);
      else setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const retrying = order.status === "REFUND_PENDING";
  const effect =
    mode === "part"
      ? "The order stays as it is. The customer gets part of the money back."
      : retrying
        ? "An earlier refund did not go through. This sends a new request to Razorpay."
        : BEFORE_SHIPPING.includes(order.status)
          ? "A full refund before shipping cancels the order and puts the items back in stock."
          : "A full refund after delivery approves a return. Stock is not added back automatically: use Inventory once the item is back on the shelf.";

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {formError && <Banner tone="danger">{formError}</Banner>}
      <p>
        Still refundable for <span className="font-semibold">{order.number}</span>: <span className="font-semibold">{formatRupees(refundable)}</span>
      </p>

      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-sm font-semibold text-brown">How much?</legend>
        {fullRefundAllowed && (
          <label className="flex min-h-11 items-center gap-2 font-medium">
            <input type="radio" name="refund-mode" checked={mode === "full"} onChange={() => setMode("full")} className="size-5 accent-action" />
            Everything ({formatRupees(refundable)})
          </label>
        )}
        <label className="flex min-h-11 items-center gap-2 font-medium">
          <input type="radio" name="refund-mode" checked={mode === "part"} onChange={() => setMode("part")} className="size-5 accent-action" />
          Part of the amount
        </label>
        {!fullRefundAllowed && <p className="text-sm text-muted">A parcel on its way can only be refunded in part. Mark it delivered first to refund everything.</p>}
      </fieldset>

      {mode === "part" && (
        <TextField label="Amount to refund" prefix="₹" inputMode="decimal" value={amount} error={errors.amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
      )}
      <TextAreaField label="Reason" value={reason} error={errors.reason} maxLength={500} help="Kept in the order history." onChange={(e) => setReason(e.target.value)} required />
      <Banner tone="info">{effect}</Banner>

      <DialogActions>
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Close
        </Button>
        <Button type="submit" loading={busy}>
          {mode === "full" ? `Refund ${formatRupees(refundable)}` : "Refund this amount"}
        </Button>
      </DialogActions>
    </form>
  );
}

export function RefundDialog({ open, ...rest }: DialogProps) {
  return (
    <Dialog open={open} onClose={rest.onClose} title="Refund">
      {open && <RefundForm {...rest} />}
    </Dialog>
  );
}
