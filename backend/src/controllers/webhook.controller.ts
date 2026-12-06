import type { Request, Response } from 'express';
import { env } from '../config/env';
import { verifyWebhookSignature } from '../lib/razorpay';
import { receiveWebhookEvent } from '../services/payment.service';
import { HttpError } from '../utils/http-error';

// The body arrives as raw bytes (see webhook.routes.ts) because the signature covers exactly those bytes.
export async function razorpay(req: Request, res: Response) {
  if (!env.RAZORPAY_WEBHOOK_SECRET) throw new HttpError(503, 'WEBHOOKS_NOT_CONFIGURED', 'Webhooks are not configured');

  const raw: unknown = req.body;
  if (!Buffer.isBuffer(raw) || raw.length === 0 || !verifyWebhookSignature(raw, req.get('x-razorpay-signature'))) {
    throw new HttpError(400, 'INVALID_SIGNATURE', 'The signature does not match');
  }

  const eventId = req.get('x-razorpay-event-id');
  if (!eventId || eventId.length > 100) throw new HttpError(400, 'BAD_REQUEST', 'The event id is missing');

  let event: unknown;
  try {
    event = JSON.parse(raw.toString('utf8'));
  } catch {
    throw new HttpError(400, 'BAD_REQUEST', 'The body is not valid JSON');
  }

  await receiveWebhookEvent(eventId, event);
  res.status(200).json({ received: true });
}
