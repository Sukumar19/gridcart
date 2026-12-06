import type { Mailer, MailMessage } from '../src/lib/mail';

// Records what would have been emailed, so tests can read the link inside a message.
export class FakeMailer implements Mailer {
  sent: MailMessage[] = [];
  failing = false;

  async send(message: MailMessage) {
    if (this.failing) throw new Error('The mail service is down');
    this.sent.push(message);
  }

  to(email: string) {
    return this.sent.filter((m) => m.to === email);
  }

  // The secret from the link in the newest email to this address.
  tokenFor(email: string): string {
    const last = this.to(email).at(-1);
    const token = last && /#token=([A-Za-z0-9_-]{43})/.exec(last.text)?.[1];
    if (!token) throw new Error(`No email with a link was sent to ${email}`);
    return token;
  }
}
