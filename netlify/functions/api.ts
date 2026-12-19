import adminResetHandler from '../../api/admin-reset.ts';
import authHandler from '../../api/auth.ts';
import bootstrapHandler from '../../api/bootstrap.ts';
import customersHandler from '../../api/customers.ts';
import feedbacksHandler from '../../api/feedbacks.ts';
import notificationsHandler from '../../api/notifications.ts';
import paymentsHandler from '../../api/payments.ts';
import profileHandler from '../../api/profile.ts';
import reservationsHandler from '../../api/reservations.ts';
import vehiclesHandler from '../../api/vehicles.ts';
import veloBotHandler from '../../api/velobot.ts';
import { ensureSchema } from '../../server/db.ts';
import type { UnifiedReq, UnifiedRes } from '../../server/httpAdapter.ts';

type ApiHandler = (req: UnifiedReq, res: UnifiedRes) => Promise<void>;

const ROUTES: Record<string, ApiHandler> = {
  'admin-reset': adminResetHandler,
  auth: authHandler,
  bootstrap: bootstrapHandler,
  customers: customersHandler,
  feedbacks: feedbacksHandler,
  notifications: notificationsHandler,
  payments: paymentsHandler,
  profile: profileHandler,
  reservations: reservationsHandler,
  vehicles: vehiclesHandler,
  velobot: veloBotHandler as unknown as ApiHandler,
};

function resolveRouteName(pathname: string): string {
  const clean = pathname
    .replace(/^\/\.netlify\/functions\/api\/?/, '')
    .replace(/^\/api\/?/, '')
    .replace(/\/+$/, '');
  return clean.split('/')[0] || '';
}

function buildQueryMap(url: URL): Record<string, string | string[]> {
  const query: Record<string, string | string[]> = {};
  for (const [key, value] of url.searchParams.entries()) {
    const existing = query[key];
    if (existing === undefined) {
      query[key] = value;
    } else if (Array.isArray(existing)) {
      existing.push(value);
    } else {
      query[key] = [existing, value];
    }
  }
  return query;
}

function buildHeadersMap(headers: Headers): Record<string, string> {
  const map: Record<string, string> = {};
  headers.forEach((value, key) => {
    map[key.toLowerCase()] = value;
  });
  return map;
}

export default async function handler(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const routeName = resolveRouteName(url.pathname);
  const routeHandler = ROUTES[routeName];

  if (!routeHandler) {
    return new Response(JSON.stringify({ error: `API route not found: /api/${routeName}` }), {
      status: 404,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  let rawBody = '';
  let parsedBody: unknown = undefined;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    rawBody = await request.text();
    const contentType = (request.headers.get('content-type') || '').toLowerCase();
    if (rawBody) {
      if (contentType.includes('application/json') || rawBody.trim().startsWith('{') || rawBody.trim().startsWith('[')) {
        try {
          parsedBody = JSON.parse(rawBody);
        } catch {
          parsedBody = rawBody;
        }
      } else {
        parsedBody = rawBody;
      }
    }
  }

  const reqHeaders = buildHeadersMap(request.headers);
  const protocol = reqHeaders['x-forwarded-proto'] || url.protocol.replace(/:$/, '') || 'https';

  const unifiedReq: UnifiedReq = {
    method: request.method,
    headers: reqHeaders,
    protocol,
    secure: protocol === 'https',
    body: parsedBody,
    query: buildQueryMap(url),
    url: `${url.pathname}${url.search}`,
  };

  let statusCode = 200;
  let responseBody: string | null = null;
  const responseHeaders = new Headers();

  const unifiedRes: UnifiedRes = {
    status(code: number) {
      statusCode = code;
      return unifiedRes;
    },
    setHeader(name: string, value: string | string[]) {
      if (name.toLowerCase() === 'set-cookie') {
        if (Array.isArray(value)) {
          for (const item of value) {
            responseHeaders.append('Set-Cookie', item);
          }
        } else {
          responseHeaders.append('Set-Cookie', value);
        }
        return;
      }
      if (Array.isArray(value)) {
        responseHeaders.set(name, value.join(', '));
      } else {
        responseHeaders.set(name, value);
      }
    },
    getHeader(name: string) {
      return responseHeaders.get(name) ?? undefined;
    },
    json(payload: unknown) {
      if (!responseHeaders.has('Content-Type')) {
        responseHeaders.set('Content-Type', 'application/json; charset=utf-8');
      }
      responseBody = JSON.stringify(payload);
    },
  };

  try {
    if (routeName !== 'velobot') {
      await ensureSchema();
    }
    await routeHandler(unifiedReq, unifiedRes);
    return new Response(responseBody, {
      status: statusCode,
      headers: responseHeaders,
    });
  } catch (err) {
    console.error('[VeloRent Netlify Function error]', err);
    return new Response(
      JSON.stringify({ error: 'Internal server error. Please try again.' }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      },
    );
  }
}

export const config = {
  path: '/api/*',
};
