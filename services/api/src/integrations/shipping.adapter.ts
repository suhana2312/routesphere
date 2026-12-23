import crypto from 'crypto';
import { env } from '../config/env';

export function generateTrackingNumber(): string {
  const year = new Date().getUTCFullYear();
  const suffix = crypto.randomInt(100000, 999999);
  return `RS-${year}-${suffix}`;
}

export function generateSyntheticLabel(trackingNumber: string, origin: string, destination: string) {
  return {
    labelCode: `LBL-${trackingNumber}`,
    trackingNumber,
    carrier: 'RouteSphere Synthetic Carrier',
    origin,
    destination,
    barcodeFormat: 'CODE128',
    issuedAt: new Date().toISOString(),
  };
}

export function verifyWebhookSignature(rawBody: string, signatureHeader: string | undefined, timestampHeader: string | undefined): { valid: boolean; reason?: string } {
  if (!signatureHeader || !timestampHeader) {
    return { valid: false, reason: 'Missing signature or timestamp header' };
  }
  const ts = Number(timestampHeader);
  if (Number.isNaN(ts) || Math.abs(Date.now() - ts) > 5 * 60 * 1000) {
    return { valid: false, reason: 'Webhook timestamp outside 5-minute replay window' };
  }
  const expected = crypto
    .createHmac('sha256', env.WEBHOOK_SIGNING_SECRET)
    .update(`${timestampHeader}.${rawBody}`)
    .digest('hex');

  const sigBuf = Buffer.from(signatureHeader);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false, reason: 'Invalid HMAC signature' };
  }
  return { valid: true };
}
