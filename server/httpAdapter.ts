import type { HttpReqLike, HttpResLike } from './auth.ts';
import { getDb } from './db.ts';
import { resolveSessionUser } from './auth.ts';
import { HttpError } from './velorentService.ts';
import type { User } from '../src/types.ts';

export interface UnifiedReq extends HttpReqLike {
  method?: string;
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
  url?: string;
}

export interface UnifiedRes extends HttpResLike {
  status: (code: number) => UnifiedRes;
  json: (payload: unknown) => void;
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

export async function requireAuthenticatedUser(
  req: UnifiedReq,
  requireCsrfCheck = true,
): Promise<{ user: User; token: string }> {
  const db = await getDb();
  const session = await resolveSessionUser(db, req, requireCsrfCheck);
  if (!session) {
    throw new HttpError(401, 'Authentication required. Please log in to continue.');
  }
  return { user: session.user, token: session.token };
}

export async function getOptionalSessionUser(
  req: UnifiedReq,
  requireCsrfCheck = false,
): Promise<{ user: User; token: string } | null> {
  const db = await getDb();
  const session = await resolveSessionUser(db, req, requireCsrfCheck);
  if (!session) return null;
  return { user: session.user, token: session.token };
}

export function sendErrorResponse(res: UnifiedRes, err: unknown): void {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  console.error('[VeloRent API error]', err);
  res.status(500).json({ error: 'Internal server error. Please try again.' });
}
