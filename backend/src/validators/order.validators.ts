import { z } from 'zod';
import { INDIAN_STATES } from '../lib/india';
import { emailSchema, phoneSchema } from './auth.validators';

const required = (what: string, max: number) => z.string().trim().min(1, `Enter ${what}`).max(max, `Use at most ${max} characters`);
const optional = (max: number) => z.string().trim().max(max, `Use at most ${max} characters`).optional();

// A delivery address is the same shape at checkout and in the address book.
export const addressFields = {
  recipientName: required('the recipient’s name', 120),
  phone: phoneSchema,
  line1: required('the street address', 255),
  line2: optional(255),
  landmark: optional(255),
  city: required('the city', 100),
  state: z.enum(INDIAN_STATES, { message: 'Choose a state' }),
  postalCode: z
    .string()
    .trim()
    .regex(/^[1-9][0-9]{5}$/, 'Enter a valid 6-digit PIN code'),
};

// Totals, prices and stock are never accepted here: the server rebuilds them from the cart.
export const checkoutSchema = z.strictObject({
  contact: z.strictObject({
    email: emailSchema,
    phone: phoneSchema,
  }),
  address: z.strictObject(addressFields),
  note: optional(500),
  saveAddress: z.boolean().default(false),
});

export type CheckoutInput = z.infer<typeof checkoutSchema>;

export const ORDER_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

// The three values Razorpay Checkout hands to the page after a payment; the signature proves they are genuine.
export const verifyPaymentSchema = z.strictObject({
  razorpay_order_id: z.string().trim().min(1).max(64),
  razorpay_payment_id: z.string().trim().min(1).max(64),
  razorpay_signature: z.string().trim().min(1).max(128),
});
