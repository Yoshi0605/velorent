import { VeloRentDB, Vehicle, User, Reservation, Payment, Feedback } from '../types';

export const STORE_KEY = 'velorent_db_v4';
export const SESSION_KEY = 'velorent_session_v4';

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
  // Fleet starts empty so the owner can add their own vehicles via Owner Portal.
  const vehicles: Vehicle[] = [];

  const users: User[] = [
    {
      id: 1,
      first: 'Dana',
      last: 'Cruz',
      email: 'demo@velorent.ph',
      password: 'demo1234',
      phone: '09175550101',
      license: 'N01-23-000412',
      licenseExpiry: '2029-05-14',
      licenseFileName: 'lto_license_dana_cruz.jpg',
      licenseStatus: 'Verified',
      dob: '1997-05-14',
      address: 'Legazpi Village, Makati City, Metro Manila',
      role: 'customer',
      banned: false,
      verified: true,
      registeredAt: '2026-08-12',
    },
    {
      id: 2,
      first: 'Admin',
      last: 'VeloRent',
      email: 'admin@velorent.ph',
      password: 'admin1234',
      phone: '09175550000',
      license: 'OWNER-ADMIN-01',
      role: 'admin',
      banned: false,
      verified: true,
      registeredAt: '2026-01-01',
    },
  ];

  const reservations: Reservation[] = [];
  const payments: Payment[] = [];
  const feedbacks: Feedback[] = [];

  return { vehicles, users, reservations, payments, feedbacks };
}

export function loadDB(): VeloRentDB {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as VeloRentDB;
      if (parsed && Array.isArray(parsed.vehicles) && Array.isArray(parsed.users)) {
        return parsed;
      }
    }
  } catch {
    // ignore storage parse failure and fall back to seed
  }
  const seed = createSeedData();
  saveDB(seed);
  return seed;
}

export function saveDB(db: VeloRentDB): void {
  localStorage.setItem(STORE_KEY, JSON.stringify(db));
}

export function loadSessionUserId(): number | null {
  const val = localStorage.getItem(SESSION_KEY);
  if (!val) return null;
  const parsed = Number(val);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function saveSessionUserId(userId: number | null): void {
  if (userId === null) {
    localStorage.removeItem(SESSION_KEY);
  } else {
    localStorage.setItem(SESSION_KEY, String(userId));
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
