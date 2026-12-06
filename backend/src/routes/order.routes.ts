import { Router } from 'express';
import * as orders from '../controllers/order.controller';
import { noStore } from '../middleware/cache';
import { createCartLimiters } from '../middleware/rate-limit';

export function createCheckoutRouter() {
  const limiters = createCartLimiters();
  const router = Router();
  router.use(noStore);
  router.post('/', limiters.checkout, orders.place);
  return router;
}

export function createOrdersRouter() {
  const limiters = createCartLimiters();
  const router = Router();
  router.use(noStore);
  router.get('/:id', orders.show);
  router.post('/:id/pay', limiters.payment, orders.pay);
  router.post('/:id/verify', limiters.payment, orders.verify);
  return router;
}
