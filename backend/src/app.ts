import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { loadSession } from './middleware/auth';
import { errorHandler, notFound } from './middleware/error';
import { requireTrustedOrigin } from './middleware/same-origin';
import { uploadRoot } from './lib/storage/local';
import { createAccountRouter } from './routes/account.routes';
import { adminRouter } from './routes/admin.routes';
import { createAuthRouter } from './routes/auth.routes';
import { catalogRouter } from './routes/catalog.routes';
import { createCartRouter, photosRouter } from './routes/cart.routes';
import { healthRouter } from './routes/health.routes';
import { createCheckoutRouter, createOrdersRouter } from './routes/order.routes';
import { createWebhookRouter } from './routes/webhook.routes';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  // Render sits in front of the app; trust one proxy hop so req.ip and secure cookies work.
  if (env.NODE_ENV === 'production') app.set('trust proxy', 1);

  app.use(helmet());
  app.use(cors({ origin: env.FRONTEND_URL, credentials: true }));
  // Product photos are public and loaded by the frontend from another origin, so helmet's same-origin default must be relaxed here.
  app.use(
    '/media',
    (_req, res, next) => {
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      next();
    },
    express.static(uploadRoot, { maxAge: '7d', index: false, dotfiles: 'ignore' }),
  );
  // Webhooks need the raw body and carry no Origin or cookies, so they come before the JSON parser and the Origin check.
  app.use('/api/webhooks', createWebhookRouter());
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use('/api', requireTrustedOrigin);
  app.use(loadSession);

  app.use('/api/health', healthRouter);
  app.use('/api', catalogRouter);
  app.use('/api/auth', createAuthRouter());
  app.use('/api/account', createAccountRouter());
  app.use('/api/cart', createCartRouter());
  app.use('/api/photos', photosRouter);
  app.use('/api/checkout', createCheckoutRouter());
  app.use('/api/orders', createOrdersRouter());
  app.use('/api/admin', adminRouter);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
