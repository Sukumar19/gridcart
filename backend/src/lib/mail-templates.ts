import type { MailMessage } from './mail';

interface Recipient {
  email: string;
  firstName: string;
}

const sign = 'The Gridcart team';

export function verifyEmailMessage(to: Recipient, link: string): MailMessage {
  return {
    to: to.email,
    subject: 'Confirm your email address',
    text: [
      `Hi ${to.firstName},`,
      '',
      'Welcome to Gridcart. Please confirm your email address by opening this link. It works for 24 hours.',
      '',
      link,
      '',
      'If you did not create an account, you can ignore this email.',
      '',
      sign,
    ].join('\n'),
  };
}

export function passwordResetMessage(to: Recipient, link: string): MailMessage {
  return {
    to: to.email,
    subject: 'Reset your Gridcart password',
    text: [
      `Hi ${to.firstName},`,
      '',
      'We got a request to reset the password of your Gridcart account. Open this link to choose a new one. It works for 1 hour and only once.',
      '',
      link,
      '',
      'If you did not ask for this, ignore this email. Your password stays as it is.',
      '',
      sign,
    ].join('\n'),
  };
}

export function passwordChangedMessage(to: Recipient): MailMessage {
  return {
    to: to.email,
    subject: 'Your Gridcart password was changed',
    text: [
      `Hi ${to.firstName},`,
      '',
      'The password of your Gridcart account was just changed, and you were signed out of your other devices.',
      '',
      'If this was you, there is nothing to do. If it was not, reset your password straight away from the sign-in page and contact us.',
      '',
      sign,
    ].join('\n'),
  };
}
