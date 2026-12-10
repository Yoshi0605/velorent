import { z } from 'zod';
import { getDb, type TxClient } from './db.ts';
import {
  hashPassword,
  verifyPassword,
  mapUserRowToDTO,
  createSession,
  deleteSessionByToken,
  type UserRow,
} from './auth.ts';
import {
  isAdminRole,
  type AppNotification,
  type AvailabilitySlot,
  type Feedback,
  type NotificationKind,
  type Payment,
  type PaymentMethod,
  type PaymentStatus,
  type Reservation,
  type ReservationStatus,
  type User,
  type Vehicle,
  type VehicleCategory,
} from '../src/types.ts';

export const SUPER_ADMIN_EMAIL = 'jhonrouvickatienza@gmail.com';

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
] as const;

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
  submitted_at: string;
}

function mapPaymentRow(row: PaymentRow): Payment {
  return {
    id: Number(row.id),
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
    submittedAt: row.submitted_at,
  };
}

interface FeedbackRow {
  id: number;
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
     (id, recipient_role, recipient_user_id, title, message, reason, refund_amount, kind, link, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    [
      id,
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
}

export async function getBootstrapState(currentUser: User | null): Promise<BootstrapPayload> {
  const db = await getDb();

  const adminCountRow = await db.queryOne<{ cnt: number }>(
    "SELECT COUNT(*) AS cnt FROM users WHERE role IN ('admin', 'super_admin')",
  );
  const hasAdmin = Number(adminCountRow?.cnt || 0) > 0;
  const requiresInviteForAdminSignup =
    hasAdmin && Boolean(process.env.ADMIN_INVITE_CODE?.trim());

  const vehicleRows = await db.query<VehicleRow>('SELECT * FROM vehicles ORDER BY id ASC');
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
     WHERE status IN ('Pending', 'Unconfirmed', 'Approved', 'Ongoing')`,
  );
  const availabilitySlots: AvailabilitySlot[] = availRows.map((r) => ({
    id: Number(r.id),
    vehicleId: Number(r.vehicle_id),
    start: r.start_date,
    end: r.end_date,
    status: r.status as ReservationStatus,
  }));

  const feedbackRows = await db.query<FeedbackRow>(
    'SELECT * FROM feedbacks ORDER BY id DESC LIMIT 200',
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
    };
  }

  if (currentUser.role === 'super_admin') {
    const [userRows, resRows, payRows, notifRows] = await Promise.all([
      db.query<UserRow>('SELECT * FROM users ORDER BY id ASC'),
      db.query<ReservationRow>('SELECT * FROM reservations ORDER BY id DESC'),
      db.query<PaymentRow>('SELECT * FROM payments ORDER BY id DESC'),
      db.query<NotificationRow>(
        "SELECT * FROM notifications WHERE recipient_role = 'admin' ORDER BY created_at DESC LIMIT 100",
      ),
    ]);
    return {
      user: currentUser,
      hasAdmin,
      requiresInviteForAdminSignup,
      vehicles,
      availabilitySlots,
      reservations: resRows.map(mapReservationRow),
      payments: payRows.map(mapPaymentRow),
      feedbacks,
      users: userRows.map(mapUserRowToDTO),
      notifications: notifRows.map(mapNotificationRow),
    };
  }

  if (currentUser.role === 'admin') {
    const [userRows, resRows, payRows, notifRows] = await Promise.all([
      db.query<UserRow>(
        `SELECT DISTINCT u.*
         FROM users u
         WHERE u.id = ?
            OR u.id IN (
              SELECT r.user_id
              FROM reservations r
              INNER JOIN vehicles v ON v.id = r.vehicle_id
              WHERE v.owner_id = ?
            )
         ORDER BY u.id ASC`,
        [currentUser.id, currentUser.id],
      ),
      db.query<ReservationRow>(
        `SELECT r.*
         FROM reservations r
         INNER JOIN vehicles v ON v.id = r.vehicle_id
         WHERE v.owner_id = ? OR r.user_id = ?
         ORDER BY r.id DESC`,
        [currentUser.id, currentUser.id],
      ),
      db.query<PaymentRow>(
        `SELECT p.*
         FROM payments p
         INNER JOIN reservations r ON r.id = p.res_id
         INNER JOIN vehicles v ON v.id = r.vehicle_id
         WHERE v.owner_id = ? OR p.user_id = ?
         ORDER BY p.id DESC`,
        [currentUser.id, currentUser.id],
      ),
      db.query<NotificationRow>(
        "SELECT * FROM notifications WHERE recipient_role = 'admin' AND recipient_user_id = ? ORDER BY created_at DESC LIMIT 60",
        [currentUser.id],
      ),
    ]);
    return {
      user: currentUser,
      hasAdmin,
      requiresInviteForAdminSignup,
      vehicles,
      availabilitySlots,
      reservations: resRows.map(mapReservationRow),
      payments: payRows.map(mapPaymentRow),
      feedbacks,
      users: userRows.map(mapUserRowToDTO),
      notifications: notifRows.map(mapNotificationRow),
    };
  }

  const [resRows, payRows, notifRows] = await Promise.all([
    db.query<ReservationRow>(
      'SELECT * FROM reservations WHERE user_id = ? ORDER BY id DESC',
      [currentUser.id],
    ),
    db.query<PaymentRow>(
      'SELECT * FROM payments WHERE user_id = ? ORDER BY id DESC',
      [currentUser.id],
    ),
    db.query<NotificationRow>(
      "SELECT * FROM notifications WHERE recipient_role = 'customer' AND recipient_user_id = ? ORDER BY created_at DESC LIMIT 60",
      [currentUser.id],
    ),
  ]);

  return {
    user: currentUser,
    hasAdmin,
    requiresInviteForAdminSignup,
    vehicles,
    availabilitySlots,
    reservations: resRows.map(mapReservationRow),
    payments: payRows.map(mapPaymentRow),
    feedbacks,
    users: [currentUser],
    notifications: notifRows.map(mapNotificationRow),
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
  const emailLower = input.email.toLowerCase();
  const cleanLicenseDataUrl = sanitizeImageUrl(input.licenseDataUrl);
  const passwordHash = hashPassword(input.password);
  const today = getTodayISO();

  const db = await getDb();

  const created = await db.transaction(async (tx) => {
    const existing = await tx.queryOne<{ id: number }>(
      'SELECT id FROM users WHERE LOWER(email) = ?',
      [emailLower],
    );
    if (existing) {
      throw new HttpError(409, 'This email address is already registered. Please log in instead.');
    }

    const adminCount = await tx.queryOne<{ cnt: number }>(
      "SELECT COUNT(*) AS cnt FROM users WHERE role IN ('admin', 'super_admin')",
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

    const isOwnerOrSuper = isAdminRole(assignedRole);
    const licenseNum = isOwnerOrSuper
      ? (input.license || (assignedRole === 'super_admin' ? 'SUPER-ADMIN' : 'OWNER-ADMIN')).toUpperCase()
      : input.license.toUpperCase();

    if (assignedRole === 'customer' && !/^[A-Z0-9-]{6,20}$/.test(licenseNum)) {
      throw new HttpError(400, "Enter a valid LTO driver's license number (e.g. N01-23-000123).");
    }

    const licenseStatus = isOwnerOrSuper
      ? 'Verified'
      : input.licenseFileName || cleanLicenseDataUrl
      ? 'Pending'
      : licenseNum
      ? 'Pending'
      : 'Not uploaded';

    const insertRes = await tx.execute(
      `INSERT INTO users
       (first, last, email, password_hash, phone, license, license_expiry, license_file_name, license_data_url, license_status, role, banned, verified, registered_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      [
        input.first,
        input.last,
        emailLower,
        passwordHash,
        input.phone,
        licenseNum,
        input.licenseExpiry || null,
        input.licenseFileName || null,
        cleanLicenseDataUrl || null,
        licenseStatus,
        assignedRole,
        isOwnerOrSuper ? 1 : 0,
        today,
      ],
    );

    const userRow = await tx.queryOne<UserRow>('SELECT * FROM users WHERE id = ?', [
      insertRes.insertId,
    ]);
    if (!userRow) throw new HttpError(500, 'Failed to load created user.');

    if (assignedRole === 'customer' && (cleanLicenseDataUrl || licenseNum)) {
      const superAdmins = await tx.query<{ id: number }>(
        "SELECT id FROM users WHERE role = 'super_admin'",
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
    }

    return mapUserRowToDTO(userRow);
  });

  const session = await createSession(db, created.id, input.rememberMe);
  return { user: created, ...session };
}

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
  rememberMe: z.boolean().optional().default(true),
});

export async function loginUser(rawInput: unknown) {
  const parsed = loginSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid credentials.');
  }
  const { email, password, rememberMe } = parsed.data;
  const db = await getDb();
  const row = await db.queryOne<UserRow>(
    'SELECT * FROM users WHERE LOWER(email) = ?',
    [email.toLowerCase()],
  );
  if (!row || !verifyPassword(password, row.password_hash)) {
    throw new HttpError(401, 'Incorrect email or password.');
  }

  if (row.email.toLowerCase() === SUPER_ADMIN_EMAIL && row.role !== 'super_admin') {
    await db.execute(
      "UPDATE users SET role = 'super_admin', verified = 1, license_status = 'Verified' WHERE id = ?",
      [row.id],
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
  dob: z.string().trim().max(20).optional().nullable(),
  address: z.string().trim().max(300).optional().nullable(),
});

export async function updateUserProfile(currentUser: User, rawInput: unknown): Promise<User> {
  const parsed = profileSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid profile data.');
  }
  const input = parsed.data;
  const db = await getDb();
  const cleanLicense = input.license.toUpperCase();
  const cleanFileName = input.licenseFileName || null;
  const cleanDataUrl =
    input.licenseDataUrl === null
      ? null
      : input.licenseDataUrl !== undefined
      ? sanitizeImageUrl(input.licenseDataUrl) || null
      : currentUser.licenseDataUrl || null;

  const licenseChanged =
    cleanLicense !== currentUser.license ||
    (cleanFileName || undefined) !== currentUser.licenseFileName ||
    (cleanDataUrl || undefined) !== currentUser.licenseDataUrl;

  let nextLicenseStatus: User['licenseStatus'] = currentUser.licenseStatus || 'Not uploaded';
  let nextVerified = currentUser.verified ? 1 : 0;

  if (isAdminRole(currentUser.role)) {
    nextLicenseStatus = 'Verified';
    nextVerified = 1;
  } else if (licenseChanged) {
    nextLicenseStatus = cleanFileName || cleanLicense ? 'Pending' : 'Not uploaded';
    nextVerified = 0;
  }

  return db.transaction(async (tx) => {
    await tx.execute(
      `UPDATE users
       SET first = ?, last = ?, phone = ?, license = ?, license_expiry = ?, license_file_name = ?, license_data_url = ?, license_status = ?, dob = ?, address = ?, verified = ?
       WHERE id = ?`,
      [
        input.first,
        input.last,
        input.phone,
        cleanLicense,
        input.licenseExpiry || null,
        cleanFileName,
        cleanDataUrl,
        nextLicenseStatus,
        input.dob || null,
        input.address || null,
        nextVerified,
        currentUser.id,
      ],
    );

    if (currentUser.role === 'customer' && licenseChanged && (cleanFileName || cleanDataUrl)) {
      const superAdmins = await tx.query<{ id: number }>(
        "SELECT id FROM users WHERE role = 'super_admin'",
      );
      for (const sa of superAdmins) {
        await createNotification(tx, {
          recipientRole: 'admin',
          recipientUserId: Number(sa.id),
          title: `LTO license scan updated: ${input.first} ${input.last}`,
          message: `Updated driver's license (${cleanLicense}) ready for review.`,
          kind: 'license',
          link: `/admin?tab=customers&id=${currentUser.id}`,
        });
      }
    }

    const updated = await tx.queryOne<UserRow>('SELECT * FROM users WHERE id = ?', [
      currentUser.id,
    ]);
    if (!updated) throw new HttpError(404, 'User record not found.');
    return mapUserRowToDTO(updated);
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
  const db = await getDb();
  const row = await db.queryOne<UserRow>('SELECT * FROM users WHERE id = ?', [
    currentUserId,
  ]);
  if (!row || !verifyPassword(parsed.data.currentPassword, row.password_hash)) {
    throw new HttpError(401, 'Current password is incorrect.');
  }
  const nextHash = hashPassword(parsed.data.newPassword);
  await db.execute('UPDATE users SET password_hash = ? WHERE id = ?', [
    nextHash,
    currentUserId,
  ]);
}

const vehicleSchema = z.object({
  id: z.number().int().positive().optional(),
  brand: z.string().trim().min(1, 'Brand is required.').max(80),
  model: z.string().trim().min(1, 'Model is required.').max(80),
  year: z.number().int().min(1980).max(2035),
  type: z.enum(['Sedan', 'SUV', 'MPV', 'Van', 'Hatchback']),
  color: z.string().trim().min(1).max(50).default('Silver'),
  plateNumber: z.string().trim().min(1).max(30).default('TBA-000'),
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
  const parsed = vehicleSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid vehicle details.');
  }
  const v = parsed.data;
  const frontImg = sanitizeImageUrl(v.gallery?.front || v.imageUrl) || null;
  const sideImg = sanitizeImageUrl(v.gallery?.side) || null;
  const rearImg = sanitizeImageUrl(v.gallery?.rear) || null;
  const interiorImg = sanitizeImageUrl(v.gallery?.interior) || null;
  const cleanBlocked = Array.from(new Set(v.blocked)).sort();

  const db = await getDb();
  if (v.id) {
    const existing = await db.queryOne<VehicleRow>('SELECT * FROM vehicles WHERE id = ?', [v.id]);
    if (!existing) throw new HttpError(404, 'Vehicle not found.');
    if (adminUser.role !== 'super_admin' && Number(existing.owner_id) !== adminUser.id) {
      throw new HttpError(403, 'You can only edit vehicle records added by your own account.');
    }

    await db.execute(
      `UPDATE vehicles
       SET brand = ?, model = ?, year = ?, type = ?, color = ?, plate_number = ?, seats = ?, trans = ?, fuel = ?, rate = ?, available = ?, hub = ?, description = ?, with_driver_available = ?, driver_rate = ?, blocked_dates_json = ?, image_url = ?, gallery_side = ?, gallery_rear = ?, gallery_interior = ?
       WHERE id = ?`,
      [
        v.brand,
        v.model,
        v.year,
        v.type,
        v.color,
        v.plateNumber,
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
      ],
    );
    const updated = await db.queryOne<VehicleRow>('SELECT * FROM vehicles WHERE id = ?', [v.id]);
    if (!updated) throw new HttpError(404, 'Vehicle not found.');
    return mapVehicleRow(updated);
  }

  const res = await db.execute(
    `INSERT INTO vehicles
     (owner_id, brand, model, year, type, color, plate_number, seats, trans, fuel, rate, rating, available, hub, description, with_driver_available, driver_rate, blocked_dates_json, image_url, gallery_side, gallery_rear, gallery_interior)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 5.0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      adminUser.id,
      v.brand,
      v.model,
      v.year,
      v.type,
      v.color,
      v.plateNumber,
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
  const created = await db.queryOne<VehicleRow>('SELECT * FROM vehicles WHERE id = ?', [
    res.insertId,
  ]);
  if (!created) throw new HttpError(500, 'Failed to retrieve created vehicle.');
  return mapVehicleRow(created);
}

export async function toggleVehicleAvailability(
  adminUser: User,
  vehicleId: number,
): Promise<Vehicle> {
  if (!isAdminRole(adminUser.role)) {
    throw new HttpError(403, 'Owner/Admin permission required.');
  }
  const db = await getDb();
  const row = await db.queryOne<VehicleRow>('SELECT * FROM vehicles WHERE id = ?', [vehicleId]);
  if (!row) throw new HttpError(404, 'Vehicle not found.');
  if (adminUser.role !== 'super_admin' && Number(row.owner_id) !== adminUser.id) {
    throw new HttpError(403, 'You can only update availability for vehicles added by your own account.');
  }
  const nextAvail = row.available === 'Available' ? 'Unavailable' : 'Available';
  await db.execute('UPDATE vehicles SET available = ? WHERE id = ?', [
    nextAvail,
    vehicleId,
  ]);
  const updated = await db.queryOne<VehicleRow>('SELECT * FROM vehicles WHERE id = ?', [
    vehicleId,
  ]);
  return mapVehicleRow(updated!);
}

export async function deleteVehicle(adminUser: User, _vehicleId: number): Promise<void> {
  if (!isAdminRole(adminUser.role)) {
    throw new HttpError(403, 'Owner/Admin permission required.');
  }
  throw new HttpError(
    403,
    'Recorded vehicles cannot be deleted. Toggle the vehicle to Unavailable instead.',
  );
}

const createReservationSchema = z.object({
  vehicleId: z.number().int().positive(),
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid pick-up date.'),
  end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid return date.'),
  pickupHub: z.string().trim().min(1).max(140),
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

  return db.transaction(async (tx) => {
    const vehicle = await tx.queryOne<VehicleRow>(
      'SELECT * FROM vehicles WHERE id = ? FOR UPDATE',
      [input.vehicleId],
    );
    if (!vehicle) {
      throw new HttpError(404, 'Selected vehicle could not be found.');
    }
    if (vehicle.available !== 'Available') {
      throw new HttpError(409, 'This vehicle is currently marked unavailable by its owner.');
    }

    const blockedDates = safeParseStringArray(vehicle.blocked_dates_json);
    const hasBlockedOverlap = blockedDates.some(
      (d) => d >= input.start && d <= input.end,
    );
    if (hasBlockedOverlap) {
      throw new HttpError(
        409,
        'Selected dates overlap with owner-blocked maintenance dates.',
      );
    }

    const conflict = await tx.queryOne<{ id: number }>(
      `SELECT id FROM reservations
       WHERE vehicle_id = ?
         AND status IN ('Pending', 'Unconfirmed', 'Approved', 'Ongoing')
         AND start_date <= ?
         AND end_date >= ?
       LIMIT 1`,
      [input.vehicleId, input.end, input.start],
    );
    if (conflict) {
      throw new HttpError(
        409,
        'Selected dates overlap with an existing reservation. Please pick another range.',
      );
    }

    const days = countDays(input.start, input.end);
    const useDriver = Boolean(input.withDriver && vehicle.with_driver_available);
    const driverFeeTotal = useDriver ? days * Number(vehicle.driver_rate) : 0;
    const total = days * Number(vehicle.rate) + driverFeeTotal;

    const ins = await tx.execute(
      `INSERT INTO reservations
       (user_id, vehicle_id, start_date, end_date, pickup_hub, with_driver, driver_fee_total, status, total, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?, ?)`,
      [
        currentUser.id,
        input.vehicleId,
        input.start,
        input.end,
        input.pickupHub,
        useDriver ? 1 : 0,
        driverFeeTotal,
        total,
        input.note,
        today,
      ],
    );

    const created = await tx.queryOne<ReservationRow>(
      'SELECT * FROM reservations WHERE id = ?',
      [ins.insertId],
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
}

const reservationActionSchema = z.object({
  id: z.number().int().positive(),
  status: z.enum(['Approved', 'Rejected', 'Ongoing', 'Completed', 'Cancelled']),
  adminNote: z.string().trim().max(800).optional(),
  rejectionReason: z.string().trim().max(500).optional(),
});

export async function updateReservationStatus(
  currentUser: User,
  rawInput: unknown,
): Promise<Reservation> {
  const parsed = reservationActionSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid reservation update.');
  }
  const { id, status, adminNote, rejectionReason } = parsed.data;
  const db = await getDb();

  return db.transaction(async (tx) => {
    const resRow = await tx.queryOne<ReservationRow>(
      'SELECT * FROM reservations WHERE id = ? FOR UPDATE',
      [id],
    );
    if (!resRow) throw new HttpError(404, 'Reservation not found.');

    const veh = await tx.queryOne<VehicleRow>('SELECT * FROM vehicles WHERE id = ?', [
      resRow.vehicle_id,
    ]);

    if (status === 'Cancelled') {
      const isRenter = resRow.user_id === currentUser.id;
      const isAuthorizedAdmin =
        currentUser.role === 'super_admin' ||
        (currentUser.role === 'admin' && veh !== null && Number(veh.owner_id) === currentUser.id);
      if (!isRenter && !isAuthorizedAdmin) {
        throw new HttpError(403, 'Not authorized to cancel this reservation.');
      }
      if (['Completed', 'Rejected', 'Cancelled'].includes(resRow.status)) {
        throw new HttpError(409, `Reservation is already ${resRow.status.toLowerCase()}.`);
      }
    } else {
      const isAuthorizedAdmin =
        currentUser.role === 'super_admin' ||
        (currentUser.role === 'admin' && veh !== null && Number(veh.owner_id) === currentUser.id);
      if (!isAuthorizedAdmin) {
        throw new HttpError(
          403,
          'Only the owner who listed this vehicle or the Super Admin can manage its reservation.',
        );
      }
      if (
        (status === 'Approved' || status === 'Rejected') &&
        resRow.status !== 'Pending' &&
        resRow.status !== 'Unconfirmed'
      ) {
        throw new HttpError(409, 'Decision has already been finalized for this reservation.');
      }
    }

    const cleanReason =
      status === 'Rejected'
        ? (rejectionReason || adminNote || 'Declined by car owner').trim()
        : null;

    await tx.execute(
      `UPDATE reservations
       SET status = ?, admin_note = ?, rejection_reason = ?
       WHERE id = ?`,
      [
        status,
        adminNote !== undefined ? adminNote : resRow.admin_note,
        cleanReason ?? resRow.rejection_reason,
        id,
      ],
    );

    const vehicleLabel = veh ? `${veh.brand} ${veh.model}` : `Vehicle #${resRow.vehicle_id}`;

    if (status === 'Cancelled') {
      await createNotification(tx, {
        recipientRole: 'admin',
        recipientUserId: veh ? Number(veh.owner_id) : null,
        title: `Reservation #${id} cancelled`,
        message: `${currentUser.first} ${currentUser.last} cancelled ${vehicleLabel} (${resRow.start_date} to ${resRow.end_date}).`,
        kind: 'info',
        link: `/admin?tab=reservations&id=${id}`,
      });
    } else if (status === 'Rejected') {
      let refundAmount: number | undefined;
      const pay = await tx.queryOne<PaymentRow>(
        'SELECT * FROM payments WHERE res_id = ? FOR UPDATE',
        [id],
      );
      if (pay && pay.status !== 'Refunded') {
        const refundRef = `RFND-${String(pay.id).padStart(4, '0')}-${String(Date.now()).slice(-4)}`;
        const today = getTodayISO();
        refundAmount = Number(pay.amount);
        await tx.execute(
          `UPDATE payments
           SET status = 'Refunded', rejection_reason = ?, refund_status = 'Refunded', refund_amount = ?, refund_ref = ?, refunded_at = ?
           WHERE id = ?`,
          [cleanReason, refundAmount, refundRef, today, pay.id],
        );
      }

      await createNotification(tx, {
        recipientRole: 'customer',
        recipientUserId: resRow.user_id,
        title: `Reservation #${id} rejected`,
        message: refundAmount
          ? `Your booking for ${vehicleLabel} was declined. An automatic full refund has been logged.`
          : `Your booking for ${vehicleLabel} (${resRow.start_date} to ${resRow.end_date}) was declined.`,
        reason: cleanReason || undefined,
        refundAmount,
        kind: 'rejected',
        link: `/bookings?receipt=${id}`,
      });
    } else if (status === 'Approved') {
      await createNotification(tx, {
        recipientRole: 'customer',
        recipientUserId: resRow.user_id,
        title: `Reservation #${id} approved`,
        message: `Your booking for ${vehicleLabel} (${resRow.start_date} to ${resRow.end_date}) is approved. View your receipt or complete payment if pending.`,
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
      'SELECT * FROM reservations WHERE id = ?',
      [id],
    );
    return mapReservationRow(updated!);
  });
}

const submitPaymentSchema = z.object({
  resId: z.number().int().positive(),
  method: z.enum(['E-wallet', 'Credit/Debit Card', 'Bank transfer']),
  accountName: z.string().trim().min(1, 'Account / sender name is required.').max(120),
  accountNumber: z.string().trim().min(1, 'Account / mobile number is required.').max(60),
  ref: z.string().trim().min(1, 'Payment reference number is required.').max(120),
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
  const cleanProofUrl = sanitizeImageUrl(input.proofDataUrl) || null;
  const today = getTodayISO();
  const db = await getDb();

  return db.transaction(async (tx) => {
    const resRow = await tx.queryOne<ReservationRow>(
      'SELECT * FROM reservations WHERE id = ? FOR UPDATE',
      [input.resId],
    );
    if (!resRow) throw new HttpError(404, 'Reservation could not be found.');
    if (resRow.user_id !== currentUser.id && !isAdminRole(currentUser.role)) {
      throw new HttpError(
        403,
        'This reservation belongs to a different account. Sign in with the customer account that created it.',
      );
    }
    if (['Rejected', 'Cancelled', 'Completed'].includes(resRow.status)) {
      throw new HttpError(
        409,
        `Payments cannot be submitted for a ${resRow.status.toLowerCase()} reservation.`,
      );
    }

    const existing = await tx.queryOne<PaymentRow>(
      'SELECT * FROM payments WHERE res_id = ? FOR UPDATE',
      [input.resId],
    );
    if (existing?.status === 'Verified') {
      throw new HttpError(409, 'Payment for this reservation has already been verified.');
    }

    let payId: number;
    if (existing) {
      await tx.execute(
        `UPDATE payments
         SET method = ?, account_name = ?, account_number = ?, ref_code = ?, amount = ?, status = 'Pending', proof_name = ?, proof_data_url = ?, rejection_reason = NULL, refund_status = 'None', refund_amount = NULL, refund_ref = NULL, refunded_at = NULL, submitted_at = ?
         WHERE id = ?`,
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
        ],
      );
      payId = existing.id;
    } else {
      const ins = await tx.execute(
        `INSERT INTO payments
         (res_id, user_id, method, account_name, account_number, ref_code, amount, status, proof_name, proof_data_url, refund_status, submitted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?, 'None', ?)`,
        [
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

    const veh = await tx.queryOne<VehicleRow>('SELECT * FROM vehicles WHERE id = ?', [
      resRow.vehicle_id,
    ]);

    await createNotification(tx, {
      recipientRole: 'admin',
      recipientUserId: veh ? Number(veh.owner_id) : null,
      title: `Payment proof submitted (#${input.resId})`,
      message: `${currentUser.first} ${currentUser.last} submitted ${input.method} ref ${input.ref} (₱${Number(resRow.total).toLocaleString('en-PH')}).`,
      kind: 'payment',
      link: `/admin?tab=payments&id=${payId}`,
    });

    const saved = await tx.queryOne<PaymentRow>('SELECT * FROM payments WHERE id = ?', [payId]);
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
       INNER JOIN reservations r ON r.id = p.res_id
       INNER JOIN vehicles v ON v.id = r.vehicle_id
       WHERE p.id = ? FOR UPDATE`,
      [id],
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
      await tx.execute("UPDATE payments SET status = 'Verified' WHERE id = ?", [id]);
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
         WHERE id = ?`,
        [cleanReason, pay.amount, refundRef, today, id],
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

    const updated = await tx.queryOne<PaymentRow>('SELECT * FROM payments WHERE id = ?', [id]);
    return mapPaymentRow(updated!);
  });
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
      'SELECT * FROM reservations WHERE id = ? FOR UPDATE',
      [reservationId],
    );
    if (!resRow) throw new HttpError(404, 'Reservation not found.');
    if (resRow.user_id !== currentUser.id) {
      throw new HttpError(403, 'You can only review your own completed trips.');
    }
    if (resRow.status !== 'Completed') {
      throw new HttpError(409, 'Only completed reservations can be reviewed.');
    }
    const existing = await tx.queryOne<{ id: number }>(
      'SELECT id FROM feedbacks WHERE reservation_id = ?',
      [reservationId],
    );
    if (existing) {
      throw new HttpError(409, 'A review has already been submitted for this trip.');
    }

    const userName = `${currentUser.first} ${currentUser.last}`.trim();
    const today = getTodayISO();
    const ins = await tx.execute(
      `INSERT INTO feedbacks
       (reservation_id, vehicle_id, user_id, user_name, rating, driver_rating, comment, review_date, with_driver)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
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

    const avgRow = await tx.queryOne<{ avg_rating: number }>(
      'SELECT AVG(rating) AS avg_rating FROM feedbacks WHERE vehicle_id = ?',
      [resRow.vehicle_id],
    );
    const avg = Number(avgRow?.avg_rating || rating).toFixed(1);
    await tx.execute('UPDATE vehicles SET rating = ? WHERE id = ?', [
      Number(avg),
      resRow.vehicle_id,
    ]);

    const created = await tx.queryOne<FeedbackRow>('SELECT * FROM feedbacks WHERE id = ?', [
      ins.insertId,
    ]);
    return mapFeedbackRow(created!);
  });
}

const customerActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('verify_license'),
    userId: z.number().int().positive(),
    status: z.enum(['Verified', 'Pending']),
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
]);

export async function adminUpdateCustomer(adminUser: User, rawInput: unknown): Promise<User> {
  if (adminUser.role !== 'super_admin') {
    throw new HttpError(
      403,
      'Super Admin authority is required to manage owner and customer accounts.',
    );
  }
  const parsed = customerActionSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid customer action.');
  }
  const input = parsed.data;
  if (input.userId === adminUser.id) {
    throw new HttpError(400, 'You cannot modify your own Super Admin role or ban status here.');
  }

  const db = await getDb();

  return db.transaction(async (tx) => {
    const target = await tx.queryOne<UserRow>('SELECT * FROM users WHERE id = ? FOR UPDATE', [
      input.userId,
    ]);
    if (!target) throw new HttpError(404, 'Account not found.');
    if (target.role === 'super_admin' || target.email.toLowerCase() === SUPER_ADMIN_EMAIL) {
      throw new HttpError(403, 'The Super Admin account cannot be modified or restricted.');
    }

    if (input.action === 'verify_license') {
      await tx.execute('UPDATE users SET license_status = ?, verified = ? WHERE id = ?', [
        input.status,
        input.status === 'Verified' ? 1 : 0,
        input.userId,
      ]);
      await createNotification(tx, {
        recipientRole: 'customer',
        recipientUserId: input.userId,
        title:
          input.status === 'Verified'
            ? "LTO driver's license verified"
            : 'LTO license status updated to Pending',
        message:
          input.status === 'Verified'
            ? 'Your LTO license credentials have been verified by the VeloRent Super Admin. You are cleared for pickup.'
            : 'Please verify your uploaded LTO license scan in your Profile page.',
        kind: 'license',
        link: '/profile',
      });
    } else if (input.action === 'ban') {
      await tx.execute(
        'UPDATE users SET banned = ?, ban_reason = ?, ban_remarks = ? WHERE id = ?',
        [
          input.banned ? 1 : 0,
          input.banned ? input.banReason || 'Policy violation' : null,
          input.banned ? input.banRemarks || null : null,
          input.userId,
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
      await tx.execute('UPDATE users SET role = ?, verified = ? WHERE id = ?', [
        input.role,
        input.role === 'admin' ? 1 : target.verified,
        input.userId,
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
            ? `${target.email} now has Car Owner Portal access granted by the Super Admin.`
            : 'Your account role has been updated to Customer by the Super Admin.',
        kind: 'info',
        link: input.role === 'admin' ? '/admin' : '/profile',
      });
    }

    const updated = await tx.queryOne<UserRow>('SELECT * FROM users WHERE id = ?', [
      input.userId,
    ]);
    return mapUserRowToDTO(updated!);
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
      await db.execute("UPDATE notifications SET is_read = 1 WHERE recipient_role = 'admin'");
    } else if (currentUser.role === 'admin') {
      await db.execute(
        "UPDATE notifications SET is_read = 1 WHERE recipient_role = 'admin' AND recipient_user_id = ?",
        [currentUser.id],
      );
    } else {
      await db.execute(
        "UPDATE notifications SET is_read = 1 WHERE recipient_role = 'customer' AND recipient_user_id = ?",
        [currentUser.id],
      );
    }
    return;
  }

  if (!notifId) return;
  if (currentUser.role === 'super_admin') {
    await db.execute(
      "UPDATE notifications SET is_read = 1 WHERE id = ? AND recipient_role = 'admin'",
      [notifId],
    );
  } else if (currentUser.role === 'admin') {
    await db.execute(
      "UPDATE notifications SET is_read = 1 WHERE id = ? AND recipient_role = 'admin' AND recipient_user_id = ?",
      [notifId, currentUser.id],
    );
  } else {
    await db.execute(
      "UPDATE notifications SET is_read = 1 WHERE id = ? AND recipient_role = 'customer' AND recipient_user_id = ?",
      [notifId, currentUser.id],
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
  const db = await getDb();

  return db.transaction(async (tx) => {
    let deletedCount = 0;

    const fb = await tx.execute(
      'DELETE FROM feedbacks WHERE vehicle_id IN (SELECT id FROM vehicles WHERE owner_id = ?)',
      [adminUser.id],
    );
    const pay = await tx.execute(
      'DELETE FROM payments WHERE res_id IN (SELECT r.id FROM reservations r INNER JOIN vehicles v ON v.id = r.vehicle_id WHERE v.owner_id = ?)',
      [adminUser.id],
    );
    const res = await tx.execute(
      'DELETE FROM reservations WHERE vehicle_id IN (SELECT id FROM vehicles WHERE owner_id = ?)',
      [adminUser.id],
    );
    const ntf = await tx.execute(
      "DELETE FROM notifications WHERE recipient_role = 'admin' AND recipient_user_id = ?",
      [adminUser.id],
    );
    const upd = await tx.execute(
      "UPDATE vehicles SET blocked_dates_json = '[]' WHERE owner_id = ?",
      [adminUser.id],
    );

    deletedCount +=
      fb.affectedRows + pay.affectedRows + res.affectedRows + ntf.affectedRows + upd.affectedRows;
    return { deletedCount };
  });
}
