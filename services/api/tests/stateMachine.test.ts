import { describe, expect, it } from 'vitest';
import { validateShipmentTransition } from '../src/services/stateMachine';
import { verifyWebhookSignature } from '../src/integrations/shipping.adapter';
import crypto from 'crypto';
import { env } from '../src/config/env';

describe('Shipment State Machine & RBAC', () => {
  it('allows valid transition by authorized role', () => {
    expect(() => validateShipmentTransition('READY_FOR_DISPATCH', 'ASSIGNED', 'DISPATCHER')).not.toThrow();
    expect(() => validateShipmentTransition('ASSIGNED', 'PICKED_UP', 'DRIVER')).not.toThrow();
  });

  it('rejects invalid state transition', () => {
    expect(() => validateShipmentTransition('CREATED', 'DELIVERED', 'DISPATCHER')).toThrow();
  });

  it('rejects unauthorized role transition', () => {
    expect(() => validateShipmentTransition('IN_TRANSIT', 'OUT_FOR_DELIVERY', 'CUSTOMER')).toThrow();
  });
});

describe('Webhook HMAC & Replay Protection', () => {
  it('verifies valid signature and rejects stale timestamps', () => {
    const raw = JSON.stringify({ event: 'label.printed' });
    const ts = Date.now().toString();
    const sig = crypto.createHmac('sha256', env.WEBHOOK_SIGNING_SECRET).update(`${ts}.${raw}`).digest('hex');

    expect(verifyWebhookSignature(raw, sig, ts).valid).toBe(true);
    expect(verifyWebhookSignature(raw, sig, '1000').valid).toBe(false);
    expect(verifyWebhookSignature(raw, 'bad-sig', ts).valid).toBe(false);
  });
});
