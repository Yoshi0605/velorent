import crypto from 'node:crypto';

let ephemeralDocEncryptionKey: Buffer | null = null;
let ephemeralDocSigningSecret: string | null = null;
let ephemeralWebhookSecret: string | null = null;
const warnedMissingSecrets = new Set<string>();

function warnMissingVaultSecret(envName: string): void {
  if (warnedMissingSecrets.has(envName)) return;
  warnedMissingSecrets.add(envName);
  const isProd = process.env.NODE_ENV === 'production';
  const isTest = Boolean(process.env.VELORENT_SQLITE_PATH?.includes('test'));
  if (isProd && !isTest) {
    console.warn(
      `[VeloRent Vault] ${envName} is not configured; using an ephemeral key that resets on server restart.`,
    );
  }
}

function getDocEncryptionKey(): Buffer {
  const configured = process.env.DOCUMENT_ENCRYPTION_KEY?.trim();
  if (configured) {
    return crypto.createHash('sha256').update(configured).digest();
  }
  if (!ephemeralDocEncryptionKey) {
    warnMissingVaultSecret('DOCUMENT_ENCRYPTION_KEY');
    ephemeralDocEncryptionKey = crypto.randomBytes(32);
  }
  return ephemeralDocEncryptionKey;
}

function getDocSigningSecret(): string {
  const configured = process.env.DOCUMENT_SIGNING_SECRET?.trim();
  if (configured) return configured;
  if (!ephemeralDocSigningSecret) {
    warnMissingVaultSecret('DOCUMENT_SIGNING_SECRET');
    ephemeralDocSigningSecret = crypto.randomBytes(32).toString('hex');
  }
  return ephemeralDocSigningSecret;
}

export function getPaymentWebhookSecret(): string {
  const configured =
    process.env.PAYMONGO_WEBHOOK_SECRET?.trim() ||
    process.env.XENDIT_CALLBACK_TOKEN?.trim() ||
    process.env.PAYMENT_WEBHOOK_SECRET?.trim();
  if (configured) return configured;
  if (!ephemeralWebhookSecret) {
    warnMissingVaultSecret('PAYMONGO_WEBHOOK_SECRET');
    ephemeralWebhookSecret = crypto.randomBytes(32).toString('hex');
  }
  return ephemeralWebhookSecret;
}

export function encryptDocumentPayload(plainDataUrl: string): string {
  const key = getDocEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainDataUrl, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptDocumentPayload(stored: string): string | null {
  if (!stored) return null;
  if (!stored.startsWith('enc:v1:')) {
    return stored;
  }
  const parts = stored.split(':');
  if (parts.length !== 5) return null;
  try {
    const iv = Buffer.from(parts[2], 'base64');
    const tag = Buffer.from(parts[3], 'base64');
    const ciphertext = Buffer.from(parts[4], 'base64');
    const key = getDocEncryptionKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return plain.toString('utf8');
  } catch {
    return null;
  }
}

export interface SignedDocumentTokenPayload {
  userId: number;
  docType: 'license' | 'gov_id';
  requesterId: number;
  exp: number;
}

export function createSignedDocumentToken(
  payload: SignedDocumentTokenPayload,
): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getDocSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySignedDocumentToken(
  token: string,
): SignedDocumentTokenPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, providedSig] = token.split('.');
  if (!encoded || !providedSig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getDocSigningSecret())
    .update(encoded)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as SignedDocumentTokenPayload;
    if (
      !parsed ||
      typeof parsed.userId !== 'number' ||
      (parsed.docType !== 'license' && parsed.docType !== 'gov_id') ||
      typeof parsed.requesterId !== 'number' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function signWebhookPayload(rawBody: string, secret = getPaymentWebhookSecret()): string {
  return crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
}

export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  secret = getPaymentWebhookSecret(),
): boolean {
  if (!signatureHeader || !secret) return false;
  const trimmed = signatureHeader.trim();
  // Support PayMongo-style "t=...,te=...,li=..." or plain "sha256=<hex>" or raw "<hex>"
  let providedHex = trimmed;
  if (trimmed.includes('te=') || trimmed.includes('li=')) {
    const parts = Object.fromEntries(
      trimmed.split(',').map((kv) => {
        const idx = kv.indexOf('=');
        return idx > 0 ? [kv.slice(0, idx).trim(), kv.slice(idx + 1).trim()] : [kv, ''];
      }),
    );
    const ts = parts.t || '';
    const sig = parts.li || parts.te || '';
    if (!ts || !sig) return false;
    const expectedPayMongo = crypto
      .createHmac('sha256', secret)
      .update(`${ts}.${rawBody}`, 'utf8')
      .digest('hex');
    const bufA = Buffer.from(sig, 'utf8');
    const bufB = Buffer.from(expectedPayMongo, 'utf8');
    return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
  }

  if (providedHex.startsWith('sha256=')) {
    providedHex = providedHex.slice(7);
  }

  const expectedHex = signWebhookPayload(rawBody, secret);
  const bufA = Buffer.from(providedHex, 'utf8');
  const bufB = Buffer.from(expectedHex, 'utf8');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}
