import crypto from 'node:crypto';

export function getUuid() {
  return crypto.randomUUID();
}

export function getSnowId() {
  const now = Date.now().toString(36);
  const random = crypto.randomBytes(4).toString('hex');
  return `${now}${random}`;
}
