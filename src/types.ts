export const PILOT_TENANT_ID = 'pilot-metro-manila';

export type UserRole = 'customer' | 'admin' | 'super_admin';

export function isAdminRole(role?: UserRole | null): boolean {
  return role === 'admin' || role === 'super_admin';
}

export function isStaffRole(role?: UserRole | null): boolean {
  return isAdminRole(role);
}

export function isSuperAdminRole(role?: UserRole | null): boolean {
  return role === 'super_admin';
}

export function getPilotClaimRole(role?: UserRole | null): 'renter' | 'staff' {
  return isAdminRole(role) ? 'staff' : 'renter';
}

export type TransmissionType = 'Automatic' | 'Manual';
export type FuelType = 'Gasoline' | 'Diesel' | 'Electric' | 'Hybrid';
export type VehicleCategory = 'Sedan' | 'SUV' | 'MPV' | 'Van' | 'Hatchback';
export type AvailabilityStatus = 'Available' | 'Unavailable';
export type LicenseVerificationStatus =
  | 'Verified'
  | 'Pending'
  | 'Rejected'
  | 'Resubmission Requested'
  | 'Not uploaded';

export interface VehicleGallery {
  front?: string;
  side?: string;
  rear?: string;
  interior?: string;
}

export interface Vehicle {
  id: number;
  tenantId?: string;
  ownerId?: number;
  brand: string;
  model: string;
  year: number;
  type: VehicleCategory;
  color: string;
  plateNumber: string;
  seats: number;
  trans: TransmissionType;
  fuel: FuelType;
  rate: number;
  rating: number;
  available: AvailabilityStatus;
  hub: string;
  description: string;
  withDriverAvailable: boolean;
  driverRate: number;
  blocked: string[];
  imageUrl?: string;
  gallery?: VehicleGallery;
}

export interface User {
  id: number;
  tenantId?: string;
  first: string;
  last: string;
  email: string;
  password?: string;
  phone: string;
  license: string;
  licenseExpiry?: string;
  licenseFileName?: string;
  /** Upload-only field; never returned in bootstrap payloads or persisted in client storage */
  licenseDataUrl?: string;
  licenseStatus?: LicenseVerificationStatus;
  govIdType?: string;
  govIdNumber?: string;
  govIdFileName?: string;
  /** Upload-only field; never returned in bootstrap payloads or persisted in client storage */
  govIdDataUrl?: string;
  hasLicenseDoc?: boolean;
  hasGovIdDoc?: boolean;
  verificationNotes?: string;
  verificationSubmittedAt?: string;
  verifiedAt?: string;
  emailVerified?: boolean;
  privacyConsentAt?: string;
  dob?: string;
  address?: string;
  role: UserRole;
  pilotRole?: 'renter' | 'staff';
  banned: boolean;
  banReason?: string;
  banRemarks?: string;
  verified?: boolean;
  registeredAt?: string;
}

export type ReservationStatus =
  | 'Pending'
  | 'Unconfirmed'
  | 'Approved'
  | 'Ongoing'
  | 'Completed'
  | 'Rejected'
  | 'Cancel Requested'
  | 'Cancelled';

export interface Reservation {
  id: number;
  tenantId?: string;
  userId: number;
  vehicleId: number;
  start: string;
  end: string;
  pickupHub: string;
  withDriver: boolean;
  driverFeeTotal: number;
  status: ReservationStatus;
  total: number;
  note: string;
  adminNote?: string;
  rejectionReason?: string;
  createdAt: string;
}

export interface AvailabilitySlot {
  id: number;
  vehicleId: number;
  start: string;
  end: string;
  status: ReservationStatus;
}

export type PaymentMethod = 'E-wallet' | 'Credit/Debit Card' | 'Bank transfer';
export type PaymentStatus = 'Verified' | 'Pending' | 'Rejected' | 'Refunded';
export type GatewayProvider = 'paymongo' | 'xendit' | 'sandbox' | 'manual';

export interface Payment {
  id: number;
  tenantId?: string;
  resId: number;
  userId: number;
  method: PaymentMethod;
  accountName?: string;
  accountNumber?: string;
  ref: string;
  amount: number;
  status: PaymentStatus;
  proofName?: string;
  proofDataUrl?: string;
  rejectionReason?: string;
  refundStatus?: 'None' | 'Processing' | 'Refunded';
  refundAmount?: number;
  refundRef?: string;
  refundedAt?: string;
  gatewayProvider?: GatewayProvider;
  gatewayCheckoutId?: string;
  gatewayStatus?: 'awaiting_webhook' | 'paid' | 'failed' | 'manual';
  webhookVerified?: boolean;
  webhookEventId?: string;
  verifiedAt?: string;
  submittedAt: string;
}

export interface Feedback {
  id: number;
  tenantId?: string;
  reservationId: number;
  vehicleId: number;
  userId: number;
  userName: string;
  rating: number;
  driverRating?: number;
  comment: string;
  date: string;
  withDriver: boolean;
}

export type NotificationKind =
  | 'approved'
  | 'rejected'
  | 'refunded'
  | 'payment'
  | 'booking'
  | 'license'
  | 'info';

export interface AppNotification {
  id: string;
  tenantId?: string;
  recipientUserId?: number;
  recipientRole: 'customer' | 'admin';
  title: string;
  message: string;
  reason?: string;
  refundAmount?: number;
  kind: NotificationKind;
  link: string;
  read: boolean;
  createdAt: string;
}

export interface RentalAgreement {
  id: number;
  tenantId: string;
  reservationId: number;
  templateVersion: string;
  agreementText: string;
  signerUserId: number;
  signerName: string;
  signatureData: string;
  signedAt: string;
}

export type FuelLevel = 'Empty' | '1/4' | '1/2' | '3/4' | 'Full';

export interface VehicleInspection {
  id: number;
  tenantId: string;
  reservationId: number;
  phase: 'checkout' | 'checkin';
  inspectorUserId: number;
  inspectorName: string;
  fuelLevel: FuelLevel;
  mileageKm: number;
  damageNotes: string;
  photos: string[];
  lateFeePhp: number;
  damageChargePhp: number;
  chargeNotes?: string;
  recordedAt: string;
}

export interface DocumentAccessLog {
  id: number;
  tenantId: string;
  targetUserId: number;
  docType: 'license' | 'gov_id';
  accessedByUserId: number;
  accessedByEmail: string;
  accessedByRole: string;
  action: string;
  accessedAt: string;
}

export interface VeloRentDB {
  vehicles: Vehicle[];
  users: User[];
  reservations: Reservation[];
  payments: Payment[];
  feedbacks: Feedback[];
  notifications: AppNotification[];
}

export interface BootstrapResponse extends VeloRentDB {
  user: User | null;
  hasAdmin: boolean;
  requiresInviteForAdminSignup: boolean;
  availabilitySlots: AvailabilitySlot[];
  agreements: RentalAgreement[];
  inspections: VehicleInspection[];
  documentAccessLogs: DocumentAccessLog[];
  pilotTenantId: string;
}
