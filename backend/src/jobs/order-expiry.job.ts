import { expireUnpaidOrders } from '../services/order-expiry.service';
import { reconcilePendingRefunds, retryPendingRefunds } from '../services/refund.service';
import { logError } from '../utils/log';

// Runs inside the API process. Every step is safe to repeat and to run twice at once, so one instance or several both work.
export function startOrderExpiryJob(intervalMs = 5 * 60_000) {
  let running = false;

  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await expireUnpaidOrders();
      await retryPendingRefunds();
      await reconcilePendingRefunds();
    } catch (err) {
      logError('The order expiry job failed', err);
    } finally {
      running = false;
    }
  };

  // unref: the timers must never keep the process alive on shutdown.
  const timer = setInterval(tick, intervalMs);
  timer.unref();
  setTimeout(tick, 15_000).unref();
  return () => clearInterval(timer);
}
