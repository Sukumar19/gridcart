import { Chip } from "@/components/ui/feedback";
import { AlertIcon, CheckIcon, ClockIcon, InfoIcon } from "@/components/ui/icons";
import type { OrderStatus } from "@/lib/shop/cart-types";
import { ORDER_STATUS_LABEL } from "@/lib/shop/order-status";

const ICON = { width: 16, height: 16 };

const TONE: Record<OrderStatus, { tone: "success" | "warning" | "danger" | "neutral" | "highlight"; icon: React.ReactNode }> = {
  PENDING_PAYMENT: { tone: "neutral", icon: <ClockIcon {...ICON} /> },
  PAYMENT_FAILED: { tone: "danger", icon: <AlertIcon {...ICON} /> },
  PAID: { tone: "highlight", icon: <CheckIcon {...ICON} /> },
  CONFIRMED: { tone: "warning", icon: <CheckIcon {...ICON} /> },
  PACKED: { tone: "warning", icon: <CheckIcon {...ICON} /> },
  SHIPPED: { tone: "neutral", icon: <InfoIcon {...ICON} /> },
  DELIVERED: { tone: "success", icon: <CheckIcon {...ICON} /> },
  CANCELLED: { tone: "danger", icon: <AlertIcon {...ICON} /> },
  REFUND_PENDING: { tone: "warning", icon: <ClockIcon {...ICON} /> },
  REFUNDED: { tone: "neutral", icon: <InfoIcon {...ICON} /> },
};

// Status is always an icon plus words, never colour alone.
export function StatusChip({ status }: { status: OrderStatus }) {
  const { tone, icon } = TONE[status];
  return (
    <Chip tone={tone} icon={icon}>
      {ORDER_STATUS_LABEL[status]}
    </Chip>
  );
}
