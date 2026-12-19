export type UserRole = 'customer' | 'admin' | 'super_admin';

export function isAdminRole(role?: UserRole | null): boolean {
  return role === 'admin' || role === 'super_admin';
}

export function isSuperAdminRole(role?: UserRole | null): boolean {
  return role === 'super_admin';
}

export type TransmissionType = 'Automatic' | 'Manual';
export type FuelType = 'Gasoline' | 'Diesel' | 'Electric' | 'Hybrid';
export type VehicleCategory = 'Sedan' | 'SUV' | 'MPV' | 'Van' | 'Hatchback';
export type AvailabilityStatus = 'Available' | 'Unavailable';

export interface VehicleGallery {
  front?: string;
  side?: string;
  rear?: string;
  interior?: string;
}

export interface Vehicle {
  id: number;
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
  first: string;
  last: string;
  email: string;
  password?: string;
  phone: string;
  license: string;
  licenseExpiry?: string;
  licenseFileName?: string;
  licenseDataUrl?: string;
  licenseStatus?: 'Verified' | 'Pending' | 'Not uploaded';
  dob?: string;
  address?: string;
  role: UserRole;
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

export interface Payment {
  id: number;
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
  submittedAt: string;
}

export interface Feedback {
  id: number;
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
}
