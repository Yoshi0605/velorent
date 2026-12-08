import { VeloRentDB, Vehicle, User, Reservation, Payment, Feedback } from '../types';

export const STORE_KEY = 'velorent_db_v5';
export const SESSION_KEY = 'velorent_session_v5';

export interface DemoAccountPreset {
  key: 'customer' | 'admin';
  label: string;
  first: string;
  last: string;
  email: string;
  password: string;
  phone: string;
  license: string;
  licenseExpiry?: string;
  role: 'customer' | 'admin';
}

export const DEMO_SIGNIN_PRESETS: DemoAccountPreset[] = [
  {
    key: 'customer',
    label: 'Demo Customer',
    first: 'Marco',
    last: 'Santos',
    email: 'renter.demo@velorent.ph',
    password: 'VeloDemo123!',
    phone: '0917 842 1904',
    license: 'N02-24-482910',
    licenseExpiry: '2029-10-15',
    role: 'customer',
  },
  {
    key: 'admin',
    label: 'Demo Owner / Admin',
    first: 'Elena',
    last: 'Reyes',
    email: 'owner.demo@velorent.ph',
    password: 'VeloOwner123!',
    phone: '0917 842 1905',
    license: 'OWNER-ADMIN-01',
    role: 'admin',
  },
];

export const METRO_MANILA_HUBS = [
  'Makati CBD (Ayala Ave)',
  'BGC Taguig (High Street)',
  'Quezon City (Vertis North)',
  'Pasay (NAIA Terminal 3)',
  'Ortigas Center (Meralco Ave)',
] as const;

export const ACTIVE_RESERVATION_STATUSES = [
  'Pending',
  'Unconfirmed',
  'Approved',
  'Ongoing',
] as const;

export function formatPeso(amount: number): string {
  return '₱' + Number(amount || 0).toLocaleString('en-PH');
}

export function getTodayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function getOneYearLaterISO(): string {
  const d = new Date();
  const target = new Date(d.getFullYear() + 1, d.getMonth(), d.getDate());
  if (target.getMonth() !== d.getMonth()) {
    return toISO(new Date(d.getFullYear() + 1, d.getMonth() + 1, 0));
  }
  return toISO(target);
}

export function toISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function countDays(start: string, end: string): number {
  if (!start || !end || end < start) return 0;
  const s = new Date(start + 'T00:00:00');
  const e = new Date(end + 'T00:00:00');
  return Math.round((e.getTime() - s.getTime()) / 86400000) + 1;
}

export function expandDateRange(start: string, end: string): string[] {
  if (!start || !end || end < start) return [];
  const dates: string[] = [];
  const curr = new Date(start + 'T00:00:00');
  const last = new Date(end + 'T00:00:00');
  let guard = 0;
  while (curr <= last && guard < 180) {
    dates.push(toISO(curr));
    curr.setDate(curr.getDate() + 1);
    guard += 1;
  }
  return dates;
}

export function createSeedData(): VeloRentDB {
  // Accounts, vehicles, and bookings start clean with no hardcoded pre-seeded users.
  const vehicles: Vehicle[] = [];
  const users: User[] = [];
  const reservations: Reservation[] = [];
  const payments: Payment[] = [];
  const feedbacks: Feedback[] = [];
  const notifications: VeloRentDB['notifications'] = [];

  return { vehicles, users, reservations, payments, feedbacks, notifications };
}

export function clearLegacySeedStorage(): void {
  try {
    localStorage.removeItem('velorent_db_v4');
    localStorage.removeItem('velorent_session_v4');
  } catch {
    // ignore storage access failure
  }
}

export function loadDB(): VeloRentDB {
  clearLegacySeedStorage();
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as VeloRentDB;
      if (parsed && Array.isArray(parsed.vehicles) && Array.isArray(parsed.users)) {
        return {
          ...parsed,
          notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
        };
      }
    }
  } catch {
    // ignore storage parse failure and fall back to seed
  }
  const seed = createSeedData();
  saveDB(seed);
  return seed;
}

export function saveDB(db: VeloRentDB): boolean {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(db));
    return true;
  } catch {
    return false;
  }
}

export function loadSessionUserId(): number | null {
  try {
    const val = localStorage.getItem(SESSION_KEY);
    if (!val) return null;
    const parsed = Number(val);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function saveSessionUserId(userId: number | null): void {
  try {
    if (userId === null) {
      localStorage.removeItem(SESSION_KEY);
    } else {
      localStorage.setItem(SESSION_KEY, String(userId));
    }
  } catch {
    // ignore session persistence failure
  }
}

export function getVehicleBlockedRanges(
  vehicle: Vehicle,
  reservations: Reservation[],
): Array<{ start: string; end: string }> {
  const activeRanges = reservations
    .filter(
      (r) =>
        r.vehicleId === vehicle.id &&
        (ACTIVE_RESERVATION_STATUSES as readonly string[]).includes(r.status),
    )
    .map((r) => ({ start: r.start, end: r.end }));

  const ownerBlocked = vehicle.blocked.map((d) => ({ start: d, end: d }));
  return [...activeRanges, ...ownerBlocked];
}

export function hasDateConflict(
  vehicle: Vehicle,
  reservations: Reservation[],
  start: string,
  end: string,
): boolean {
  if (!start || !end) return false;
  return getVehicleBlockedRanges(vehicle, reservations).some(
    (range) => start <= range.end && range.start <= end,
  );
}
