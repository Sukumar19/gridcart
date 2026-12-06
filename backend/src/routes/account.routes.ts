import { Router } from 'express';
import * as account from '../controllers/account.controller';
import { requireAuth } from '../middleware/auth';
import { noStore } from '../middleware/cache';
import { createAccountLimiters } from '../middleware/rate-limit';

export function createAccountRouter() {
  const limiters = createAccountLimiters();
  const router = Router();

  router.use(noStore, requireAuth);

  router.put('/profile', account.updateProfile);

  router.get('/addresses', account.listAddresses);
  router.post('/addresses', account.createAddress);
  router.put('/addresses/:id', account.updateAddress);
  router.post('/addresses/:id/default', account.makeDefault);
  router.delete('/addresses/:id', account.removeAddress);

  router.get('/orders', account.listOrders);

  router.post('/delete', limiters.deleteAccount, account.deleteAccount);

  return router;
}
