import type { HttpReqLike, HttpResLike } from './auth.ts';
import { getDb } from './db.ts';
import { resolveSessionUser } from './auth.ts';
import { HttpError } from './velorentService.ts';
import { isAdminRole, PILOT_TENANT_ID, type User } from '../src/types.ts';

export type AllowedRouteRole = 'renter' | 'staff' | 'super_admin';

export interface UnifiedReq extends HttpReqLike {
  method?: string;
  body?: unknown;
  rawBody?: string;
  query?: Record<string, string | string[] | undefined>;
  url?: string;
}

export interface UnifiedRes extends HttpResLike {
  status: (code: number) => UnifiedRes;
  json: (payload: unknown) => void;
  send?: (payload: unknown) => void;
  setHeader: (name: string, value: string | string[]) => void;
}

export function parseJsonBody(req: UnifiedReq): Record<string, unknown> {
  if (!req.body) return {};
  if (typeof req.body === 'string') {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      throw new HttpError(400, 'Invalid JSON request body.');
    }
  }
  if (typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  return {};
}

export function getQueryParam(req: UnifiedReq, key: string): string | undefined {
  const fromQuery = req.query?.[key];
  if (typeof fromQuery === 'string') return fromQuery;
  if (Array.isArray(fromQuery)) return fromQuery[0];

  if (req.url && req.url.includes('?')) {
    try {
      const urlObj = new URL(req.url, 'http://localhost');
      return urlObj.searchParams.get(key) ?? undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function matchesAllowedRole(user: User, allowedRoles: AllowedRouteRole[]): boolean {
  for (const allowed of allowedRoles) {
    if (allowed === 'super_admin' && user.role === 'super_admin') return true;
    if (allowed === 'staff' && isAdminRole(user.role)) return true;
    if (allowed === 'renter' && user.role === 'customer') return true;
  }
  return false;
}

export async function requireAuthorizedUser(
  req: UnifiedReq,
  options: {
    allowedRoles?: AllowedRouteRole[];
    requireCsrfCheck?: boolean;
    allowBanned?: boolean;
  } = {},
): Promise<{ user: User; token: string }> {
  const { allowedRoles, requireCsrfCheck = true, allowBanned = false } = options;
  const db = await getDb();
  const session = await resolveSessionUser(db, req, requireCsrfCheck);
  if (!session) {
    throw new HttpError(401, 'Authentication required. Please log in to continue.');
  }
  if (session.user.tenantId && session.user.tenantId !== PILOT_TENANT_ID) {
    throw new HttpError(403, 'Tenant scope mismatch for this account.');
  }
  if (!allowBanned && session.user.banned) {
    throw new HttpError(403, 'Your account is currently restricted. Please contact support.');
  }
  if (allowedRoles && allowedRoles.length > 0 && !matchesAllowedRole(session.user, allowedRoles)) {
    throw new HttpError(403, 'You do not have permission to access this endpoint.');
  }
  return { user: session.user, token: session.token };
}

export async function requireAuthenticatedUser(
  req: UnifiedReq,
  requireCsrfCheck = true,
): Promise<{ user: User; token: string }> {
  return requireAuthorizedUser(req, { requireCsrfCheck });
}

export async function getOptionalSessionUser(
  req: UnifiedReq,
  requireCsrfCheck = false,
): Promise<{ user: User; token: string } | null> {
  const db = await getDb();
  const session = await resolveSessionUser(db, req, requireCsrfCheck);
  if (!session) return null;
  if (session.user.tenantId && session.user.tenantId !== PILOT_TENANT_ID) {
    return null;
  }
  return { user: session.user, token: session.token };
}

export function sendErrorResponse(res: UnifiedRes, err: unknown): void {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  console.error('[VeloRent API error]', err);
  const code = (err as { code?: string })?.code;
  if (code === 'DB_NOT_CONFIGURED') {
    res.status(503).json({
      error:
        'Database is not configured on this server. Set DATABASE_URL (PostgreSQL) or TIDB_* variables in your environment.',
    });
    return;
  }
  if (code === 'ER_ACCESS_DENIED_ERROR' || code === '28P01') {
    res.status(500).json({
      error: 'Database authentication failed. Check your database credentials in environment variables.',
    });
    return;
  }
  if (code === 'ENOTFOUND' || code === 'ECONNREFUSED' || code === 'ETIMEDOUT' || code === 'PROTOCOL_CONNECTION_LOST') {
    res.status(503).json({
      error: 'Unable to reach the configured database host. Verify host, port, and cluster status.',
    });
    return;
  }
  if (code === 'ER_BAD_DB_ERROR' || code === '3D000') {
    res.status(500).json({
      error: 'The configured database name was not found. Check your database environment variables.',
    });
    return;
  }
  res.status(500).json({
    error: code
      ? `Server database error (${code}). Please verify your database setup and try again.`
      : 'Internal server error. Please try again.',
  });
}
