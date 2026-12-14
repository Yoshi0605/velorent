import crypto from 'node:crypto';
import type { DbClient } from './db.ts';
import type { User } from '../src/types.ts';

export const SESSION_COOKIE_NAME = 'velorent_session';

export interface HttpReqLike {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  protocol?: string;
  secure?: boolean;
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
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (typeof storedHash !== 'string' || !storedHash.includes(':')) return false;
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

  return {
    id: Number(row.id),
    tenantId: row.tenant_id || 'pilot-metro-manila',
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
    role:
      row.role === 'super_admin' || row.email?.toLowerCase() === 'jhonrouvickatienza@gmail.com'
        ? 'super_admin'
        : row.role === 'admin'
        ? 'admin'
        : 'customer',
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
  const authHeader = getHeader(req, 'authorization');
  if (authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) {
      return { token: bearer, viaCookie: false };
    }
  }
  const cookies = parseCookies(getHeader(req, 'cookie'));
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    return { token: cookieToken, viaCookie: true };
  }
  return { token: null, viaCookie: false };
}

export function verifyCsrfForCookieMutation(req: HttpReqLike, viaCookie: boolean): boolean {
  if (!viaCookie) return true;
  const xrw = getHeader(req, 'x-requested-with');
  if (xrw === 'VeloRent') return true;

  const origin = getHeader(req, 'origin');
  const host = getHeader(req, 'x-forwarded-host') || getHeader(req, 'host');
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      return originHost === host;
    } catch {
      return false;
    }
  }
  return false;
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

  await db.execute('DELETE FROM sessions WHERE expires_at < ?', [Date.now()]);
  await db.execute(
    'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)',
    [tokenHash, userId, expiresAt],
  );
  return { token, maxAgeSeconds };
}

export async function deleteSessionByToken(db: DbClient, token: string): Promise<void> {
  const tokenHash = hashSessionToken(token);
  await db.execute('DELETE FROM sessions WHERE token_hash = ?', [tokenHash]);
}

export async function resolveSessionUser(
  db: DbClient,
  req: HttpReqLike,
  requireCsrfCheck = false,
): Promise<{ user: User; row: UserRow; token: string } | null> {
  const { token, viaCookie } = extractSessionAuth(req);
  if (!token) return null;

  if (requireCsrfCheck && !verifyCsrfForCookieMutation(req, viaCookie)) {
    return null;
  }

  const tokenHash = hashSessionToken(token);
  const row = await db.queryOne<UserRow & { expires_at: number }>(
    `SELECT u.*, s.expires_at
     FROM sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
    [tokenHash],
  );

  if (!row) return null;
  if (Number(row.expires_at) < Date.now()) {
    await db.execute('DELETE FROM sessions WHERE token_hash = ?', [tokenHash]);
    return null;
  }

  if (row.email.toLowerCase() === 'jhonrouvickatienza@gmail.com' && row.role !== 'super_admin') {
    await db.execute(
      "UPDATE users SET role = 'super_admin', verified = 1, license_status = 'Verified' WHERE id = ?",
      [row.id],
    );
    row.role = 'super_admin';
    row.verified = 1;
    row.license_status = 'Verified';
  }

  return { user: mapUserRowToDTO(row), row, token };
}

export function buildSessionCookie(
  token: string,
  maxAgeSeconds: number,
  req: HttpReqLike,
): string {
  const proto = getHeader(req, 'x-forwarded-proto') || req.protocol || 'http';
  const host = getHeader(req, 'x-forwarded-host') || getHeader(req, 'host');
  const isHttps = proto === 'https' || req.secure === true || (!host.startsWith('localhost') && !host.startsWith('127.0.0.1'));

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
