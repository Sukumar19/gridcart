import { Router } from 'express';
import { changeMyPassword, confirmEmail, forgotPassword, login, logout, me, register, resendVerification, resetPasswordWithLink } from '../controllers/auth.controller';
import { requireAuth } from '../middleware/auth';
import { noStore } from '../middleware/cache';
import { createAuthLimiters } from '../middleware/rate-limit';

export function createAuthRouter() {
  const limiters = createAuthLimiters();
  const router = Router();

  // Sessions, tokens and recovery answers are private to one visitor and must never be cached.
  router.use(noStore);

  router.post('/register', limiters.register, register);
  router.post('/login', limiters.login, login);
  router.post('/logout', logout);
  router.get('/me', requireAuth, me);

  router.post('/forgot-password', limiters.forgotPassword, forgotPassword);
  router.post('/reset-password', limiters.linkToken, resetPasswordWithLink);
  router.post('/verify-email', limiters.linkToken, confirmEmail);
  router.post('/resend-verification', requireAuth, limiters.resendVerification, resendVerification);
  router.post('/change-password', requireAuth, limiters.passwordChange, changeMyPassword);

  return router;
}
