import type { Request, Response } from 'express';
import { env } from '../config/env';
import { CART_COOKIE, clearCartCookie, clearSessionCookie, SESSION_COOKIE, setSessionCookie } from '../lib/cookies';
import { mergeGuestCart } from '../services/cart.service';
import {
  changePassword,
  loginUser,
  logoutSession,
  registerUser,
  requestPasswordReset,
  resetPassword,
  sendVerificationEmail,
  toPublicUser,
  verifyEmail,
  type SessionMeta,
} from '../services/auth.service';
import { logError } from '../utils/log';
import { changePasswordSchema, forgotPasswordSchema, loginSchema, registerSchema, resetPasswordSchema, verifyEmailSchema } from '../validators/auth.validators';

function sessionMeta(req: Request): SessionMeta {
  return { userAgent: req.get('user-agent')?.slice(0, 255) ?? null, ip: req.ip ?? null };
}

// Items added as a guest move into the account's cart. Signing in must never fail because of this, so errors are only logged.
async function adoptGuestCart(req: Request, res: Response, userId: string) {
  const guest: unknown = req.cookies?.[CART_COOKIE];
  if (typeof guest !== 'string' || guest.length === 0) return;
  try {
    await mergeGuestCart(guest, userId);
    clearCartCookie(res);
  } catch (err) {
    if (env.NODE_ENV !== 'test') console.error('Could not merge the guest cart', err);
  }
}

export async function register(req: Request, res: Response) {
  const input = registerSchema.parse(req.body);
  const { user, token, expiresAt } = await registerUser(input, sessionMeta(req));
  setSessionCookie(res, token, expiresAt);
  await adoptGuestCart(req, res, user.id);
  // Confirming the address never blocks buying, so a failure here must not fail the registration.
  await sendVerificationEmail(user).catch((err) => logError('Could not prepare the verification email', err));
  res.status(201).json({ user: toPublicUser(user) });
}

export async function login(req: Request, res: Response) {
  const input = loginSchema.parse(req.body);
  const { user, token, expiresAt } = await loginUser(input, sessionMeta(req));
  setSessionCookie(res, token, expiresAt);
  await adoptGuestCart(req, res, user.id);
  res.json({ user: toPublicUser(user) });
}

export async function logout(req: Request, res: Response) {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  if (typeof token === 'string' && token.length > 0) await logoutSession(token);
  clearSessionCookie(res);
  res.status(204).end();
}

export function me(req: Request, res: Response) {
  res.json({ user: toPublicUser(req.auth!.user) });
}

export async function forgotPassword(req: Request, res: Response) {
  await requestPasswordReset(forgotPasswordSchema.parse(req.body).email);
  res.json({ ok: true });
}

export async function resetPasswordWithLink(req: Request, res: Response) {
  const { token, password } = resetPasswordSchema.parse(req.body);
  await resetPassword(token, password);
  res.json({ ok: true });
}

export async function confirmEmail(req: Request, res: Response) {
  await verifyEmail(verifyEmailSchema.parse(req.body).token);
  res.json({ ok: true });
}

export async function resendVerification(req: Request, res: Response) {
  res.json({ sent: await sendVerificationEmail(req.auth!.user) });
}

export async function changeMyPassword(req: Request, res: Response) {
  await changePassword(req.auth!.user, req.auth!.sessionId, changePasswordSchema.parse(req.body));
  res.json({ ok: true });
}
