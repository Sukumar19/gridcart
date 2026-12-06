import { env } from '../config/env';
import { logError } from '../utils/log';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

// Everything that sends email goes through this, so a real provider (Resend or Brevo) is one new driver away.
export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

// Prints the email in the API terminal so reset and verification links can be used while developing.
const consoleMailer: Mailer = {
  async send(message) {
    console.log(`\n----- email to ${message.to} -----\nSubject: ${message.subject}\n\n${message.text}\n----- end of email -----\n`);
  },
};

// No provider yet: nothing is sent, and the links (which are secrets) are never printed.
const offMailer: Mailer = {
  async send(message) {
    if (env.NODE_ENV !== 'test') console.warn(`Email "${message.subject}" was not sent because no mail provider is set up.`);
  },
};

let override: Mailer | undefined;

// Tests install a mailer that records messages; undefined restores the configured one.
export function setMailer(mailer: Mailer | undefined) {
  override = mailer;
}

function getMailer(): Mailer {
  if (override) return override;
  const driver = env.MAIL_DRIVER ?? (env.NODE_ENV === 'production' ? 'off' : 'console');
  return driver === 'console' && env.NODE_ENV !== 'test' ? consoleMailer : offMailer;
}

const pending = new Set<Promise<void>>();

// Sends in the background: a slow or failing mail service must never slow down or break the request that asked for it,
// and the answer must not reveal whether an address has an account.
export function queueMail(message: MailMessage): void {
  const job: Promise<void> = getMailer()
    .send(message)
    .catch((err) => logError(`Email "${message.subject}" could not be sent`, err))
    .finally(() => pending.delete(job));
  pending.add(job);
}

// Resolves when everything queued so far has been handed over. Used by tests; nothing else needs to wait.
export async function settleMail(): Promise<void> {
  await Promise.all([...pending]);
}
