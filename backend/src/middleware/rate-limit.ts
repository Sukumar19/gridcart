import type { Request, RequestHandler } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { HttpError } from '../utils/http-error';

const tooMany: RequestHandler = (_req, _res, next) => {
  next(new HttpError(429, 'RATE_LIMITED', 'Too many attempts. Please try again in a few minutes.'));
};

const clientIp = (req: Request) => ipKeyGenerator(req.ip ?? '');

// Signed-in requests are counted per account, so people sharing one network do not use up each other's allowance.
const userOrIp = (req: Request) => req.auth?.user.id ?? clientIp(req);

// Created per app instance so each app (and each test) gets its own counters.
export function createCartLimiters() {
  return {
    // Uploads write to disk, so one visitor cannot fill it.
    upload: rateLimit({ windowMs: 60 * 60_000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false, keyGenerator: clientIp, handler: tooMany }),
    // Each order holds stock for a while, so placing orders must not be unlimited.
    checkout: rateLimit({ windowMs: 60 * 60_000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false, keyGenerator: clientIp, handler: tooMany }),
    // Starting and verifying a payment each call the payment service, so they are limited too.
    payment: rateLimit({ windowMs: 60 * 60_000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false, keyGenerator: clientIp, handler: tooMany }),
  };
}

// Created per app instance so each app (and each test) gets its own counters.
export function createAuthLimiters() {
  return {
    // Only failed logins count, keyed by IP plus email, so one attacker cannot lock out a real customer elsewhere.
    login: rateLimit({
      windowMs: 15 * 60_000,
      limit: 10,
      skipSuccessfulRequests: true,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      keyGenerator: (req) => `${clientIp(req)}|${String(req.body?.email ?? '').toLowerCase().slice(0, 255)}`,
      handler: tooMany,
    }),
    register: rateLimit({
      windowMs: 60 * 60_000,
      limit: 10,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      keyGenerator: clientIp,
      handler: tooMany,
    }),
    // Every request sends an email, so one address (and one visitor) can only ask a few times an hour.
    forgotPassword: rateLimit({
      windowMs: 60 * 60_000,
      limit: 5,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      keyGenerator: (req) => `${clientIp(req)}|${String(req.body?.email ?? '').toLowerCase().slice(0, 255)}`,
      handler: tooMany,
    }),
    // Links hold 256 random bits, so guessing is hopeless; this only keeps the endpoints from being hammered.
    linkToken: rateLimit({ windowMs: 60 * 60_000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false, keyGenerator: clientIp, handler: tooMany }),
    resendVerification: rateLimit({ windowMs: 60 * 60_000, limit: 5, standardHeaders: 'draft-8', legacyHeaders: false, keyGenerator: userOrIp, handler: tooMany }),
    // Only wrong current passwords count, so a stolen session cannot be used to guess the password.
    passwordChange: rateLimit({ windowMs: 15 * 60_000, limit: 10, skipSuccessfulRequests: true, standardHeaders: 'draft-8', legacyHeaders: false, keyGenerator: userOrIp, handler: tooMany }),
  };
}

// Created per app instance so each app (and each test) gets its own counters.
export function createAccountLimiters() {
  return {
    // Deleting an account asks for the password, so wrong guesses are limited like the change-password form.
    deleteAccount: rateLimit({ windowMs: 15 * 60_000, limit: 5, skipSuccessfulRequests: true, standardHeaders: 'draft-8', legacyHeaders: false, keyGenerator: userOrIp, handler: tooMany }),
  };
}
