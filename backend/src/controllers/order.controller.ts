import type { Request, Response } from 'express';
import { getOrder, placeOrder, type Viewer } from '../services/order.service';
import { startPayment, verifyPayment } from '../services/payment.service';
import { idParam } from '../validators/cart.validators';
import { checkoutSchema, ORDER_TOKEN_PATTERN, verifyPaymentSchema } from '../validators/order.validators';
import { cartOwnerOf } from './cart.controller';

// The guest token travels in a header, never in the URL, so it stays out of logs and browser history.
function viewerOf(req: Request): Viewer {
  const token = req.get('x-order-token');
  return { userId: req.auth?.user.id, token: token && ORDER_TOKEN_PATTERN.test(token) ? token : undefined };
}

export async function place(req: Request, res: Response) {
  const input = checkoutSchema.parse(req.body);
  res.status(201).json(await placeOrder(cartOwnerOf(req), req.auth?.user ?? null, input));
}

export async function show(req: Request, res: Response) {
  res.json({ order: await getOrder(idParam.parse(req.params.id), viewerOf(req)) });
}

export async function pay(req: Request, res: Response) {
  res.json(await startPayment(idParam.parse(req.params.id), viewerOf(req)));
}

export async function verify(req: Request, res: Response) {
  const body = verifyPaymentSchema.parse(req.body);
  res.json(
    await verifyPayment(idParam.parse(req.params.id), viewerOf(req), {
      gatewayOrderId: body.razorpay_order_id,
      gatewayPaymentId: body.razorpay_payment_id,
      signature: body.razorpay_signature,
    }),
  );
}
