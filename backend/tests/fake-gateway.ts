import { GatewayError, type GatewayPayment, type GatewayRefund, type GatewayRefundDetail, type PaymentGateway } from '../src/lib/razorpay';

interface FakeOrder {
  id: string;
  amountPaise: number;
  currency: string;
  receipt: string;
}

// An in-memory stand-in for Razorpay. Tests drive it like a customer would: pay() creates a payment on a gateway order.
export class FakeGateway implements PaymentGateway {
  orders = new Map<string, FakeOrder>();
  payments = new Map<string, GatewayPayment>();
  refunds: { id: string; paymentId: string; amountPaise: number; idempotencyKey: string }[] = [];
  refundStates = new Map<string, string>();
  captureCalls: string[] = [];
  fetchCalls = 0;
  down = false;
  failRefunds = false;
  refundStatus = 'processed';
  private counter = 0;

  private reach() {
    if (this.down) throw new GatewayError('The payment service could not be reached');
  }

  private payment(id: string) {
    const found = this.payments.get(id);
    if (!found) throw new GatewayError('The id provided does not exist', 400);
    return found;
  }

  async createOrder(input: { amountPaise: number; currency: string; receipt: string }) {
    this.reach();
    const id = `order_fake${(this.counter += 1)}`;
    this.orders.set(id, { id, amountPaise: input.amountPaise, currency: input.currency, receipt: input.receipt });
    return { id };
  }

  async fetchPayment(paymentId: string) {
    this.reach();
    this.fetchCalls += 1;
    return { ...this.payment(paymentId) };
  }

  async fetchOrderPayments(gatewayOrderId: string) {
    this.reach();
    return [...this.payments.values()].filter((p) => p.orderId === gatewayOrderId).map((p) => ({ ...p }));
  }

  async capturePayment(paymentId: string, amountPaise: number) {
    this.reach();
    const payment = this.payment(paymentId);
    if (payment.status !== 'authorized' || payment.amount !== amountPaise) throw new GatewayError('Only authorized payments can be captured', 400);
    payment.status = 'captured';
    this.captureCalls.push(paymentId);
    return { ...payment };
  }

  async refundPayment(paymentId: string, input: { amountPaise: number; idempotencyKey: string }): Promise<GatewayRefund> {
    this.reach();
    if (this.failRefunds) throw new GatewayError('Your account does not have enough balance to carry out the refund operation', 400);
    const id = `rfnd_fake${(this.counter += 1)}`;
    this.refunds.push({ id, paymentId, amountPaise: input.amountPaise, idempotencyKey: input.idempotencyKey });
    this.refundStates.set(id, this.refundStatus);
    return { id, status: this.refundStatus };
  }

  async fetchRefund(refundId: string): Promise<GatewayRefundDetail> {
    this.reach();
    const refund = this.refunds.find((r) => r.id === refundId);
    if (!refund) throw new GatewayError('The id provided does not exist', 400);
    return { id: refundId, paymentId: refund.paymentId, amount: refund.amountPaise, status: this.refundStates.get(refundId) ?? 'pending' };
  }

  // The customer pays (or fails to pay) against a gateway order.
  pay(
    gatewayOrderId: string,
    opts: { status?: string; amount?: number; method?: string; error?: { code: string; description: string } } = {},
  ): GatewayPayment {
    const order = this.orders.get(gatewayOrderId);
    if (!order) throw new Error(`Unknown gateway order ${gatewayOrderId}`);
    const payment: GatewayPayment = {
      id: `pay_fake${(this.counter += 1)}`,
      orderId: gatewayOrderId,
      amount: opts.amount ?? order.amountPaise,
      currency: order.currency,
      status: opts.status ?? 'captured',
      method: opts.method ?? 'upi',
      errorCode: opts.error?.code ?? null,
      errorDescription: opts.error?.description ?? null,
    };
    this.payments.set(payment.id, payment);
    return { ...payment };
  }
}
