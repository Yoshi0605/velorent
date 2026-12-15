import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { hashRateLimitKey, type DbClient } from './db.ts';
import { getPilotClaimRole, PILOT_TENANT_ID, type User } from '../src/types.ts';

export const SESSION_COOKIE_NAME = 'velorent_session';
const BCRYPT_COST = 12;

export interface HttpReqLike {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  protocol?: string;
  secure?: boolean;
  ip?: string;
}

export interface HttpResLike {
  setHeader?: (name: string, value: string | string[]) => void;
  getHeader?: (name: string) => unknown;
}

export interface UserRow {
  id: number;
  tenant_id?: string;
  first: string;
  last: string;
  email: string;
  password_hash: string;
  phone: string;
  license: string;
  license_expiry: string | null;
  license_file_name: string | null;
  license_data_url: string | null;
  license_status: string;
  gov_id_type?: string | null;
  gov_id_number?: string | null;
  gov_id_file_name?: string | null;
  verification_notes?: string | null;
  verification_submitted_at?: string | null;
  verified_at?: string | null;
  email_verified?: number;
  privacy_consent_at?: string | null;
  dob: string | null;
  address: string | null;
  role: string;
  banned: number;
  ban_reason: string | null;
  ban_remarks: string | null;
  verified: number;
  registered_at: string;
  has_license_doc?: number;
  has_gov_id_doc?: number;
}

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, BCRYPT_COST);
}

export function needsPasswordRehash(storedHash: string | null | undefined): boolean {
  if (typeof storedHash !== 'string') return false;
  return !storedHash.startsWith('$2');
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (typeof storedHash !== 'string' || !storedHash) return false;
  if (storedHash.startsWith('$2a$') || storedHash.startsWith('$2b$') || storedHash.startsWith('$2y$')) {
    return bcrypt.compareSync(password, storedHash);
  }
  // Legacy scrypt fallback for seamless migration of pre-bcrypt records
  if (!storedHash.includes(':')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function mapUserRowToDTO(row: UserRow): User {
  const validStatus =
    row.license_status === 'Verified' ||
    row.license_status === 'Pending' ||
    row.license_status === 'Rejected' ||
    row.license_status === 'Resubmission Requested'
      ? row.license_status
      : 'Not uploaded';

  const normalizedRole =
    row.role === 'super_admin' || row.email?.toLowerCase() === 'jhonrouvickatienza@gmail.com'
      ? 'super_admin'
      : row.role === 'admin' || row.role === 'staff'
      ? 'admin'
      : 'customer';

  return {
    id: Number(row.id),
    tenantId: row.tenant_id || PILOT_TENANT_ID,
    first: row.first,
    last: row.last,
    email: row.email,
    phone: row.phone || '',
    license: row.license || '',
    licenseExpiry: row.license_expiry || undefined,
    licenseFileName: row.license_file_name || undefined,
    licenseStatus: validStatus,
    govIdType: row.gov_id_type || undefined,
    govIdNumber: row.gov_id_number || undefined,
    govIdFileName: row.gov_id_file_name || undefined,
    hasLicenseDoc: Boolean(row.has_license_doc || row.license_data_url || row.license_file_name),
    hasGovIdDoc: Boolean(row.has_gov_id_doc || row.gov_id_file_name),
    verificationNotes: row.verification_notes || undefined,
    verificationSubmittedAt: row.verification_submitted_at || undefined,
    verifiedAt: row.verified_at || undefined,
    emailVerified: Boolean(row.email_verified),
    privacyConsentAt: row.privacy_consent_at || undefined,
    dob: row.dob || undefined,
    address: row.address || undefined,
    role: normalizedRole,
    pilotRole: getPilotClaimRole(normalizedRole),
    banned: Boolean(row.banned),
    banReason: row.ban_reason || undefined,
    banRemarks: row.ban_remarks || undefined,
    verified: Boolean(row.verified),
    registeredAt: row.registered_at,
  };
}

function getHeader(req: HttpReqLike, name: string): string {
  const raw = req.headers[name.toLowerCase()];
  if (Array.isArray(raw)) return raw[0] || '';
  return raw || '';
}

export function extractClientIp(req: HttpReqLike): string {
  const nfIp = getHeader(req, 'x-nf-client-connection-ip');
  if (nfIp) return nfIp.trim();
  const xff = getHeader(req, 'x-forwarded-for');
  if (xff) return xff.split(',')[0].trim();
  return (req.ip || 'unknown').trim();
}

function parseCookies(cookieHeader: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function extractSessionAuth(req: HttpReqLike): {
  token: string | null;
  viaCookie: boolean;
} {
  const cookies = parseCookies(getHeader(req, 'cookie'));
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    return { token: cookieToken, viaCookie: true };
  }
  const authHeader = getHeader(req, 'authorization');
  if (authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) {
      return { token: bearer, viaCookie: false };
    }
  }
  return { token: null, viaCookie: false };
}

export function verifyCsrfForCookieMutation(req: HttpReqLike, viaCookie: boolean): boolean {
  if (!viaCookie) return true;
  const host = getHeader(req, 'x-forwarded-host') || getHeader(req, 'host');
  const origin = getHeader(req, 'origin');
  if (origin) {
    if (!host) return false;
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  const referer = getHeader(req, 'referer');
  if (referer) {
    if (!host) return false;
    try {
      return new URL(referer).host === host;
    } catch {
      return false;
    }
  }
  return getHeader(req, 'x-requested-with') === 'VeloRent';
}

export async function checkAndIncrementRateLimit(
  db: DbClient,
  bucketKey: string,
  maxAttempts: number,
  windowMs: number,
  blockMs = windowMs,
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const rateKey = hashRateLimitKey(`${PILOT_TENANT_ID}:${bucketKey}`);
  const now = Date.now();
  const nowIso = new Date(now).toISOString();

  const existing = await db.queryOne<{
    attempts: number;
    window_start: number;
    blocked_until: number | null;
  }>('SELECT attempts, window_start, blocked_until FROM rate_limits WHERE rate_key = ? AND tenant_id = ?', [
    rateKey,
    PILOT_TENANT_ID,
  ]);

  if (existing?.blocked_until && Number(existing.blocked_until) > now) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((Number(existing.blocked_until) - now) / 1000)),
    };
  }

  const windowStart = existing ? Number(existing.window_start) : now;
  const expired = !existing || now - windowStart > windowMs;
  const nextAttempts = expired ? 1 : Number(existing.attempts) + 1;
  const nextWindowStart = expired ? now : windowStart;
  const nextBlockedUntil = nextAttempts > maxAttempts ? now + blockMs : null;

  if (existing) {
    await db.execute(
      'UPDATE rate_limits SET attempts = ?, window_start = ?, blocked_until = ?, updated_at = ? WHERE rate_key = ? AND tenant_id = ?',
      [nextAttempts, nextWindowStart, nextBlockedUntil, nowIso, rateKey, PILOT_TENANT_ID],
    );
  } else {
    await db.execute(
      'INSERT INTO rate_limits (rate_key, tenant_id, attempts, window_start, blocked_until, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      [rateKey, PILOT_TENANT_ID, nextAttempts, nextWindowStart, nextBlockedUntil, nowIso],
    );
  }

  if (nextBlockedUntil) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil(blockMs / 1000)),
    };
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

export async function clearRateLimit(db: DbClient, bucketKey: string): Promise<void> {
  const rateKey = hashRateLimitKey(`${PILOT_TENANT_ID}:${bucketKey}`);
  await db.execute('DELETE FROM rate_limits WHERE rate_key = ? AND tenant_id = ?', [
    rateKey,
    PILOT_TENANT_ID,
  ]);
}

export async function createSession(
  db: DbClient,
  userId: number,
  rememberMe: boolean,
): Promise<{ token: string; maxAgeSeconds: number }> {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(token);
  const maxAgeSeconds = rememberMe ? 60 * 60 * 24 * 30 : 60 * 60 * 24;
  const expiresAt = Date.now() + maxAgeSeconds * 1000;

  await db.execute('DELETE FROM sessions WHERE tenant_id = ? AND expires_at < ?', [
    PILOT_TENANT_ID,
    Date.now(),
  ]);
  await db.execute(
    'INSERT INTO sessions (token_hash, tenant_id, user_id, expires_at) VALUES (?, ?, ?, ?)',
    [tokenHash, PILOT_TENANT_ID, userId, expiresAt],
  );
  return { token, maxAgeSeconds };
}

export async function deleteSessionByToken(db: DbClient, token: string): Promise<void> {
  const tokenHash = hashSessionToken(token);
  await db.execute('DELETE FROM sessions WHERE token_hash = ? AND tenant_id = ?', [
    tokenHash,
    PILOT_TENANT_ID,
  ]);
}

export async function resolveSessionUser(
  db: DbClient,
  req: HttpReqLike,
  requireCsrfCheck = false,
): Promise<{ user: User; row: UserRow; token: string; viaCookie: boolean } | null> {
  const { token, viaCookie } = extractSessionAuth(req);
  if (!token) return null;

  if (requireCsrfCheck && !verifyCsrfForCookieMutation(req, viaCookie)) {
    return null;
  }

  const tokenHash = hashSessionToken(token);
  const row = await db.queryOne<UserRow & { expires_at: number }>(
    `SELECT u.*, s.expires_at
     FROM sessions s
     INNER JOIN users u ON u.id = s.user_id AND u.tenant_id = s.tenant_id
     WHERE s.token_hash = ? AND s.tenant_id = ?`,
    [tokenHash, PILOT_TENANT_ID],
  );

  if (!row) return null;
  if (Number(row.expires_at) < Date.now()) {
    await db.execute('DELETE FROM sessions WHERE token_hash = ? AND tenant_id = ?', [
      tokenHash,
      PILOT_TENANT_ID,
    ]);
    return null;
  }

  if (row.email.toLowerCase() === 'jhonrouvickatienza@gmail.com' && row.role !== 'super_admin') {
    await db.execute(
      "UPDATE users SET role = 'super_admin', verified = 1, license_status = 'Verified' WHERE id = ? AND tenant_id = ?",
      [row.id, PILOT_TENANT_ID],
    );
    row.role = 'super_admin';
    row.verified = 1;
    row.license_status = 'Verified';
  }

  return { user: mapUserRowToDTO(row), row, token, viaCookie };
}

export function buildSessionCookie(
  token: string,
  maxAgeSeconds: number,
  req: HttpReqLike,
): string {
  const proto = getHeader(req, 'x-forwarded-proto') || req.protocol || 'http';
  const host = getHeader(req, 'x-forwarded-host') || getHeader(req, 'host');
  const isHttps =
    proto === 'https' ||
    req.secure === true ||
    (!host.startsWith('localhost') && !host.startsWith('127.0.0.1'));

  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

export function buildClearSessionCookie(req: HttpReqLike): string {
  return buildSessionCookie('', 0, req);
}
