import type { Reservation, Vehicle, VeloRentDB } from '../types.ts';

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

export interface RentalPriceBreakdown {
  days: number;
  dailyRate: number;
  driverDailyRate: number;
  useDriver: boolean;
  baseTotal: number;
  driverFeeTotal: number;
  total: number;
}

export function calculateRentalPrice(params: {
  start: string;
  end: string;
  rate: number;
  driverRate?: number;
  withDriverAvailable?: boolean;
  withDriver?: boolean;
}): RentalPriceBreakdown {
  const days = countDays(params.start, params.end);
  const dailyRate = Math.max(0, Math.round(Number(params.rate) || 0));
  const useDriver = Boolean(params.withDriver && params.withDriverAvailable);
  const driverDailyRate = useDriver
    ? Math.max(0, Math.round(Number(params.driverRate) || 0))
    : 0;
  const baseTotal = days * dailyRate;
  const driverFeeTotal = days * driverDailyRate;
  return {
    days,
    dailyRate,
    driverDailyRate,
    useDriver,
    baseTotal,
    driverFeeTotal,
    total: baseTotal + driverFeeTotal,
  };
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

const COMMON_EMAIL_DOMAIN_TYPOS: Record<string, string> = {
  'gmial.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmai.com': 'gmail.com',
  'gmaill.com': 'gmail.com',
  'gmal.com': 'gmail.com',
  'gmsil.com': 'gmail.com',
  'gimail.com': 'gmail.com',
  'gmail.con': 'gmail.com',
  'gmail.cmo': 'gmail.com',
  'gmail.cm': 'gmail.com',
  'gmail.om': 'gmail.com',
  'gmail.comm': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmail.ocm': 'gmail.com',
  'gmail.xom': 'gmail.com',
  'gmail.vom': 'gmail.com',
  'yaho.com': 'yahoo.com',
  'yahooo.com': 'yahoo.com',
  'yhoo.com': 'yahoo.com',
  'yaoo.com': 'yahoo.com',
  'yahho.com': 'yahoo.com',
  'yahoo.con': 'yahoo.com',
  'yahoo.cmo': 'yahoo.com',
  'yahoo.cm': 'yahoo.com',
  'yahoo.comm': 'yahoo.com',
  'yahoo.co': 'yahoo.com',
  'ymail.con': 'ymail.com',
  'outlok.com': 'outlook.com',
  'outllok.com': 'outlook.com',
  'outook.com': 'outlook.com',
  'outlook.con': 'outlook.com',
  'outlook.comm': 'outlook.com',
  'outlook.co': 'outlook.com',
  'hotmal.com': 'hotmail.com',
  'hotmial.com': 'hotmail.com',
  'hotmai.com': 'hotmail.com',
  'hotmail.con': 'hotmail.com',
  'hotmail.comm': 'hotmail.com',
  'hotmail.co': 'hotmail.com',
  'iclod.com': 'icloud.com',
  'icoud.com': 'icloud.com',
  'icloud.con': 'icloud.com',
  'icloud.comm': 'icloud.com',
  'icloud.co': 'icloud.com',
};

const COMMON_TLD_TYPOS: Record<string, string> = {
  con: 'com',
  cmo: 'com',
  ocm: 'com',
  comm: 'com',
  coom: 'com',
  cm: 'com',
  om: 'com',
  vom: 'com',
  xom: 'com',
  cpm: 'com',
  eud: 'edu',
  deu: 'edu',
  eduu: 'edu',
  ogr: 'org',
  orgg: 'org',
  nte: 'net',
  nett: 'net',
  phh: 'ph',
};

const ALLOWED_EMAIL_TLDS = new Set([
  'com',
  'edu',
  'org',
  'net',
  'gov',
  'mil',
  'ph',
  'io',
  'co',
  'me',
  'info',
  'biz',
  'app',
  'dev',
  'ai',
  'pro',
  'tv',
  'cc',
  'us',
  'uk',
  'ca',
  'au',
  'sg',
  'jp',
  'de',
  'fr',
  'in',
  'nz',
  'my',
  'th',
  'vn',
  'id',
  'kr',
  'tw',
  'hk',
  'eu',
  'asia',
  'xyz',
  'site',
  'online',
  'tech',
  'store',
  'club',
  'name',
]);

export function validateEmailWithDomainCheck(rawEmail: string): string | null {
  const email = rawEmail.trim().toLowerCase();
  if (!email) {
    return 'Email address is required.';
  }
  if (email.length > 200 || /\s/.test(email)) {
    return 'Enter a valid email address without spaces.';
  }

  const atParts = email.split('@');
  if (atParts.length !== 2) {
    return 'Enter a valid email address (e.g. name@gmail.com or name@school.edu.ph).';
  }

  const [local, domain] = atParts;
  if (
    !local ||
    local.length > 64 ||
    local.startsWith('.') ||
    local.endsWith('.') ||
    local.includes('..') ||
    !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)
  ) {
    return 'Check the username before the "@" sign in your email address.';
  }

  if (
    !domain ||
    domain.length > 253 ||
    !domain.includes('.') ||
    domain.startsWith('.') ||
    domain.endsWith('.') ||
    domain.includes('..')
  ) {
    return 'Enter a valid email domain (e.g. @gmail.com, @yahoo.com, or @school.edu.ph).';
  }

  const labels = domain.split('.');
  if (
    labels.length < 2 ||
    labels.some((lbl) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(lbl))
  ) {
    return 'Check the spelling of your email domain (e.g. @gmail.com or @school.edu.ph).';
  }

  const typoProvider = COMMON_EMAIL_DOMAIN_TYPOS[domain];
  if (typoProvider) {
    return `Did you mean @${typoProvider}? Please check your email domain spelling.`;
  }

  const tld = labels[labels.length - 1];
  const secondLevel = labels.length >= 3 ? labels[labels.length - 2] : '';

  if (COMMON_TLD_TYPOS[tld]) {
    return `Did you mean .${COMMON_TLD_TYPOS[tld]}? Please check your email domain ending.`;
  }

  if (tld.length === 2 && COMMON_TLD_TYPOS[secondLevel]) {
    return `Did you mean .${COMMON_TLD_TYPOS[secondLevel]}.${tld}? Please check your email domain spelling.`;
  }

  const isAcademicCcDomain =
    labels.length >= 3 &&
    /^[a-z]{2}$/.test(tld) &&
    (secondLevel === 'edu' || secondLevel === 'ac' || secondLevel === 'k12');

  if (!ALLOWED_EMAIL_TLDS.has(tld) && !isAcademicCcDomain) {
    return 'Enter a valid email domain ending (e.g. .com, .edu, .edu.ph, .org, .net, or .ph).';
  }

  return null;
}

export function validatePhoneNumber(rawPhone: string): string | null {
  const trimmed = rawPhone.trim();
  if (!trimmed) {
    return 'Contact number is required.';
  }
  if (!/^[+0-9(][0-9()\s-]+$/.test(trimmed)) {
    return 'Contact number may only contain digits, spaces, hyphens, parentheses, and an optional leading "+".';
  }
  if (/--|\+\+|\(\)|[+-]$/.test(trimmed)) {
    return 'Check the formatting of your contact number (e.g. 0917 555 0123).';
  }

  const digits = trimmed.replace(/\D/g, '');
  if (!digits) {
    return 'Enter a valid contact number with digits (e.g. 0917 555 0123).';
  }
  if (/^(\d)\1+$/.test(digits)) {
    return 'Enter a real contact number (digits cannot all be identical).';
  }

  if (trimmed.startsWith('+630') || digits.startsWith('630')) {
    return 'For +63 numbers, omit the leading 0 (e.g. +63 917 555 0123).';
  }
  if (digits.startsWith('09')) {
    if (digits.length !== 11) {
      return 'Philippine mobile numbers starting with 09 must have 11 digits (e.g. 0917 555 0123).';
    }
    return null;
  }
  if (digits.startsWith('639')) {
    if (digits.length !== 12) {
      return 'Philippine mobile numbers starting with +63 9 must have 12 digits (e.g. +63 917 555 0123).';
    }
    return null;
  }

  if (digits.length < 10 || digits.length > 15) {
    return 'Enter a valid contact number with 10 to 15 digits (e.g. 0917 555 0123 or +63 917 555 0123).';
  }
  return null;
}

export function validatePasswordChange(
  currentPassword: string,
  newPassword: string,
  confirmPassword?: string,
): string | null {
  if (!currentPassword) {
    return 'Current password is required.';
  }
  if (newPassword.length < 8) {
    return 'New password must be at least 8 characters.';
  }
  if (newPassword.length > 128) {
    return 'New password must be 128 characters or fewer.';
  }
  if (newPassword === currentPassword) {
    return 'New password cannot be the same as your current password.';
  }
  if (confirmPassword !== undefined && newPassword !== confirmPassword) {
    return 'New passwords do not match.';
  }
  return null;
}

export function validatePaymentAccountName(rawName: string): string | null {
  const trimmed = rawName.trim();
  if (!trimmed) {
    return 'Account holder name is required.';
  }
  if (trimmed.length < 2 || trimmed.length > 120) {
    return 'Enter an account holder name between 2 and 120 characters.';
  }
  if (!/[a-zA-Z]{2,}/.test(trimmed) || !/^[a-zA-Z0-9\s.,'&/-]+$/.test(trimmed)) {
    return 'Enter a valid account holder name using letters (e.g. Juan Dela Cruz).';
  }
  return null;
}

export function validatePaymentAccountNumber(
  method: 'E-wallet' | 'Bank transfer' | 'Credit/Debit Card',
  rawValue: string,
): string | null {
  const trimmed = rawValue.trim();
  if (method === 'E-wallet') {
    if (!trimmed) {
      return 'E-wallet mobile number is required.';
    }
    return validatePhoneNumber(trimmed);
  }

  if (method === 'Bank transfer') {
    if (!trimmed) {
      return 'Source bank account number is required.';
    }
    if (!/^[0-9][0-9\s-]*[0-9]$/.test(trimmed)) {
      return 'Bank account number may only contain digits, spaces, and hyphens (e.g. 4029-1182-04).';
    }
    if (/--/.test(trimmed)) {
      return 'Check the formatting of your bank account number.';
    }
    const digits = trimmed.replace(/\D/g, '');
    if (digits.length < 8 || digits.length > 20) {
      return 'Enter a valid bank account number with 8 to 20 digits.';
    }
    if (/^(\d)\1+$/.test(digits)) {
      return 'Enter a real bank account number (digits cannot all be identical).';
    }
    return null;
  }

  // Credit/Debit Card: strictly last 4 digits
  if (!trimmed) {
    return 'Last 4 digits of your card are required.';
  }
  if (!/^\d{4}$/.test(trimmed)) {
    return 'Enter only the last 4 digits of your card (e.g. 4242).';
  }
  return null;
}

export function validatePaymentReference(
  method: 'E-wallet' | 'Bank transfer' | 'Credit/Debit Card',
  rawRef: string,
): string | null {
  const trimmed = rawRef.trim();
  if (!trimmed) {
    return 'Payment reference number is required.';
  }
  if (trimmed.length > 60) {
    return 'Reference number must be 60 characters or fewer.';
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9\s_-]*$/.test(trimmed)) {
    return 'Reference number may only contain letters, numbers, spaces, hyphens, or underscores.';
  }
  const compact = trimmed.replace(/[\s_-]+/g, '');
  const minLen = method === 'Credit/Debit Card' ? 4 : 6;
  if (compact.length < minLen) {
    return `Enter a valid reference number (at least ${minLen} letters or digits).`;
  }
  if (/^([A-Za-z0-9])\1+$/.test(compact)) {
    return 'Enter a valid payment reference number from your receipt.';
  }
  return null;
}

export function validateCardExpiry(rawExpiry: string): string | null {
  const trimmed = rawExpiry.trim();
  if (!trimmed) {
    return 'Card expiry (MM/YY) is required.';
  }
  const match = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(trimmed);
  if (!match) {
    return 'Enter a valid expiry date in MM/YY format (e.g. 08/28).';
  }
  const expMonth = Number(match[1]);
  const expYear = 2000 + Number(match[2]);
  const now = new Date();
  const curYear = now.getFullYear();
  const curMonth = now.getMonth() + 1;
  if (expYear < curYear || (expYear === curYear && expMonth < curMonth)) {
    return 'This card appears expired. Please use a valid non-expired card.';
  }
  return null;
}
export function focusFieldById(elementId: string): void {
  if (typeof document === 'undefined') return;
  const el = document.getElementById(elementId);
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  if (typeof (el as HTMLElement).focus === 'function') {
    try {
      (el as HTMLElement).focus({ preventScroll: true });
    } catch {
      (el as HTMLElement).focus();
    }
  }
}
