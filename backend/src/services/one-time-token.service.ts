import type { Prisma, TokenPurpose } from '../generated/prisma/client';
import { prisma } from '../lib/prisma';
import { hashToken, newSessionToken } from '../lib/session-token';

type Db = Prisma.TransactionClient | typeof prisma;

const TTL_MS: Record<TokenPurpose, number> = {
  PASSWORD_RESET: 60 * 60_000,
  EMAIL_VERIFY: 24 * 60 * 60_000,
};

// Only the newest link works: asking again cancels the one in the earlier email. Only the hash is stored.
export async function issueToken(db: Db, userId: string, purpose: TokenPurpose): Promise<string> {
  await db.oneTimeToken.deleteMany({ where: { userId, purpose, usedAt: null } });
  const { token, tokenHash } = newSessionToken();
  await db.oneTimeToken.create({ data: { userId, purpose, tokenHash, expiresAt: new Date(Date.now() + TTL_MS[purpose]) } });
  return token;
}

// The check and the "used" mark are one statement, so two requests holding the same link cannot both succeed.
export async function consumeToken(db: Db, token: string, purpose: TokenPurpose): Promise<string | null> {
  const tokenHash = hashToken(token);
  const { count } = await db.oneTimeToken.updateMany({
    where: { tokenHash, purpose, usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  });
  if (count === 0) return null;
  return (await db.oneTimeToken.findUniqueOrThrow({ where: { tokenHash }, select: { userId: true } })).userId;
}
