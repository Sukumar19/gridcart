import type { Request, Response } from 'express';
import { getOrder, placeOrder } from '../services/order.service';
import { idParam } from '../validators/cart.validators';
import { checkoutSchema, ORDER_TOKEN_PATTERN } from '../validators/order.validators';
import { cartOwnerOf } from './cart.controller';

export async function place(req: Request, res: Response) {
  const input = checkoutSchema.parse(req.body);
  res.status(201).json(await placeOrder(cartOwnerOf(req), req.auth?.user ?? null, input));
}

export async function show(req: Request, res: Response) {
  // The guest token travels in a header, never in the URL, so it stays out of logs and browser history.
  const token = req.get('x-order-token');
  const order = await getOrder(idParam.parse(req.params.id), {
    userId: req.auth?.user.id,
    token: token && ORDER_TOKEN_PATTERN.test(token) ? token : undefined,
  });
  res.json({ order });
}
