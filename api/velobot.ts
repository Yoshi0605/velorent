import { GoogleGenAI, ThinkingLevel } from '@google/genai';

export interface VeloBotHistoryItem {
  role: 'user' | 'model';
  text: string;
}

export interface VeloBotContext {
  currentPage?: string;
  userName?: string | null;
  userRole?: string | null;
  licenseStatus?: string | null;
  vehicles?: Array<{
    brand: string;
    model: string;
    year: number;
    seats: number;
    trans: string;
    fuel: string;
    rate: number;
    driverRate: number;
    withDriverAvailable: boolean;
    available: string;
    hub: string;
  }>;
  userBookings?: Array<{
    id: number;
    vehicleLabel: string;
    start: string;
    end: string;
    status: string;
    total: number;
    paymentStatus: string;
    paymentMethod?: string;
  }>;
}

export interface VeloBotRequestPayload {
  message?: string;
  history?: VeloBotHistoryItem[];
  context?: VeloBotContext;
}

interface VercelReq {
  method?: string;
  body?: unknown;
}

interface VercelRes {
  status: (code: number) => VercelRes;
  json: (payload: unknown) => void;
}

function buildSystemInstruction(context?: VeloBotContext): string {
  const vehicles = context?.vehicles ?? [];
  const bookings = context?.userBookings ?? [];

  const fleetText =
    vehicles.length > 0
      ? vehicles
          .slice(0, 20)
          .map(
            (v) =>
              `- ${v.brand} ${v.model} (${v.year}): ${v.seats} seats, ${v.trans}, ${v.fuel}, ₱${v.rate}/day` +
              (v.withDriverAvailable ? ` (+₱${v.driverRate}/day optional driver)` : ' (self-drive only)') +
              `, Hub: ${v.hub}, Status: ${v.available}`,
          )
          .join('\n')
      : 'No vehicles are currently listed in the catalog yet. Owners can add vehicles inside the Owner Portal (/admin).';

  const userSection = context?.userName
    ? `Signed-in user: ${context.userName} (role: ${context.userRole || 'customer'}, LTO license status: ${context.licenseStatus || 'Pending'}).`
    : 'User status: Guest visitor (not signed in; must log in or create an account with an LTO driver’s license number to reserve or view personal payment statuses).';

  const bookingsText =
    bookings.length > 0
      ? bookings
          .slice(0, 10)
          .map(
            (b) =>
              `- Reservation #${b.id}: ${b.vehicleLabel} (${b.start} to ${b.end}), Total ₱${b.total}, Reservation status: ${b.status}, Payment status: ${b.paymentStatus}${b.paymentMethod ? ` via ${b.paymentMethod}` : ''}`,
          )
          .join('\n')
      : context?.userName
        ? 'The signed-in user currently has no reservations or payment records.'
        : 'Not signed in.';

  return [
    'You are VeloBot, the helpful, concise AI assistant for VeloRent, a Metro Manila peer-to-peer and fleet vehicle rental platform.',
    'Keep responses clear, accurate, concise (2-4 short sentences or short numbered lines), and strictly grounded in VeloRent facts and the live context below.',
    'Write in plain text only without markdown asterisks or bold formatting.',
    'Never invent vehicles, rates, bookings, or payment records that are not present in the context.',
    '',
    'Platform workflows & rental policies:',
    '- Browsing & Filtering: Guests and logged-in users can filter by brand, model, seating capacity, transmission (Automatic/Manual), fuel type (Gasoline/Diesel/Hybrid/Electric), pickup hub, daily rate (PHP ₱), and rental dates.',
    '- Reserving a Vehicle: Sign up or log in with a valid LTO driver’s license number, open a vehicle, select available non-overlapping pickup/return dates on the 35-day availability calendar, choose Self-Drive or With Driver (if offered), click Reserve, and proceed to Review & Pay.',
    '- Payments & Verification: VeloRent records manual payment details and proof of payment (E-wallet / GCash, Bank Transfer, or Card reference + receipt upload). The vehicle owner manually verifies submitted proofs and updates payment and reservation statuses.',
    '- Ratings & Feedback: After a trip is Marked Completed, customers can rate the vehicle (and the driver if driver-inclusive) on My Bookings.',
    '- Owner Portal (/admin): Vehicle owners manage vehicle listings, daily rates, blocked calendar dates, reservation approvals, payment verification, and customer accounts.',
    '',
    `Current page: ${context?.currentPage || '/'}`,
    userSection,
    '',
    'Live catalog vehicles:',
    fleetText,
    '',
    'Signed-in user reservations & payments:',
    bookingsText,
  ].join('\n');
}

export async function runVeloBotChat(
  payload: VeloBotRequestPayload,
): Promise<{ status: number; body: { reply?: string; error?: string } }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      status: 500,
      body: {
        error:
          'VeloBot is not configured yet because GEMINI_API_KEY is missing on the server. Add GEMINI_API_KEY in Settings > Secrets or Vercel Environment Variables.',
      },
    };
  }

  const message = typeof payload.message === 'string' ? payload.message.trim() : '';
  if (!message) {
    return { status: 400, body: { error: 'Please enter a message for VeloBot.' } };
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const safeHistory = Array.isArray(payload.history)
    ? payload.history
        .filter(
          (item): item is VeloBotHistoryItem =>
            Boolean(item) &&
            (item.role === 'user' || item.role === 'model') &&
            typeof item.text === 'string' &&
            item.text.trim().length > 0,
        )
        .slice(-16)
        .map((item) => ({
          role: item.role,
          parts: [{ text: item.text.trim() }],
        }))
    : [];

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const chat = ai.chats.create({
        model: 'gemini-4-hydrogen',
        history: safeHistory,
        config: {
          systemInstruction: buildSystemInstruction(payload.context),
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const response = await chat.sendMessage({ message });
      const reply = response.text?.trim();
      if (!reply) {
        return {
          status: 502,
          body: { error: 'VeloBot returned an empty response. Please try asking again.' },
        };
      }

      return { status: 200, body: { reply } };
    } catch (err: unknown) {
      const rawMsg = err instanceof Error ? err.message : 'Unexpected Gemini API error.';
      const lower = rawMsg.toLowerCase();
      const isTransient =
        lower.includes('503') ||
        lower.includes('unavailable') ||
        lower.includes('high demand');

      if (isTransient && attempt < 2) {
        await sleep(500 * Math.pow(2, attempt));
        continue;
      }

      if (lower.includes('403') || lower.includes('permission_denied') || lower.includes('api_key_invalid')) {
        return {
          status: 403,
          body: {
            error:
              'Gemini API key was rejected. Please verify your GEMINI_API_KEY in Settings > Secrets or Vercel Environment Variables.',
          },
        };
      }

      if (lower.includes('429') || lower.includes('resource_exhausted')) {
        return {
          status: 429,
          body: {
            error: 'VeloBot rate limit reached. Please wait a moment and try again.',
          },
        };
      }

      if (isTransient) {
        return {
          status: 503,
          body: {
            error: 'VeloBot is temporarily busy due to high model demand. Please try again in a few seconds.',
          },
        };
      }

      return {
        status: 500,
        body: { error: `Unable to reach VeloBot right now: ${rawMsg}` },
      };
    }
  }

  return {
    status: 503,
    body: { error: 'VeloBot is temporarily unavailable. Please try again shortly.' },
  };
}

export default async function handler(req: VercelReq, res: VercelRes): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }

  let payload: VeloBotRequestPayload = {};
  if (typeof req.body === 'string') {
    try {
      payload = JSON.parse(req.body) as VeloBotRequestPayload;
    } catch {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
  } else if (req.body && typeof req.body === 'object') {
    payload = req.body as VeloBotRequestPayload;
  }

  const result = await runVeloBotChat(payload);
  res.status(result.status).json(result.body);
}
