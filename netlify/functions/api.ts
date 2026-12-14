import bootstrapHandler from '../../api/bootstrap.ts';
import authHandler from '../../api/auth.ts';
import profileHandler from '../../api/profile.ts';
import vehiclesHandler from '../../api/vehicles.ts';
import reservationsHandler from '../../api/reservations.ts';
import paymentsHandler from '../../api/payments.ts';
import feedbacksHandler from '../../api/feedbacks.ts';
import customersHandler from '../../api/customers.ts';
import notificationsHandler from '../../api/notifications.ts';
import adminResetHandler from '../../api/admin-reset.ts';
import veloBotHandler from '../../api/velobot.ts';
import availabilityHandler from '../../api/availability.ts';
import documentsHandler from '../../api/documents.ts';
import agreementsHandler from '../../api/agreements.ts';
import inspectionsHandler from '../../api/inspections.ts';
import webhookPaymentHandler from '../../api/webhook-payment.ts';
import { ensureSchema } from '../../server/db.ts';
import type { UnifiedReq, UnifiedRes } from '../../server/httpAdapter.ts';

export interface NetlifyEvent {
  httpMethod?: string;
  path?: string;
  rawUrl?: string;
  rawQuery?: string;
  headers?: Record<string, string | undefined>;
  multiValueHeaders?: Record<string, string[] | undefined>;
  queryStringParameters?: Record<string, string | undefined> | null;
  multiValueQueryStringParameters?: Record<string, string[] | undefined> | null;
  body?: string | null;
  isBase64Encoded?: boolean;
}

export interface NetlifyResponse {
  statusCode: number;
  headers?: Record<string, string>;
  multiValueHeaders?: Record<string, string[]>;
  body: string;
  isBase64Encoded?: boolean;
}

type RouteHandler = (req: UnifiedReq, res: UnifiedRes) => Promise<void>;

interface RouteEntry {
  methods: string[] | 'ALL';
  handler: RouteHandler;
}

const ROUTES: Record<string, RouteEntry> = {
  '/api/bootstrap': { methods: ['GET'], handler: bootstrapHandler },
  '/api/availability': { methods: ['GET'], handler: availabilityHandler },
  '/api/documents': { methods: ['GET'], handler: documentsHandler },
  '/api/auth': { methods: ['POST'], handler: authHandler },
  '/api/profile': { methods: 'ALL', handler: profileHandler },
  '/api/vehicles': { methods: 'ALL', handler: vehiclesHandler },
  '/api/reservations': { methods: 'ALL', handler: reservationsHandler },
  '/api/payments': { methods: 'ALL', handler: paymentsHandler },
  '/api/agreements': { methods: ['POST'], handler: agreementsHandler },
  '/api/inspections': { methods: ['POST'], handler: inspectionsHandler },
  '/api/webhooks/payment': { methods: ['POST'], handler: webhookPaymentHandler },
  '/api/feedbacks': { methods: 'ALL', handler: feedbacksHandler },
  '/api/customers': { methods: 'ALL', handler: customersHandler },
  '/api/notifications': { methods: ['PATCH'], handler: notificationsHandler },
  '/api/admin-reset': { methods: ['POST'], handler: adminResetHandler },
  '/api/velobot': {
    methods: ['POST'],
    handler: async (req, res) => {
      await veloBotHandler(req, res);
    },
  },
};

function normalizeHeaders(event: NetlifyEvent): Record<string, string | string[] | undefined> {
  const normalized: Record<string, string | string[] | undefined> = {};

  if (event.headers) {
    for (const [k, v] of Object.entries(event.headers)) {
      if (v !== undefined) {
        normalized[k.toLowerCase()] = v;
      }
    }
  }

  if (event.multiValueHeaders) {
    for (const [k, vals] of Object.entries(event.multiValueHeaders)) {
      if (!vals || vals.length === 0) continue;
      const lower = k.toLowerCase();
      if (lower === 'cookie') {
        normalized[lower] = vals.join('; ');
      } else if (vals.length === 1) {
        normalized[lower] = vals[0];
      } else {
        normalized[lower] = vals;
      }
    }
  }

  return normalized;
}

function resolveRequestPathAndQuery(event: NetlifyEvent): {
  routePath: string;
  query: Record<string, string | string[] | undefined>;
  urlWithQuery: string;
} {
  const query: Record<string, string | string[] | undefined> = {};
  const searchParams = new URLSearchParams();

  let candidatePath = event.path || '/';

  if (event.rawUrl) {
    try {
      const parsed = new URL(event.rawUrl);
      if (parsed.pathname && parsed.pathname !== '/.netlify/functions/api') {
        candidatePath = parsed.pathname;
      } else if (event.path && event.path !== '/.netlify/functions/api') {
        candidatePath = event.path;
      }
      parsed.searchParams.forEach((value, key) => {
        searchParams.append(key, value);
      });
    } catch {
      // ignore malformed rawUrl and fall back to event.path
    }
  }

  if (searchParams.size === 0 && event.rawQuery) {
    const rawParams = new URLSearchParams(event.rawQuery);
    rawParams.forEach((value, key) => {
      searchParams.append(key, value);
    });
  }

  if (searchParams.size === 0 && event.multiValueQueryStringParameters) {
    for (const [key, values] of Object.entries(event.multiValueQueryStringParameters)) {
      if (!values) continue;
      for (const value of values) {
        searchParams.append(key, value);
      }
    }
  }

  if (searchParams.size === 0 && event.queryStringParameters) {
    for (const [key, value] of Object.entries(event.queryStringParameters)) {
      if (value !== undefined) {
        searchParams.append(key, value);
      }
    }
  }

  for (const key of new Set(searchParams.keys())) {
    const all = searchParams.getAll(key);
    query[key] = all.length > 1 ? all : all[0];
  }

  let routePath = candidatePath;
  if (routePath.startsWith('/.netlify/functions/api')) {
    routePath = routePath.slice('/.netlify/functions/api'.length) || '/';
  }
  if (!routePath.startsWith('/')) {
    routePath = `/${routePath}`;
  }
  if (routePath !== '/' && !routePath.startsWith('/api/') && routePath !== '/api') {
    routePath = `/api${routePath}`;
  }
  if (routePath.length > 1 && routePath.endsWith('/')) {
    routePath = routePath.slice(0, -1);
  }

  const qs = searchParams.toString();
  return {
    routePath,
    query,
    urlWithQuery: qs ? `${routePath}?${qs}` : routePath,
  };
}

function decodeEventBody(event: NetlifyEvent): string {
  if (!event.body) return '';
  if (event.isBase64Encoded) {
    return Buffer.from(event.body, 'base64').toString('utf8');
  }
  return event.body;
}

export async function handler(event: NetlifyEvent): Promise<NetlifyResponse> {
  const method = (event.httpMethod || 'GET').toUpperCase();
  const headers = normalizeHeaders(event);
  const { routePath, query, urlWithQuery } = resolveRequestPathAndQuery(event);

  const route = ROUTES[routePath];
  if (!route) {
    return {
      statusCode: 404,
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ error: `API route not found: ${routePath}` }),
    };
  }

  if (route.methods !== 'ALL' && !route.methods.includes(method)) {
    return {
      statusCode: 405,
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ error: `Method not allowed. Use ${route.methods.join(', ')}.` }),
    };
  }

  try {
    await ensureSchema();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Database initialization failed.';
    return {
      statusCode: 503,
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ error: message }),
    };
  }

  const rawBodyStr = decodeEventBody(event);
  let parsedBody: unknown = rawBodyStr;
  const contentType = String(headers['content-type'] || '').toLowerCase();
  if (rawBodyStr && (contentType.includes('application/json') || contentType === '')) {
    const trimmed = rawBodyStr.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        parsedBody = JSON.parse(rawBodyStr);
      } catch {
        return {
          statusCode: 400,
          headers: { 'content-type': 'application/json; charset=utf-8' },
          body: JSON.stringify({ error: 'Invalid JSON request body.' }),
        };
      }
    }
  }

  const protoHeader = headers['x-forwarded-proto'];
  const proto = Array.isArray(protoHeader) ? protoHeader[0] : protoHeader;

  const unifiedReq: UnifiedReq = {
    method,
    headers,
    protocol: proto || 'https',
    secure: proto ? proto === 'https' : true,
    body: parsedBody,
    rawBody: routePath.startsWith('/api/webhooks/payment') ? rawBodyStr : undefined,
    query,
    url: urlWithQuery,
  };

  let statusCode = 200;
  let responseBody = '';
  let isBase64Encoded = false;
  const singleHeaders: Record<string, string> = {};
  const multiHeaders: Record<string, string[]> = {};

  const unifiedRes: UnifiedRes = {
    status(code: number) {
      statusCode = code;
      return unifiedRes;
    },
    setHeader(name: string, value: string | string[]) {
      const lower = name.toLowerCase();
      if (Array.isArray(value)) {
        delete singleHeaders[lower];
        multiHeaders[lower] = value.map(String);
        return;
      }
      if (lower === 'set-cookie') {
        const existing = multiHeaders[lower] ?? [];
        multiHeaders[lower] = [...existing, String(value)];
        return;
      }
      singleHeaders[lower] = String(value);
    },
    getHeader(name: string) {
      const lower = name.toLowerCase();
      return multiHeaders[lower] ?? singleHeaders[lower];
    },
    json(payload: unknown) {
      if (!singleHeaders['content-type']) {
        singleHeaders['content-type'] = 'application/json; charset=utf-8';
      }
      responseBody = JSON.stringify(payload);
      isBase64Encoded = false;
    },
    send(payload: unknown) {
      if (Buffer.isBuffer(payload) || payload instanceof Uint8Array) {
        responseBody = Buffer.from(payload).toString('base64');
        isBase64Encoded = true;
        return;
      }
      if (typeof payload === 'string') {
        responseBody = payload;
        isBase64Encoded = false;
        return;
      }
      if (!singleHeaders['content-type']) {
        singleHeaders['content-type'] = 'application/json; charset=utf-8';
      }
      responseBody = JSON.stringify(payload);
      isBase64Encoded = false;
    },
  };

  await route.handler(unifiedReq, unifiedRes);

  const response: NetlifyResponse = {
    statusCode,
    headers: singleHeaders,
    body: responseBody,
  };
  if (Object.keys(multiHeaders).length > 0) {
    response.multiValueHeaders = multiHeaders;
  }
  if (isBase64Encoded) {
    response.isBase64Encoded = true;
  }
  return response;
}
