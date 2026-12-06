import type { ReactNode } from "react";
import type { OrderStatus, PaymentStatus } from "@/lib/admin-types";
import { Chip } from "@/components/ui/feedback";
import { AlertIcon, CheckIcon, ClockIcon, InfoIcon } from "@/components/ui/icons";

type Tone = "success" | "warning" | "danger" | "neutral" | "highlight";

const ICON = { width: 16, height: 16 };

const ORDER: Record<OrderStatus, { label: string; tone: Tone; icon: ReactNode }> = {
  PENDING_PAYMENT: { label: "Awaiting payment", tone: "neutral", icon: <ClockIcon {...ICON} /> },
  PAYMENT_FAILED: { label: "Payment failed", tone: "danger", icon: <AlertIcon {...ICON} /> },
  PAID: { label: "Payment received", tone: "highlight", icon: <CheckIcon {...ICON} /> },
  CONFIRMED: { label: "Confirmed", tone: "warning", icon: <CheckIcon {...ICON} /> },
  PACKED: { label: "Packed", tone: "warning", icon: <CheckIcon {...ICON} /> },
  SHIPPED: { label: "Shipped", tone: "neutral", icon: <InfoIcon {...ICON} /> },
  DELIVERED: { label: "Delivered", tone: "success", icon: <CheckIcon {...ICON} /> },
  CANCELLED: { label: "Cancelled", tone: "danger", icon: <AlertIcon {...ICON} /> },
  REFUND_PENDING: { label: "Refund in progress", tone: "warning", icon: <ClockIcon {...ICON} /> },
  REFUNDED: { label: "Refunded", tone: "neutral", icon: <InfoIcon {...ICON} /> },
};

const PAYMENT: Record<PaymentStatus, { label: string; tone: Tone; icon: ReactNode }> = {
  PENDING: { label: "Not paid", tone: "neutral", icon: <ClockIcon {...ICON} /> },
  PAID: { label: "Paid", tone: "success", icon: <CheckIcon {...ICON} /> },
  FAILED: { label: "Failed", tone: "danger", icon: <AlertIcon {...ICON} /> },
  PARTIALLY_REFUNDED: { label: "Partly refunded", tone: "warning", icon: <InfoIcon {...ICON} /> },
  REFUNDED: { label: "Refunded", tone: "neutral", icon: <InfoIcon {...ICON} /> },
};

export const orderStatusLabel = (status: OrderStatus) => ORDER[status].label;

export function OrderStatusChip({ status }: { status: OrderStatus }) {
  const { label, tone, icon } = ORDER[status];
  return (
    <Chip tone={tone} icon={icon}>
      {label}
    </Chip>
  );
}

export function PaymentStatusChip({ status }: { status: PaymentStatus }) {
  const { label, tone, icon } = PAYMENT[status];
  return (
    <Chip tone={tone} icon={icon}>
      {label}
    </Chip>
  );
}

export const addressLines = (a: { line1: string; line2: string | null; landmark: string | null; city: string; state: string; postalCode: string }) => [
  a.line1,
  a.line2,
  a.landmark ? `Landmark: ${a.landmark}` : null,
  `${a.city}, ${a.state} ${a.postalCode}`,
];
