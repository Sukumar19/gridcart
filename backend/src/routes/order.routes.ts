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

export const ordersRouter = Router();
ordersRouter.use(noStore);
ordersRouter.get('/:id', orders.show);
