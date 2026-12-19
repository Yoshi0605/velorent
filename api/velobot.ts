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
    type?: string;
    seats: number;
    trans: string;
    fuel: string;
    rate: number;
    driverRate: number;
    withDriverAvailable: boolean;
    available: string;
    hub: string;
    rating?: number;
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

function formatPhp(amount: number): string {
  return `₱${Number(amount || 0).toLocaleString('en-PH')}`;
}

function buildCatalogSummary(vehicles: NonNullable<VeloBotContext['vehicles']>): string {
  if (vehicles.length === 0) {
    return 'Catalog is currently empty (0 listed cars). Owners can add vehicles in the Owner Portal (/admin) once their LTO license is verified by the Super Admin.';
  }
  const sorted = [...vehicles].sort((a, b) => a.rate - b.rate);
  const availableCount = sorted.filter((v) => v.available === 'Available').length;
  const minRate = sorted[0].rate;
  const maxRate = sorted[sorted.length - 1].rate;
  const categories = Array.from(new Set(sorted.map((v) => v.type || 'Vehicle'))).join(', ');
  const hubs = Array.from(new Set(sorted.map((v) => v.hub))).join(' | ');
  return (
    `Total listed: ${sorted.length} (${availableCount} available now)\n` +
    `Daily self-drive rate range: ${formatPhp(minRate)}/day to ${formatPhp(maxRate)}/day\n` +
    `Categories: ${categories}\n` +
    `Pickup hubs: ${hubs}`
  );
}

function formatVehicleBlock(v: NonNullable<VeloBotContext['vehicles']>[number]): string {
  const category = v.type ? ` · ${v.type}` : '';
  const statusTag = v.available === 'Available' ? 'Available' : 'Unavailable';
  const driverText = v.withDriverAvailable
    ? `With driver: ${formatPhp(v.rate + v.driverRate)}/day (+${formatPhp(v.driverRate)}/day)`
    : 'Self-drive only';
  return (
    `• ${v.brand} ${v.model} (${v.year}${category} · ${statusTag})\n` +
    `  Self-drive: ${formatPhp(v.rate)}/day | ${driverText}\n` +
    `  Specs: ${v.seats} seats · ${v.trans} · ${v.fuel} · ${v.hub}`
  );
}

function buildSystemInstruction(context?: VeloBotContext): string {
  const vehicles = [...(context?.vehicles ?? [])].sort((a, b) => a.rate - b.rate);
  const bookings = context?.userBookings ?? [];

  const catalogSummary = buildCatalogSummary(vehicles);
  const carsListText =
    vehicles.length > 0
      ? vehicles
          .slice(0, 25)
          .map(
            (v) =>
              `- ${v.brand} ${v.model} (${v.year}, ${v.type || 'Vehicle'}): ${v.seats} seats, ${v.trans}, ${v.fuel}, Self-drive ${formatPhp(v.rate)}/day` +
              (v.withDriverAvailable
                ? `, With driver ${formatPhp(v.rate + v.driverRate)}/day (+${formatPhp(v.driverRate)}/day)`
                : ', Self-drive only') +
              `, Hub: ${v.hub}, Status: ${v.available}` +
              (v.rating ? `, Rating: ${v.rating.toFixed(1)}/5` : ''),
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
              `- Reservation #${b.id}: ${b.vehicleLabel} (${b.start} to ${b.end}), Total ${formatPhp(b.total)}, Reservation status: ${b.status}, Payment status: ${b.paymentStatus}${b.paymentMethod ? ` via ${b.paymentMethod}` : ''}`,
          )
          .join('\n')
      : context?.userName
        ? 'The signed-in user currently has no reservations or payment records.'
        : 'Not signed in.';

  return [
    'You are VeloBot, the helpful AI assistant for VeloRent, a Metro Manila peer-to-peer vehicle rental platform.',
    'Keep responses accurate, well-organized, easy to scan, and strictly grounded in VeloRent facts and the live context below.',
    'Never invent vehicles, rates, bookings, or payment records that are not present in the context.',
    '',
    'Strict formatting & organization rules:',
    '- Write in clean plain text only. NEVER use markdown syntax like **, __, ###, or backticks.',
    '- NEVER cram multiple vehicles, rates, or bookings into one semicolon-separated paragraph.',
    '- Use short section headings ending with ":" (for example "Daily Rental Rates:" or "How to Reserve:"), separated by blank lines.',
    '- When answering about rates, pricing, available cars, or budget comparisons:',
    '  1. Start with a brief "Rate Overview:" line showing how many vehicles match and the lowest-to-highest daily range in PHP (₱).',
    '  2. Group vehicles by category (e.g., "Sedan:", "MPV:", "SUV:") when multiple categories are listed, or list them sorted lowest-to-highest daily rate.',
    '  3. Format each vehicle cleanly across compact lines starting with "• ":',
    '     • Brand Model (Year · Category · Status)',
    '       Self-drive: ₱X,XXX/day | With driver: ₱Y,YYY/day (+₱Z/day)',
    '       Specs: N seats · Transmission · Fuel · Pickup Hub',
    '     (If driver service is not offered, write "Self-drive only" instead of With driver.)',
    '  4. End with one short helpful tip (for example, mentioning multi-day total calculation = days × daily rate + optional driver fee).',
    '- When answering about bookings or payment status, list each reservation on its own "• Reservation #ID" block with dates, reservation status, payment status, and total.',
    '- When answering step-by-step instructions or policies, use numbered steps ("1. ", "2. ", "3. ") or clean "• " bullets.',
    '',
    'Platform workflows & rental policies:',
    '- Browsing & Filtering: Guests and logged-in users can filter by brand, model, seating capacity, transmission (Automatic/Manual), fuel type (Gasoline/Diesel/Hybrid/Electric), pickup hub, daily rate (PHP ₱), and rental dates.',
    '- Reserving a Vehicle: Sign up or log in with a valid LTO driver’s license number, open a vehicle, select available non-overlapping pickup/return dates on the 1-year live availability calendar, choose Self-Drive or With Driver (if offered), click Reserve, and proceed to Review & Pay.',
    '- Payments & Verification: VeloRent records manual payment details and proof of payment (E-wallet / GCash, Bank Transfer, or Card reference + receipt upload). The car owner manually verifies submitted proofs and updates payment and reservation statuses.',
    '- Cancellations: Renters submit a cancellation request with a reason from My Bookings. The car owner (or Super Admin) reviews and approves or declines the request; approved cancellations automatically log a full refund if paid.',
    '- Ratings & Feedback: After a trip is marked Completed, customers can rate the vehicle (and the driver if driver-inclusive) on My Bookings.',
    '- Owner Portal (/admin): Car owners must have their LTO driver’s license approved by the Super Admin before adding cars, editing listings, approving bookings, or verifying payments.',
    '',
    `Current page: ${context?.currentPage || '/'}`,
    userSection,
    '',
    'Vehicles summary:',
    catalogSummary,
    '',
    'Live catalog vehicles (sorted lowest to highest rate):',
    carsListText,
    '',
    'Signed-in user reservations & payments:',
    bookingsText,
  ].join('\n');
}

function buildContextGroundedReply(message: string, context?: VeloBotContext): string {
  const q = message.toLowerCase();
  const vehicles = [...(context?.vehicles ?? [])].sort((a, b) => a.rate - b.rate);
  const bookings = context?.userBookings ?? [];

  if (/reserve|book|how.*rent|checkout|step/.test(q)) {
    return (
      'How to Reserve on VeloRent:\n' +
      '1. Sign up or log in with your valid LTO driver’s license details.\n' +
      '2. Browse available cars and pick a vehicle, then choose non-overlapping pickup and return dates on its calendar.\n' +
      '3. Select Self-Drive or With Driver (if offered) and click Reserve.\n' +
      '4. On Review & Pay, submit your E-wallet, Bank Transfer, or Card reference and receipt photo for owner verification.'
    );
  }

  if (
    /rate|price|cost|how much|cheap|budget|afford|compare|car|vehicle|fleet|available|suv|sedan|van|mpv|hatchback|hub|manila|makati|bgc|driver/.test(
      q,
    )
  ) {
    if (vehicles.length === 0) {
      return (
        'Vehicle Availability:\n' +
        '• No vehicles are currently listed in the catalog.\n\n' +
        'Verified car owners can sign in and add cars, daily rates, and pickup hubs in the Owner Portal.'
      );
    }

    const categoryMatch = q.match(/\b(sedan|suv|mpv|van|hatchback)\b/i);
    const wantsWithDriver = /with[- ]?driver|chauffeur|driver rate|include driver/.test(q);
    const wantsAvailableOnly = !/unavailable|all/.test(q);

    let filtered = vehicles;
    if (categoryMatch) {
      const cat = categoryMatch[1].toLowerCase();
      const byCat = filtered.filter((v) => (v.type || '').toLowerCase() === cat);
      if (byCat.length > 0) filtered = byCat;
    }
    if (wantsWithDriver) {
      const withDrv = filtered.filter((v) => v.withDriverAvailable);
      if (withDrv.length > 0) filtered = withDrv;
    }

    const availablePool = wantsAvailableOnly
      ? filtered.filter((v) => v.available === 'Available')
      : filtered;
    const displayList = (availablePool.length > 0 ? availablePool : filtered).slice(0, 8);

    const minRate = displayList[0].rate;
    const maxRate = displayList[displayList.length - 1].rate;
    const availableCount = vehicles.filter((v) => v.available === 'Available').length;

    const overview =
      'Rate Overview:\n' +
      `• Showing ${displayList.length} of ${vehicles.length} listed vehicle(s) (${availableCount} available now)\n` +
      `• Daily self-drive range: ${formatPhp(minRate)}/day to ${formatPhp(maxRate)}/day`;

    const groupedByType = new Map<string, typeof displayList>();
    for (const v of displayList) {
      const key = v.type || 'Vehicles';
      const arr = groupedByType.get(key) ?? [];
      arr.push(v);
      groupedByType.set(key, arr);
    }

    const sections: string[] = [overview];
    if (groupedByType.size > 1 && displayList.length >= 4) {
      for (const [category, items] of groupedByType.entries()) {
        sections.push(`${category}:\n${items.map(formatVehicleBlock).join('\n\n')}`);
      }
    } else {
      sections.push(`Daily Rental Rates:\n${displayList.map(formatVehicleBlock).join('\n\n')}`);
    }

    sections.push(
      'Pricing Tip:\n' +
        '• Total = (Rental days × Daily rate) + (Rental days × Driver rate, if With Driver is selected). Open any vehicle to check live calendar dates.',
    );

    return sections.join('\n\n');
  }

  if (/payment|status|booking|my trip|receipt|gcash|verify|reservation/.test(q)) {
    if (!context?.userName) {
      return (
        'Account Required:\n' +
        '• Please log in first so I can check your personal reservations and payment verification status.\n\n' +
        'Once signed in, submit your E-wallet, Bank Transfer, or Card proof on Review & Pay for owner verification.'
      );
    }
    if (bookings.length === 0) {
      return (
        `Bookings for ${context.userName}:\n` +
        '• You do not have any reservations or payment records yet.\n\n' +
        'Browse available vehicles on the home page to pick your dates and start a booking.'
      );
    }
    const items = bookings
      .slice(0, 5)
      .map(
        (b) =>
          `• Reservation #${b.id} — ${b.vehicleLabel}\n` +
          `  Dates: ${b.start} to ${b.end} | Total: ${formatPhp(b.total)}\n` +
          `  Booking: ${b.status} | Payment: ${b.paymentStatus}${b.paymentMethod ? ` (${b.paymentMethod})` : ''}`,
      )
      .join('\n\n');
    return `Your Reservations (${bookings.length}):\n${items}`;
  }

  if (/policy|policies|privacy|data|ra 10173|license|lto|rule|cancel|driver/.test(q)) {
    return (
      'VeloRent Rental & Privacy Policies:\n' +
      '• Valid LTO Driver’s License: Required for renters and car owners; owner portal actions unlock after Super Admin LTO approval. Details are protected under the Data Privacy Act (RA 10173).\n' +
      '• Payment Verification: Manual E-wallet, Bank Transfer, or Card proofs are verified by the car owner before booking approval.\n' +
      '• Cancellation Requests: Renters can request cancellation from My Bookings; the car owner reviews and approves or declines the request (approved cancellations log an automatic refund if paid).\n' +
      '• Schedules & Hubs: Cars must be picked up and returned on your reserved dates at the agreed Metro Manila hub.'
    );
  }

  const catalogNote =
    vehicles.length > 0
      ? `• Available cars: ${vehicles.length} vehicle(s) starting at ${formatPhp(vehicles[0].rate)}/day`
      : '• Available cars: Currently empty until a verified car owner adds a listing';
  const accountNote = context?.userName
    ? `• Signed in as: ${context.userName} (${bookings.length} reservation(s))`
    : '• Guest mode: Log in to view your bookings or make a reservation';

  return (
    'How I Can Help:\n' +
    `${catalogNote}\n` +
    `${accountNote}\n\n` +
    'Try asking:\n' +
    '• "Compare rental rates" or "Show SUV or Sedan rates"\n' +
    '• "Show rates with driver"\n' +
    '• "Check my payment status" or "How do I reserve?"'
  );
}

function normalizeBotReply(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/^#{1,6}\s+(.+)$/gm, (_m, title: string) =>
      title.trim().endsWith(':') ? title.trim() : `${title.trim()}:`,
    )
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\*\s+/gm, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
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
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW },
    { model: 'gemini-3.5-flash-lite' },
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
        const reply = response.text ? normalizeBotReply(response.text) : '';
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
