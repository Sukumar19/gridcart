import { env } from '../config/env';

// Background work must never crash the API, so its failures are only reported. Tests stay quiet.
export function logError(context: string, err: unknown) {
  if (env.NODE_ENV === 'test') return;
  console.error(context, err instanceof Error ? err.message : err);
}
