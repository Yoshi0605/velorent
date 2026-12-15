import crypto from 'node:crypto';
import { z } from 'zod';
import { getDb, type TxClient } from './db.ts';
import {
  checkAndIncrementRateLimit,
  clearRateLimit,
  createSession,
  deleteSessionByToken,
  hashPassword,
  mapUserRowToDTO,
  needsPasswordRehash,
  verifyPassword,
  type UserRow,
} from './auth.ts';
import {
  createSignedDocumentToken,
  decryptDocumentPayload,
  encryptDocumentPayload,
  getPaymentWebhookSecret,
  signWebhookPayload,
  verifySignedDocumentToken,
  verifyWebhookSignature,
} from './docVault.ts';
import {
  isAdminRole,
  PILOT_TENANT_ID,
  type AppNotification,
  type AvailabilitySlot,
  type DocumentAccessLog,
  type Feedback,
  type FuelLevel,
  type NotificationKind,
  type Payment,
  type PaymentMethod,
  type PaymentStatus,
  type RentalAgreement,
  type Reservation,
  type ReservationStatus,
  type User,
  type Vehicle,
  type VehicleCategory,
  type VehicleInspection,
} from '../src/types.ts';
import {
  calculateRentalPrice,
  countDays,
  validateCardExpiry,
  validateEmailWithDomainCheck,
  validatePasswordChange,
  validatePaymentAccountName,
  validatePaymentAccountNumber,
  validatePaymentReference,
  validatePhoneNumber,
} from '../src/utils/rentalHelpers.ts';

export const SUPER_ADMIN_EMAIL = 'jhonrouvickatienza@gmail.com';
export { countDays, PILOT_TENANT_ID };

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const ACTIVE_RESERVATION_STATUSES = [
  'Pending',
  'Unconfirmed',
  'Approved',
  'Ongoing',
  'Cancel Requested',
] as const;

function isOverlapConstraintError(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  const msg = err instanceof Error ? err.message : String(err || '');
  return code === '23P01' || msg.includes('VEHICLE_DATE_CONFLICT') || msg.includes('no_overlapping_active_bookings');
}

export function assertOwnerLtoVerified(adminUser: User): void {
  if (adminUser.role === 'super_admin') return;
  if (adminUser.role === 'admin' && adminUser.licenseStatus !== 'Verified') {
    throw new HttpError(
      403,
      "Your LTO driver's license must be approved by the Super Admin before performing this action.",
    );
  }
}

async function assertUniqueUserLicense(
  tx: TxClient,
  licenseValue: string,
  excludeUserId?: number,
): Promise<void> {
  const trimmed = licenseValue.trim().toUpperCase();
  if (!trimmed || trimmed === 'OWNER-ADMIN' || trimmed === 'SUPER-ADMIN') {
    return;
  }
  const compact = trimmed.replace(/[-\s]+/g, '');
  if (!compact) return;
  const existing = excludeUserId
    ? await tx.queryOne<{ id: number }>(
        "SELECT id FROM users WHERE tenant_id = ? AND REPLACE(REPLACE(UPPER(TRIM(license)), '-', ''), ' ', '') = ? AND id <> ? LIMIT 1",
        [PILOT_TENANT_ID, compact, excludeUserId],
      )
    : await tx.queryOne<{ id: number }>(
        "SELECT id FROM users WHERE tenant_id = ? AND REPLACE(REPLACE(UPPER(TRIM(license)), '-', ''), ' ', '') = ? LIMIT 1",
        [PILOT_TENANT_ID, compact],
      );
  if (existing) {
    throw new HttpError(
      409,
      "This LTO driver's license number is already registered to another user.",
    );
  }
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

export function sanitizeImageUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const val = raw.trim();
  if (!val) return undefined;

  if (val.startsWith('/')) {
    return val.slice(0, 500);
  }
  if (/^data:image\/(png|jpe?g|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(val)) {
    return val.slice(0, 600_000);
  }
  try {
    const parsed = new URL(val);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 1000);
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function safeParseStringArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
  } catch {
    return [];
  }
}

interface VehicleRow {
  id: number;
  tenant_id?: string;
  owner_id: number;
  brand: string;
  model: string;
  year: number;
  type: string;
  color: string;
  plate_number: string;
  seats: number;
  trans: string;
  fuel: string;
  rate: number;
  rating: number;
  available: string;
  hub: string;
  description: string;
  with_driver_available: number;
  driver_rate: number;
  blocked_dates_json: string;
  image_url: string | null;
  gallery_side: string | null;
  gallery_rear: string | null;
  gallery_interior: string | null;
}

function mapVehicleRow(row: VehicleRow): Vehicle {
  const gallerySide = row.gallery_side || undefined;
  const galleryRear = row.gallery_rear || undefined;
  const galleryInterior = row.gallery_interior || undefined;
  const gallery =
    gallerySide || galleryRear || galleryInterior
      ? {
          ...(gallerySide ? { side: gallerySide } : {}),
          ...(galleryRear ? { rear: galleryRear } : {}),
          ...(galleryInterior ? { interior: galleryInterior } : {}),
        }
      : undefined;

  return {
    id: Number(row.id),
    tenantId: row.tenant_id || PILOT_TENANT_ID,
    ownerId: Number(row.owner_id),
    brand: row.brand,
    model: row.model,
    year: Number(row.year),
    type: row.type as VehicleCategory,
    color: row.color,
    plateNumber: row.plate_number,
    seats: Number(row.seats),
    trans: row.trans === 'Manual' ? 'Manual' : 'Automatic',
    fuel:
      row.fuel === 'Diesel' || row.fuel === 'Electric' || row.fuel === 'Hybrid'
        ? row.fuel
        : 'Gasoline',
    rate: Number(row.rate),
    rating: Number(row.rating),
    available: row.available === 'Unavailable' ? 'Unavailable' : 'Available',
    hub: row.hub,
    description: row.description,
    withDriverAvailable: Boolean(row.with_driver_available),
    driverRate: Number(row.driver_rate),
    blocked: safeParseStringArray(row.blocked_dates_json),
    imageUrl: row.image_url || undefined,
    gallery,
  };
}

interface ReservationRow {
  id: number;
  tenant_id?: string;
  user_id: number;
  vehicle_id: number;
  start_date: string;
  end_date: string;
  pickup_hub: string;
  with_driver: number;
  driver_fee_total: number;
  status: string;
  total: number;
  note: string;
  admin_note: string | null;
  rejection_reason: string | null;
  created_at: string;
}

function mapReservationRow(row: ReservationRow): Reservation {
  return {
    id: Number(row.id),
    tenantId: row.tenant_id || PILOT_TENANT_ID,
    userId: Number(row.user_id),
    vehicleId: Number(row.vehicle_id),
    start: row.start_date,
    end: row.end_date,
    pickupHub: row.pickup_hub,
    withDriver: Boolean(row.with_driver),
    driverFeeTotal: Number(row.driver_fee_total),
    status: row.status as ReservationStatus,
    total: Number(row.total),
    note: row.note || '',
    adminNote: row.admin_note || undefined,
    rejectionReason: row.rejection_reason || undefined,
    createdAt: row.created_at,
  };
}

interface PaymentRow {
  id: number;
  tenant_id?: string;
  res_id: number;
  user_id: number;
  method: string;
  account_name: string;
  account_number: string;
  ref_code: string;
  amount: number;
  status: string;
  proof_name: string | null;
  proof_data_url: string | null;
  rejection_reason: string | null;
  refund_status: string;
  refund_amount: number | null;
  refund_ref: string | null;
  refunded_at: string | null;
  gateway_provider?: string | null;
  gateway_checkout_id?: string | null;
  gateway_status?: string | null;
  webhook_verified?: number;
  webhook_event_id?: string | null;
  verified_at?: string | null;
  submitted_at: string;
}

function mapPaymentRow(row: PaymentRow): Payment {
  return {
    id: Number(row.id),
    tenantId: row.tenant_id || PILOT_TENANT_ID,
    resId: Number(row.res_id),
    userId: Number(row.user_id),
    method: row.method as PaymentMethod,
    accountName: row.account_name || undefined,
    accountNumber: row.account_number || undefined,
    ref: row.ref_code,
    amount: Number(row.amount),
    status: row.status as PaymentStatus,
    proofName: row.proof_name || undefined,
    proofDataUrl: row.proof_data_url || undefined,
    rejectionReason: row.rejection_reason || undefined,
    refundStatus:
      row.refund_status === 'Refunded' || row.refund_status === 'Processing'
        ? row.refund_status
        : 'None',
    refundAmount: row.refund_amount !== null ? Number(row.refund_amount) : undefined,
    refundRef: row.refund_ref || undefined,
    refundedAt: row.refunded_at || undefined,
    gatewayProvider: (row.gateway_provider as Payment['gatewayProvider']) || 'manual',
    gatewayCheckoutId: row.gateway_checkout_id || undefined,
    gatewayStatus: (row.gateway_status as Payment['gatewayStatus']) || 'manual',
    webhookVerified: Boolean(row.webhook_verified),
    webhookEventId: row.webhook_event_id || undefined,
    verifiedAt: row.verified_at || undefined,
    submittedAt: row.submitted_at,
  };
}

interface FeedbackRow {
  id: number;
  tenant_id?: string;
  reservation_id: number;
  vehicle_id: number;
  user_id: number;
  user_name: string;
  rating: number;
  driver_rating: number | null;
  comment: string;
  review_date: string;
  with_driver: number;
}

function mapFeedbackRow(row: FeedbackRow): Feedback {
  return {
    id: Number(row.id),
    tenantId: row.tenant_id || PILOT_TENANT_ID,
    reservationId: Number(row.reservation_id),
    vehicleId: Number(row.vehicle_id),
    userId: Number(row.user_id),
    userName: row.user_name,
    rating: Number(row.rating),
    driverRating: row.driver_rating !== null ? Number(row.driver_rating) : undefined,
    comment: row.comment,
    date: row.review_date,
    withDriver: Boolean(row.with_driver),
  };
}

interface NotificationRow {
  id: string;
  tenant_id?: string;
  recipient_role: string;
  recipient_user_id: number | null;
  title: string;
  message: string;
  reason: string | null;
  refund_amount: number | null;
  kind: string;
  link: string;
  is_read: number;
  created_at: string;
}

function mapNotificationRow(row: NotificationRow): AppNotification {
  return {
    id: row.id,
    tenantId: row.tenant_id || PILOT_TENANT_ID,
    recipientRole: row.recipient_role === 'admin' ? 'admin' : 'customer',
    recipientUserId:
      row.recipient_user_id !== null ? Number(row.recipient_user_id) : undefined,
    title: row.title,
    message: row.message,
    reason: row.reason || undefined,
    refundAmount:
      row.refund_amount !== null ? Number(row.refund_amount) : undefined,
    kind: row.kind as NotificationKind,
    link: row.link,
    read: Boolean(row.is_read),
    createdAt: row.created_at,
  };
}

interface RentalAgreementRow {
  id: number;
  tenant_id?: string;
  reservation_id: number;
  template_version: string;
  agreement_text: string;
  signer_user_id: number;
  signer_name: string;
  signature_data: string;
  signed_at: string;
}

function mapAgreementRow(row: RentalAgreementRow): RentalAgreement {
  return {
    id: Number(row.id),
    tenantId: row.tenant_id || PILOT_TENANT_ID,
    reservationId: Number(row.reservation_id),
    templateVersion: row.template_version,
    agreementText: row.agreement_text,
    signerUserId: Number(row.signer_user_id),
    signerName: row.signer_name,
    signatureData: row.signature_data,
    signedAt: row.signed_at,
  };
}

interface VehicleInspectionRow {
  id: number;
  tenant_id?: string;
  reservation_id: number;
  phase: string;
  inspector_user_id: number;
  inspector_name: string;
  fuel_level: string;
  mileage_km: number;
  damage_notes: string;
  photos_json: string;
  late_fee_php: number;
  damage_charge_php: number;
  charge_notes: string | null;
  recorded_at: string;
}

function mapInspectionRow(row: VehicleInspectionRow): VehicleInspection {
  return {
    id: Number(row.id),
    tenantId: row.tenant_id || PILOT_TENANT_ID,
    reservationId: Number(row.reservation_id),
    phase: row.phase === 'checkin' ? 'checkin' : 'checkout',
    inspectorUserId: Number(row.inspector_user_id),
    inspectorName: row.inspector_name,
    fuelLevel: (row.fuel_level as FuelLevel) || 'Full',
    mileageKm: Number(row.mileage_km),
    damageNotes: row.damage_notes || '',
    photos: safeParseStringArray(row.photos_json),
    lateFeePhp: Number(row.late_fee_php || 0),
    damageChargePhp: Number(row.damage_charge_php || 0),
    chargeNotes: row.charge_notes || undefined,
    recordedAt: row.recorded_at,
  };
}

interface DocumentAccessLogRow {
  id: number;
  tenant_id?: string;
  target_user_id: number;
  doc_type: string;
  accessed_by_user_id: number;
  accessed_by_email: string;
  accessed_by_role: string;
  action: string;
  accessed_at: string;
}

function mapDocAccessLogRow(row: DocumentAccessLogRow): DocumentAccessLog {
  return {
    id: Number(row.id),
    tenantId: row.tenant_id || PILOT_TENANT_ID,
    targetUserId: Number(row.target_user_id),
    docType: row.doc_type === 'gov_id' ? 'gov_id' : 'license',
    accessedByUserId: Number(row.accessed_by_user_id),
    accessedByEmail: row.accessed_by_email,
    accessedByRole: row.accessed_by_role,
    action: row.action,
    accessedAt: row.accessed_at,
  };
}

async function upsertPrivateDocument(
  tx: TxClient,
  userId: number,
  docType: 'license' | 'gov_id',
  fileName: string | null,
  plainDataUrl: string,
): Promise<void> {
  const encrypted = encryptDocumentPayload(plainDataUrl);
  const now = new Date().toISOString();
  const existing = await tx.queryOne<{ id: number }>(
    'SELECT id FROM private_documents WHERE tenant_id = ? AND user_id = ? AND doc_type = ?',
    [PILOT_TENANT_ID, userId, docType],
  );
  if (existing) {
    await tx.execute(
      'UPDATE private_documents SET file_name = ?, encrypted_data = ?, updated_at = ? WHERE id = ? AND tenant_id = ?',
      [fileName, encrypted, now, existing.id, PILOT_TENANT_ID],
    );
  } else {
    await tx.execute(
      `INSERT INTO private_documents (tenant_id, user_id, doc_type, file_name, encrypted_data, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [PILOT_TENANT_ID, userId, docType, fileName, encrypted, now],
    );
  }
}

async function attachDocumentFlags(tx: TxClient, users: User[]): Promise<User[]> {
  if (users.length === 0) return users;
  const rows = await tx.query<{ user_id: number; doc_type: string }>(
    'SELECT user_id, doc_type FROM private_documents WHERE tenant_id = ?',
    [PILOT_TENANT_ID],
  );
  const map = new Map<number, { lic: boolean; gov: boolean }>();
  for (const r of rows) {
    const uid = Number(r.user_id);
    const entry = map.get(uid) ?? { lic: false, gov: false };
    if (r.doc_type === 'license') entry.lic = true;
    if (r.doc_type === 'gov_id') entry.gov = true;
    map.set(uid, entry);
  }
  return users.map((u) => {
    const flags = map.get(u.id);
    return {
      ...u,
      hasLicenseDoc: Boolean(u.hasLicenseDoc || flags?.lic),
      hasGovIdDoc: Boolean(u.hasGovIdDoc || flags?.gov),
    };
  });
}

async function createNotification(
  tx: TxClient,
  input: {
    recipientRole: 'customer' | 'admin';
    recipientUserId?: number | null;
    title: string;
    message: string;
    reason?: string;
    refundAmount?: number;
    kind: NotificationKind;
    link: string;
  },
): Promise<void> {
  const id = `ntf_${Date.now()}_${Math.floor(Math.random() * 100000)}`;
  const createdAt = new Date().toISOString();
  await tx.execute(
    `INSERT INTO notifications
     (id, tenant_id, recipient_role, recipient_user_id, title, message, reason, refund_amount, kind, link, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    [
      id,
      PILOT_TENANT_ID,
      input.recipientRole,
      input.recipientUserId ?? null,
      input.title.slice(0, 140),
      input.message.slice(0, 600),
      input.reason?.trim() ? input.reason.trim().slice(0, 500) : null,
      input.refundAmount && input.refundAmount > 0 ? input.refundAmount : null,
      input.kind,
      input.link.slice(0, 180),
      createdAt,
    ],
  );
}

export interface BootstrapPayload {
  user: User | null;
  hasAdmin: boolean;
  requiresInviteForAdminSignup: boolean;
  vehicles: Vehicle[];
  availabilitySlots: AvailabilitySlot[];
  reservations: Reservation[];
  payments: Payment[];
  feedbacks: Feedback[];
  users: User[];
  notifications: AppNotification[];
  agreements: RentalAgreement[];
  inspections: VehicleInspection[];
  documentAccessLogs: DocumentAccessLog[];
  pilotTenantId: string;
}

export async function getBootstrapState(currentUser: User | null): Promise<BootstrapPayload> {
  const db = await getDb();

  const adminCountRow = await db.queryOne<{ cnt: number }>(
    "SELECT COUNT(*) AS cnt FROM users WHERE tenant_id = ? AND role IN ('admin', 'super_admin', 'staff')",
    [PILOT_TENANT_ID],
  );
  const hasAdmin = Number(adminCountRow?.cnt || 0) > 0;
  const requiresInviteForAdminSignup =
    hasAdmin && Boolean(process.env.ADMIN_INVITE_CODE?.trim());

  const vehicleRows = await db.query<VehicleRow>(
    'SELECT * FROM vehicles WHERE tenant_id = ? ORDER BY id ASC',
    [PILOT_TENANT_ID],
  );
  const vehicles = vehicleRows.map(mapVehicleRow);

  const availRows = await db.query<{
    id: number;
    vehicle_id: number;
    start_date: string;
    end_date: string;
    status: string;
  }>(
    `SELECT id, vehicle_id, start_date, end_date, status
     FROM reservations
     WHERE tenant_id = ? AND status IN ('Pending', 'Unconfirmed', 'Approved', 'Ongoing', 'Cancel Requested')`,
    [PILOT_TENANT_ID],
  );
  const availabilitySlots: AvailabilitySlot[] = availRows.map((r) => ({
    id: Number(r.id),
    vehicleId: Number(r.vehicle_id),
    start: r.start_date,
    end: r.end_date,
    status: r.status as ReservationStatus,
  }));

  const feedbackRows = await db.query<FeedbackRow>(
    'SELECT * FROM feedbacks WHERE tenant_id = ? ORDER BY id DESC LIMIT 200',
    [PILOT_TENANT_ID],
  );
  const feedbacks = feedbackRows.map(mapFeedbackRow);

  if (!currentUser) {
    return {
      user: null,
      hasAdmin,
      requiresInviteForAdminSignup,
      vehicles,
      availabilitySlots,
      reservations: [],
      payments: [],
      feedbacks,
      users: [],
      notifications: [],
      agreements: [],
      inspections: [],
      documentAccessLogs: [],
      pilotTenantId: PILOT_TENANT_ID,
    };
  }

  const [enrichedSelf] = await attachDocumentFlags(db, [currentUser]);

  if (currentUser.role === 'super_admin') {
    const [userRows, resRows, payRows, notifRows, agrRows, inspRows, logRows] = await Promise.all([
      db.query<UserRow>('SELECT * FROM users WHERE tenant_id = ? ORDER BY id ASC', [PILOT_TENANT_ID]),
      db.query<ReservationRow>('SELECT * FROM reservations WHERE tenant_id = ? ORDER BY id DESC', [PILOT_TENANT_ID]),
      db.query<PaymentRow>('SELECT * FROM payments WHERE tenant_id = ? ORDER BY id DESC', [PILOT_TENANT_ID]),
      db.query<NotificationRow>(
        "SELECT * FROM notifications WHERE tenant_id = ? AND recipient_role = 'admin' AND (recipient_user_id IS NULL OR recipient_user_id = ?) ORDER BY created_at DESC LIMIT 100",
        [PILOT_TENANT_ID, currentUser.id],
      ),
      db.query<RentalAgreementRow>('SELECT * FROM rental_agreements WHERE tenant_id = ? ORDER BY id DESC', [PILOT_TENANT_ID]),
      db.query<VehicleInspectionRow>('SELECT * FROM vehicle_inspections WHERE tenant_id = ? ORDER BY id DESC', [PILOT_TENANT_ID]),
      db.query<DocumentAccessLogRow>('SELECT * FROM document_access_logs WHERE tenant_id = ? ORDER BY id DESC LIMIT 150', [PILOT_TENANT_ID]),
    ]);
    const users = await attachDocumentFlags(db, userRows.map(mapUserRowToDTO));
    return {
      user: enrichedSelf,
      hasAdmin,
      requiresInviteForAdminSignup,
      vehicles,
      availabilitySlots,
      reservations: resRows.map(mapReservationRow),
      payments: payRows.map(mapPaymentRow),
      feedbacks,
      users,
      notifications: notifRows.map(mapNotificationRow),
      agreements: agrRows.map(mapAgreementRow),
      inspections: inspRows.map(mapInspectionRow),
      documentAccessLogs: logRows.map(mapDocAccessLogRow),
      pilotTenantId: PILOT_TENANT_ID,
    };
  }

  if (currentUser.role === 'admin') {
    const [userRows, resRows, payRows, notifRows, agrRows, inspRows, logRows] = await Promise.all([
      db.query<UserRow>(
        `SELECT DISTINCT u.*
         FROM users u
         WHERE u.tenant_id = ?
           AND (
             u.id = ?
             OR u.id IN (
               SELECT r.user_id
               FROM reservations r
               INNER JOIN vehicles v ON v.id = r.vehicle_id AND v.tenant_id = r.tenant_id
               WHERE r.tenant_id = ? AND v.owner_id = ?
             )
           )
         ORDER BY u.id ASC`,
        [PILOT_TENANT_ID, currentUser.id, PILOT_TENANT_ID, currentUser.id],
      ),
      db.query<ReservationRow>(
        `SELECT r.*
         FROM reservations r
         INNER JOIN vehicles v ON v.id = r.vehicle_id AND v.tenant_id = r.tenant_id
         WHERE r.tenant_id = ? AND (v.owner_id = ? OR r.user_id = ?)
         ORDER BY r.id DESC`,
        [PILOT_TENANT_ID, currentUser.id, currentUser.id],
      ),
      db.query<PaymentRow>(
        `SELECT p.*
         FROM payments p
         INNER JOIN reservations r ON r.id = p.res_id AND r.tenant_id = p.tenant_id
         INNER JOIN vehicles v ON v.id = r.vehicle_id AND v.tenant_id = r.tenant_id
         WHERE p.tenant_id = ? AND (v.owner_id = ? OR p.user_id = ?)
         ORDER BY p.id DESC`,
        [PILOT_TENANT_ID, currentUser.id, currentUser.id],
      ),
      db.query<NotificationRow>(
        'SELECT * FROM notifications WHERE tenant_id = ? AND recipient_user_id = ? ORDER BY created_at DESC LIMIT 60',
        [PILOT_TENANT_ID, currentUser.id],
      ),
      db.query<RentalAgreementRow>(
        `SELECT a.*
         FROM rental_agreements a
         INNER JOIN reservations r ON r.id = a.reservation_id AND r.tenant_id = a.tenant_id
         INNER JOIN vehicles v ON v.id = r.vehicle_id AND v.tenant_id = r.tenant_id
         WHERE a.tenant_id = ? AND (v.owner_id = ? OR r.user_id = ?)
         ORDER BY a.id DESC`,
        [PILOT_TENANT_ID, currentUser.id, currentUser.id],
      ),
      db.query<VehicleInspectionRow>(
        `SELECT i.*
         FROM vehicle_inspections i
         INNER JOIN reservations r ON r.id = i.reservation_id AND r.tenant_id = i.tenant_id
         INNER JOIN vehicles v ON v.id = r.vehicle_id AND v.tenant_id = r.tenant_id
         WHERE i.tenant_id = ? AND (v.owner_id = ? OR r.user_id = ?)
         ORDER BY i.id DESC`,
        [PILOT_TENANT_ID, currentUser.id, currentUser.id],
      ),
      db.query<DocumentAccessLogRow>(
        `SELECT * FROM document_access_logs
         WHERE tenant_id = ? AND (accessed_by_user_id = ? OR target_user_id = ?)
         ORDER BY id DESC LIMIT 100`,
        [PILOT_TENANT_ID, currentUser.id, currentUser.id],
      ),
    ]);
    const users = await attachDocumentFlags(db, userRows.map(mapUserRowToDTO));
    return {
      user: enrichedSelf,
      hasAdmin,
      requiresInviteForAdminSignup,
      vehicles,
      availabilitySlots,
      reservations: resRows.map(mapReservationRow),
      payments: payRows.map(mapPaymentRow),
      feedbacks,
      users,
      notifications: notifRows.map(mapNotificationRow),
      agreements: agrRows.map(mapAgreementRow),
      inspections: inspRows.map(mapInspectionRow),
      documentAccessLogs: logRows.map(mapDocAccessLogRow),
      pilotTenantId: PILOT_TENANT_ID,
    };
  }

  const [resRows, payRows, notifRows, agrRows, inspRows] = await Promise.all([
    db.query<ReservationRow>(
      'SELECT * FROM reservations WHERE tenant_id = ? AND user_id = ? ORDER BY id DESC',
      [PILOT_TENANT_ID, currentUser.id],
    ),
    db.query<PaymentRow>(
      'SELECT * FROM payments WHERE tenant_id = ? AND user_id = ? ORDER BY id DESC',
      [PILOT_TENANT_ID, currentUser.id],
    ),
    db.query<NotificationRow>(
      "SELECT * FROM notifications WHERE tenant_id = ? AND recipient_role = 'customer' AND recipient_user_id = ? ORDER BY created_at DESC LIMIT 60",
      [PILOT_TENANT_ID, currentUser.id],
    ),
    db.query<RentalAgreementRow>(
      `SELECT a.* FROM rental_agreements a
       INNER JOIN reservations r ON r.id = a.reservation_id AND r.tenant_id = a.tenant_id
       WHERE a.tenant_id = ? AND r.user_id = ?
       ORDER BY a.id DESC`,
      [PILOT_TENANT_ID, currentUser.id],
    ),
    db.query<VehicleInspectionRow>(
      `SELECT i.* FROM vehicle_inspections i
       INNER JOIN reservations r ON r.id = i.reservation_id AND r.tenant_id = i.tenant_id
       WHERE i.tenant_id = ? AND r.user_id = ?
       ORDER BY i.id DESC`,
      [PILOT_TENANT_ID, currentUser.id],
    ),
  ]);

  return {
    user: enrichedSelf,
    hasAdmin,
    requiresInviteForAdminSignup,
    vehicles,
    availabilitySlots,
    reservations: resRows.map(mapReservationRow),
    payments: payRows.map(mapPaymentRow),
    feedbacks,
    users: [enrichedSelf],
    notifications: notifRows.map(mapNotificationRow),
    agreements: agrRows.map(mapAgreementRow),
    inspections: inspRows.map(mapInspectionRow),
    documentAccessLogs: [],
    pilotTenantId: PILOT_TENANT_ID,
  };
}

const signupSchema = z.object({
  first: z.string().trim().min(1, 'First name is required.').max(80),
  last: z.string().trim().min(1, 'Last name is required.').max(80),
  email: z.string().trim().email('Enter a valid email address.').max(200),
  phone: z.string().trim().min(7, 'Enter a valid contact number.').max(40),
  license: z.string().trim().max(60).optional().default(''),
  licenseExpiry: z.string().trim().max(20).optional(),
  licenseFileName: z.string().trim().max(200).optional(),
  licenseDataUrl: z.string().optional(),
  govIdType: z.string().trim().max(60).optional(),
  govIdNumber: z.string().trim().max(80).optional(),
  govIdFileName: z.string().trim().max(200).optional(),
  govIdDataUrl: z.string().optional(),
  privacyConsentAccepted: z.boolean().optional().default(true),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
  role: z.enum(['customer', 'admin']).optional().default('customer'),
  inviteCode: z.string().trim().max(80).optional(),
  rememberMe: z.boolean().optional().default(true),
});

export async function signupUser(rawInput: unknown) {
  const parsed = signupSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid signup information.');
  }
  const input = parsed.data;
  const emailError = validateEmailWithDomainCheck(input.email);
  if (emailError) {
    throw new HttpError(400, emailError);
  }
  const phoneError = validatePhoneNumber(input.phone);
  if (phoneError) {
    throw new HttpError(400, phoneError);
  }
  const emailLower = input.email.toLowerCase();
  const cleanLicenseDataUrl = sanitizeImageUrl(input.licenseDataUrl);
  const cleanGovIdDataUrl = sanitizeImageUrl(input.govIdDataUrl);
  const passwordHash = hashPassword(input.password);
  const today = getTodayISO();
  const nowIso = new Date().toISOString();

  const db = await getDb();

  const created = await db.transaction(async (tx) => {
    const existing = await tx.queryOne<{ id: number }>(
      'SELECT id FROM users WHERE tenant_id = ? AND LOWER(email) = ?',
      [PILOT_TENANT_ID, emailLower],
    );
    if (existing) {
      throw new HttpError(409, 'This email address is already registered. Please log in instead.');
    }

    const adminCount = await tx.queryOne<{ cnt: number }>(
      "SELECT COUNT(*) AS cnt FROM users WHERE tenant_id = ? AND role IN ('admin', 'super_admin', 'staff')",
      [PILOT_TENANT_ID],
    );
    const hasAdmin = Number(adminCount?.cnt || 0) > 0;

    let assignedRole: 'customer' | 'admin' | 'super_admin' = 'customer';
    if (emailLower === SUPER_ADMIN_EMAIL) {
      assignedRole = 'super_admin';
    } else if (input.role === 'admin') {
      const configuredInvite = process.env.ADMIN_INVITE_CODE?.trim();
      if (!hasAdmin || !configuredInvite || input.inviteCode === configuredInvite) {
        assignedRole = 'admin';
      } else {
        throw new HttpError(
          403,
          'Invalid owner invite code. Check with the platform administrator or sign up as a customer.',
        );
      }
    }

    const rawLic = input.license.trim().toUpperCase();
    const isSuperAdminAccount = assignedRole === 'super_admin';
    const licenseNum = isSuperAdminAccount
      ? (rawLic || 'SUPER-ADMIN')
      : rawLic;

    if (assignedRole === 'customer' && !/^[A-Z0-9-]{6,20}$/.test(licenseNum)) {
      throw new HttpError(400, "Enter a valid LTO driver's license number (e.g. N01-23-000123).");
    }
    if (
      assignedRole === 'admin' &&
      rawLic &&
      rawLic !== 'OWNER-ADMIN' &&
      !/^[A-Z0-9-]{6,20}$/.test(rawLic)
    ) {
      throw new HttpError(400, "Enter a valid LTO driver's license number (e.g. N01-23-000123).");
    }

    const hasRealLicense =
      Boolean(input.licenseFileName || cleanLicenseDataUrl) ||
      (Boolean(rawLic) && rawLic !== 'OWNER-ADMIN');

    await assertUniqueUserLicense(tx, licenseNum);

    const licenseStatus = isSuperAdminAccount
      ? 'Verified'
      : hasRealLicense
      ? 'Pending'
      : 'Not uploaded';

    const insertRes = await tx.execute(
      `INSERT INTO users
       (tenant_id, first, last, email, password_hash, phone, license, license_expiry, license_file_name, license_data_url, license_status, gov_id_type, gov_id_number, gov_id_file_name, verification_submitted_at, verified_at, email_verified, privacy_consent_at, role, banned, verified, registered_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, 0, ?, ?, 0, ?, ?)`,
      [
        PILOT_TENANT_ID,
        input.first,
        input.last,
        emailLower,
        passwordHash,
        input.phone,
        licenseNum,
        input.licenseExpiry || null,
        input.licenseFileName || null,
        licenseStatus,
        input.govIdType || null,
        input.govIdNumber?.trim().toUpperCase() || null,
        input.govIdFileName || null,
        hasRealLicense ? nowIso : null,
        isSuperAdminAccount ? nowIso : null,
        input.privacyConsentAccepted ? nowIso : null,
        assignedRole,
        isSuperAdminAccount ? 1 : 0,
        today,
      ],
    );

    const userId = insertRes.insertId;
    if (cleanLicenseDataUrl) {
      await upsertPrivateDocument(
        tx,
        userId,
        'license',
        input.licenseFileName || 'license.jpg',
        cleanLicenseDataUrl,
      );
    }
    if (cleanGovIdDataUrl) {
      await upsertPrivateDocument(
        tx,
        userId,
        'gov_id',
        input.govIdFileName || 'gov-id.jpg',
        cleanGovIdDataUrl,
      );
    }

    const userRow = await tx.queryOne<UserRow>(
      'SELECT * FROM users WHERE id = ? AND tenant_id = ?',
      [userId, PILOT_TENANT_ID],
    );
    if (!userRow) throw new HttpError(500, 'Failed to load created user.');

    if (assignedRole === 'customer' && (cleanLicenseDataUrl || licenseNum)) {
      const superAdmins = await tx.query<{ id: number }>(
        "SELECT id FROM users WHERE tenant_id = ? AND role = 'super_admin'",
        [PILOT_TENANT_ID],
      );
      for (const sa of superAdmins) {
        await createNotification(tx, {
          recipientRole: 'admin',
          recipientUserId: Number(sa.id),
          title: `New renter registered: ${userRow.first} ${userRow.last}`,
          message: `LTO License ${licenseNum} submitted and awaiting Super Admin verification.`,
          kind: 'license',
          link: `/admin?tab=customers&id=${userRow.id}`,
        });
      }
    } else if (assignedRole === 'admin') {
      const superAdmins = await tx.query<{ id: number }>(
        "SELECT id FROM users WHERE tenant_id = ? AND role = 'super_admin'",
        [PILOT_TENANT_ID],
      );
      for (const sa of superAdmins) {
        await createNotification(tx, {
          recipientRole: 'admin',
          recipientUserId: Number(sa.id),
          title: `New car owner registered: ${userRow.first} ${userRow.last}`,
          message: hasRealLicense
            ? `LTO License ${licenseNum || 'scan'} submitted and awaiting Super Admin approval before owner actions unlock.`
            : 'Car owner registered without an LTO license yet. Actions stay restricted until LTO approval.',
          kind: 'license',
          link: `/admin?tab=customers&id=${userRow.id}`,
        });
      }
    }

    const [dto] = await attachDocumentFlags(tx, [mapUserRowToDTO(userRow)]);
    return dto;
  });

  const session = await createSession(db, created.id, input.rememberMe);
  return { user: created, ...session };
}

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
  rememberMe: z.boolean().optional().default(true),
});

export async function loginUser(rawInput: unknown, clientIp = 'unknown') {
  const parsed = loginSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid credentials.');
  }
  const { email, password, rememberMe } = parsed.data;
  const emailLower = email.toLowerCase();
  const db = await getDb();

  const ipLimit = await checkAndIncrementRateLimit(
    db,
    `login-ip:${clientIp}`,
    25,
    15 * 60 * 1000,
    15 * 60 * 1000,
  );
  if (!ipLimit.allowed) {
    throw new HttpError(
      429,
      `Too many login attempts from this network. Try again in ${Math.ceil(ipLimit.retryAfterSeconds / 60)} minute(s).`,
    );
  }

  const acctBucket = `login:${emailLower}:${clientIp}`;
  const acctLimit = await checkAndIncrementRateLimit(
    db,
    acctBucket,
    5,
    15 * 60 * 1000,
    15 * 60 * 1000,
  );
  if (!acctLimit.allowed) {
    throw new HttpError(
      429,
      `Too many failed login attempts for this account. Try again in ${Math.ceil(acctLimit.retryAfterSeconds / 60)} minute(s).`,
    );
  }

  const row = await db.queryOne<UserRow>(
    'SELECT * FROM users WHERE tenant_id = ? AND LOWER(email) = ?',
    [PILOT_TENANT_ID, emailLower],
  );
  if (!row || !verifyPassword(password, row.password_hash)) {
    throw new HttpError(401, 'Incorrect email or password.');
  }
  if (row.banned) {
    throw new HttpError(
      403,
      `Your account has been restricted${row.ban_reason ? ` (${row.ban_reason})` : ''}. Please contact support.`,
    );
  }

  await clearRateLimit(db, acctBucket);

  if (needsPasswordRehash(row.password_hash)) {
    const upgradedHash = hashPassword(password);
    await db.execute('UPDATE users SET password_hash = ? WHERE id = ? AND tenant_id = ?', [
      upgradedHash,
      row.id,
      PILOT_TENANT_ID,
    ]);
  }

  if (row.email.toLowerCase() === SUPER_ADMIN_EMAIL && row.role !== 'super_admin') {
    await db.execute(
      "UPDATE users SET role = 'super_admin', verified = 1, license_status = 'Verified' WHERE id = ? AND tenant_id = ?",
      [row.id, PILOT_TENANT_ID],
    );
    row.role = 'super_admin';
    row.verified = 1;
    row.license_status = 'Verified';
  }

  const user = mapUserRowToDTO(row);
  const session = await createSession(db, user.id, rememberMe);
  return { user, ...session };
}

export async function logoutToken(token: string | null) {
  if (!token) return;
  const db = await getDb();
  await deleteSessionByToken(db, token);
}

const profileSchema = z.object({
  first: z.string().trim().min(1, 'First name is required.').max(80),
  last: z.string().trim().min(1, 'Last name is required.').max(80),
  phone: z.string().trim().min(4, 'Contact number is required.').max(40),
  license: z.string().trim().min(1, "LTO driver's license number is required.").max(60),
  licenseExpiry: z.string().trim().max(20).optional().nullable(),
  licenseFileName: z.string().trim().max(200).optional().nullable(),
  licenseDataUrl: z.string().optional().nullable(),
  govIdType: z.string().trim().max(60).optional().nullable(),
  govIdNumber: z.string().trim().max(80).optional().nullable(),
  govIdFileName: z.string().trim().max(200).optional().nullable(),
  govIdDataUrl: z.string().optional().nullable(),
  privacyConsentAccepted: z.boolean().optional(),
  dob: z.string().trim().max(20).optional().nullable(),
  address: z.string().trim().max(300).optional().nullable(),
});

export async function updateUserProfile(currentUser: User, rawInput: unknown): Promise<User> {
  const parsed = profileSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid profile data.');
  }
  const input = parsed.data;
  const phoneError = validatePhoneNumber(input.phone);
  if (phoneError) {
    throw new HttpError(400, phoneError);
  }
  const db = await getDb();
  const cleanLicense = input.license.trim().toUpperCase();
  if (
    currentUser.role !== 'super_admin' &&
    cleanLicense !== 'OWNER-ADMIN' &&
    !/^[A-Z0-9-]{6,20}$/.test(cleanLicense)
  ) {
    throw new HttpError(400, "Enter a valid LTO driver's license number (e.g. N01-23-000123).");
  }
  const cleanFileName = input.licenseFileName || null;
  const cleanLicenseDataUrl =
    input.licenseDataUrl !== undefined && input.licenseDataUrl !== null
      ? sanitizeImageUrl(input.licenseDataUrl) || null
      : null;

  const cleanGovIdType = input.govIdType !== undefined ? (input.govIdType || null) : (currentUser.govIdType || null);
  const cleanGovIdNumber =
    input.govIdNumber !== undefined
      ? (input.govIdNumber ? input.govIdNumber.trim().toUpperCase() : null)
      : (currentUser.govIdNumber || null);
  const cleanGovIdFileName =
    input.govIdFileName !== undefined
      ? (input.govIdFileName || null)
      : (currentUser.govIdFileName || null);
  const cleanGovIdDataUrl =
    input.govIdDataUrl !== undefined && input.govIdDataUrl !== null
      ? sanitizeImageUrl(input.govIdDataUrl) || null
      : null;

  const licenseChanged =
    cleanLicense !== currentUser.license ||
    (cleanFileName || undefined) !== currentUser.licenseFileName ||
    Boolean(cleanLicenseDataUrl) ||
    Boolean(cleanGovIdDataUrl) ||
    (cleanGovIdNumber || undefined) !== currentUser.govIdNumber;

  let nextLicenseStatus: User['licenseStatus'] = currentUser.licenseStatus || 'Not uploaded';
  let nextVerified = currentUser.verified ? 1 : 0;
  const nowIso = new Date().toISOString();

  if (currentUser.role === 'super_admin') {
    nextLicenseStatus = 'Verified';
    nextVerified = 1;
  } else if (licenseChanged) {
    const hasSubmittedLic =
      Boolean(cleanFileName || cleanLicenseDataUrl || currentUser.hasLicenseDoc) ||
      (Boolean(cleanLicense) && cleanLicense !== 'OWNER-ADMIN');
    nextLicenseStatus = hasSubmittedLic ? 'Pending' : 'Not uploaded';
    nextVerified = 0;
  }

  return db.transaction(async (tx) => {
    await assertUniqueUserLicense(tx, cleanLicense, currentUser.id);
    await tx.execute(
      `UPDATE users
       SET first = ?, last = ?, phone = ?, license = ?, license_expiry = ?, license_file_name = ?, license_data_url = NULL, license_status = ?, gov_id_type = ?, gov_id_number = ?, gov_id_file_name = ?, verification_submitted_at = COALESCE(?, verification_submitted_at), privacy_consent_at = COALESCE(?, privacy_consent_at), dob = ?, address = ?, verified = ?
       WHERE id = ? AND tenant_id = ?`,
      [
        input.first,
        input.last,
        input.phone,
        cleanLicense,
        input.licenseExpiry || null,
        cleanFileName,
        nextLicenseStatus,
        cleanGovIdType,
        cleanGovIdNumber,
        cleanGovIdFileName,
        licenseChanged ? nowIso : null,
        input.privacyConsentAccepted ? nowIso : null,
        input.dob || null,
        input.address || null,
        nextVerified,
        currentUser.id,
        PILOT_TENANT_ID,
      ],
    );

    if (cleanLicenseDataUrl) {
      await upsertPrivateDocument(
        tx,
        currentUser.id,
        'license',
        cleanFileName || 'license.jpg',
        cleanLicenseDataUrl,
      );
    }
    if (cleanGovIdDataUrl) {
      await upsertPrivateDocument(
        tx,
        currentUser.id,
        'gov_id',
        cleanGovIdFileName || 'gov-id.jpg',
        cleanGovIdDataUrl,
      );
    }

    if (
      currentUser.role !== 'super_admin' &&
      licenseChanged &&
      (cleanFileName || cleanLicenseDataUrl || cleanGovIdDataUrl || (cleanLicense && cleanLicense !== 'OWNER-ADMIN'))
    ) {
      const superAdmins = await tx.query<{ id: number }>(
        "SELECT id FROM users WHERE tenant_id = ? AND role = 'super_admin'",
        [PILOT_TENANT_ID],
      );
      const roleTag = currentUser.role === 'admin' ? 'Car Owner' : 'Renter';
      for (const sa of superAdmins) {
        await createNotification(tx, {
          recipientRole: 'admin',
          recipientUserId: Number(sa.id),
          title: `${roleTag} verification documents updated: ${input.first} ${input.last}`,
          message: `Updated LTO license (${cleanLicense}) and ID details submitted for review.`,
          kind: 'license',
          link: `/admin?tab=customers&id=${currentUser.id}`,
        });
      }
    }

    const updated = await tx.queryOne<UserRow>(
      'SELECT * FROM users WHERE id = ? AND tenant_id = ?',
      [currentUser.id, PILOT_TENANT_ID],
    );
    if (!updated) throw new HttpError(404, 'User record not found.');
    const [dto] = await attachDocumentFlags(tx, [mapUserRowToDTO(updated)]);
    return dto;
  });
}

const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required.'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128),
});

export async function changeUserPassword(
  currentUserId: number,
  rawInput: unknown,
): Promise<void> {
  const parsed = passwordChangeSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid password input.');
  }
  const pwError = validatePasswordChange(
    parsed.data.currentPassword,
    parsed.data.newPassword,
  );
  if (pwError) {
    throw new HttpError(400, pwError);
  }
  const db = await getDb();
  const row = await db.queryOne<UserRow>(
    'SELECT * FROM users WHERE id = ? AND tenant_id = ?',
    [currentUserId, PILOT_TENANT_ID],
  );
  if (!row || !verifyPassword(parsed.data.currentPassword, row.password_hash)) {
    throw new HttpError(401, 'Current password is incorrect.');
  }
  if (verifyPassword(parsed.data.newPassword, row.password_hash)) {
    throw new HttpError(400, 'New password cannot be the same as your current password.');
  }
  const nextHash = hashPassword(parsed.data.newPassword);
  await db.execute('UPDATE users SET password_hash = ? WHERE id = ? AND tenant_id = ?', [
    nextHash,
    currentUserId,
    PILOT_TENANT_ID,
  ]);
}

const vehicleSchema = z.object({
  id: z.number().int().positive().optional(),
  ownerId: z.number().int().positive().optional(),
  brand: z.string().trim().min(1, 'Brand is required.').max(80),
  model: z.string().trim().min(1, 'Model is required.').max(80),
  year: z.number().int().min(1980).max(2035),
  type: z.enum(['Sedan', 'SUV', 'MPV', 'Van', 'Hatchback']),
  color: z.string().trim().min(1).max(50).default('Silver'),
  plateNumber: z.string().trim().min(2, 'Plate number is required.').max(30),
  seats: z.number().int().min(1).max(30),
  trans: z.enum(['Automatic', 'Manual']),
  fuel: z.enum(['Gasoline', 'Diesel', 'Electric', 'Hybrid']),
  rate: z.number().int().min(100).max(500000),
  available: z.enum(['Available', 'Unavailable']).default('Available'),
  hub: z.string().trim().min(1).max(140),
  description: z.string().trim().max(1200).default(''),
  withDriverAvailable: z.boolean().default(false),
  driverRate: z.number().int().min(0).max(100000).default(0),
  blocked: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).max(366).default([]),
  imageUrl: z.string().optional().nullable(),
  gallery: z
    .object({
      front: z.string().optional().nullable(),
      side: z.string().optional().nullable(),
      rear: z.string().optional().nullable(),
      interior: z.string().optional().nullable(),
    })
    .optional(),
});

export async function saveVehicle(adminUser: User, rawInput: unknown): Promise<Vehicle> {
  if (!isAdminRole(adminUser.role)) {
    throw new HttpError(403, 'Owner/Admin permission required.');
  }
  assertOwnerLtoVerified(adminUser);
  const parsed = vehicleSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid vehicle details.');
  }
  const v = parsed.data;
  const normalizedPlate = v.plateNumber.trim().toUpperCase();
  const compactPlate = normalizedPlate.replace(/[-\s]+/g, '');
  if (!compactPlate) {
    throw new HttpError(400, 'A valid vehicle plate number is required.');
  }
  const frontImg = sanitizeImageUrl(v.gallery?.front || v.imageUrl) || null;
  const sideImg = sanitizeImageUrl(v.gallery?.side) || null;
  const rearImg = sanitizeImageUrl(v.gallery?.rear) || null;
  const interiorImg = sanitizeImageUrl(v.gallery?.interior) || null;
  const cleanBlocked = Array.from(new Set(v.blocked)).sort();

  const db = await getDb();
  return db.transaction(async (tx) => {
    let resolvedOwnerId = adminUser.id;
    if (adminUser.role === 'super_admin' && v.ownerId) {
      const ownerRow = await tx.queryOne<UserRow>(
        'SELECT * FROM users WHERE id = ? AND tenant_id = ?',
        [v.ownerId, PILOT_TENANT_ID],
      );
      if (!ownerRow) {
        throw new HttpError(404, 'Selected vehicle owner account was not found.');
      }
      resolvedOwnerId = Number(ownerRow.id);
    }

    const dupPlate = v.id
      ? await tx.queryOne<{ id: number }>(
          "SELECT id FROM vehicles WHERE tenant_id = ? AND REPLACE(REPLACE(UPPER(TRIM(plate_number)), '-', ''), ' ', '') = ? AND id <> ? LIMIT 1",
          [PILOT_TENANT_ID, compactPlate, v.id],
        )
      : await tx.queryOne<{ id: number }>(
          "SELECT id FROM vehicles WHERE tenant_id = ? AND REPLACE(REPLACE(UPPER(TRIM(plate_number)), '-', ''), ' ', '') = ? LIMIT 1",
          [PILOT_TENANT_ID, compactPlate],
        );
    if (dupPlate) {
      throw new HttpError(
        409,
        `A vehicle with plate number "${normalizedPlate}" is already registered.`,
      );
    }

    if (v.id) {
      const existing = await tx.queryOne<VehicleRow>(
        'SELECT * FROM vehicles WHERE id = ? AND tenant_id = ? FOR UPDATE',
        [v.id, PILOT_TENANT_ID],
      );
      if (!existing) throw new HttpError(404, 'Vehicle not found.');
      if (adminUser.role !== 'super_admin' && Number(existing.owner_id) !== adminUser.id) {
        throw new HttpError(403, 'You can only edit vehicle records added by your own account.');
      }

      const nextOwnerId =
        adminUser.role === 'super_admin' && v.ownerId
          ? resolvedOwnerId
          : Number(existing.owner_id);

      await tx.execute(
        `UPDATE vehicles
         SET owner_id = ?, brand = ?, model = ?, year = ?, type = ?, color = ?, plate_number = ?, seats = ?, trans = ?, fuel = ?, rate = ?, available = ?, hub = ?, description = ?, with_driver_available = ?, driver_rate = ?, blocked_dates_json = ?, image_url = ?, gallery_side = ?, gallery_rear = ?, gallery_interior = ?
         WHERE id = ? AND tenant_id = ?`,
        [
          nextOwnerId,
          v.brand,
          v.model,
          v.year,
          v.type,
          v.color,
          normalizedPlate,
          v.seats,
          v.trans,
          v.fuel,
          v.rate,
          v.available,
          v.hub,
          v.description,
          v.withDriverAvailable ? 1 : 0,
          v.withDriverAvailable ? v.driverRate : 0,
          JSON.stringify(cleanBlocked),
          frontImg,
          sideImg,
          rearImg,
          interiorImg,
          v.id,
          PILOT_TENANT_ID,
        ],
      );
      const updated = await tx.queryOne<VehicleRow>(
        'SELECT * FROM vehicles WHERE id = ? AND tenant_id = ?',
        [v.id, PILOT_TENANT_ID],
      );
      if (!updated) throw new HttpError(404, 'Vehicle not found.');
      return mapVehicleRow(updated);
    }

    const res = await tx.execute(
      `INSERT INTO vehicles
       (tenant_id, owner_id, brand, model, year, type, color, plate_number, seats, trans, fuel, rate, rating, available, hub, description, with_driver_available, driver_rate, blocked_dates_json, image_url, gallery_side, gallery_rear, gallery_interior)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 5.0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        PILOT_TENANT_ID,
        resolvedOwnerId,
        v.brand,
        v.model,
        v.year,
        v.type,
        v.color,
        normalizedPlate,
        v.seats,
        v.trans,
        v.fuel,
        v.rate,
        v.available,
        v.hub,
        v.description || 'Well-maintained Metro Manila rental vehicle.',
        v.withDriverAvailable ? 1 : 0,
        v.withDriverAvailable ? v.driverRate : 0,
        JSON.stringify(cleanBlocked),
        frontImg,
        sideImg,
        rearImg,
        interiorImg,
      ],
    );
    const created = await tx.queryOne<VehicleRow>(
      'SELECT * FROM vehicles WHERE id = ? AND tenant_id = ?',
      [res.insertId, PILOT_TENANT_ID],
    );
    if (!created) throw new HttpError(500, 'Failed to retrieve created vehicle.');
    return mapVehicleRow(created);
  });
}

export async function toggleVehicleAvailability(
  adminUser: User,
  vehicleId: number,
): Promise<Vehicle> {
  if (!isAdminRole(adminUser.role)) {
    throw new HttpError(403, 'Owner/Admin permission required.');
  }
  assertOwnerLtoVerified(adminUser);
  const db = await getDb();
  const row = await db.queryOne<VehicleRow>(
    'SELECT * FROM vehicles WHERE id = ? AND tenant_id = ?',
    [vehicleId, PILOT_TENANT_ID],
  );
  if (!row) throw new HttpError(404, 'Vehicle not found.');
  if (adminUser.role !== 'super_admin' && Number(row.owner_id) !== adminUser.id) {
    throw new HttpError(403, 'You can only update availability for vehicles added by your own account.');
  }
  const nextAvail = row.available === 'Available' ? 'Unavailable' : 'Available';
  await db.execute('UPDATE vehicles SET available = ? WHERE id = ? AND tenant_id = ?', [
    nextAvail,
    vehicleId,
    PILOT_TENANT_ID,
  ]);
  const updated = await db.queryOne<VehicleRow>(
    'SELECT * FROM vehicles WHERE id = ? AND tenant_id = ?',
    [vehicleId, PILOT_TENANT_ID],
  );
  return mapVehicleRow(updated!);
}

export async function deleteVehicle(adminUser: User, vehicleId: number): Promise<void> {
  if (!isAdminRole(adminUser.role)) {
    throw new HttpError(403, 'Owner/Admin permission required.');
  }
  assertOwnerLtoVerified(adminUser);
  const db = await getDb();
  await db.transaction(async (tx) => {
    const existing = await tx.queryOne<VehicleRow>(
      'SELECT * FROM vehicles WHERE id = ? AND tenant_id = ? FOR UPDATE',
      [vehicleId, PILOT_TENANT_ID],
    );
    if (!existing) throw new HttpError(404, 'Vehicle not found.');
    if (adminUser.role !== 'super_admin' && Number(existing.owner_id) !== adminUser.id) {
      throw new HttpError(403, 'You can only delete vehicles added by your own account.');
    }
    await tx.execute('DELETE FROM feedbacks WHERE vehicle_id = ? AND tenant_id = ?', [
      vehicleId,
      PILOT_TENANT_ID,
    ]);
    await tx.execute(
      'DELETE FROM payments WHERE tenant_id = ? AND res_id IN (SELECT id FROM reservations WHERE vehicle_id = ? AND tenant_id = ?)',
      [PILOT_TENANT_ID, vehicleId, PILOT_TENANT_ID],
    );
    await tx.execute('DELETE FROM reservations WHERE vehicle_id = ? AND tenant_id = ?', [
      vehicleId,
      PILOT_TENANT_ID,
    ]);
    await tx.execute('DELETE FROM vehicles WHERE id = ? AND tenant_id = ?', [
      vehicleId,
      PILOT_TENANT_ID,
    ]);
  });
}

async function assertNoVehicleDateConflict(
  tx: TxClient,
  opts: {
    vehicleId: number;
    start: string;
    end: string;
    excludeReservationId?: number;
    checkAvailability?: boolean;
  },
): Promise<VehicleRow> {
  const vehicle = await tx.queryOne<VehicleRow>(
    'SELECT * FROM vehicles WHERE id = ? AND tenant_id = ? FOR UPDATE',
    [opts.vehicleId, PILOT_TENANT_ID],
  );
  if (!vehicle) {
    throw new HttpError(404, 'Selected vehicle could not be found.');
  }
  if (opts.checkAvailability !== false && vehicle.available !== 'Available') {
    throw new HttpError(409, 'This vehicle is currently marked unavailable by its owner.');
  }

  const blockedDates = safeParseStringArray(vehicle.blocked_dates_json);
  const hasBlockedOverlap = blockedDates.some(
    (d) => d >= opts.start && d <= opts.end,
  );
  if (hasBlockedOverlap) {
    throw new HttpError(
      409,
      'Selected dates overlap with owner-blocked maintenance dates.',
    );
  }

  const conflictSql = opts.excludeReservationId
    ? `SELECT id FROM reservations
       WHERE tenant_id = ?
         AND vehicle_id = ?
         AND id <> ?
         AND status IN ('Pending', 'Unconfirmed', 'Approved', 'Ongoing', 'Cancel Requested')
         AND start_date <= ?
         AND end_date >= ?
       LIMIT 1`
    : `SELECT id FROM reservations
       WHERE tenant_id = ?
         AND vehicle_id = ?
         AND status IN ('Pending', 'Unconfirmed', 'Approved', 'Ongoing', 'Cancel Requested')
         AND start_date <= ?
         AND end_date >= ?
       LIMIT 1`;
  const conflictParams = opts.excludeReservationId
    ? [PILOT_TENANT_ID, opts.vehicleId, opts.excludeReservationId, opts.end, opts.start]
    : [PILOT_TENANT_ID, opts.vehicleId, opts.end, opts.start];

  const conflict = await tx.queryOne<{ id: number }>(conflictSql, conflictParams);
  if (conflict) {
    throw new HttpError(
      409,
      'Selected dates overlap with another active reservation for this vehicle. Please pick another range.',
    );
  }

  return vehicle;
}

const createReservationSchema = z.object({
  vehicleId: z.number().int().positive(),
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid pick-up date.'),
  end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid return date.'),
  pickupHub: z.string().trim().min(1).max(140).optional(),
  withDriver: z.boolean().default(false),
  note: z.string().trim().max(800).default(''),
});

export async function createReservation(
  currentUser: User,
  rawInput: unknown,
): Promise<Reservation> {
  if (currentUser.banned) {
    throw new HttpError(403, 'Your account is restricted from making new reservations.');
  }
  const parsed = createReservationSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid booking input.');
  }
  const input = parsed.data;
  const today = getTodayISO();
  const maxDate = getOneYearLaterISO();

  if (input.start < today) {
    throw new HttpError(400, 'Pick-up date cannot be in the past.');
  }
  if (input.end < input.start) {
    throw new HttpError(400, 'Return date must be on or after the pick-up date.');
  }
  if (input.start > maxDate || input.end > maxDate) {
    throw new HttpError(
      400,
      `Booking dates can only be scheduled up to 1 year in advance (through ${maxDate}).`,
    );
  }
  if (!currentUser.phone || !currentUser.license) {
    throw new HttpError(
      400,
      "Please complete your contact number and LTO driver's license in Profile before reserving.",
    );
  }

  const db = await getDb();

  try {
    return await db.transaction(async (tx) => {
      const vehicle = await assertNoVehicleDateConflict(tx, {
        vehicleId: input.vehicleId,
        start: input.start,
        end: input.end,
        checkAvailability: true,
      });

      const pricing = calculateRentalPrice({
        start: input.start,
        end: input.end,
        rate: Number(vehicle.rate),
        driverRate: Number(vehicle.driver_rate),
        withDriverAvailable: Boolean(vehicle.with_driver_available),
        withDriver: input.withDriver,
      });
      const resolvedHub = input.pickupHub || vehicle.hub;

      const ins = await tx.execute(
        `INSERT INTO reservations
         (tenant_id, user_id, vehicle_id, start_date, end_date, pickup_hub, with_driver, driver_fee_total, status, total, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?, ?)`,
        [
          PILOT_TENANT_ID,
          currentUser.id,
          input.vehicleId,
          input.start,
          input.end,
          resolvedHub,
          pricing.useDriver ? 1 : 0,
          pricing.driverFeeTotal,
          pricing.total,
          input.note,
          today,
        ],
      );

      const created = await tx.queryOne<ReservationRow>(
        'SELECT * FROM reservations WHERE id = ? AND tenant_id = ?',
        [ins.insertId, PILOT_TENANT_ID],
      );
      if (!created) throw new HttpError(500, 'Failed to create reservation.');

      await createNotification(tx, {
        recipientRole: 'admin',
        recipientUserId: Number(vehicle.owner_id),
        title: `New booking request #${created.id}`,
        message: `${currentUser.first} ${currentUser.last} requested ${vehicle.brand} ${vehicle.model} (${created.start_date} to ${created.end_date}).`,
        kind: 'booking',
        link: `/admin?tab=reservations&id=${created.id}`,
      });

      return mapReservationRow(created);
    });
  } catch (err) {
    if (isOverlapConstraintError(err)) {
      throw new HttpError(
        409,
        'Selected dates overlap with another active reservation for this vehicle. Please pick another range.',
      );
    }
    throw err;
  }
}

const reservationActionSchema = z.object({
  id: z.number().int().positive(),
  status: z.enum([
    'Pending',
    'Approved',
    'Rejected',
    'Ongoing',
    'Completed',
    'Cancel Requested',
    'Cancelled',
  ]),
  adminNote: z.string().trim().max(800).optional(),
  rejectionReason: z.string().trim().max(500).optional(),
  cancellationReason: z.string().trim().max(500).optional(),
});

export async function updateReservationStatus(
  currentUser: User,
  rawInput: unknown,
): Promise<Reservation> {
  const parsed = reservationActionSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid reservation update.');
  }
  const { id, status, adminNote, rejectionReason, cancellationReason } = parsed.data;
  const db = await getDb();

  try {
    return await db.transaction(async (tx) => {
      const resRow = await tx.queryOne<ReservationRow>(
        'SELECT * FROM reservations WHERE id = ? AND tenant_id = ? FOR UPDATE',
        [id, PILOT_TENANT_ID],
      );
      if (!resRow) throw new HttpError(404, 'Reservation not found.');

      const veh = await tx.queryOne<VehicleRow>(
        'SELECT * FROM vehicles WHERE id = ? AND tenant_id = ?',
        [resRow.vehicle_id, PILOT_TENANT_ID],
      );
      const isRenter = resRow.user_id === currentUser.id;
      const isAuthorizedAdmin =
        currentUser.role === 'super_admin' ||
        (currentUser.role === 'admin' && veh !== null && Number(veh.owner_id) === currentUser.id);
      const previousStatus = resRow.status as ReservationStatus;

      if (status === 'Cancel Requested') {
        if (!isRenter && !isAuthorizedAdmin) {
          throw new HttpError(403, 'Not authorized to request cancellation for this reservation.');
        }
        if (!isRenter && isAuthorizedAdmin) {
          assertOwnerLtoVerified(currentUser);
        }
        if (!['Pending', 'Unconfirmed', 'Approved'].includes(previousStatus)) {
          throw new HttpError(
            409,
            `Cannot request cancellation when reservation status is ${previousStatus}.`,
          );
        }
      } else if (status === 'Cancelled') {
        if (!isAuthorizedAdmin) {
          throw new HttpError(
            403,
            isRenter
              ? 'Direct cancellation is disabled. Please submit a cancellation request for car owner approval.'
              : 'Only the car owner or Super Admin can approve this cancellation.',
          );
        }
        assertOwnerLtoVerified(currentUser);
        if (['Completed', 'Rejected', 'Cancelled'].includes(previousStatus)) {
          throw new HttpError(409, `Reservation is already ${previousStatus.toLowerCase()}.`);
        }
      } else {
        if (!isAuthorizedAdmin) {
          throw new HttpError(
            403,
            'Only the owner who listed this vehicle or the Super Admin can manage its reservation.',
          );
        }
        assertOwnerLtoVerified(currentUser);

        const isDecliningCancelRequest =
          previousStatus === 'Cancel Requested' &&
          (status === 'Pending' || status === 'Approved');

        if (status === 'Pending' && !isDecliningCancelRequest) {
          throw new HttpError(409, 'Only pending cancellation requests can be restored to Pending.');
        }

        if (
          (status === 'Approved' || status === 'Rejected') &&
          previousStatus !== 'Pending' &&
          previousStatus !== 'Unconfirmed' &&
          !isDecliningCancelRequest
        ) {
          throw new HttpError(409, 'Decision has already been finalized for this reservation.');
        }

        if (status === 'Approved' || status === 'Ongoing') {
          const pay = await tx.queryOne<PaymentRow>(
            'SELECT * FROM payments WHERE res_id = ? AND tenant_id = ? FOR UPDATE',
            [id, PILOT_TENANT_ID],
          );
          if (!pay || pay.status !== 'Verified') {
            throw new HttpError(
              409,
              'Payment must be verified before approving or handing over this reservation.',
            );
          }
          if (
            pay.gateway_provider &&
            pay.gateway_provider !== 'manual' &&
            !pay.webhook_verified
          ) {
            throw new HttpError(
              409,
              'Gateway payments can only be confirmed after a verified payment webhook.',
            );
          }

          if (status === 'Ongoing') {
            const renterRow = await tx.queryOne<UserRow>(
              'SELECT * FROM users WHERE id = ? AND tenant_id = ?',
              [resRow.user_id, PILOT_TENANT_ID],
            );
            if (!renterRow || renterRow.license_status !== 'Verified') {
              throw new HttpError(
                409,
                'Vehicle handover blocked: the renter must have Verified driver verification status before pickup.',
              );
            }
            const agreementRow = await tx.queryOne<{ id: number }>(
              'SELECT id FROM rental_agreements WHERE reservation_id = ? AND tenant_id = ?',
              [id, PILOT_TENANT_ID],
            );
            if (!agreementRow) {
              throw new HttpError(
                409,
                'Vehicle handover blocked: the renter must e-sign the Rental Agreement before pickup.',
              );
            }
            const checkoutInsp = await tx.queryOne<{ id: number }>(
              "SELECT id FROM vehicle_inspections WHERE reservation_id = ? AND tenant_id = ? AND phase = 'checkout'",
              [id, PILOT_TENANT_ID],
            );
            if (!checkoutInsp) {
              throw new HttpError(
                409,
                'Vehicle handover blocked: complete the staff Check-Out Inspection form before starting the rental.',
              );
            }
          }

          await assertNoVehicleDateConflict(tx, {
            vehicleId: resRow.vehicle_id,
            start: resRow.start_date,
            end: resRow.end_date,
            excludeReservationId: resRow.id,
            checkAvailability: true,
          });
        } else if (status === 'Completed') {
          const checkinInsp = await tx.queryOne<{ id: number }>(
            "SELECT id FROM vehicle_inspections WHERE reservation_id = ? AND tenant_id = ? AND phase = 'checkin'",
            [id, PILOT_TENANT_ID],
          );
          if (!checkinInsp) {
            throw new HttpError(
              409,
              'Complete the staff Check-In Inspection form before closing this rental.',
            );
          }
        } else if (isDecliningCancelRequest && status === 'Pending') {
          const pay = await tx.queryOne<PaymentRow>(
            'SELECT * FROM payments WHERE res_id = ? AND tenant_id = ? FOR UPDATE',
            [id, PILOT_TENANT_ID],
          );
          if (pay?.status === 'Verified') {
            throw new HttpError(
              409,
              'Payment is already verified; restore this reservation to Approved instead.',
            );
          }
        }
      }

      const cancelReasonText = (
        cancellationReason ||
        rejectionReason ||
        resRow.rejection_reason ||
        adminNote ||
        (status === 'Cancel Requested' ? 'Cancellation requested by renter' : 'Cancelled by owner/admin')
      ).trim();

      const isRestoringCancel =
        previousStatus === 'Cancel Requested' && (status === 'Pending' || status === 'Approved');

      const nextRejectionReason =
        status === 'Rejected'
          ? (rejectionReason || adminNote || 'Declined by car owner').trim()
          : status === 'Cancel Requested' || status === 'Cancelled'
          ? cancelReasonText
          : isRestoringCancel
          ? null
          : resRow.rejection_reason;

      await tx.execute(
        `UPDATE reservations
         SET status = ?, admin_note = ?, rejection_reason = ?
         WHERE id = ? AND tenant_id = ?`,
        [
          status,
          adminNote !== undefined ? adminNote : resRow.admin_note,
          nextRejectionReason,
          id,
          PILOT_TENANT_ID,
        ],
      );

      const vehicleLabel = veh ? `${veh.brand} ${veh.model}` : `Vehicle #${resRow.vehicle_id}`;

      if (status === 'Cancel Requested') {
        await createNotification(tx, {
          recipientRole: 'admin',
          recipientUserId: veh ? Number(veh.owner_id) : null,
          title: `Cancellation requested (#${id})`,
          message: `${currentUser.first} ${currentUser.last} requested to cancel ${vehicleLabel} (${resRow.start_date} to ${resRow.end_date}). Review and approve or decline in Reservations.`,
          reason: cancelReasonText || undefined,
          kind: 'info',
          link: `/admin?tab=reservations&id=${id}`,
        });
      } else if (status === 'Cancelled') {
        let refundAmount: number | undefined;
        const pay = await tx.queryOne<PaymentRow>(
          'SELECT * FROM payments WHERE res_id = ? AND tenant_id = ? FOR UPDATE',
          [id, PILOT_TENANT_ID],
        );
        if (pay && pay.status !== 'Refunded' && pay.status !== 'Rejected') {
          const refundRef = `RFND-${String(pay.id).padStart(4, '0')}-${String(Date.now()).slice(-4)}`;
          const today = getTodayISO();
          refundAmount = Number(pay.amount);
          await tx.execute(
            `UPDATE payments
             SET status = 'Refunded', rejection_reason = ?, refund_status = 'Refunded', refund_amount = ?, refund_ref = ?, refunded_at = ?
             WHERE id = ? AND tenant_id = ?`,
            [cancelReasonText, refundAmount, refundRef, today, pay.id, PILOT_TENANT_ID],
          );
        }

        await createNotification(tx, {
          recipientRole: 'customer',
          recipientUserId: resRow.user_id,
          title:
            previousStatus === 'Cancel Requested'
              ? `Cancellation request #${id} approved`
              : `Reservation #${id} cancelled`,
          message: refundAmount
            ? `Your cancellation for ${vehicleLabel} (${resRow.start_date} to ${resRow.end_date}) was approved and an automatic refund reference was logged.`
            : `Your cancellation for ${vehicleLabel} (${resRow.start_date} to ${resRow.end_date}) has been approved.`,
          reason: cancelReasonText || undefined,
          refundAmount,
          kind: refundAmount ? 'refunded' : 'info',
          link: `/bookings?receipt=${id}`,
        });
      } else if (isRestoringCancel) {
        await createNotification(tx, {
          recipientRole: 'customer',
          recipientUserId: resRow.user_id,
          title: `Cancellation request #${id} declined`,
          message: `Your cancellation request for ${vehicleLabel} (${resRow.start_date} to ${resRow.end_date}) was declined. Your reservation remains ${status}.`,
          reason: adminNote?.trim() || undefined,
          kind: 'info',
          link: `/bookings?receipt=${id}`,
        });
      } else if (status === 'Rejected') {
        let refundAmount: number | undefined;
        const pay = await tx.queryOne<PaymentRow>(
          'SELECT * FROM payments WHERE res_id = ? AND tenant_id = ? FOR UPDATE',
          [id, PILOT_TENANT_ID],
        );
        if (pay && pay.status !== 'Refunded') {
          const refundRef = `RFND-${String(pay.id).padStart(4, '0')}-${String(Date.now()).slice(-4)}`;
          const today = getTodayISO();
          refundAmount = Number(pay.amount);
          await tx.execute(
            `UPDATE payments
             SET status = 'Refunded', rejection_reason = ?, refund_status = 'Refunded', refund_amount = ?, refund_ref = ?, refunded_at = ?
             WHERE id = ? AND tenant_id = ?`,
            [nextRejectionReason, refundAmount, refundRef, today, pay.id, PILOT_TENANT_ID],
          );
        }

        await createNotification(tx, {
          recipientRole: 'customer',
          recipientUserId: resRow.user_id,
          title: `Reservation #${id} rejected`,
          message: refundAmount
            ? `Your booking for ${vehicleLabel} was declined. An automatic full refund has been logged.`
            : `Your booking for ${vehicleLabel} (${resRow.start_date} to ${resRow.end_date}) was declined.`,
          reason: nextRejectionReason || undefined,
          refundAmount,
          kind: 'rejected',
          link: `/bookings?receipt=${id}`,
        });
      } else if (status === 'Approved') {
        await createNotification(tx, {
          recipientRole: 'customer',
          recipientUserId: resRow.user_id,
          title: `Reservation #${id} approved`,
          message: `Your booking for ${vehicleLabel} (${resRow.start_date} to ${resRow.end_date}) is approved. View your receipt in My bookings.`,
          kind: 'approved',
          link: `/bookings?receipt=${id}`,
        });
      } else if (status === 'Ongoing' || status === 'Completed') {
        await createNotification(tx, {
          recipientRole: 'customer',
          recipientUserId: resRow.user_id,
          title: `Reservation #${id} ${status.toLowerCase()}`,
          message:
            status === 'Completed'
              ? `Your trip with ${vehicleLabel} is marked Completed. You can now rate the vehicle in My bookings.`
              : `Your rental with ${vehicleLabel} is now Ongoing.`,
          kind: 'approved',
          link: `/bookings?receipt=${id}`,
        });
      }

      const updated = await tx.queryOne<ReservationRow>(
        'SELECT * FROM reservations WHERE id = ? AND tenant_id = ?',
        [id, PILOT_TENANT_ID],
      );
      return mapReservationRow(updated!);
    });
  } catch (err) {
    if (isOverlapConstraintError(err)) {
      throw new HttpError(
        409,
        'Selected dates overlap with another active reservation for this vehicle. Please pick another range.',
      );
    }
    throw err;
  }
}

const superAdminEditReservationSchema = z.object({
  id: z.number().int().positive(),
  vehicleId: z.number().int().positive().optional(),
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid pick-up date.'),
  end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid return date.'),
  pickupHub: z.string().trim().min(1).max(140),
  withDriver: z.boolean(),
  status: z.enum([
    'Pending',
    'Unconfirmed',
    'Approved',
    'Ongoing',
    'Completed',
    'Rejected',
    'Cancel Requested',
    'Cancelled',
  ]),
  note: z.string().trim().max(800).optional(),
  adminNote: z.string().trim().max(800).optional().nullable(),
  rejectionReason: z.string().trim().max(500).optional().nullable(),
});

export async function superAdminUpdateReservation(
  adminUser: User,
  rawInput: unknown,
): Promise<Reservation> {
  if (adminUser.role !== 'super_admin') {
    throw new HttpError(403, 'Super Admin authority required to edit reservation records.');
  }
  const parsed = superAdminEditReservationSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid reservation update.');
  }
  const input = parsed.data;
  if (input.end < input.start) {
    throw new HttpError(400, 'Return date must be on or after the pick-up date.');
  }

  const db = await getDb();
  try {
    return await db.transaction(async (tx) => {
      const resRow = await tx.queryOne<ReservationRow>(
        'SELECT * FROM reservations WHERE id = ? AND tenant_id = ? FOR UPDATE',
        [input.id, PILOT_TENANT_ID],
      );
      if (!resRow) throw new HttpError(404, 'Reservation not found.');

      const targetVehicleId = input.vehicleId ?? resRow.vehicle_id;
      const isActiveTarget = (ACTIVE_RESERVATION_STATUSES as readonly string[]).includes(
        input.status,
      );

      if (
        (input.status === 'Approved' || input.status === 'Ongoing') &&
        resRow.status !== 'Approved' &&
        resRow.status !== 'Ongoing'
      ) {
        const pay = await tx.queryOne<PaymentRow>(
          'SELECT * FROM payments WHERE res_id = ? AND tenant_id = ? FOR UPDATE',
          [input.id, PILOT_TENANT_ID],
        );
        if (!pay || pay.status !== 'Verified') {
          throw new HttpError(
            409,
            'Payment must be verified before setting a reservation to Approved or Ongoing.',
          );
        }
      }

      let veh: VehicleRow | null = null;
      if (isActiveTarget) {
        veh = await assertNoVehicleDateConflict(tx, {
          vehicleId: targetVehicleId,
          start: input.start,
          end: input.end,
          excludeReservationId: input.id,
          checkAvailability: false,
        });
      } else {
        veh = await tx.queryOne<VehicleRow>(
          'SELECT * FROM vehicles WHERE id = ? AND tenant_id = ?',
          [targetVehicleId, PILOT_TENANT_ID],
        );
        if (!veh) throw new HttpError(404, 'Selected vehicle could not be found.');
      }

      const pricing = calculateRentalPrice({
        start: input.start,
        end: input.end,
        rate: Number(veh.rate),
        driverRate: Number(veh.driver_rate),
        withDriverAvailable: Boolean(veh.with_driver_available),
        withDriver: input.withDriver,
      });

      await tx.execute(
        `UPDATE reservations
         SET vehicle_id = ?, start_date = ?, end_date = ?, pickup_hub = ?, with_driver = ?, driver_fee_total = ?, status = ?, total = ?, note = ?, admin_note = ?, rejection_reason = ?
         WHERE id = ? AND tenant_id = ?`,
        [
          targetVehicleId,
          input.start,
          input.end,
          input.pickupHub,
          pricing.useDriver ? 1 : 0,
          pricing.driverFeeTotal,
          input.status,
          pricing.total,
          input.note !== undefined ? input.note : resRow.note,
          input.adminNote !== undefined ? input.adminNote || null : resRow.admin_note,
          input.rejectionReason !== undefined
            ? input.rejectionReason || null
            : resRow.rejection_reason,
          input.id,
          PILOT_TENANT_ID,
        ],
      );

      const updated = await tx.queryOne<ReservationRow>(
        'SELECT * FROM reservations WHERE id = ? AND tenant_id = ?',
        [input.id, PILOT_TENANT_ID],
      );
      return mapReservationRow(updated!);
    });
  } catch (err) {
    if (isOverlapConstraintError(err)) {
      throw new HttpError(
        409,
        'Selected dates overlap with another active reservation for this vehicle. Please pick another range.',
      );
    }
    throw err;
  }
}

export async function deleteReservation(
  adminUser: User,
  reservationId: number,
): Promise<void> {
  if (adminUser.role !== 'super_admin') {
    throw new HttpError(403, 'Super Admin authority required to delete reservations.');
  }
  const db = await getDb();
  await db.transaction(async (tx) => {
    const existing = await tx.queryOne<ReservationRow>(
      'SELECT * FROM reservations WHERE id = ? AND tenant_id = ? FOR UPDATE',
      [reservationId, PILOT_TENANT_ID],
    );
    if (!existing) throw new HttpError(404, 'Reservation not found.');
    await tx.execute('DELETE FROM vehicle_inspections WHERE reservation_id = ? AND tenant_id = ?', [
      reservationId,
      PILOT_TENANT_ID,
    ]);
    await tx.execute('DELETE FROM rental_agreements WHERE reservation_id = ? AND tenant_id = ?', [
      reservationId,
      PILOT_TENANT_ID,
    ]);
    await tx.execute('DELETE FROM feedbacks WHERE reservation_id = ? AND tenant_id = ?', [
      reservationId,
      PILOT_TENANT_ID,
    ]);
    await tx.execute('DELETE FROM payments WHERE res_id = ? AND tenant_id = ?', [
      reservationId,
      PILOT_TENANT_ID,
    ]);
    await tx.execute('DELETE FROM reservations WHERE id = ? AND tenant_id = ?', [
      reservationId,
      PILOT_TENANT_ID,
    ]);
  });
}

const submitPaymentSchema = z.object({
  resId: z.number().int().positive(),
  method: z.enum(['E-wallet', 'Credit/Debit Card', 'Bank transfer']),
  accountName: z.string().trim().min(1, 'Account holder name is required.').max(120),
  accountNumber: z.string().trim().min(1, 'Account / mobile number is required.').max(60),
  ref: z.string().trim().min(1, 'Payment reference number is required.').max(120),
  walletProvider: z.enum(['GCash', 'Maya']).optional(),
  bankName: z.string().trim().max(80).optional(),
  cardBrand: z.enum(['Visa', 'Mastercard', 'JCB', 'Amex']).optional(),
  cardExpiry: z.string().trim().max(10).optional(),
  proofName: z.string().trim().max(200).optional(),
  proofDataUrl: z.string().optional(),
});

export async function submitPayment(
  currentUser: User,
  rawInput: unknown,
): Promise<Payment> {
  const parsed = submitPaymentSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid payment submission.');
  }
  const input = parsed.data;
  const nameErr = validatePaymentAccountName(input.accountName);
  if (nameErr) throw new HttpError(400, nameErr);

  const acctNumErr = validatePaymentAccountNumber(input.method, input.accountNumber);
  if (acctNumErr) throw new HttpError(400, acctNumErr);

  const refErr = validatePaymentReference(input.method, input.ref);
  if (refErr) throw new HttpError(400, refErr);

  if (input.method === 'E-wallet' && !input.walletProvider) {
    throw new HttpError(400, 'Please select your e-wallet provider (GCash or Maya).');
  }
  if (input.method === 'Bank transfer') {
    const cleanBank = (input.bankName || '').trim();
    if (cleanBank.length < 2) {
      throw new HttpError(400, 'Please select or enter the sending bank name.');
    }
  }
  if (input.method === 'Credit/Debit Card') {
    if (!input.cardBrand) {
      throw new HttpError(400, 'Please select your card network (Visa, Mastercard, JCB, or Amex).');
    }
    const expErr = validateCardExpiry(input.cardExpiry || '');
    if (expErr) throw new HttpError(400, expErr);
  }

  const cleanProofUrl = sanitizeImageUrl(input.proofDataUrl) || null;
  const today = getTodayISO();
  const db = await getDb();

  return db.transaction(async (tx) => {
    const resRow = await tx.queryOne<ReservationRow>(
      'SELECT * FROM reservations WHERE id = ? AND tenant_id = ? FOR UPDATE',
      [input.resId, PILOT_TENANT_ID],
    );
    if (!resRow) throw new HttpError(404, 'Reservation could not be found.');
    if (resRow.user_id !== currentUser.id && !isAdminRole(currentUser.role)) {
      throw new HttpError(
        403,
        'This reservation belongs to a different account. Sign in with the customer account that created it.',
      );
    }
    if (resRow.status === 'Cancel Requested') {
      throw new HttpError(
        409,
        'Payments cannot be submitted while a cancellation request is pending owner approval.',
      );
    }
    if (['Rejected', 'Cancelled', 'Completed'].includes(resRow.status)) {
      throw new HttpError(
        409,
        `Payments cannot be submitted for a ${resRow.status.toLowerCase()} reservation.`,
      );
    }

    const veh = await assertNoVehicleDateConflict(tx, {
      vehicleId: resRow.vehicle_id,
      start: resRow.start_date,
      end: resRow.end_date,
      excludeReservationId: resRow.id,
      checkAvailability: true,
    });

    const existing = await tx.queryOne<PaymentRow>(
      'SELECT * FROM payments WHERE res_id = ? AND tenant_id = ? FOR UPDATE',
      [input.resId, PILOT_TENANT_ID],
    );
    if (existing?.status === 'Verified') {
      throw new HttpError(409, 'Payment for this reservation has already been verified.');
    }

    let payId: number;
    if (existing) {
      await tx.execute(
        `UPDATE payments
         SET method = ?, account_name = ?, account_number = ?, ref_code = ?, amount = ?, status = 'Pending', proof_name = ?, proof_data_url = ?, rejection_reason = NULL, refund_status = 'None', refund_amount = NULL, refund_ref = NULL, refunded_at = NULL, submitted_at = ?
         WHERE id = ? AND tenant_id = ?`,
        [
          input.method,
          input.accountName,
          input.accountNumber,
          input.ref,
          resRow.total,
          input.proofName || existing.proof_name || null,
          cleanProofUrl || existing.proof_data_url || null,
          today,
          existing.id,
          PILOT_TENANT_ID,
        ],
      );
      payId = existing.id;
    } else {
      const ins = await tx.execute(
        `INSERT INTO payments
         (tenant_id, res_id, user_id, method, account_name, account_number, ref_code, amount, status, proof_name, proof_data_url, refund_status, submitted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?, 'None', ?)`,
        [
          PILOT_TENANT_ID,
          input.resId,
          resRow.user_id,
          input.method,
          input.accountName,
          input.accountNumber,
          input.ref,
          resRow.total,
          input.proofName || null,
          cleanProofUrl,
          today,
        ],
      );
      payId = ins.insertId;
    }

    const channelDetail =
      input.method === 'E-wallet' && input.walletProvider
        ? input.walletProvider
        : input.method === 'Bank transfer' && input.bankName
        ? `${input.bankName} transfer`
        : input.method === 'Credit/Debit Card' && input.cardBrand
        ? `${input.cardBrand} •••• ${input.accountNumber}`
        : input.method;

    await createNotification(tx, {
      recipientRole: 'admin',
      recipientUserId: Number(veh.owner_id),
      title: `Payment proof submitted (#${input.resId})`,
      message: `${currentUser.first} ${currentUser.last} submitted ${channelDetail} ref ${input.ref} (₱${Number(resRow.total).toLocaleString('en-PH')}).`,
      kind: 'payment',
      link: `/admin?tab=payments&id=${payId}`,
    });

    const saved = await tx.queryOne<PaymentRow>(
      'SELECT * FROM payments WHERE id = ? AND tenant_id = ?',
      [payId, PILOT_TENANT_ID],
    );
    return mapPaymentRow(saved!);
  });
}

const paymentDecisionSchema = z.object({
  id: z.number().int().positive(),
  status: z.enum(['Verified', 'Rejected']),
  rejectionReason: z.string().trim().max(500).optional(),
});

export async function updatePaymentStatus(
  adminUser: User,
  rawInput: unknown,
): Promise<Payment> {
  if (!isAdminRole(adminUser.role)) {
    throw new HttpError(403, 'Owner/Admin permission required.');
  }
  assertOwnerLtoVerified(adminUser);
  const parsed = paymentDecisionSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid payment update.');
  }
  const { id, status, rejectionReason } = parsed.data;
  const db = await getDb();

  return db.transaction(async (tx) => {
    const pay = await tx.queryOne<PaymentRow & { vehicle_owner_id: number }>(
      `SELECT p.*, v.owner_id AS vehicle_owner_id
       FROM payments p
       INNER JOIN reservations r ON r.id = p.res_id AND r.tenant_id = p.tenant_id
       INNER JOIN vehicles v ON v.id = r.vehicle_id AND v.tenant_id = p.tenant_id
       WHERE p.id = ? AND p.tenant_id = ? FOR UPDATE`,
      [id, PILOT_TENANT_ID],
    );
    if (!pay) throw new HttpError(404, 'Payment record not found.');
    if (adminUser.role !== 'super_admin' && Number(pay.vehicle_owner_id) !== adminUser.id) {
      throw new HttpError(
        403,
        'Only the owner who listed this vehicle or the Super Admin can verify or reject its payment.',
      );
    }
    if (pay.status === 'Verified' || pay.status === 'Refunded') {
      throw new HttpError(409, `Payment decision already finalized (${pay.status}).`);
    }

    if (status === 'Verified') {
      const resRow = await tx.queryOne<ReservationRow>(
        'SELECT * FROM reservations WHERE id = ? AND tenant_id = ? FOR UPDATE',
        [pay.res_id, PILOT_TENANT_ID],
      );
      if (!resRow) throw new HttpError(404, 'Linked reservation not found.');
      if (['Rejected', 'Cancelled'].includes(resRow.status)) {
        throw new HttpError(
          409,
          `Cannot verify payment for a ${resRow.status.toLowerCase()} reservation.`,
        );
      }
      await assertNoVehicleDateConflict(tx, {
        vehicleId: resRow.vehicle_id,
        start: resRow.start_date,
        end: resRow.end_date,
        excludeReservationId: resRow.id,
        checkAvailability: true,
      });

      await tx.execute("UPDATE payments SET status = 'Verified' WHERE id = ? AND tenant_id = ?", [
        id,
        PILOT_TENANT_ID,
      ]);
      await createNotification(tx, {
        recipientRole: 'customer',
        recipientUserId: pay.user_id,
        title: `Payment verified (#${pay.res_id})`,
        message: `Your ${pay.method} payment (Ref ${pay.ref_code}) has been verified.`,
        kind: 'payment',
        link: `/bookings?receipt=${pay.res_id}`,
      });
    } else {
      const cleanReason =
        rejectionReason?.trim() || 'Invalid or mismatched payment reference';
      const refundRef = `RFND-${String(pay.id).padStart(4, '0')}-${String(Date.now()).slice(-4)}`;
      const today = getTodayISO();
      await tx.execute(
        `UPDATE payments
         SET status = 'Rejected', rejection_reason = ?, refund_status = 'Refunded', refund_amount = ?, refund_ref = ?, refunded_at = ?
         WHERE id = ? AND tenant_id = ?`,
        [cleanReason, pay.amount, refundRef, today, id, PILOT_TENANT_ID],
      );
      await createNotification(tx, {
        recipientRole: 'customer',
        recipientUserId: pay.user_id,
        title: `Payment proof rejected (#${pay.res_id})`,
        message: `Your payment proof (${pay.ref_code}) was declined and an automatic refund reference (${refundRef}) was issued. You can inspect details in My bookings.`,
        reason: cleanReason,
        refundAmount: Number(pay.amount),
        kind: 'rejected',
        link: `/bookings?receipt=${pay.res_id}`,
      });
    }

    const updated = await tx.queryOne<PaymentRow>(
      'SELECT * FROM payments WHERE id = ? AND tenant_id = ?',
      [id, PILOT_TENANT_ID],
    );
    return mapPaymentRow(updated!);
  });
}

const superAdminEditPaymentSchema = z.object({
  id: z.number().int().positive(),
  method: z.enum(['E-wallet', 'Credit/Debit Card', 'Bank transfer']),
  accountName: z.string().trim().min(1).max(120),
  accountNumber: z.string().trim().min(1).max(60),
  ref: z.string().trim().min(1).max(120),
  amount: z.number().int().min(0).max(50_000_000),
  status: z.enum(['Pending', 'Verified', 'Rejected', 'Refunded']),
  rejectionReason: z.string().trim().max(500).optional().nullable(),
  refundStatus: z.enum(['None', 'Processing', 'Refunded']).default('None'),
  refundAmount: z.number().int().min(0).max(50_000_000).optional().nullable(),
  refundRef: z.string().trim().max(120).optional().nullable(),
});

export async function superAdminUpdatePayment(
  adminUser: User,
  rawInput: unknown,
): Promise<Payment> {
  if (adminUser.role !== 'super_admin') {
    throw new HttpError(403, 'Super Admin authority required to edit payment records.');
  }
  const parsed = superAdminEditPaymentSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid payment update.');
  }
  const input = parsed.data;
  const nameErr = validatePaymentAccountName(input.accountName);
  if (nameErr) throw new HttpError(400, nameErr);
  const acctNumErr = validatePaymentAccountNumber(input.method, input.accountNumber);
  if (acctNumErr) throw new HttpError(400, acctNumErr);
  const refErr = validatePaymentReference(input.method, input.ref);
  if (refErr) throw new HttpError(400, refErr);
  const db = await getDb();

  return db.transaction(async (tx) => {
    const existing = await tx.queryOne<PaymentRow>(
      'SELECT * FROM payments WHERE id = ? AND tenant_id = ? FOR UPDATE',
      [input.id, PILOT_TENANT_ID],
    );
    if (!existing) throw new HttpError(404, 'Payment record not found.');

    const resRow = await tx.queryOne<ReservationRow>(
      'SELECT * FROM reservations WHERE id = ? AND tenant_id = ? FOR UPDATE',
      [existing.res_id, PILOT_TENANT_ID],
    );
    if (input.status === 'Verified' && resRow) {
      if (['Rejected', 'Cancelled'].includes(resRow.status)) {
        throw new HttpError(
          409,
          `Cannot mark payment Verified while reservation is ${resRow.status.toLowerCase()}.`,
        );
      }
      await assertNoVehicleDateConflict(tx, {
        vehicleId: resRow.vehicle_id,
        start: resRow.start_date,
        end: resRow.end_date,
        excludeReservationId: resRow.id,
        checkAvailability: false,
      });
    }

    const nextRefundedAt =
      input.refundStatus === 'Refunded'
        ? existing.refunded_at || getTodayISO()
        : null;

    await tx.execute(
      `UPDATE payments
       SET method = ?, account_name = ?, account_number = ?, ref_code = ?, amount = ?, status = ?, rejection_reason = ?, refund_status = ?, refund_amount = ?, refund_ref = ?, refunded_at = ?
       WHERE id = ? AND tenant_id = ?`,
      [
        input.method,
        input.accountName,
        input.accountNumber,
        input.ref,
        input.amount,
        input.status,
        input.rejectionReason || null,
        input.refundStatus,
        input.refundStatus === 'Refunded'
          ? (input.refundAmount ?? input.amount)
          : null,
        input.refundStatus === 'Refunded'
          ? (input.refundRef ||
            existing.refund_ref ||
            `RFND-${String(input.id).padStart(4, '0')}`)
          : null,
        nextRefundedAt,
        input.id,
        PILOT_TENANT_ID,
      ],
    );

    const updated = await tx.queryOne<PaymentRow>(
      'SELECT * FROM payments WHERE id = ? AND tenant_id = ?',
      [input.id, PILOT_TENANT_ID],
    );
    return mapPaymentRow(updated!);
  });
}

export async function deletePayment(
  adminUser: User,
  paymentId: number,
): Promise<void> {
  if (adminUser.role !== 'super_admin') {
    throw new HttpError(403, 'Super Admin authority required to delete payments.');
  }
  const db = await getDb();
  const res = await db.execute('DELETE FROM payments WHERE id = ? AND tenant_id = ?', [
    paymentId,
    PILOT_TENANT_ID,
  ]);
  if (res.affectedRows === 0) {
    throw new HttpError(404, 'Payment record not found.');
  }
}

async function recalculateVehicleRating(tx: TxClient, vehicleId: number): Promise<void> {
  const avgRow = await tx.queryOne<{ avg_rating: number | null }>(
    'SELECT AVG(rating) AS avg_rating FROM feedbacks WHERE vehicle_id = ? AND tenant_id = ?',
    [vehicleId, PILOT_TENANT_ID],
  );
  const nextRating =
    avgRow?.avg_rating !== null && avgRow?.avg_rating !== undefined
      ? Number(Number(avgRow.avg_rating).toFixed(1))
      : 5.0;
  await tx.execute('UPDATE vehicles SET rating = ? WHERE id = ? AND tenant_id = ?', [
    nextRating,
    vehicleId,
    PILOT_TENANT_ID,
  ]);
}

const feedbackSchema = z.object({
  reservationId: z.number().int().positive(),
  rating: z.number().int().min(1).max(5),
  driverRating: z.number().int().min(1).max(5).optional(),
  comment: z.string().trim().min(1, 'Please enter your review comment.').max(1000),
});

export async function submitFeedback(currentUser: User, rawInput: unknown): Promise<Feedback> {
  const parsed = feedbackSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid review input.');
  }
  const { reservationId, rating, driverRating, comment } = parsed.data;
  const db = await getDb();

  return db.transaction(async (tx) => {
    const resRow = await tx.queryOne<ReservationRow>(
      'SELECT * FROM reservations WHERE id = ? AND tenant_id = ? FOR UPDATE',
      [reservationId, PILOT_TENANT_ID],
    );
    if (!resRow) throw new HttpError(404, 'Reservation not found.');
    if (resRow.user_id !== currentUser.id) {
      throw new HttpError(403, 'You can only review your own completed trips.');
    }
    if (resRow.status !== 'Completed') {
      throw new HttpError(409, 'Only completed reservations can be reviewed.');
    }
    const existing = await tx.queryOne<{ id: number }>(
      'SELECT id FROM feedbacks WHERE reservation_id = ? AND tenant_id = ?',
      [reservationId, PILOT_TENANT_ID],
    );
    if (existing) {
      throw new HttpError(409, 'A review has already been submitted for this trip.');
    }

    const userName = `${currentUser.first} ${currentUser.last}`.trim();
    const today = getTodayISO();
    const ins = await tx.execute(
      `INSERT INTO feedbacks
       (tenant_id, reservation_id, vehicle_id, user_id, user_name, rating, driver_rating, comment, review_date, with_driver)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        PILOT_TENANT_ID,
        reservationId,
        resRow.vehicle_id,
        currentUser.id,
        userName,
        rating,
        resRow.with_driver ? (driverRating ?? 5) : null,
        comment,
        today,
        resRow.with_driver ? 1 : 0,
      ],
    );

    await recalculateVehicleRating(tx, resRow.vehicle_id);

    const created = await tx.queryOne<FeedbackRow>(
      'SELECT * FROM feedbacks WHERE id = ? AND tenant_id = ?',
      [ins.insertId, PILOT_TENANT_ID],
    );
    return mapFeedbackRow(created!);
  });
}

const superAdminEditFeedbackSchema = z.object({
  id: z.number().int().positive(),
  rating: z.number().int().min(1).max(5),
  driverRating: z.number().int().min(1).max(5).optional().nullable(),
  comment: z.string().trim().min(1, 'Review comment is required.').max(1000),
});

export async function superAdminUpdateFeedback(
  adminUser: User,
  rawInput: unknown,
): Promise<Feedback> {
  if (adminUser.role !== 'super_admin') {
    throw new HttpError(403, 'Super Admin authority required to edit reviews.');
  }
  const parsed = superAdminEditFeedbackSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid review update.');
  }
  const input = parsed.data;
  const db = await getDb();

  return db.transaction(async (tx) => {
    const existing = await tx.queryOne<FeedbackRow>(
      'SELECT * FROM feedbacks WHERE id = ? AND tenant_id = ? FOR UPDATE',
      [input.id, PILOT_TENANT_ID],
    );
    if (!existing) throw new HttpError(404, 'Review not found.');

    await tx.execute(
      'UPDATE feedbacks SET rating = ?, driver_rating = ?, comment = ? WHERE id = ? AND tenant_id = ?',
      [
        input.rating,
        existing.with_driver ? (input.driverRating ?? existing.driver_rating ?? 5) : null,
        input.comment,
        input.id,
        PILOT_TENANT_ID,
      ],
    );
    await recalculateVehicleRating(tx, existing.vehicle_id);
    const updated = await tx.queryOne<FeedbackRow>(
      'SELECT * FROM feedbacks WHERE id = ? AND tenant_id = ?',
      [input.id, PILOT_TENANT_ID],
    );
    return mapFeedbackRow(updated!);
  });
}

export async function deleteFeedback(
  adminUser: User,
  feedbackId: number,
): Promise<void> {
  if (adminUser.role !== 'super_admin') {
    throw new HttpError(403, 'Super Admin authority required to delete reviews.');
  }
  const db = await getDb();
  await db.transaction(async (tx) => {
    const existing = await tx.queryOne<FeedbackRow>(
      'SELECT * FROM feedbacks WHERE id = ? AND tenant_id = ? FOR UPDATE',
      [feedbackId, PILOT_TENANT_ID],
    );
    if (!existing) throw new HttpError(404, 'Review not found.');
    await tx.execute('DELETE FROM feedbacks WHERE id = ? AND tenant_id = ?', [
      feedbackId,
      PILOT_TENANT_ID,
    ]);
    await recalculateVehicleRating(tx, existing.vehicle_id);
  });
}

const customerActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('verify_license'),
    userId: z.number().int().positive(),
    status: z.enum(['Verified', 'Pending', 'Rejected', 'Resubmission Requested']),
    verificationNotes: z.string().trim().max(500).optional(),
  }),
  z.object({
    action: z.literal('ban'),
    userId: z.number().int().positive(),
    banned: z.boolean(),
    banReason: z.string().trim().max(160).optional(),
    banRemarks: z.string().trim().max(500).optional(),
  }),
  z.object({
    action: z.literal('role'),
    userId: z.number().int().positive(),
    role: z.enum(['admin', 'customer']),
  }),
  z.object({
    action: z.literal('edit'),
    userId: z.number().int().positive(),
    first: z.string().trim().min(1, 'First name is required.').max(80),
    last: z.string().trim().min(1, 'Last name is required.').max(80),
    email: z.string().trim().email('Valid email is required.').max(200),
    phone: z.string().trim().min(4, 'Contact number is required.').max(40),
    license: z.string().trim().min(1, 'License/reference is required.').max(60),
    licenseExpiry: z.string().trim().max(20).optional().nullable(),
    licenseStatus: z.enum([
      'Verified',
      'Pending',
      'Rejected',
      'Resubmission Requested',
      'Not uploaded',
    ]),
    dob: z.string().trim().max(20).optional().nullable(),
    address: z.string().trim().max(300).optional().nullable(),
    role: z.enum(['admin', 'customer']),
    banned: z.boolean(),
    banReason: z.string().trim().max(160).optional().nullable(),
    banRemarks: z.string().trim().max(500).optional().nullable(),
  }),
]);

export async function adminUpdateCustomer(adminUser: User, rawInput: unknown): Promise<User> {
  if (!isAdminRole(adminUser.role)) {
    throw new HttpError(
      403,
      'Staff or Super Admin authority is required to manage verification reviews.',
    );
  }
  const parsed = customerActionSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid customer action.');
  }
  const input = parsed.data;
  if (input.action !== 'verify_license' && adminUser.role !== 'super_admin') {
    throw new HttpError(
      403,
      'Super Admin authority is required to manage account roles, bans, or profile edits.',
    );
  }
  if (input.userId === adminUser.id) {
    throw new HttpError(400, 'You cannot modify your own Super Admin role or ban status here.');
  }

  const db = await getDb();

  return db.transaction(async (tx) => {
    const target = await tx.queryOne<UserRow>(
      'SELECT * FROM users WHERE id = ? AND tenant_id = ? FOR UPDATE',
      [input.userId, PILOT_TENANT_ID],
    );
    if (!target) throw new HttpError(404, 'Account not found.');
    if (target.role === 'super_admin' || target.email.toLowerCase() === SUPER_ADMIN_EMAIL) {
      throw new HttpError(403, 'The Super Admin account cannot be modified or restricted.');
    }

    if (input.action === 'verify_license') {
      const nowIso = new Date().toISOString();
      const nextNotes = input.verificationNotes?.trim() || null;
      await tx.execute(
        'UPDATE users SET license_status = ?, verified = ?, verification_notes = ?, verified_at = ? WHERE id = ? AND tenant_id = ?',
        [
          input.status,
          input.status === 'Verified' ? 1 : 0,
          nextNotes,
          input.status === 'Verified' ? nowIso : null,
          input.userId,
          PILOT_TENANT_ID,
        ],
      );
      const isOwnerTarget = target.role === 'admin';
      const titleMap: Record<typeof input.status, string> = {
        Verified: 'Driver verification approved',
        Pending: 'Verification status set to Pending',
        Rejected: 'Driver verification rejected',
        'Resubmission Requested': 'Document resubmission requested',
      };
      const messageMap: Record<typeof input.status, string> = {
        Verified: isOwnerTarget
          ? 'Your LTO license and ID have been approved. Your Owner Portal actions are now unlocked.'
          : 'Your LTO license and government ID are verified. You are cleared for vehicle pickup.',
        Pending: 'Your verification documents are under review.',
        Rejected:
          nextNotes ||
          'Your submitted verification documents were rejected. Contact support or update your profile.',
        'Resubmission Requested':
          nextNotes ||
          'Please upload clearer photos of your LTO driver’s license and valid government ID in Profile.',
      };
      await createNotification(tx, {
        recipientRole: isOwnerTarget ? 'admin' : 'customer',
        recipientUserId: input.userId,
        title: titleMap[input.status],
        message: messageMap[input.status],
        reason: nextNotes || undefined,
        kind:
          input.status === 'Rejected' || input.status === 'Resubmission Requested'
            ? 'rejected'
            : 'license',
        link: isOwnerTarget ? '/admin?tab=account' : '/profile',
      });
    } else if (input.action === 'ban') {
      await tx.execute(
        'UPDATE users SET banned = ?, ban_reason = ?, ban_remarks = ? WHERE id = ? AND tenant_id = ?',
        [
          input.banned ? 1 : 0,
          input.banned ? input.banReason || 'Policy violation' : null,
          input.banned ? input.banRemarks || null : null,
          input.userId,
          PILOT_TENANT_ID,
        ],
      );
      await createNotification(tx, {
        recipientRole: target.role === 'admin' ? 'admin' : 'customer',
        recipientUserId: input.userId,
        title: input.banned ? 'Account restricted by Super Admin' : 'Account access restored',
        message: input.banned
          ? `Your account has been restricted (${input.banReason || 'Policy violation'}).`
          : 'Your VeloRent account restriction has been lifted by the Super Admin.',
        reason: input.banned ? input.banRemarks || input.banReason : undefined,
        kind: 'info',
        link: target.role === 'admin' ? '/admin' : '/profile',
      });
    } else if (input.action === 'role') {
      const nextVerified = target.license_status === 'Verified' ? 1 : 0;
      await tx.execute('UPDATE users SET role = ?, verified = ? WHERE id = ? AND tenant_id = ?', [
        input.role,
        nextVerified,
        input.userId,
        PILOT_TENANT_ID,
      ]);
      await createNotification(tx, {
        recipientRole: input.role === 'admin' ? 'admin' : 'customer',
        recipientUserId: input.userId,
        title:
          input.role === 'admin'
            ? `${target.first} ${target.last} promoted to Car Owner`
            : 'Account role updated to Customer',
        message:
          input.role === 'admin'
            ? `${target.email} now has Car Owner Portal access granted by the Super Admin.${nextVerified ? '' : ' Complete LTO license approval to unlock all owner actions.'}`
            : 'Your account role has been updated to Customer by the Super Admin.',
        kind: 'info',
        link: input.role === 'admin' ? '/admin' : '/profile',
      });
    } else if (input.action === 'edit') {
      const emailError = validateEmailWithDomainCheck(input.email);
      if (emailError) {
        throw new HttpError(400, emailError);
      }
      const phoneError = validatePhoneNumber(input.phone);
      if (phoneError) {
        throw new HttpError(400, phoneError);
      }
      const emailLower = input.email.toLowerCase();
      const dupEmail = await tx.queryOne<{ id: number }>(
        'SELECT id FROM users WHERE tenant_id = ? AND LOWER(email) = ? AND id <> ?',
        [PILOT_TENANT_ID, emailLower, input.userId],
      );
      if (dupEmail) {
        throw new HttpError(409, 'Another account is already using that email address.');
      }
      const cleanEditedLic = input.license.trim().toUpperCase();
      await assertUniqueUserLicense(tx, cleanEditedLic, input.userId);
      await tx.execute(
        `UPDATE users
         SET first = ?, last = ?, email = ?, phone = ?, license = ?, license_expiry = ?, license_status = ?, dob = ?, address = ?, role = ?, verified = ?, banned = ?, ban_reason = ?, ban_remarks = ?
         WHERE id = ? AND tenant_id = ?`,
        [
          input.first,
          input.last,
          emailLower,
          input.phone,
          cleanEditedLic,
          input.licenseExpiry || null,
          input.licenseStatus,
          input.dob || null,
          input.address || null,
          input.role,
          input.licenseStatus === 'Verified' ? 1 : 0,
          input.banned ? 1 : 0,
          input.banned ? input.banReason || 'Policy violation' : null,
          input.banned ? input.banRemarks || null : null,
          input.userId,
          PILOT_TENANT_ID,
        ],
      );
      if (
        input.licenseStatus !== target.license_status &&
        input.licenseStatus !== 'Not uploaded'
      ) {
        const isOwnerTarget = input.role === 'admin';
        const statusTitleMap: Record<
          Exclude<typeof input.licenseStatus, 'Not uploaded'>,
          string
        > = {
          Verified: 'Driver verification approved',
          Pending: 'Verification status set to Pending',
          Rejected: 'Driver verification rejected',
          'Resubmission Requested': 'Document resubmission requested',
        };
        const statusMsgMap: Record<
          Exclude<typeof input.licenseStatus, 'Not uploaded'>,
          string
        > = {
          Verified: isOwnerTarget
            ? 'Your LTO license and ID have been approved. Your Owner Portal actions are now unlocked.'
            : 'Your LTO license and government ID are verified. You are cleared for vehicle pickup.',
          Pending: 'Your verification documents are under review.',
          Rejected:
            'Your submitted verification documents were rejected. Please update your details or contact support.',
          'Resubmission Requested':
            'Please upload clearer photos of your LTO driver’s license and valid government ID.',
        };
        await createNotification(tx, {
          recipientRole: isOwnerTarget ? 'admin' : 'customer',
          recipientUserId: input.userId,
          title: statusTitleMap[input.licenseStatus],
          message: statusMsgMap[input.licenseStatus],
          kind:
            input.licenseStatus === 'Rejected' ||
            input.licenseStatus === 'Resubmission Requested'
              ? 'rejected'
              : 'license',
          link: isOwnerTarget ? '/admin?tab=account' : '/profile',
        });
      }
    }

    const updated = await tx.queryOne<UserRow>(
      'SELECT * FROM users WHERE id = ? AND tenant_id = ?',
      [input.userId, PILOT_TENANT_ID],
    );
    return mapUserRowToDTO(updated!);
  });
}

export async function deleteUserAccount(
  adminUser: User,
  targetUserId: number,
): Promise<void> {
  if (adminUser.role !== 'super_admin') {
    throw new HttpError(403, 'Super Admin authority required to delete user accounts.');
  }
  if (targetUserId === adminUser.id) {
    throw new HttpError(400, 'You cannot delete your own Super Admin account.');
  }
  const db = await getDb();
  await db.transaction(async (tx) => {
    const target = await tx.queryOne<UserRow>(
      'SELECT * FROM users WHERE id = ? AND tenant_id = ? FOR UPDATE',
      [targetUserId, PILOT_TENANT_ID],
    );
    if (!target) throw new HttpError(404, 'Account not found.');
    if (target.role === 'super_admin' || target.email.toLowerCase() === SUPER_ADMIN_EMAIL) {
      throw new HttpError(403, 'The Super Admin account cannot be deleted.');
    }

    const impactedVehicles = await tx.query<{ vehicle_id: number }>(
      'SELECT DISTINCT vehicle_id FROM feedbacks WHERE user_id = ? AND tenant_id = ?',
      [targetUserId, PILOT_TENANT_ID],
    );

    await tx.execute('DELETE FROM private_documents WHERE user_id = ? AND tenant_id = ?', [
      targetUserId,
      PILOT_TENANT_ID,
    ]);
    await tx.execute('DELETE FROM auth_tokens WHERE user_id = ? AND tenant_id = ?', [
      targetUserId,
      PILOT_TENANT_ID,
    ]);
    await tx.execute(
      'DELETE FROM vehicle_inspections WHERE tenant_id = ? AND (reservation_id IN (SELECT id FROM reservations WHERE user_id = ? AND tenant_id = ?) OR reservation_id IN (SELECT r.id FROM reservations r INNER JOIN vehicles v ON v.id = r.vehicle_id AND v.tenant_id = r.tenant_id WHERE v.owner_id = ? AND r.tenant_id = ?))',
      [PILOT_TENANT_ID, targetUserId, PILOT_TENANT_ID, targetUserId, PILOT_TENANT_ID],
    );
    await tx.execute(
      'DELETE FROM rental_agreements WHERE tenant_id = ? AND (signer_user_id = ? OR reservation_id IN (SELECT id FROM reservations WHERE user_id = ? AND tenant_id = ?) OR reservation_id IN (SELECT r.id FROM reservations r INNER JOIN vehicles v ON v.id = r.vehicle_id AND v.tenant_id = r.tenant_id WHERE v.owner_id = ? AND r.tenant_id = ?))',
      [PILOT_TENANT_ID, targetUserId, targetUserId, PILOT_TENANT_ID, targetUserId, PILOT_TENANT_ID],
    );
    await tx.execute(
      'DELETE FROM feedbacks WHERE tenant_id = ? AND (user_id = ? OR vehicle_id IN (SELECT id FROM vehicles WHERE owner_id = ? AND tenant_id = ?) OR reservation_id IN (SELECT id FROM reservations WHERE user_id = ? AND tenant_id = ?))',
      [PILOT_TENANT_ID, targetUserId, targetUserId, PILOT_TENANT_ID, targetUserId, PILOT_TENANT_ID],
    );
    await tx.execute(
      'DELETE FROM payments WHERE tenant_id = ? AND (user_id = ? OR res_id IN (SELECT r.id FROM reservations r INNER JOIN vehicles v ON v.id = r.vehicle_id AND v.tenant_id = r.tenant_id WHERE v.owner_id = ? AND r.tenant_id = ?) OR res_id IN (SELECT id FROM reservations WHERE user_id = ? AND tenant_id = ?))',
      [PILOT_TENANT_ID, targetUserId, targetUserId, PILOT_TENANT_ID, targetUserId, PILOT_TENANT_ID],
    );
    await tx.execute(
      'DELETE FROM reservations WHERE tenant_id = ? AND (user_id = ? OR vehicle_id IN (SELECT id FROM vehicles WHERE owner_id = ? AND tenant_id = ?))',
      [PILOT_TENANT_ID, targetUserId, targetUserId, PILOT_TENANT_ID],
    );
    await tx.execute('DELETE FROM vehicles WHERE owner_id = ? AND tenant_id = ?', [
      targetUserId,
      PILOT_TENANT_ID,
    ]);
    await tx.execute('DELETE FROM notifications WHERE recipient_user_id = ? AND tenant_id = ?', [
      targetUserId,
      PILOT_TENANT_ID,
    ]);
    await tx.execute('DELETE FROM sessions WHERE user_id = ? AND tenant_id = ?', [
      targetUserId,
      PILOT_TENANT_ID,
    ]);
    await tx.execute('DELETE FROM users WHERE id = ? AND tenant_id = ?', [
      targetUserId,
      PILOT_TENANT_ID,
    ]);

    for (const row of impactedVehicles) {
      const stillExists = await tx.queryOne<{ id: number }>(
        'SELECT id FROM vehicles WHERE id = ? AND tenant_id = ?',
        [row.vehicle_id, PILOT_TENANT_ID],
      );
      if (stillExists) {
        await recalculateVehicleRating(tx, Number(row.vehicle_id));
      }
    }
  });
}

export async function markNotificationRead(
  currentUser: User,
  notifId?: string,
  markAll = false,
): Promise<void> {
  const db = await getDb();
  if (markAll) {
    if (currentUser.role === 'super_admin') {
      await db.execute(
        "UPDATE notifications SET is_read = 1 WHERE tenant_id = ? AND recipient_role = 'admin' AND (recipient_user_id IS NULL OR recipient_user_id = ?)",
        [PILOT_TENANT_ID, currentUser.id],
      );
    } else if (currentUser.role === 'admin') {
      await db.execute(
        'UPDATE notifications SET is_read = 1 WHERE tenant_id = ? AND recipient_user_id = ?',
        [PILOT_TENANT_ID, currentUser.id],
      );
    } else {
      await db.execute(
        "UPDATE notifications SET is_read = 1 WHERE tenant_id = ? AND recipient_role = 'customer' AND recipient_user_id = ?",
        [PILOT_TENANT_ID, currentUser.id],
      );
    }
    return;
  }

  if (!notifId) return;
  if (currentUser.role === 'super_admin') {
    await db.execute(
      "UPDATE notifications SET is_read = 1 WHERE id = ? AND tenant_id = ? AND recipient_role = 'admin' AND (recipient_user_id IS NULL OR recipient_user_id = ?)",
      [notifId, PILOT_TENANT_ID, currentUser.id],
    );
  } else if (currentUser.role === 'admin') {
    await db.execute(
      'UPDATE notifications SET is_read = 1 WHERE id = ? AND tenant_id = ? AND recipient_user_id = ?',
      [notifId, PILOT_TENANT_ID, currentUser.id],
    );
  } else {
    await db.execute(
      "UPDATE notifications SET is_read = 1 WHERE id = ? AND tenant_id = ? AND recipient_role = 'customer' AND recipient_user_id = ?",
      [notifId, PILOT_TENANT_ID, currentUser.id],
    );
  }
}

export async function resetDatabaseRecords(
  adminUser: User,
  _scope: 'bookings' | 'all',
): Promise<{ deletedCount: number }> {
  if (!isAdminRole(adminUser.role)) {
    throw new HttpError(403, 'Owner/Admin permission required.');
  }
  assertOwnerLtoVerified(adminUser);
  const db = await getDb();

  return db.transaction(async (tx) => {
    if (adminUser.role === 'super_admin') {
      const insp = await tx.execute('DELETE FROM vehicle_inspections WHERE tenant_id = ?', [
        PILOT_TENANT_ID,
      ]);
      const agr = await tx.execute('DELETE FROM rental_agreements WHERE tenant_id = ?', [
        PILOT_TENANT_ID,
      ]);
      const fb = await tx.execute('DELETE FROM feedbacks WHERE tenant_id = ?', [PILOT_TENANT_ID]);
      const pay = await tx.execute('DELETE FROM payments WHERE tenant_id = ?', [PILOT_TENANT_ID]);
      const res = await tx.execute('DELETE FROM reservations WHERE tenant_id = ?', [PILOT_TENANT_ID]);
      const ntf = await tx.execute('DELETE FROM notifications WHERE tenant_id = ?', [
        PILOT_TENANT_ID,
      ]);
      const upd = await tx.execute(
        "UPDATE vehicles SET blocked_dates_json = '[]', rating = 5.0 WHERE tenant_id = ?",
        [PILOT_TENANT_ID],
      );
      return {
        deletedCount:
          insp.affectedRows +
          agr.affectedRows +
          fb.affectedRows +
          pay.affectedRows +
          res.affectedRows +
          ntf.affectedRows +
          upd.affectedRows,
      };
    }

    let deletedCount = 0;

    const insp = await tx.execute(
      'DELETE FROM vehicle_inspections WHERE tenant_id = ? AND reservation_id IN (SELECT r.id FROM reservations r INNER JOIN vehicles v ON v.id = r.vehicle_id AND v.tenant_id = r.tenant_id WHERE v.owner_id = ? AND r.tenant_id = ?)',
      [PILOT_TENANT_ID, adminUser.id, PILOT_TENANT_ID],
    );
    const agr = await tx.execute(
      'DELETE FROM rental_agreements WHERE tenant_id = ? AND reservation_id IN (SELECT r.id FROM reservations r INNER JOIN vehicles v ON v.id = r.vehicle_id AND v.tenant_id = r.tenant_id WHERE v.owner_id = ? AND r.tenant_id = ?)',
      [PILOT_TENANT_ID, adminUser.id, PILOT_TENANT_ID],
    );
    const fb = await tx.execute(
      'DELETE FROM feedbacks WHERE tenant_id = ? AND vehicle_id IN (SELECT id FROM vehicles WHERE owner_id = ? AND tenant_id = ?)',
      [PILOT_TENANT_ID, adminUser.id, PILOT_TENANT_ID],
    );
    const pay = await tx.execute(
      'DELETE FROM payments WHERE tenant_id = ? AND res_id IN (SELECT r.id FROM reservations r INNER JOIN vehicles v ON v.id = r.vehicle_id AND v.tenant_id = r.tenant_id WHERE v.owner_id = ? AND r.tenant_id = ?)',
      [PILOT_TENANT_ID, adminUser.id, PILOT_TENANT_ID],
    );
    const res = await tx.execute(
      'DELETE FROM reservations WHERE tenant_id = ? AND vehicle_id IN (SELECT id FROM vehicles WHERE owner_id = ? AND tenant_id = ?)',
      [PILOT_TENANT_ID, adminUser.id, PILOT_TENANT_ID],
    );
    const ntf = await tx.execute(
      "DELETE FROM notifications WHERE tenant_id = ? AND recipient_role = 'admin' AND recipient_user_id = ?",
      [PILOT_TENANT_ID, adminUser.id],
    );
    const upd = await tx.execute(
      "UPDATE vehicles SET blocked_dates_json = '[]' WHERE owner_id = ? AND tenant_id = ?",
      [adminUser.id, PILOT_TENANT_ID],
    );

    deletedCount +=
      insp.affectedRows +
      agr.affectedRows +
      fb.affectedRows +
      pay.affectedRows +
      res.affectedRows +
      ntf.affectedRows +
      upd.affectedRows;
    return { deletedCount };
  });
}

// ---------------------------------------------------------------------------
// Pilot MVP: Availability Check Endpoint
// ---------------------------------------------------------------------------

export interface AvailabilityCheckResult {
  available: boolean;
  reason?: string;
  days: number;
  rate: number;
  driverRate: number;
  driverFeeTotal: number;
  total: number;
}

export async function checkVehicleAvailability(params: {
  vehicleId: number;
  start: string;
  end: string;
  withDriver?: boolean;
}): Promise<AvailabilityCheckResult> {
  if (!Number.isInteger(params.vehicleId) || params.vehicleId <= 0) {
    throw new HttpError(400, 'Valid vehicleId is required.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(params.start) || !/^\d{4}-\d{2}-\d{2}$/.test(params.end)) {
    throw new HttpError(400, 'Valid start and end dates (YYYY-MM-DD) are required.');
  }
  const today = getTodayISO();
  const maxDate = getOneYearLaterISO();
  if (params.start < today) {
    throw new HttpError(400, 'Pick-up date cannot be in the past.');
  }
  if (params.end < params.start) {
    throw new HttpError(400, 'Return date must be on or after the pick-up date.');
  }
  if (params.start > maxDate || params.end > maxDate) {
    throw new HttpError(400, `Booking dates can only be scheduled up to 1 year in advance (through ${maxDate}).`);
  }

  const db = await getDb();
  const veh = await db.queryOne<VehicleRow>(
    'SELECT * FROM vehicles WHERE id = ? AND tenant_id = ?',
    [params.vehicleId, PILOT_TENANT_ID],
  );
  if (!veh) {
    throw new HttpError(404, 'Vehicle not found.');
  }

  const pricing = calculateRentalPrice({
    start: params.start,
    end: params.end,
    rate: Number(veh.rate),
    driverRate: Number(veh.driver_rate),
    withDriverAvailable: Boolean(veh.with_driver_available),
    withDriver: Boolean(params.withDriver),
  });

  if (veh.available !== 'Available') {
    return {
      available: false,
      reason: 'This vehicle is currently marked unavailable by its owner.',
      days: pricing.days,
      rate: pricing.dailyRate,
      driverRate: pricing.driverDailyRate,
      driverFeeTotal: pricing.driverFeeTotal,
      total: pricing.total,
    };
  }

  const blockedDates = safeParseStringArray(veh.blocked_dates_json);
  if (blockedDates.some((d) => d >= params.start && d <= params.end)) {
    return {
      available: false,
      reason: 'Selected dates overlap with owner-blocked maintenance dates.',
      days: pricing.days,
      rate: pricing.dailyRate,
      driverRate: pricing.driverDailyRate,
      driverFeeTotal: pricing.driverFeeTotal,
      total: pricing.total,
    };
  }

  const conflict = await db.queryOne<{ id: number }>(
    `SELECT id FROM reservations
     WHERE tenant_id = ?
       AND vehicle_id = ?
       AND status IN ('Pending', 'Unconfirmed', 'Approved', 'Ongoing', 'Cancel Requested')
       AND start_date <= ?
       AND end_date >= ?
     LIMIT 1`,
    [PILOT_TENANT_ID, params.vehicleId, params.end, params.start],
  );
  if (conflict) {
    return {
      available: false,
      reason: 'Selected dates overlap with another active reservation for this vehicle.',
      days: pricing.days,
      rate: pricing.dailyRate,
      driverRate: pricing.driverDailyRate,
      driverFeeTotal: pricing.driverFeeTotal,
      total: pricing.total,
    };
  }

  return {
    available: true,
    days: pricing.days,
    rate: pricing.dailyRate,
    driverRate: pricing.driverDailyRate,
    driverFeeTotal: pricing.driverFeeTotal,
    total: pricing.total,
  };
}

// ---------------------------------------------------------------------------
// Pilot MVP: Email Verification & Password Reset
// ---------------------------------------------------------------------------

function hashAuthCode(rawCode: string): string {
  return crypto.createHash('sha256').update(rawCode.trim().toUpperCase()).digest('hex');
}

export async function requestEmailVerification(
  currentUser: User,
): Promise<{ sent: boolean; sandboxCode?: string }> {
  const db = await getDb();
  const code = String(crypto.randomInt(100000, 999999));
  const tokenHash = hashAuthCode(code);
  const nowIso = new Date().toISOString();
  const expiresAt = Date.now() + 30 * 60 * 1000;

  await db.execute(
    "DELETE FROM auth_tokens WHERE user_id = ? AND tenant_id = ? AND purpose = 'verify_email'",
    [currentUser.id, PILOT_TENANT_ID],
  );
  await db.execute(
    `INSERT INTO auth_tokens (token_hash, tenant_id, user_id, purpose, expires_at, created_at)
     VALUES (?, ?, ?, 'verify_email', ?, ?)`,
    [tokenHash, PILOT_TENANT_ID, currentUser.id, expiresAt, nowIso],
  );

  console.info(`[VeloRent Mail] Email verification code for ${currentUser.email}: ${code}`);
  const isProdWithMailer = process.env.NODE_ENV === 'production' && Boolean(process.env.SMTP_HOST);
  return isProdWithMailer ? { sent: true } : { sent: true, sandboxCode: code };
}

export async function verifyEmailCode(currentUser: User, code: string): Promise<User> {
  const clean = code.trim();
  if (!clean) {
    throw new HttpError(400, 'Verification code is required.');
  }
  const db = await getDb();
  const tokenHash = hashAuthCode(clean);
  return db.transaction(async (tx) => {
    const row = await tx.queryOne<{ token_hash: string; expires_at: number; used_at: string | null }>(
      "SELECT token_hash, expires_at, used_at FROM auth_tokens WHERE token_hash = ? AND user_id = ? AND tenant_id = ? AND purpose = 'verify_email'",
      [tokenHash, currentUser.id, PILOT_TENANT_ID],
    );
    if (!row || row.used_at) {
      throw new HttpError(400, 'Invalid or already used verification code.');
    }
    if (Number(row.expires_at) < Date.now()) {
      throw new HttpError(400, 'Verification code has expired. Please request a new one.');
    }
    const nowIso = new Date().toISOString();
    await tx.execute('UPDATE auth_tokens SET used_at = ? WHERE token_hash = ? AND tenant_id = ?', [
      nowIso,
      tokenHash,
      PILOT_TENANT_ID,
    ]);
    await tx.execute('UPDATE users SET email_verified = 1 WHERE id = ? AND tenant_id = ?', [
      currentUser.id,
      PILOT_TENANT_ID,
    ]);
    await createNotification(tx, {
      recipientRole: isAdminRole(currentUser.role) ? 'admin' : 'customer',
      recipientUserId: currentUser.id,
      title: 'Email address verified',
      message: `Your email (${currentUser.email}) is now verified for booking alerts and account recovery.`,
      kind: 'license',
      link: isAdminRole(currentUser.role) ? '/admin?tab=account' : '/profile',
    });
    const updated = await tx.queryOne<UserRow>(
      'SELECT * FROM users WHERE id = ? AND tenant_id = ?',
      [currentUser.id, PILOT_TENANT_ID],
    );
    const [dto] = await attachDocumentFlags(tx, [mapUserRowToDTO(updated!)]);
    return dto;
  });
}

export async function requestPasswordReset(
  email: string,
  clientIp = 'unknown',
): Promise<{ ok: true; message: string }> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) {
    throw new HttpError(400, 'Please enter your registered email address.');
  }
  const db = await getDb();
  const limit = await checkAndIncrementRateLimit(
    db,
    `pw_reset_req:${clientIp}:${cleanEmail}`,
    5,
    15 * 60_000,
    15 * 60_000,
  );
  if (!limit.allowed) {
    throw new HttpError(
      429,
      `Too many password reset requests. Please try again in ${limit.retryAfterSeconds} seconds.`,
    );
  }
  const userRow = await db.queryOne<UserRow>(
    'SELECT * FROM users WHERE LOWER(email) = ? AND tenant_id = ?',
    [cleanEmail, PILOT_TENANT_ID],
  );
  if (userRow) {
    const code = crypto.randomBytes(4).toString('hex').toUpperCase();
    const tokenHash = hashAuthCode(code);
    const nowIso = new Date().toISOString();
    const expiresAt = Date.now() + 15 * 60 * 1000;
    await db.execute(
      "DELETE FROM auth_tokens WHERE user_id = ? AND tenant_id = ? AND purpose = 'reset_password'",
      [userRow.id, PILOT_TENANT_ID],
    );
    await db.execute(
      `INSERT INTO auth_tokens (token_hash, tenant_id, user_id, purpose, expires_at, created_at)
       VALUES (?, ?, ?, 'reset_password', ?, ?)`,
      [tokenHash, PILOT_TENANT_ID, userRow.id, expiresAt, nowIso],
    );
    console.info(`[VeloRent Mail] Password reset code for ${userRow.email}: ${code}`);
  }
  return {
    ok: true,
    message: 'If an account matches that email, a password reset code has been sent.',
  };
}

export async function confirmPasswordReset(
  rawInput: unknown,
  clientIp = 'unknown',
): Promise<void> {
  const schema = z.object({
    email: z.string().trim().email('Valid email is required.'),
    code: z.string().trim().min(4, 'Reset code is required.').max(64),
    newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128),
  });
  const parsed = schema.safeParse(rawInput);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid password reset request.');
  }
  const { email, code, newPassword } = parsed.data;
  const emailLower = email.toLowerCase();
  const db = await getDb();
  const limit = await checkAndIncrementRateLimit(
    db,
    `pw_reset_confirm:${clientIp}:${emailLower}`,
    5,
    15 * 60_000,
    15 * 60_000,
  );
  if (!limit.allowed) {
    throw new HttpError(
      429,
      `Too many reset verification attempts. Please wait ${limit.retryAfterSeconds} seconds.`,
    );
  }
  const userRow = await db.queryOne<UserRow>(
    'SELECT * FROM users WHERE LOWER(email) = ? AND tenant_id = ?',
    [emailLower, PILOT_TENANT_ID],
  );
  if (!userRow) {
    throw new HttpError(400, 'Invalid email or reset code.');
  }
  const tokenHash = hashAuthCode(code);
  await db.transaction(async (tx) => {
    const tok = await tx.queryOne<{ token_hash: string; expires_at: number; used_at: string | null }>(
      "SELECT token_hash, expires_at, used_at FROM auth_tokens WHERE token_hash = ? AND user_id = ? AND tenant_id = ? AND purpose = 'reset_password'",
      [tokenHash, userRow.id, PILOT_TENANT_ID],
    );
    if (!tok || tok.used_at || Number(tok.expires_at) < Date.now()) {
      throw new HttpError(400, 'Invalid or expired reset code.');
    }
    const nextHash = hashPassword(newPassword);
    await tx.execute('UPDATE auth_tokens SET used_at = ? WHERE token_hash = ? AND tenant_id = ?', [
      new Date().toISOString(),
      tokenHash,
      PILOT_TENANT_ID,
    ]);
    await tx.execute('UPDATE users SET password_hash = ? WHERE id = ? AND tenant_id = ?', [
      nextHash,
      userRow.id,
      PILOT_TENANT_ID,
    ]);
    await tx.execute('DELETE FROM sessions WHERE user_id = ? AND tenant_id = ?', [
      userRow.id,
      PILOT_TENANT_ID,
    ]);
  });
}

// ---------------------------------------------------------------------------
// Pilot MVP: Private Document Signed Expiring URLs, Access Audit Log & RA 10173 Deletion
// ---------------------------------------------------------------------------

async function assertCanAccessUserDocs(
  tx: TxClient,
  requester: User,
  targetUserId: number,
): Promise<void> {
  if (requester.id === targetUserId || requester.role === 'super_admin') {
    return;
  }
  if (requester.role === 'admin') {
    assertOwnerLtoVerified(requester);
    const linked = await tx.queryOne<{ id: number }>(
      `SELECT r.id FROM reservations r
       INNER JOIN vehicles v ON v.id = r.vehicle_id AND v.tenant_id = r.tenant_id
       WHERE r.tenant_id = ?
         AND r.user_id = ?
         AND v.owner_id = ?
         AND r.status IN ('Pending', 'Unconfirmed', 'Approved', 'Ongoing', 'Cancel Requested')
       LIMIT 1`,
      [PILOT_TENANT_ID, targetUserId, requester.id],
    );
    if (linked) return;
  }
  throw new HttpError(403, 'You are not authorized to access this user’s verification documents.');
}

export async function issueSignedDocumentUrl(
  requester: User,
  targetUserId: number,
  docType: 'license' | 'gov_id',
): Promise<{ url: string; expiresAt: string }> {
  const db = await getDb();
  return db.transaction(async (tx) => {
    await assertCanAccessUserDocs(tx, requester, targetUserId);
    const doc = await tx.queryOne<{ id: number }>(
      'SELECT id FROM private_documents WHERE user_id = ? AND doc_type = ? AND tenant_id = ?',
      [targetUserId, docType, PILOT_TENANT_ID],
    );
    let hasLegacy = false;
    if (!doc && docType === 'license') {
      const legacy = await tx.queryOne<{ license_data_url: string | null }>(
        'SELECT license_data_url FROM users WHERE id = ? AND tenant_id = ?',
        [targetUserId, PILOT_TENANT_ID],
      );
      hasLegacy = Boolean(legacy?.license_data_url);
    }
    if (!doc && !hasLegacy) {
      throw new HttpError(404, 'Requested verification document has not been uploaded.');
    }

    const expMs = Date.now() + 120_000; // 2-minute expiring URL
    const token = createSignedDocumentToken({
      userId: targetUserId,
      docType,
      requesterId: requester.id,
      exp: expMs,
    });

    await tx.execute(
      `INSERT INTO document_access_logs
       (tenant_id, target_user_id, doc_type, accessed_by_user_id, accessed_by_email, accessed_by_role, action, accessed_at)
       VALUES (?, ?, ?, ?, ?, ?, 'issued_signed_url', ?)`,
      [
        PILOT_TENANT_ID,
        targetUserId,
        docType,
        requester.id,
        requester.email,
        requester.role,
        new Date().toISOString(),
      ],
    );

    return {
      url: `/api/documents?action=view&token=${encodeURIComponent(token)}`,
      expiresAt: new Date(expMs).toISOString(),
    };
  });
}

export async function accessDocumentBySignedToken(
  requester: User,
  token: string,
): Promise<{ dataUrl: string; fileName: string; contentType: string; buffer: Buffer }> {
  const payload = verifySignedDocumentToken(token);
  if (!payload) {
    throw new HttpError(401, 'Signed document link is invalid or has expired.');
  }
  if (payload.requesterId !== requester.id) {
    throw new HttpError(403, 'Signed document link does not belong to the active user session.');
  }

  const db = await getDb();
  return db.transaction(async (tx) => {
    await assertCanAccessUserDocs(tx, requester, payload.userId);
    const row = await tx.queryOne<{ encrypted_data: string; file_name: string | null }>(
      'SELECT encrypted_data, file_name FROM private_documents WHERE user_id = ? AND doc_type = ? AND tenant_id = ?',
      [payload.userId, payload.docType, PILOT_TENANT_ID],
    );

    let dataUrl: string | null = null;
    let fileName = row?.file_name || `${payload.docType}.jpg`;

    if (row) {
      dataUrl = decryptDocumentPayload(row.encrypted_data);
    } else if (payload.docType === 'license') {
      const legacy = await tx.queryOne<{ license_data_url: string | null; license_file_name: string | null }>(
        'SELECT license_data_url, license_file_name FROM users WHERE id = ? AND tenant_id = ?',
        [payload.userId, PILOT_TENANT_ID],
      );
      if (legacy?.license_data_url) {
        dataUrl = legacy.license_data_url;
        fileName = legacy.license_file_name || fileName;
      }
    }

    if (!dataUrl) {
      throw new HttpError(404, 'Verification document could not be decrypted or found.');
    }

    await tx.execute(
      `INSERT INTO document_access_logs
       (tenant_id, target_user_id, doc_type, accessed_by_user_id, accessed_by_email, accessed_by_role, action, accessed_at)
       VALUES (?, ?, ?, ?, ?, ?, 'viewed_document', ?)`,
      [
        PILOT_TENANT_ID,
        payload.userId,
        payload.docType,
        requester.id,
        requester.email,
        requester.role,
        new Date().toISOString(),
      ],
    );

    const match = /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/i.exec(dataUrl);
    if (!match) {
      throw new HttpError(415, 'Stored document format is unsupported.');
    }
    return {
      dataUrl,
      fileName,
      contentType: match[1],
      buffer: Buffer.from(match[2], 'base64'),
    };
  });
}

export async function deleteOwnAccount(currentUser: User, confirmEmail: string): Promise<void> {
  if (currentUser.role === 'super_admin' || currentUser.email.toLowerCase() === SUPER_ADMIN_EMAIL) {
    throw new HttpError(403, 'The Super Admin account cannot be self-deleted.');
  }
  if (confirmEmail.trim().toLowerCase() !== currentUser.email.toLowerCase()) {
    throw new HttpError(400, 'Confirmation email does not match your account email.');
  }
  const db = await getDb();
  await db.transaction(async (tx) => {
    const activeBooking = await tx.queryOne<{ id: number }>(
      `SELECT id FROM reservations
       WHERE tenant_id = ? AND user_id = ? AND status IN ('Pending', 'Unconfirmed', 'Approved', 'Ongoing', 'Cancel Requested')
       LIMIT 1`,
      [PILOT_TENANT_ID, currentUser.id],
    );
    if (activeBooking) {
      throw new HttpError(
        409,
        'Cannot delete your account while you have active or ongoing reservations.',
      );
    }
    const activeHostedBooking = await tx.queryOne<{ id: number }>(
      `SELECT r.id FROM reservations r
       INNER JOIN vehicles v ON v.id = r.vehicle_id AND v.tenant_id = r.tenant_id
       WHERE r.tenant_id = ? AND v.owner_id = ? AND r.status IN ('Pending', 'Unconfirmed', 'Approved', 'Ongoing', 'Cancel Requested')
       LIMIT 1`,
      [PILOT_TENANT_ID, currentUser.id],
    );
    if (activeHostedBooking) {
      throw new HttpError(
        409,
        'Cannot delete your account while your listed vehicles have active reservations.',
      );
    }

    await tx.execute(
      `INSERT INTO document_access_logs
       (tenant_id, target_user_id, doc_type, accessed_by_user_id, accessed_by_email, accessed_by_role, action, accessed_at)
       VALUES (?, ?, 'license', ?, ?, ?, 'deleted_by_user_request', ?)`,
      [
        PILOT_TENANT_ID,
        currentUser.id,
        currentUser.id,
        currentUser.email,
        currentUser.role,
        new Date().toISOString(),
      ],
    );

    await tx.execute('DELETE FROM private_documents WHERE user_id = ? AND tenant_id = ?', [
      currentUser.id,
      PILOT_TENANT_ID,
    ]);
    await tx.execute('DELETE FROM auth_tokens WHERE user_id = ? AND tenant_id = ?', [
      currentUser.id,
      PILOT_TENANT_ID,
    ]);
    await tx.execute(
      'DELETE FROM vehicle_inspections WHERE tenant_id = ? AND reservation_id IN (SELECT id FROM reservations WHERE user_id = ? AND tenant_id = ?)',
      [PILOT_TENANT_ID, currentUser.id, PILOT_TENANT_ID],
    );
    await tx.execute(
      'DELETE FROM rental_agreements WHERE tenant_id = ? AND (signer_user_id = ? OR reservation_id IN (SELECT id FROM reservations WHERE user_id = ? AND tenant_id = ?))',
      [PILOT_TENANT_ID, currentUser.id, currentUser.id, PILOT_TENANT_ID],
    );
    await tx.execute('DELETE FROM feedbacks WHERE user_id = ? AND tenant_id = ?', [
      currentUser.id,
      PILOT_TENANT_ID,
    ]);
    await tx.execute('DELETE FROM payments WHERE user_id = ? AND tenant_id = ?', [
      currentUser.id,
      PILOT_TENANT_ID,
    ]);
    await tx.execute('DELETE FROM reservations WHERE user_id = ? AND tenant_id = ?', [
      currentUser.id,
      PILOT_TENANT_ID,
    ]);
    await tx.execute('DELETE FROM vehicles WHERE owner_id = ? AND tenant_id = ?', [
      currentUser.id,
      PILOT_TENANT_ID,
    ]);
    await tx.execute('DELETE FROM notifications WHERE recipient_user_id = ? AND tenant_id = ?', [
      currentUser.id,
      PILOT_TENANT_ID,
    ]);
    await tx.execute('DELETE FROM sessions WHERE user_id = ? AND tenant_id = ?', [
      currentUser.id,
      PILOT_TENANT_ID,
    ]);
    await tx.execute('DELETE FROM users WHERE id = ? AND tenant_id = ?', [
      currentUser.id,
      PILOT_TENANT_ID,
    ]);
  });
}

// ---------------------------------------------------------------------------
// Pilot MVP: Server-Only Gateway Checkout & Signed Webhooks (Phase 2)
// ---------------------------------------------------------------------------

const gatewayCheckoutSchema = z.object({
  resId: z.number().int().positive(),
  channel: z.enum(['GCash', 'Card']),
});

export async function createGatewayCheckout(
  currentUser: User,
  rawInput: unknown,
): Promise<{ payment: Payment; checkoutUrl?: string; sandboxMode: boolean }> {
  const parsed = gatewayCheckoutSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid gateway checkout request.');
  }
  const { resId, channel } = parsed.data;
  const db = await getDb();
  const today = getTodayISO();

  const paymongoKey = process.env.PAYMONGO_SECRET_KEY?.trim();
  const provider: 'paymongo' | 'sandbox' = paymongoKey ? 'paymongo' : 'sandbox';
  const method: PaymentMethod = channel === 'GCash' ? 'E-wallet' : 'Credit/Debit Card';
  const checkoutId = `${provider === 'paymongo' ? 'cs_pm' : 'cs_sbx'}_${resId}_${Date.now()}`;
  const refCode = `${channel.toUpperCase()}-${resId}-${String(Date.now()).slice(-6)}`;

  let externalCheckoutUrl: string | undefined;

  const payment = await db.transaction(async (tx) => {
    const resRow = await tx.queryOne<ReservationRow>(
      'SELECT * FROM reservations WHERE id = ? AND tenant_id = ? FOR UPDATE',
      [resId, PILOT_TENANT_ID],
    );
    if (!resRow) throw new HttpError(404, 'Reservation not found.');
    if (resRow.user_id !== currentUser.id && !isAdminRole(currentUser.role)) {
      throw new HttpError(403, 'Not authorized to pay for this reservation.');
    }
    if (['Rejected', 'Cancelled', 'Completed', 'Cancel Requested'].includes(resRow.status)) {
      throw new HttpError(409, `Cannot start payment for a ${resRow.status.toLowerCase()} reservation.`);
    }

    await assertNoVehicleDateConflict(tx, {
      vehicleId: resRow.vehicle_id,
      start: resRow.start_date,
      end: resRow.end_date,
      excludeReservationId: resRow.id,
      checkAvailability: true,
    });

    const existing = await tx.queryOne<PaymentRow>(
      'SELECT * FROM payments WHERE res_id = ? AND tenant_id = ? FOR UPDATE',
      [resId, PILOT_TENANT_ID],
    );
    if (existing?.status === 'Verified') {
      throw new HttpError(409, 'Payment for this reservation has already been verified.');
    }

    if (paymongoKey) {
      const appUrl = process.env.APP_URL?.trim() || 'http://localhost:3000';
      const resp = await fetch('https://api.paymongo.com/v1/checkout_sessions', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${paymongoKey}:`).toString('base64')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          data: {
            attributes: {
              billing: {
                name: `${currentUser.first} ${currentUser.last}`.trim(),
                email: currentUser.email,
                phone: currentUser.phone,
              },
              line_items: [
                {
                  currency: 'PHP',
                  amount: Number(resRow.total) * 100,
                  name: `VeloRent Booking #${resRow.id}`,
                  quantity: 1,
                },
              ],
              payment_method_types: channel === 'GCash' ? ['gcash'] : ['card'],
              reference_number: refCode,
              success_url: `${appUrl}/bookings?receipt=${resRow.id}`,
              cancel_url: `${appUrl}/checkout/${resRow.id}`,
            },
          },
        }),
      });
      if (!resp.ok) {
        const errBody = await resp.text();
        throw new HttpError(502, `PayMongo checkout creation failed: ${errBody.slice(0, 180)}`);
      }
      const pmJson = (await resp.json()) as {
        data?: { id?: string; attributes?: { checkout_url?: string } };
      };
      externalCheckoutUrl = pmJson.data?.attributes?.checkout_url;
    }

    let payId: number;
    if (existing) {
      await tx.execute(
        `UPDATE payments
         SET method = ?, account_name = ?, account_number = ?, ref_code = ?, amount = ?, status = 'Pending', gateway_provider = ?, gateway_checkout_id = ?, gateway_status = 'awaiting_webhook', webhook_verified = 0, webhook_event_id = NULL, verified_at = NULL, rejection_reason = NULL, submitted_at = ?
         WHERE id = ? AND tenant_id = ?`,
        [
          method,
          `${currentUser.first} ${currentUser.last}`.trim(),
          channel === 'GCash' ? currentUser.phone : 'GATEWAY-CARD',
          refCode,
          resRow.total,
          provider,
          checkoutId,
          today,
          existing.id,
          PILOT_TENANT_ID,
        ],
      );
      payId = existing.id;
    } else {
      const ins = await tx.execute(
        `INSERT INTO payments
         (tenant_id, res_id, user_id, method, account_name, account_number, ref_code, amount, status, refund_status, gateway_provider, gateway_checkout_id, gateway_status, webhook_verified, submitted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Pending', 'None', ?, ?, 'awaiting_webhook', 0, ?)`,
        [
          PILOT_TENANT_ID,
          resRow.id,
          resRow.user_id,
          method,
          `${currentUser.first} ${currentUser.last}`.trim(),
          channel === 'GCash' ? currentUser.phone : 'GATEWAY-CARD',
          refCode,
          resRow.total,
          provider,
          checkoutId,
          today,
        ],
      );
      payId = ins.insertId;
    }

    const saved = await tx.queryOne<PaymentRow>(
      'SELECT * FROM payments WHERE id = ? AND tenant_id = ?',
      [payId, PILOT_TENANT_ID],
    );
    return mapPaymentRow(saved!);
  });

  return {
    payment,
    checkoutUrl: externalCheckoutUrl,
    sandboxMode: provider === 'sandbox',
  };
}

export async function processSignedPaymentWebhook(
  rawBody: string,
  signatureHeader: string | undefined,
): Promise<{ ok: boolean; eventId: string; status: string }> {
  if (!verifyWebhookSignature(rawBody, signatureHeader)) {
    throw new HttpError(401, 'Invalid or missing payment webhook signature.');
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    throw new HttpError(400, 'Invalid JSON webhook payload.');
  }

  const eventId = String(parsed.eventId || (parsed.data as Record<string, unknown>)?.id || `evt_${Date.now()}`);
  const eventType = String(
    parsed.eventType ||
      ((parsed.data as Record<string, unknown>)?.attributes as Record<string, unknown>)?.type ||
      'payment.paid',
  );
  const resId = Number(
    parsed.resId ||
      ((((parsed.data as Record<string, unknown>)?.attributes as Record<string, unknown>)
        ?.data as Record<string, unknown>)?.attributes as Record<string, unknown>)
        ?.metadata_res_id ||
      0,
  );
  const checkoutId = typeof parsed.checkoutId === 'string' ? parsed.checkoutId : undefined;
  const provider = typeof parsed.provider === 'string' ? parsed.provider : 'sandbox';

  const db = await getDb();
  try {
    return await db.transaction(async (tx) => {
      const existingEvt = await tx.queryOne<{ event_id: string }>(
        'SELECT event_id FROM webhook_events WHERE event_id = ? AND tenant_id = ?',
        [eventId, PILOT_TENANT_ID],
      );
      if (existingEvt) {
        return { ok: true, eventId, status: 'duplicate_ignored' };
      }

      const nowIso = new Date().toISOString();
      await tx.execute(
        'INSERT INTO webhook_events (event_id, tenant_id, provider, event_type, payload_json, received_at) VALUES (?, ?, ?, ?, ?, ?)',
        [eventId, PILOT_TENANT_ID, provider, eventType, rawBody.slice(0, 10000), nowIso],
      );

      const pay = checkoutId
        ? await tx.queryOne<PaymentRow>(
            'SELECT * FROM payments WHERE gateway_checkout_id = ? AND tenant_id = ? FOR UPDATE',
            [checkoutId, PILOT_TENANT_ID],
          )
        : await tx.queryOne<PaymentRow>(
            'SELECT * FROM payments WHERE res_id = ? AND tenant_id = ? FOR UPDATE',
            [resId, PILOT_TENANT_ID],
          );

      if (!pay) {
        throw new HttpError(404, 'Matching payment record for webhook was not found.');
      }

      const resRow = await tx.queryOne<ReservationRow>(
        'SELECT * FROM reservations WHERE id = ? AND tenant_id = ? FOR UPDATE',
        [pay.res_id, PILOT_TENANT_ID],
      );
      if (!resRow) throw new HttpError(404, 'Linked reservation not found.');

      const veh = await tx.queryOne<VehicleRow>(
        'SELECT * FROM vehicles WHERE id = ? AND tenant_id = ?',
        [resRow.vehicle_id, PILOT_TENANT_ID],
      );

      if (eventType === 'payment.paid' || eventType === 'checkout_session.payment.paid') {
        await assertNoVehicleDateConflict(tx, {
          vehicleId: resRow.vehicle_id,
          start: resRow.start_date,
          end: resRow.end_date,
          excludeReservationId: resRow.id,
          checkAvailability: false,
        });

        await tx.execute(
          `UPDATE payments
           SET status = 'Verified', gateway_status = 'paid', webhook_verified = 1, webhook_event_id = ?, verified_at = ?
           WHERE id = ? AND tenant_id = ?`,
          [eventId, nowIso, pay.id, PILOT_TENANT_ID],
        );
        await tx.execute("UPDATE reservations SET status = 'Approved' WHERE id = ? AND tenant_id = ?", [
          resRow.id,
          PILOT_TENANT_ID,
        ]);

        await createNotification(tx, {
          recipientRole: 'customer',
          recipientUserId: pay.user_id,
          title: `Payment & booking confirmed (#${resRow.id})`,
          message: `Your ${pay.method} gateway payment (${pay.ref_code}) was confirmed via signed webhook.`,
          kind: 'approved',
          link: `/bookings?receipt=${resRow.id}`,
        });
        if (veh) {
          await createNotification(tx, {
            recipientRole: 'admin',
            recipientUserId: Number(veh.owner_id),
            title: `Webhook confirmed payment (#${resRow.id})`,
            message: `Gateway webhook verified ₱${Number(pay.amount).toLocaleString('en-PH')} for ${veh.brand} ${veh.model}.`,
            kind: 'payment',
            link: `/admin?tab=reservations&id=${resRow.id}`,
          });
        }
        return { ok: true, eventId, status: 'confirmed' };
      }

      if (eventType === 'payment.failed') {
        await tx.execute(
          `UPDATE payments
           SET status = 'Rejected', gateway_status = 'failed', rejection_reason = 'Gateway payment failed', webhook_verified = 0, webhook_event_id = ?
           WHERE id = ? AND tenant_id = ?`,
          [eventId, pay.id, PILOT_TENANT_ID],
        );
        return { ok: true, eventId, status: 'failed' };
      }

      return { ok: true, eventId, status: 'ignored' };
    });
  } catch (err) {
    if (isOverlapConstraintError(err)) {
      throw new HttpError(
        409,
        'Selected dates overlap with another active reservation for this vehicle.',
      );
    }
    throw err;
  }
}

export async function simulateSandboxWebhook(
  currentUser: User,
  resId: number,
  outcome: 'paid' | 'failed',
): Promise<{ ok: boolean; eventId: string; status: string }> {
  if (process.env.PAYMONGO_SECRET_KEY?.trim()) {
    throw new HttpError(403, 'Sandbox webhook simulation is disabled when live PayMongo is configured.');
  }
  const db = await getDb();
  const pay = await db.queryOne<PaymentRow>(
    'SELECT * FROM payments WHERE res_id = ? AND tenant_id = ?',
    [resId, PILOT_TENANT_ID],
  );
  if (!pay) {
    throw new HttpError(404, 'Create a gateway checkout first before simulating a webhook.');
  }
  if (pay.user_id !== currentUser.id && !isAdminRole(currentUser.role)) {
    throw new HttpError(403, 'Not authorized to simulate webhook for this reservation.');
  }
  if (pay.gateway_provider !== 'sandbox') {
    throw new HttpError(409, 'Only sandbox gateway payments can use the sandbox webhook simulator.');
  }

  const rawBody = JSON.stringify({
    eventId: `evt_sbx_${resId}_${Date.now()}`,
    eventType: outcome === 'paid' ? 'checkout_session.payment.paid' : 'payment.failed',
    provider: 'sandbox',
    resId,
    checkoutId: pay.gateway_checkout_id,
    amount: pay.amount,
  });
  const sig = signWebhookPayload(rawBody, getPaymentWebhookSecret());
  return processSignedPaymentWebhook(rawBody, `sha256=${sig}`);
}

// ---------------------------------------------------------------------------
// Pilot MVP: Rental Agreement E-Signature & Vehicle Inspections (Phase 4)
// ---------------------------------------------------------------------------

export function buildRentalAgreementText(params: {
  reservation: ReservationRow;
  vehicle: VehicleRow;
  renter: UserRow;
  ownerName: string;
}): string {
  const { reservation, vehicle, renter, ownerName } = params;
  return [
    'VELORENT METRO MANILA — PILOT VEHICLE RENTAL AGREEMENT (TEMPLATE v1.0-PILOT)',
    `Agreement Reference: VR-AGR-${reservation.id} | Tenant: ${PILOT_TENANT_ID}`,
    '',
    `1. PARTIES: This Rental Agreement is entered between Vehicle Owner/Dealer "${ownerName}" ("Lessor") and Renter "${renter.first} ${renter.last}" (Email: ${renter.email}, LTO License: ${renter.license || 'Pending'}, Contact: ${renter.phone}) ("Lessee").`,
    `2. VEHICLE: ${vehicle.year} ${vehicle.brand} ${vehicle.model} (${vehicle.type}, ${vehicle.color}), Plate No. ${vehicle.plate_number}, Pickup Hub: ${reservation.pickup_hub}.`,
    `3. RENTAL TERM & RATES: Pickup ${reservation.start_date} through Return ${reservation.end_date}. Service Option: ${reservation.with_driver ? 'With Driver' : 'Self-Drive'}. Total Agreed Rental Fee: ₱${Number(reservation.total).toLocaleString('en-PH')} PHP.`,
    '4. ELIGIBILITY & HANDOVER: Renter must maintain Verified LTO driver’s license and government ID status prior to key handover. Subleasing, unauthorized drivers, or commercial ride-hailing use is strictly prohibited.',
    '5. CONDITION, FUEL & RETURNS: Vehicle condition and fuel level are recorded at Check-Out and Check-In. Lessee agrees to return the vehicle on time with matching fuel level and assumes responsibility for traffic fines, toll charges, late return fees, and trip-related damage.',
    '6. DATA PRIVACY (RA 10173): Personal and verification records are processed solely for rental verification, safety, and booking records under the Philippine Data Privacy Act of 2012. Support & DPO: support@velorent.ph / dpo@velorent.ph.',
  ].join('\n');
}

export async function signRentalAgreement(
  currentUser: User,
  rawInput: unknown,
): Promise<RentalAgreement> {
  const schema = z.object({
    reservationId: z.number().int().positive(),
    signatureName: z.string().trim().min(2, 'Please type your full name to e-sign.').max(160),
    accepted: z.literal(true, {
      error: 'You must confirm acceptance of the Rental Agreement terms.',
    }),
  });
  const parsed = schema.safeParse(rawInput);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid e-signature submission.');
  }
  const { reservationId, signatureName } = parsed.data;
  const db = await getDb();

  return db.transaction(async (tx) => {
    const resRow = await tx.queryOne<ReservationRow>(
      'SELECT * FROM reservations WHERE id = ? AND tenant_id = ? FOR UPDATE',
      [reservationId, PILOT_TENANT_ID],
    );
    if (!resRow) throw new HttpError(404, 'Reservation not found.');
    if (resRow.user_id !== currentUser.id) {
      throw new HttpError(403, 'Only the booking renter can sign this Rental Agreement.');
    }
    if (['Rejected', 'Cancelled'].includes(resRow.status)) {
      throw new HttpError(409, `Cannot sign an agreement for a ${resRow.status.toLowerCase()} booking.`);
    }

    const existing = await tx.queryOne<RentalAgreementRow>(
      'SELECT * FROM rental_agreements WHERE reservation_id = ? AND tenant_id = ?',
      [reservationId, PILOT_TENANT_ID],
    );
    if (existing) {
      return mapAgreementRow(existing);
    }

    const veh = await tx.queryOne<VehicleRow>(
      'SELECT * FROM vehicles WHERE id = ? AND tenant_id = ?',
      [resRow.vehicle_id, PILOT_TENANT_ID],
    );
    const renter = await tx.queryOne<UserRow>(
      'SELECT * FROM users WHERE id = ? AND tenant_id = ?',
      [resRow.user_id, PILOT_TENANT_ID],
    );
    if (!veh || !renter) throw new HttpError(404, 'Linked vehicle or renter not found.');
    const owner = await tx.queryOne<UserRow>(
      'SELECT * FROM users WHERE id = ? AND tenant_id = ?',
      [veh.owner_id, PILOT_TENANT_ID],
    );
    const ownerName = owner ? `${owner.first} ${owner.last}`.trim() : 'VeloRent Partner Dealer';

    const agreementText = buildRentalAgreementText({
      reservation: resRow,
      vehicle: veh,
      renter,
      ownerName,
    });
    const signedAt = new Date().toISOString();
    const signerFullName = `${currentUser.first} ${currentUser.last}`.trim();

    const ins = await tx.execute(
      `INSERT INTO rental_agreements
       (tenant_id, reservation_id, template_version, agreement_text, signer_user_id, signer_name, signature_data, signed_at)
       VALUES (?, ?, 'v1.0-pilot', ?, ?, ?, ?, ?)`,
      [
        PILOT_TENANT_ID,
        reservationId,
        agreementText,
        currentUser.id,
        signerFullName,
        signatureName,
        signedAt,
      ],
    );

    await createNotification(tx, {
      recipientRole: 'admin',
      recipientUserId: Number(veh.owner_id),
      title: `Rental agreement e-signed (#${reservationId})`,
      message: `${signerFullName} signed the Rental Agreement for ${veh.brand} ${veh.model}.`,
      kind: 'info',
      link: `/admin?tab=reservations&id=${reservationId}`,
    });

    const created = await tx.queryOne<RentalAgreementRow>(
      'SELECT * FROM rental_agreements WHERE id = ? AND tenant_id = ?',
      [ins.insertId, PILOT_TENANT_ID],
    );
    return mapAgreementRow(created!);
  });
}

const inspectionSchema = z.object({
  reservationId: z.number().int().positive(),
  phase: z.enum(['checkout', 'checkin']),
  fuelLevel: z.enum(['Empty', '1/4', '1/2', '3/4', 'Full']),
  mileageKm: z.number().int().min(0).max(5_000_000),
  damageNotes: z.string().trim().max(1000).default('No new damage observed.'),
  photos: z.array(z.string()).min(1, 'At least one condition photo is required.').max(6),
  lateFeePhp: z.number().int().min(0).max(500_000).optional().default(0),
  damageChargePhp: z.number().int().min(0).max(5_000_000).optional().default(0),
  chargeNotes: z.string().trim().max(500).optional(),
});

export async function submitVehicleInspection(
  staffUser: User,
  rawInput: unknown,
): Promise<{ inspection: VehicleInspection; reservation: Reservation }> {
  if (!isAdminRole(staffUser.role)) {
    throw new HttpError(403, 'Staff or Super Admin permission required to record inspections.');
  }
  assertOwnerLtoVerified(staffUser);

  const parsed = inspectionSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid inspection details.');
  }
  const input = parsed.data;
  const cleanPhotos = input.photos
    .map((p) => sanitizeImageUrl(p))
    .filter((p): p is string => Boolean(p));
  if (cleanPhotos.length === 0) {
    throw new HttpError(400, 'Please attach at least one valid vehicle condition photo.');
  }

  const db = await getDb();
  return db.transaction(async (tx) => {
    const resRow = await tx.queryOne<ReservationRow>(
      'SELECT * FROM reservations WHERE id = ? AND tenant_id = ? FOR UPDATE',
      [input.reservationId, PILOT_TENANT_ID],
    );
    if (!resRow) throw new HttpError(404, 'Reservation not found.');

    const veh = await tx.queryOne<VehicleRow>(
      'SELECT * FROM vehicles WHERE id = ? AND tenant_id = ?',
      [resRow.vehicle_id, PILOT_TENANT_ID],
    );
    if (!veh) throw new HttpError(404, 'Vehicle not found.');
    if (staffUser.role !== 'super_admin' && Number(veh.owner_id) !== staffUser.id) {
      throw new HttpError(403, 'Only the vehicle owner or Super Admin can inspect this booking.');
    }

    if (input.phase === 'checkout') {
      const pay = await tx.queryOne<PaymentRow>(
        'SELECT * FROM payments WHERE res_id = ? AND tenant_id = ? FOR UPDATE',
        [input.reservationId, PILOT_TENANT_ID],
      );
      if (!pay || pay.status !== 'Verified') {
        throw new HttpError(409, 'Payment must be verified before vehicle check-out.');
      }
      if (pay.gateway_provider && pay.gateway_provider !== 'manual' && !pay.webhook_verified) {
        throw new HttpError(409, 'Gateway payment webhook must be verified before vehicle check-out.');
      }
      const renterRow = await tx.queryOne<UserRow>(
        'SELECT * FROM users WHERE id = ? AND tenant_id = ?',
        [resRow.user_id, PILOT_TENANT_ID],
      );
      if (!renterRow || renterRow.license_status !== 'Verified') {
        throw new HttpError(
          409,
          'Vehicle handover blocked: renter verification status must be Verified before check-out.',
        );
      }
      const agr = await tx.queryOne<{ id: number }>(
        'SELECT id FROM rental_agreements WHERE reservation_id = ? AND tenant_id = ?',
        [input.reservationId, PILOT_TENANT_ID],
      );
      if (!agr) {
        throw new HttpError(
          409,
          'Vehicle handover blocked: renter must e-sign the Rental Agreement before check-out.',
        );
      }
    } else {
      const checkoutExists = await tx.queryOne<{ id: number }>(
        "SELECT id FROM vehicle_inspections WHERE reservation_id = ? AND tenant_id = ? AND phase = 'checkout'",
        [input.reservationId, PILOT_TENANT_ID],
      );
      if (!checkoutExists) {
        throw new HttpError(409, 'Record the Check-Out Inspection before submitting Check-In.');
      }
    }

    const nowIso = new Date().toISOString();
    const inspectorName = `${staffUser.first} ${staffUser.last}`.trim();
    const existing = await tx.queryOne<VehicleInspectionRow>(
      'SELECT * FROM vehicle_inspections WHERE reservation_id = ? AND phase = ? AND tenant_id = ?',
      [input.reservationId, input.phase, PILOT_TENANT_ID],
    );

    let inspId: number;
    if (existing) {
      await tx.execute(
        `UPDATE vehicle_inspections
         SET inspector_user_id = ?, inspector_name = ?, fuel_level = ?, mileage_km = ?, damage_notes = ?, photos_json = ?, late_fee_php = ?, damage_charge_php = ?, charge_notes = ?, recorded_at = ?
         WHERE id = ? AND tenant_id = ?`,
        [
          staffUser.id,
          inspectorName,
          input.fuelLevel,
          input.mileageKm,
          input.damageNotes,
          JSON.stringify(cleanPhotos),
          input.phase === 'checkin' ? input.lateFeePhp : 0,
          input.phase === 'checkin' ? input.damageChargePhp : 0,
          input.phase === 'checkin' ? input.chargeNotes || null : null,
          nowIso,
          existing.id,
          PILOT_TENANT_ID,
        ],
      );
      inspId = existing.id;
    } else {
      const ins = await tx.execute(
        `INSERT INTO vehicle_inspections
         (tenant_id, reservation_id, phase, inspector_user_id, inspector_name, fuel_level, mileage_km, damage_notes, photos_json, late_fee_php, damage_charge_php, charge_notes, recorded_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          PILOT_TENANT_ID,
          input.reservationId,
          input.phase,
          staffUser.id,
          inspectorName,
          input.fuelLevel,
          input.mileageKm,
          input.damageNotes,
          JSON.stringify(cleanPhotos),
          input.phase === 'checkin' ? input.lateFeePhp : 0,
          input.phase === 'checkin' ? input.damageChargePhp : 0,
          input.phase === 'checkin' ? input.chargeNotes || null : null,
          nowIso,
        ],
      );
      inspId = ins.insertId;
    }

    const nextStatus: ReservationStatus = input.phase === 'checkout' ? 'Ongoing' : 'Completed';
    await tx.execute('UPDATE reservations SET status = ? WHERE id = ? AND tenant_id = ?', [
      nextStatus,
      input.reservationId,
      PILOT_TENANT_ID,
    ]);

    await createNotification(tx, {
      recipientRole: 'customer',
      recipientUserId: resRow.user_id,
      title:
        input.phase === 'checkout'
          ? `Check-out completed · Trip Ongoing (#${input.reservationId})`
          : `Check-in completed · Trip Completed (#${input.reservationId})`,
      message:
        input.phase === 'checkout'
          ? `Handover recorded (${input.fuelLevel} fuel, ${input.mileageKm.toLocaleString()} km). Have a safe drive!`
          : `Vehicle return recorded (${input.fuelLevel} fuel, ${input.mileageKm.toLocaleString()} km). You can now view the final record or rate your trip.`,
      kind: 'approved',
      link: `/bookings?receipt=${input.reservationId}`,
    });

    const savedInsp = await tx.queryOne<VehicleInspectionRow>(
      'SELECT * FROM vehicle_inspections WHERE id = ? AND tenant_id = ?',
      [inspId, PILOT_TENANT_ID],
    );
    const updatedRes = await tx.queryOne<ReservationRow>(
      'SELECT * FROM reservations WHERE id = ? AND tenant_id = ?',
      [input.reservationId, PILOT_TENANT_ID],
    );
    return {
      inspection: mapInspectionRow(savedInsp!),
      reservation: mapReservationRow(updatedRes!),
    };
  });
}
