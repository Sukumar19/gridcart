import express, { Router } from 'express';
import * as webhooks from '../controllers/webhook.controller';

// Mounted before the JSON parser and the Origin check: Razorpay sends no Origin and signs the raw bytes.
export function createWebhookRouter() {
  const router = Router();
  router.post('/razorpay', express.raw({ type: () => true, limit: '512kb' }), webhooks.razorpay);
  return router;
}
