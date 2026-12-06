import { INDIAN_STATES } from "@/lib/india";

export interface CheckoutForm {
  email: string;
  phone: string;
  recipientName: string;
  recipientPhone: string;
  line1: string;
  line2: string;
  landmark: string;
  city: string;
  state: string;
  postalCode: string;
  note: string;
  saveAddress: boolean;
  agree: boolean;
}

export type FieldKey = keyof Omit<CheckoutForm, "saveAddress">;
export type FieldErrors = Partial<Record<FieldKey, string>>;

export const emptyForm: CheckoutForm = {
  email: "",
  phone: "",
  recipientName: "",
  recipientPhone: "",
  line1: "",
  line2: "",
  landmark: "",
  city: "",
  state: "",
  postalCode: "",
  note: "",
  saveAddress: false,
  agree: false,
};

// The same rule the API applies: a 10-digit Indian mobile number, with or without +91 or a leading 0.
export function normalisePhone(raw: string): string | null {
  const match = /^(?:\+?91|0)?([6-9]\d{9})$/.exec(raw.replace(/[\s()-]/g, ""));
  return match ? `+91${match[1]}` : null;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Quick checks so mistakes show beside the field; the server checks everything again.
export function validateCheckout(form: CheckoutForm): FieldErrors {
  const errors: FieldErrors = {};
  const email = form.email.trim();
  if (!email) errors.email = "Enter your email address";
  else if (!EMAIL.test(email) || email.length > 255) errors.email = "Enter a valid email address";

  if (!form.phone.trim()) errors.phone = "Enter your mobile number";
  else if (!normalisePhone(form.phone)) errors.phone = "Enter a valid 10-digit mobile number";

  if (!form.recipientName.trim()) errors.recipientName = "Enter the name of the person receiving the gift";
  if (form.recipientPhone.trim() && !normalisePhone(form.recipientPhone)) errors.recipientPhone = "Enter a valid 10-digit mobile number";

  if (!form.line1.trim()) errors.line1 = "Enter the house number and street";
  if (!form.city.trim()) errors.city = "Enter the city";
  if (!form.state) errors.state = "Choose a state";
  else if (!(INDIAN_STATES as readonly string[]).includes(form.state)) errors.state = "Choose a state from the list";
  if (!/^[1-9][0-9]{5}$/.test(form.postalCode.trim())) errors.postalCode = "Enter a valid 6-digit PIN code";

  for (const key of ["recipientName", "line1", "line2", "landmark", "city"] as const) {
    const max = key === "recipientName" ? 120 : key === "city" ? 100 : 255;
    if (form[key].trim().length > max) errors[key] = `Use at most ${max} characters`;
  }
  if (form.note.trim().length > 500) errors.note = "Use at most 500 characters";
  if (!form.agree) errors.agree = "Please confirm that you have read this";
  return errors;
}

// The API's names for each field, so its validation messages land beside the right input.
const API_FIELDS: Record<string, FieldKey> = {
  "contact.email": "email",
  "contact.phone": "phone",
  "address.recipientName": "recipientName",
  "address.phone": "recipientPhone",
  "address.line1": "line1",
  "address.line2": "line2",
  "address.landmark": "landmark",
  "address.city": "city",
  "address.state": "state",
  "address.postalCode": "postalCode",
  note: "note",
};

export function fromApiErrors(fieldErrors: Record<string, string>): FieldErrors {
  const errors: FieldErrors = {};
  for (const [field, message] of Object.entries(fieldErrors)) {
    const key = API_FIELDS[field];
    if (key) errors[key] = message;
  }
  return errors;
}

export function buildCheckoutBody(form: CheckoutForm, canSaveAddress: boolean) {
  const phone = form.phone.trim();
  const optional = (value: string) => (value.trim() ? value.trim() : undefined);
  return {
    contact: { email: form.email.trim(), phone },
    address: {
      recipientName: form.recipientName.trim(),
      // A gift is often sent to someone else; their number is optional and ours is used when it is blank.
      phone: form.recipientPhone.trim() || phone,
      line1: form.line1.trim(),
      line2: optional(form.line2),
      landmark: optional(form.landmark),
      city: form.city.trim(),
      state: form.state,
      postalCode: form.postalCode.trim(),
    },
    note: optional(form.note),
    saveAddress: canSaveAddress && form.saveAddress,
  };
}
