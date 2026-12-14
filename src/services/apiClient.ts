import type {
  BootstrapResponse,
  Feedback,
  FuelLevel,
  LicenseVerificationStatus,
  Payment,
  PaymentMethod,
  PaymentStatus,
  RentalAgreement,
  Reservation,
  ReservationStatus,
  User,
  Vehicle,
  VehicleInspection,
} from '../types';

let inMemoryBearerToken: string | null = null;

export function setInMemoryAuthToken(token: string | null): void {
  inMemoryBearerToken = token;
}

export class ApiRequestError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function requestJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('X-Requested-With', 'VeloRent');
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryBearerToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryBearerToken}`);
  }

  const res = await fetch(url, {
    ...init,
    credentials: 'include',
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  const text = await res.text();
  let parsed: Record<string, unknown> = {};

  if (contentType.includes('application/json') || text.trim().startsWith('{')) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = {};
    }
  }

  if (!res.ok) {
    const errMsg =
      typeof parsed.error === 'string' && parsed.error.trim()
        ? parsed.error
        : `Request failed (${res.status}).`;
    if (res.status === 401 && url !== '/api/auth') {
      // Only clear if explicit 401 on authenticated call
      inMemoryBearerToken = null;
    }
    throw new ApiRequestError(res.status, errMsg);
  }

  if (!contentType.includes('application/json') && text.trim().startsWith('<')) {
    throw new ApiRequestError(
      502,
      'API server returned an unexpected HTML response. Ensure backend routes are running.',
    );
  }

  return parsed as unknown as T;
}

export function apiFetchBootstrap(): Promise<BootstrapResponse> {
  return requestJson<BootstrapResponse>('/api/bootstrap', { method: 'GET' });
}

export async function apiLogin(
  email: string,
  password: string,
  rememberMe = true,
): Promise<{ user: User; token: string }> {
  const data = await requestJson<{ user: User; token: string }>('/api/auth', {
    method: 'POST',
    body: JSON.stringify({ action: 'login', email, password, rememberMe }),
  });
  setInMemoryAuthToken(data.token || null);
  return data;
}

export async function apiSignup(payload: {
  first: string;
  last: string;
  email: string;
  phone: string;
  license: string;
  licenseExpiry?: string;
  licenseFileName?: string;
  licenseDataUrl?: string;
  govIdType?: string;
  govIdNumber?: string;
  govIdFileName?: string;
  govIdDataUrl?: string;
  privacyConsentAccepted?: boolean;
  password: string;
  role?: 'customer' | 'admin';
  inviteCode?: string;
}): Promise<{ user: User; token: string }> {
  const data = await requestJson<{ user: User; token: string }>('/api/auth', {
    method: 'POST',
    body: JSON.stringify({ action: 'signup', ...payload }),
  });
  setInMemoryAuthToken(data.token || null);
  return data;
}

export async function apiLogout(): Promise<void> {
  try {
    await requestJson<{ ok: boolean }>('/api/auth', {
      method: 'POST',
      body: JSON.stringify({ action: 'logout' }),
    });
  } finally {
    setInMemoryAuthToken(null);
  }
}

export function apiRequestEmailVerification(): Promise<{ sent: boolean; sandboxCode?: string }> {
  return requestJson<{ sent: boolean; sandboxCode?: string }>('/api/auth', {
    method: 'POST',
    body: JSON.stringify({ action: 'request_email_verification' }),
  });
}

export function apiVerifyEmailCode(code: string): Promise<{ user: User }> {
  return requestJson<{ user: User }>('/api/auth', {
    method: 'POST',
    body: JSON.stringify({ action: 'verify_email', code }),
  });
}

export function apiRequestPasswordReset(email: string): Promise<{ ok: boolean; message: string }> {
  return requestJson<{ ok: boolean; message: string }>('/api/auth', {
    method: 'POST',
    body: JSON.stringify({ action: 'request_password_reset', email }),
  });
}

export function apiConfirmPasswordReset(payload: {
  email: string;
  code: string;
  newPassword: string;
}): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>('/api/auth', {
    method: 'POST',
    body: JSON.stringify({ action: 'confirm_password_reset', ...payload }),
  });
}

export function apiUpdateProfile(updates: {
  first: string;
  last: string;
  phone: string;
  license: string;
  licenseExpiry?: string;
  licenseFileName?: string;
  licenseDataUrl?: string;
  govIdType?: string;
  govIdNumber?: string;
  govIdFileName?: string;
  govIdDataUrl?: string;
  privacyConsentAccepted?: boolean;
  dob?: string;
  address?: string;
}): Promise<{ user: User }> {
  return requestJson<{ user: User }>('/api/profile', {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
}

export async function apiDeleteOwnAccount(confirmEmail: string): Promise<{ ok: boolean }> {
  const res = await requestJson<{ ok: boolean }>('/api/profile', {
    method: 'POST',
    body: JSON.stringify({ action: 'delete_account', confirmEmail }),
  });
  setInMemoryAuthToken(null);
  return res;
}

export function apiChangePassword(
  currentPassword: string,
  newPassword: string,
): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>('/api/profile', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

export function apiSaveVehicle(
  vehicle: Omit<Vehicle, 'id'> & { id?: number },
): Promise<{ vehicle: Vehicle }> {
  return requestJson<{ vehicle: Vehicle }>('/api/vehicles', {
    method: 'POST',
    body: JSON.stringify(vehicle),
  });
}

export function apiToggleVehicleAvailability(id: number): Promise<{ vehicle: Vehicle }> {
  return requestJson<{ vehicle: Vehicle }>('/api/vehicles', {
    method: 'PATCH',
    body: JSON.stringify({ id }),
  });
}

export function apiDeleteVehicle(id: number): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>(`/api/vehicles?id=${id}`, {
    method: 'DELETE',
    body: JSON.stringify({ id }),
  });
}

export function apiCreateReservation(payload: {
  vehicleId: number;
  start: string;
  end: string;
  pickupHub: string;
  withDriver: boolean;
  note: string;
}): Promise<{ reservation: Reservation }> {
  return requestJson<{ reservation: Reservation }>('/api/reservations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function apiUpdateReservationStatus(payload: {
  id: number;
  status: ReservationStatus;
  adminNote?: string;
  rejectionReason?: string;
  cancellationReason?: string;
}): Promise<{ reservation: Reservation }> {
  return requestJson<{ reservation: Reservation }>('/api/reservations', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function apiSuperAdminEditReservation(payload: {
  id: number;
  vehicleId?: number;
  start: string;
  end: string;
  pickupHub: string;
  withDriver: boolean;
  status: ReservationStatus;
  total?: number;
  note?: string;
  adminNote?: string | null;
  rejectionReason?: string | null;
}): Promise<{ reservation: Reservation }> {
  return requestJson<{ reservation: Reservation }>('/api/reservations', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function apiDeleteReservation(id: number): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>(`/api/reservations?id=${id}`, {
    method: 'DELETE',
    body: JSON.stringify({ id }),
  });
}

export function apiSubmitPayment(payload: {
  resId: number;
  method: PaymentMethod;
  accountName: string;
  accountNumber: string;
  ref: string;
  walletProvider?: 'GCash' | 'Maya';
  bankName?: string;
  cardBrand?: 'Visa' | 'Mastercard' | 'JCB' | 'Amex';
  cardExpiry?: string;
  proofName?: string;
  proofDataUrl?: string;
}): Promise<{ payment: Payment }> {
  return requestJson<{ payment: Payment }>('/api/payments', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function apiUpdatePaymentStatus(payload: {
  id: number;
  status: Extract<PaymentStatus, 'Verified' | 'Rejected'>;
  rejectionReason?: string;
}): Promise<{ payment: Payment }> {
  return requestJson<{ payment: Payment }>('/api/payments', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function apiSuperAdminEditPayment(payload: {
  id: number;
  method: PaymentMethod;
  accountName: string;
  accountNumber: string;
  ref: string;
  amount: number;
  status: PaymentStatus;
  rejectionReason?: string | null;
  refundStatus: 'None' | 'Processing' | 'Refunded';
  refundAmount?: number | null;
  refundRef?: string | null;
}): Promise<{ payment: Payment }> {
  return requestJson<{ payment: Payment }>('/api/payments', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function apiDeletePayment(id: number): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>(`/api/payments?id=${id}`, {
    method: 'DELETE',
    body: JSON.stringify({ id }),
  });
}

export function apiSubmitFeedback(payload: {
  reservationId: number;
  rating: number;
  driverRating?: number;
  comment: string;
}): Promise<{ feedback: Feedback }> {
  return requestJson<{ feedback: Feedback }>('/api/feedbacks', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function apiSuperAdminEditFeedback(payload: {
  id: number;
  rating: number;
  driverRating?: number | null;
  comment: string;
}): Promise<{ feedback: Feedback }> {
  return requestJson<{ feedback: Feedback }>('/api/feedbacks', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function apiDeleteFeedback(id: number): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>(`/api/feedbacks?id=${id}`, {
    method: 'DELETE',
    body: JSON.stringify({ id }),
  });
}

export function apiAdminUpdateCustomer(
  payload:
    | {
        action: 'verify_license';
        userId: number;
        status: Exclude<LicenseVerificationStatus, 'Not uploaded'>;
        verificationNotes?: string;
      }
    | {
        action: 'ban';
        userId: number;
        banned: boolean;
        banReason?: string;
        banRemarks?: string;
      }
    | { action: 'role'; userId: number; role: 'admin' | 'customer' }
    | {
        action: 'edit';
        userId: number;
        first: string;
        last: string;
        email: string;
        phone: string;
        license: string;
        licenseExpiry?: string | null;
        licenseStatus: LicenseVerificationStatus;
        dob?: string | null;
        address?: string | null;
        role: 'admin' | 'customer';
        banned: boolean;
        banReason?: string | null;
        banRemarks?: string | null;
      },
): Promise<{ user: User }> {
  return requestJson<{ user: User }>('/api/customers', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function apiDeleteCustomer(id: number): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>(`/api/customers?id=${id}`, {
    method: 'DELETE',
    body: JSON.stringify({ id }),
  });
}

export function apiMarkNotificationRead(payload: {
  id?: string;
  markAll?: boolean;
}): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>('/api/notifications', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function apiResetRecords(scope: 'bookings' | 'all'): Promise<{ deletedCount: number }> {
  return requestJson<{ deletedCount: number }>('/api/admin-reset', {
    method: 'POST',
    body: JSON.stringify({ scope }),
  });
}

export function apiCheckAvailability(params: {
  vehicleId: number;
  start: string;
  end: string;
  withDriver?: boolean;
}): Promise<{
  available: boolean;
  reason?: string;
  days: number;
  rate: number;
  driverRate: number;
  driverFeeTotal: number;
  total: number;
}> {
  const qs = new URLSearchParams({
    vehicleId: String(params.vehicleId),
    start: params.start,
    end: params.end,
    withDriver: params.withDriver ? 'true' : 'false',
  });
  return requestJson(`/api/availability?${qs.toString()}`, { method: 'GET' });
}

export function apiCreateGatewayCheckout(payload: {
  resId: number;
  channel: 'GCash' | 'Card';
}): Promise<{ payment: Payment; checkoutUrl?: string; sandboxMode: boolean }> {
  return requestJson<{ payment: Payment; checkoutUrl?: string; sandboxMode: boolean }>(
    '/api/payments',
    {
      method: 'POST',
      body: JSON.stringify({ action: 'create_gateway_checkout', ...payload }),
    },
  );
}

export function apiSimulateSandboxWebhook(
  resId: number,
  outcome: 'paid' | 'failed',
): Promise<{ ok: boolean; eventId: string; status: string }> {
  return requestJson<{ ok: boolean; eventId: string; status: string }>('/api/payments', {
    method: 'POST',
    body: JSON.stringify({ action: 'simulate_webhook', resId, outcome }),
  });
}

export async function apiFetchPrivateDocument(
  userId: number,
  docType: 'license' | 'gov_id',
): Promise<{ dataUrl: string; fileName: string; expiresAt: string; signedUrl: string }> {
  const signed = await requestJson<{ url: string; expiresAt: string }>(
    `/api/documents?action=signed-url&userId=${encodeURIComponent(String(userId))}&docType=${encodeURIComponent(docType)}`,
    { method: 'GET' },
  );
  const sep = signed.url.includes('?') ? '&' : '?';
  const doc = await requestJson<{ dataUrl: string; fileName: string }>(
    `${signed.url}${sep}format=json`,
    { method: 'GET' },
  );
  return {
    ...doc,
    expiresAt: signed.expiresAt,
    signedUrl: signed.url,
  };
}

export function apiSignRentalAgreement(payload: {
  reservationId: number;
  signatureName: string;
  accepted: true;
}): Promise<{ agreement: RentalAgreement }> {
  return requestJson<{ agreement: RentalAgreement }>('/api/agreements', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function apiSubmitVehicleInspection(payload: {
  reservationId: number;
  phase: 'checkout' | 'checkin';
  fuelLevel: FuelLevel;
  mileageKm: number;
  damageNotes: string;
  photos: string[];
  lateFeePhp?: number;
  damageChargePhp?: number;
  chargeNotes?: string;
}): Promise<{ inspection: VehicleInspection; reservation: Reservation }> {
  return requestJson<{ inspection: VehicleInspection; reservation: Reservation }>(
    '/api/inspections',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}
