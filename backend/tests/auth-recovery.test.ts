import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { setMailer, settleMail } from '../src/lib/mail';
import { prisma } from '../src/lib/prisma';
import { hashToken } from '../src/lib/session-token';
import { FakeMailer } from './fake-mailer';
import { closeDatabase, createUser, resetDatabase, signInAs, TEST_PASSWORD } from './helpers';
import { ORIGIN } from './shop-helpers';

let app: ReturnType<typeof createApp>;
let mailer: FakeMailer;

const post = (url: string) => request(app).post(url).set('Origin', ORIGIN);
const NEW_PASSWORD = 'Brand-new-pass-7';
const FRESH_TOKEN = 'A'.repeat(43);

beforeEach(async () => {
  app = createApp();
  mailer = new FakeMailer();
  setMailer(mailer);
  await resetDatabase();
});

afterAll(async () => {
  setMailer(undefined);
  await closeDatabase();
});

async function register(email = 'asha@example.com') {
  const res = await post('/api/auth/register').send({ firstName: 'Asha', email, password: TEST_PASSWORD });
  expect(res.status).toBe(201);
  await settleMail();
  return res;
}

const expireTokens = () => prisma.oneTimeToken.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
const verifiedAt = async (email: string) => (await prisma.user.findUniqueOrThrow({ where: { email } })).emailVerifiedAt;

describe('email verification', () => {
  it('sends a link when someone registers, and the link confirms the address once', async () => {
    await register();
    expect(mailer.to('asha@example.com')).toHaveLength(1);
    expect(mailer.sent[0]!.subject).toMatch(/confirm your email/i);
    // The secret sits after the # so it never reaches a server log.
    expect(mailer.sent[0]!.text).toMatch(/http:\/\/localhost:3000\/verify-email#token=[A-Za-z0-9_-]{43}/);
    expect(await verifiedAt('asha@example.com')).toBeNull();

    const token = mailer.tokenFor('asha@example.com');
    const rows = await prisma.oneTimeToken.findMany();
    // Only the hash is stored, so a database leak cannot be used to confirm or reset anything.
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ purpose: 'EMAIL_VERIFY', tokenHash: hashToken(token) });

    expect((await post('/api/auth/verify-email').send({ token })).status).toBe(200);
    expect(await verifiedAt('asha@example.com')).toBeInstanceOf(Date);

    const again = await post('/api/auth/verify-email').send({ token });
    expect(again.status).toBe(400);
    expect(again.body.error.code).toBe('INVALID_TOKEN');
  });

  it('still registers the customer when the mail service is down', async () => {
    mailer.failing = true;
    const res = await post('/api/auth/register').send({ firstName: 'Asha', email: 'asha@example.com', password: TEST_PASSWORD });
    await settleMail();
    expect(res.status).toBe(201);
    expect(res.body.user.emailVerified).toBe(false);
  });

  it('refuses unknown, malformed and expired links', async () => {
    await register();
    const token = mailer.tokenFor('asha@example.com');

    expect((await post('/api/auth/verify-email').send({ token: FRESH_TOKEN })).body.error.code).toBe('INVALID_TOKEN');
    expect((await post('/api/auth/verify-email').send({ token: 'short' })).status).toBe(400);
    expect((await post('/api/auth/verify-email').send({})).status).toBe(400);
    expect((await post('/api/auth/verify-email').send({ token, extra: 1 })).status).toBe(400);

    await expireTokens();
    expect((await post('/api/auth/verify-email').send({ token })).body.error.code).toBe('INVALID_TOKEN');
    expect(await verifiedAt('asha@example.com')).toBeNull();
  });

  it('lets a signed-in customer ask for a new link, which replaces the old one', async () => {
    await createUser({ email: 'asha@example.com' });
    const api = await signInAs(app, 'asha@example.com');

    expect((await post('/api/auth/resend-verification')).status).toBe(401);
    const sent = await api.post('/api/auth/resend-verification');
    expect(sent.status).toBe(200);
    expect(sent.body).toEqual({ sent: true });
    await settleMail();
    const first = mailer.tokenFor('asha@example.com');

    await api.post('/api/auth/resend-verification');
    await settleMail();
    const second = mailer.tokenFor('asha@example.com');
    expect(second).not.toBe(first);
    expect((await post('/api/auth/verify-email').send({ token: first })).status).toBe(400);
    expect((await post('/api/auth/verify-email').send({ token: second })).status).toBe(200);

    const done = await api.post('/api/auth/resend-verification');
    expect(done.body).toEqual({ sent: false });
    await settleMail();
    expect(mailer.sent).toHaveLength(2);
  });
});

describe('forgot password', () => {
  it('sends a reset link to a real account', async () => {
    await createUser({ email: 'asha@example.com' });
    const res = await post('/api/auth/forgot-password').send({ email: 'Asha@Example.com' });
    await settleMail();

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(mailer.to('asha@example.com')).toHaveLength(1);
    expect(mailer.sent[0]!.text).toMatch(/http:\/\/localhost:3000\/reset-password#token=[A-Za-z0-9_-]{43}/);
    expect(await prisma.oneTimeToken.count({ where: { purpose: 'PASSWORD_RESET' } })).toBe(1);
  });

  it('gives exactly the same answer for an address that has no account, and sends nothing', async () => {
    await createUser({ email: 'asha@example.com' });
    const real = await post('/api/auth/forgot-password').send({ email: 'asha@example.com' });
    const unknown = await post('/api/auth/forgot-password').send({ email: 'nobody@example.com' });
    await settleMail();

    expect(unknown.status).toBe(real.status);
    expect(unknown.body).toEqual(real.body);
    expect(mailer.to('nobody@example.com')).toHaveLength(0);
    expect(await prisma.oneTimeToken.count()).toBe(1);
  });

  it('sends nothing to a blocked account', async () => {
    await createUser({ email: 'blocked@example.com', isActive: false });
    expect((await post('/api/auth/forgot-password').send({ email: 'blocked@example.com' })).status).toBe(200);
    await settleMail();
    expect(mailer.sent).toHaveLength(0);
  });

  it('only keeps the newest link working', async () => {
    await createUser({ email: 'asha@example.com' });
    await post('/api/auth/forgot-password').send({ email: 'asha@example.com' });
    await settleMail();
    const first = mailer.tokenFor('asha@example.com');
    await post('/api/auth/forgot-password').send({ email: 'asha@example.com' });
    await settleMail();
    const second = mailer.tokenFor('asha@example.com');

    expect((await post('/api/auth/reset-password').send({ token: first, password: NEW_PASSWORD })).status).toBe(400);
    expect((await post('/api/auth/reset-password').send({ token: second, password: NEW_PASSWORD })).status).toBe(200);
  });

  it('limits how often one address can be asked about, without affecting others', async () => {
    await createUser({ email: 'asha@example.com' });
    for (let i = 0; i < 5; i += 1) expect((await post('/api/auth/forgot-password').send({ email: 'asha@example.com' })).status).toBe(200);
    const blocked = await post('/api/auth/forgot-password').send({ email: 'asha@example.com' });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect((await post('/api/auth/forgot-password').send({ email: 'someone.else@example.com' })).status).toBe(200);
  });

  it('rejects a malformed request', async () => {
    expect((await post('/api/auth/forgot-password').send({ email: 'not an email' })).status).toBe(400);
    expect((await post('/api/auth/forgot-password').send({})).status).toBe(400);
  });
});

describe('reset password', () => {
  async function askForLink(email = 'asha@example.com') {
    await post('/api/auth/forgot-password').send({ email });
    await settleMail();
    return mailer.tokenFor(email);
  }

  it('sets the new password, signs the customer out everywhere and confirms the address', async () => {
    await createUser({ email: 'asha@example.com' });
    const device = await signInAs(app, 'asha@example.com');
    const token = await askForLink();

    const res = await post('/api/auth/reset-password').send({ token, password: NEW_PASSWORD });
    await settleMail();
    expect(res.status).toBe(200);

    expect((await device.get('/api/auth/me')).status).toBe(401);
    expect((await post('/api/auth/login').send({ email: 'asha@example.com', password: TEST_PASSWORD })).status).toBe(401);
    expect((await post('/api/auth/login').send({ email: 'asha@example.com', password: NEW_PASSWORD })).status).toBe(200);
    // Opening the emailed link proves the mailbox is theirs.
    expect(await verifiedAt('asha@example.com')).toBeInstanceOf(Date);
    expect(mailer.to('asha@example.com').at(-1)!.subject).toMatch(/password was changed/i);
  });

  it('works only once', async () => {
    await createUser({ email: 'asha@example.com' });
    const token = await askForLink();
    expect((await post('/api/auth/reset-password').send({ token, password: NEW_PASSWORD })).status).toBe(200);
    const again = await post('/api/auth/reset-password').send({ token, password: 'Another-pass-88' });
    expect(again.status).toBe(400);
    expect(again.body.error.code).toBe('INVALID_TOKEN');
  });

  it('lets only one of two simultaneous requests through', async () => {
    await createUser({ email: 'asha@example.com' });
    const token = await askForLink();
    const results = await Promise.all([
      post('/api/auth/reset-password').send({ token, password: NEW_PASSWORD }),
      post('/api/auth/reset-password').send({ token, password: 'Another-pass-88' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
  });

  it('keeps the link usable when the new password is refused', async () => {
    await createUser({ email: 'asha@example.com' });
    const token = await askForLink();

    expect((await post('/api/auth/reset-password').send({ token, password: 'short' })).status).toBe(400);
    expect((await post('/api/auth/reset-password').send({ token, password: 'password' })).status).toBe(400);
    const sameAsEmail = await post('/api/auth/reset-password').send({ token, password: 'asha@example.com' });
    expect(sameAsEmail.status).toBe(400);
    expect(sameAsEmail.body.error.details).toEqual([{ field: 'password', message: 'Password must not be your email address' }]);

    expect((await post('/api/auth/reset-password').send({ token, password: NEW_PASSWORD })).status).toBe(200);
  });

  it('refuses unknown, malformed and expired links', async () => {
    await createUser({ email: 'asha@example.com' });
    const token = await askForLink();

    expect((await post('/api/auth/reset-password').send({ token: FRESH_TOKEN, password: NEW_PASSWORD })).body.error.code).toBe('INVALID_TOKEN');
    expect((await post('/api/auth/reset-password').send({ token: 'nope', password: NEW_PASSWORD })).status).toBe(400);
    expect((await post('/api/auth/reset-password').send({ password: NEW_PASSWORD })).status).toBe(400);

    await expireTokens();
    expect((await post('/api/auth/reset-password').send({ token, password: NEW_PASSWORD })).body.error.code).toBe('INVALID_TOKEN');
    expect((await post('/api/auth/login').send({ email: 'asha@example.com', password: TEST_PASSWORD })).status).toBe(200);
  });

  it('does not accept an email verification link as a reset link', async () => {
    await register();
    const token = mailer.tokenFor('asha@example.com');
    const res = await post('/api/auth/reset-password').send({ token, password: NEW_PASSWORD });
    expect(res.status).toBe(400);
    expect(await verifiedAt('asha@example.com')).toBeNull();
  });
});

describe('change password', () => {
  it('needs a signed-in customer', async () => {
    expect((await post('/api/auth/change-password').send({ currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD })).status).toBe(401);
  });

  it('refuses a wrong current password and tells which field', async () => {
    await createUser({ email: 'asha@example.com' });
    const api = await signInAs(app, 'asha@example.com');
    const res = await api.post('/api/auth/change-password').send({ currentPassword: 'Wrong-pass-1', newPassword: NEW_PASSWORD });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: 'WRONG_PASSWORD', details: [{ field: 'currentPassword', message: 'Your current password is not correct' }] });
    expect((await api.get('/api/auth/me')).status).toBe(200);
  });

  it('refuses a new password that is no change, too weak or the email address', async () => {
    await createUser({ email: 'asha@example.com' });
    const api = await signInAs(app, 'asha@example.com');
    for (const newPassword of [TEST_PASSWORD, 'short', 'password', 'asha@example.com']) {
      expect((await api.post('/api/auth/change-password').send({ currentPassword: TEST_PASSWORD, newPassword })).status).toBe(400);
    }
    expect((await api.post('/api/auth/change-password').send({ currentPassword: TEST_PASSWORD })).status).toBe(400);
  });

  it('changes the password, keeps this device signed in and signs out the others', async () => {
    await createUser({ email: 'asha@example.com' });
    const phone = await signInAs(app, 'asha@example.com');
    const laptop = await signInAs(app, 'asha@example.com');

    const res = await laptop.post('/api/auth/change-password').send({ currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD });
    await settleMail();
    expect(res.status).toBe(200);

    expect((await laptop.get('/api/auth/me')).status).toBe(200);
    expect((await phone.get('/api/auth/me')).status).toBe(401);
    expect((await post('/api/auth/login').send({ email: 'asha@example.com', password: TEST_PASSWORD })).status).toBe(401);
    expect((await post('/api/auth/login').send({ email: 'asha@example.com', password: NEW_PASSWORD })).status).toBe(200);
    expect(mailer.to('asha@example.com')).toHaveLength(1);
    expect(mailer.sent[0]!.subject).toMatch(/password was changed/i);
  });

  it('stops guessing: wrong current passwords are limited', async () => {
    await createUser({ email: 'asha@example.com' });
    const api = await signInAs(app, 'asha@example.com');
    for (let i = 0; i < 10; i += 1) {
      expect((await api.post('/api/auth/change-password').send({ currentPassword: `Wrong-pass-${i}`, newPassword: NEW_PASSWORD })).status).toBe(400);
    }
    expect((await api.post('/api/auth/change-password').send({ currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD })).status).toBe(429);
  });
});
