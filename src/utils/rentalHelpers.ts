import { Reservation, Vehicle, VeloRentDB } from '../types';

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
  'Cancel Requested',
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

export function getOneYearLaterISO(): string {
  const d = new Date();
  const target = new Date(d.getFullYear() + 1, d.getMonth(), d.getDate());
  if (target.getMonth() !== d.getMonth()) {
    return toISO(new Date(d.getFullYear() + 1, d.getMonth() + 1, 0));
  }
  return toISO(target);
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
  while (curr <= last && guard < 367) {
    dates.push(toISO(curr));
    curr.setDate(curr.getDate() + 1);
    guard += 1;
  }
  return dates;
}

export function createEmptyDB(): VeloRentDB {
  return {
    vehicles: [],
    users: [],
    reservations: [],
    payments: [],
    feedbacks: [],
    notifications: [],
  };
}

export function clearLegacyClientStorage(): void {
  try {
    localStorage.removeItem('velorent_db_v4');
    localStorage.removeItem('velorent_session_v4');
    localStorage.removeItem('velorent_db_v5');
    localStorage.removeItem('velorent_session_v5');
    localStorage.removeItem('velorent_owner_emails_v5');
    localStorage.removeItem('velorent_db_v6');
    localStorage.removeItem('velorent_session_v6');
  } catch {
    // ignore storage access failure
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
