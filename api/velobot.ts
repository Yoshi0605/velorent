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

function buildContextGroundedReply(message: string, context?: VeloBotContext): string {
  const q = message.toLowerCase();
  const vehicles = context?.vehicles ?? [];
  const bookings = context?.userBookings ?? [];

  if (/reserve|book|how.*rent|checkout|step/.test(q)) {
    return (
      'To reserve a vehicle on VeloRent:\n' +
      '1. Sign up or log in with your LTO driver’s license details.\n' +
      '2. Pick an available vehicle from the catalog and choose non-overlapping pickup and return dates.\n' +
      '3. Select Self-Drive or With Driver (if offered), click Reserve, and submit your payment reference or receipt on Review & Pay.'
    );
  }

  if (/rate|price|cost|how much|car|vehicle|fleet|available|suv|sedan|van|mpv|hatchback|hub|manila|makati|bgc/.test(q)) {
    if (vehicles.length === 0) {
      return 'There are no vehicles listed in the fleet catalog right now. Vehicle owners can add listings, daily rates, and pickup hubs in the Owner Portal (/admin).';
    }
    const availableVehicles = vehicles.filter((v) => v.available === 'Available');
    const sample = (availableVehicles.length > 0 ? availableVehicles : vehicles)
      .slice(0, 5)
      .map(
        (v) =>
          `${v.brand} ${v.model} (${v.year}, ${v.seats} seats, ${v.trans}) at ₱${v.rate.toLocaleString('en-PH')}/day from ${v.hub}${
            v.withDriverAvailable ? ` (+₱${v.driverRate.toLocaleString('en-PH')}/day driver)` : ''
          }`,
      )
      .join('; ');
    return `Here are the live listed vehicles (${vehicles.length} total, ${availableVehicles.length} available): ${sample}. Open any vehicle card to inspect its photos and calendar dates.`;
  }

  if (/payment|status|booking|my trip|receipt|gcash|verify|reservation/.test(q)) {
    if (!context?.userName) {
      return 'Please log in first so I can check your personal reservations and payment verification status. After booking, you submit your E-wallet, Bank Transfer, or Card proof on Checkout for owner verification.';
    }
    if (bookings.length === 0) {
      return `Hi ${context.userName}, you do not have any reservations or payment records yet. Pick a vehicle on the home page to start a booking.`;
    }
    const summary = bookings
      .slice(0, 4)
      .map(
        (b) =>
          `Reservation #${b.id} (${b.vehicleLabel}, ${b.start} to ${b.end}): ${b.status}, Payment ${b.paymentStatus} (₱${b.total.toLocaleString('en-PH')})`,
      )
      .join(' | ');
    return `Your latest bookings: ${summary}.`;
  }

  if (/policy|policies|privacy|data|ra 10173|license|lto|rule|cancel|driver/.test(q)) {
    return (
      'VeloRent Rental & Privacy Policies:\n' +
      '- Valid LTO Driver’s License: Required for self-drive reservations; uploaded license details are verified by the owner/admin under the Data Privacy Act (RA 10173).\n' +
      '- Payments & Dates: Manual payment proof is verified by the owner before pickup, and vehicles must be returned on schedule at the agreed Metro Manila hub.'
    );
  }

  const fleetNote =
    vehicles.length > 0
      ? `There are currently ${vehicles.length} vehicle(s) listed in the catalog.`
      : 'The vehicle catalog is currently empty until an owner adds a listing.';
  const accountNote = context?.userName
    ? `You are signed in as ${context.userName} with ${bookings.length} reservation(s).`
    : 'You are browsing as a guest.';
  return `I can help with VeloRent vehicle rates, availability, booking steps, payment status, and rental policies. ${fleetNote} ${accountNote} Ask a specific question like "What are the rental rates?" or "How do I reserve a vehicle?".`;
}

export async function runVeloBotChat(
  payload: VeloBotRequestPayload,
): Promise<{ status: number; body: { reply?: string; error?: string } }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const message = typeof payload.message === 'string' ? payload.message.trim() : '';
  if (!message) {
    return { status: 400, body: { error: 'Please enter a message for VeloBot.' } };
  }

  if (!apiKey) {
    return {
      status: 200,
      body: { reply: buildContextGroundedReply(message, payload.context) },
    };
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
  const candidateModels: Array<{
    model: string;
    thinkingLevel?: ThinkingLevel;
  }> = [
    { model: 'gemini-3.5-flash-lite' },
    { model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL },
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW },
  ];

  for (const candidate of candidateModels) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const chat = ai.chats.create({
          model: candidate.model,
          history: safeHistory,
          config: {
            systemInstruction: buildSystemInstruction(payload.context),
            ...(candidate.thinkingLevel
              ? { thinkingConfig: { thinkingLevel: candidate.thinkingLevel } }
              : {}),
          },
        });

        const response = await chat.sendMessage({ message });
        const reply = response.text?.trim();
        if (reply) {
          return { status: 200, body: { reply } };
        }
      } catch (err: unknown) {
        const rawMsg = err instanceof Error ? err.message : 'Unexpected Gemini API error.';
        const lower = rawMsg.toLowerCase();

        if (
          lower.includes('403') ||
          lower.includes('permission_denied') ||
          lower.includes('api_key_invalid')
        ) {
          return {
            status: 403,
            body: {
              error:
                'Gemini API key was rejected. Please check your GEMINI_API_KEY in Settings > Secrets or Vercel Environment Variables.',
            },
          };
        }

        const isRateLimit = lower.includes('429') || lower.includes('resource_exhausted');
        const isTransient =
          lower.includes('503') ||
          lower.includes('unavailable') ||
          lower.includes('high demand');

        if (isRateLimit) {
          break; // try next model immediately
        }

        if (isTransient) {
          if (attempt < 1) {
            await sleep(600);
            continue;
          }
          break; // try next model
        }

        // Unknown/network glitch: try next candidate, then fallback cleanly
        break;
      }
    }
  }

  // Graceful grounded fallback when all upstream Gemini models are momentarily rate-limited or congested
  return {
    status: 200,
    body: {
      reply: buildContextGroundedReply(message, payload.context),
    },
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
