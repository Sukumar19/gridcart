import type { ProductStatus } from "./admin-types";

export const MONEY_PATTERN = /^\d{1,9}(\.\d{1,2})?$/;

export function moneyError(value: string, required = true): string | undefined {
  const text = value.trim();
  if (!text) return required ? "Enter an amount" : undefined;
  return MONEY_PATTERN.test(text) ? undefined : "Enter an amount like 499 or 499.50";
}

export function wholeNumberError(value: string, min: number, max: number): string | undefined {
  const text = value.trim();
  if (!/^\d+$/.test(text)) return "Enter a whole number";
  const n = Number(text);
  return n < min || n > max ? `Use a number from ${min} to ${max}` : undefined;
}

export function percentError(value: string): string | undefined {
  const text = value.trim();
  if (!text) return undefined;
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(text) || Number(text) > 100) return "Enter a percentage from 0 to 100";
  return undefined;
}

export const STATUS_LABEL: Record<ProductStatus, string> = {
  DRAFT: "Draft",
  ACTIVE: "Active",
  ARCHIVED: "Archived",
};
