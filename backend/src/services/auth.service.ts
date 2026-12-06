import { env } from '../config/env';
import { Prisma, type User } from '../generated/prisma/client';
import { hashPassword, verifyPassword } from '../lib/password';
import { queueMail } from '../lib/mail';
import { passwordChangedMessage, passwordResetMessage, verifyEmailMessage } from '../lib/mail-templates';
import { prisma } from '../lib/prisma';
import { hashToken, newSessionToken } from '../lib/session-token';
import type { LoginInput, RegisterInput } from '../validators/auth.validators';
import { HttpError } from '../utils/http-error';
import { consumeToken, issueToken } from './one-time-token.service';

export interface SessionMeta {
  userAgent: string | null;
  ip: string | null;
}

export function toPublicUser(user: User) {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    phone: user.phone,
    role: user.role,
    emailVerified: user.emailVerifiedAt !== null,
    createdAt: user.createdAt,
  };
}

function sessionExpiry(role: User['role']): Date {
  const ms = role === 'ADMIN' ? env.ADMIN_SESSION_TTL_HOURS * 3_600_000 : env.SESSION_TTL_DAYS * 86_400_000;
  return new Date(Date.now() + ms);
}

// Verifying against a real hash when the email is unknown keeps response time the same either way.
let dummyHash: Promise<string> | undefined;
function getDummyHash() {
  dummyHash ??= hashPassword('not-a-real-password');
  return dummyHash;
}

export async function registerUser(input: RegisterInput, meta: SessionMeta) {
  const passwordHash = await hashPassword(input.password);
  const { token, tokenHash } = newSessionToken();
  const expiresAt = sessionExpiry('CUSTOMER');

  try {
    const user = await prisma.user.create({
      data: {
        firstName: input.firstName,
        lastName: input.lastName || null,
        email: input.email,
        phone: input.phone ?? null,
        passwordHash,
        role: 'CUSTOMER',
        sessions: { create: { tokenHash, userAgent: meta.userAgent, ip: meta.ip, expiresAt } },
      },
    });
    return { user, token, expiresAt };
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new HttpError(409, 'EMAIL_TAKEN', 'An account with this email already exists');
    }
    throw err;
  }
}

export async function loginUser(input: LoginInput, meta: SessionMeta) {
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  const passwordOk = await verifyPassword(user?.passwordHash ?? (await getDummyHash()), input.password);

  if (!user || !user.isActive || !passwordOk) {
    throw new HttpError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect');
  }

  const { token, tokenHash } = newSessionToken();
  const expiresAt = sessionExpiry(user.role);

  const [updated] = await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } }),
    prisma.authSession.create({
      data: { userId: user.id, tokenHash, userAgent: meta.userAgent, ip: meta.ip, expiresAt },
    }),
  ]);

  return { user: updated, token, expiresAt };
}

export async function authenticate(token: string) {
  const session = await prisma.authSession.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });

  if (!session || session.revokedAt || session.expiresAt <= new Date() || !session.user.isActive) return null;
  return { sessionId: session.id, user: session.user };
}

export async function logoutSession(token: string) {
  await prisma.authSession.updateMany({
    where: { tokenHash: hashToken(token), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

// ------------------------------------------------------------ email verification and passwords

// The token goes after the # so it never reaches a server log or a Referer header; the page reads it in the browser.
const linkTo = (path: string, token: string) => `${env.FRONTEND_URL}${path}#token=${token}`;

const invalidLink = () => new HttpError(400, 'INVALID_TOKEN', 'This link is invalid or has expired. Please ask for a new one.');

const fieldError = (code: string, field: string, message: string) => new HttpError(400, code, message, [{ field, message }]);

// Returns false when there is nothing to send because the address is already confirmed.
export async function sendVerificationEmail(user: User): Promise<boolean> {
  if (user.emailVerifiedAt) return false;
  const token = await issueToken(prisma, user.id, 'EMAIL_VERIFY');
  queueMail(verifyEmailMessage(user, linkTo('/verify-email', token)));
  return true;
}

export async function verifyEmail(token: string) {
  await prisma.$transaction(async (tx) => {
    const userId = await consumeToken(tx, token, 'EMAIL_VERIFY');
    if (!userId) throw invalidLink();
    await tx.user.updateMany({ where: { id: userId, emailVerifiedAt: null }, data: { emailVerifiedAt: new Date() } });
  });
}

// Answers the same whether or not the address has an account, so the form cannot be used to find out who is registered.
export async function requestPasswordReset(email: string) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.isActive) return;
  const token = await issueToken(prisma, user.id, 'PASSWORD_RESET');
  queueMail(passwordResetMessage(user, linkTo('/reset-password', token)));
}

export async function resetPassword(token: string, password: string) {
  const passwordHash = await hashPassword(password);
  const user = await prisma.$transaction(async (tx) => {
    const userId = await consumeToken(tx, token, 'PASSWORD_RESET');
    if (!userId) throw invalidLink();
    const found = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    // Failing here rolls the whole transaction back, so the link still works for another try.
    if (password.toLowerCase() === found.email) throw fieldError('VALIDATION_ERROR', 'password', 'Password must not be your email address');

    // Opening the link proves the customer owns the mailbox, so the address counts as confirmed.
    await tx.user.update({ where: { id: userId }, data: { passwordHash, emailVerifiedAt: found.emailVerifiedAt ?? new Date() } });
    // Whoever knew the old password, or held a stolen session, is signed out everywhere.
    await tx.authSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
    return found;
  });
  queueMail(passwordChangedMessage(user));
}

export async function changePassword(user: User, sessionId: string, input: { currentPassword: string; newPassword: string }) {
  if (!(await verifyPassword(user.passwordHash, input.currentPassword))) {
    throw fieldError('WRONG_PASSWORD', 'currentPassword', 'Your current password is not correct');
  }
  if (input.newPassword.toLowerCase() === user.email) throw fieldError('VALIDATION_ERROR', 'newPassword', 'Password must not be your email address');

  const passwordHash = await hashPassword(input.newPassword);
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { passwordHash } }),
    // The device that changed it stays signed in; every other one has to sign in again.
    prisma.authSession.updateMany({ where: { userId: user.id, revokedAt: null, id: { not: sessionId } }, data: { revokedAt: new Date() } }),
  ]);
  queueMail(passwordChangedMessage(user));
}
