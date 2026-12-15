import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Car,
  CalendarClock,
  CreditCard,
  Users,
  UserCog,
  ArrowLeft,
  Plus,
  Edit3,
  LogOut,
  Search,
  ShieldCheck,
  Lock,
  CheckCircle2,
  RotateCcw,
  X,
  Crown,
  ArrowRight,
  AlertCircle,
  Trash2,
  MessageSquare,
  UploadCloud,
  FileCheck2,
  Eye,
  ClipboardCheck,
} from 'lucide-react';
import {
  DocumentAccessLog,
  Feedback,
  FuelLevel,
  FuelType,
  isAdminRole,
  isSuperAdminRole,
  LicenseVerificationStatus,
  Payment,
  PaymentMethod,
  PaymentStatus,
  RentalAgreement,
  Reservation,
  ReservationStatus,
  TransmissionType,
  User,
  Vehicle,
  VehicleCategory,
  VehicleInspection,
} from '../types';
import {
  ACTIVE_RESERVATION_STATUSES,
  METRO_MANILA_HUBS,
  countDays,
  expandDateRange,
  formatPeso,
  getOneYearLaterISO,
  getTodayISO,
  validateEmailWithDomainCheck,
  validatePasswordChange,
  validatePaymentAccountName,
  validatePaymentAccountNumber,
  validatePaymentReference,
  validatePhoneNumber,
} from '../utils/rentalHelpers';
import { VehicleMedia } from '../components/VehicleMedia';
import { ThemedDatePicker } from '../components/ThemedDatePicker';
import { NotificationBell } from '../components/NotificationBell';
import { PasswordInput } from '../components/PasswordInput';
import { compressImageFile } from '../utils/compressImage';

export type AdminTab =
  | 'overview'
  | 'vehicles'
  | 'reservations'
  | 'payments'
  | 'customers'
  | 'reviews'
  | 'account';

interface AdminDashboardPageProps {
  user: User | null;
  vehicles: Vehicle[];
  users: User[];
  reservations: Reservation[];
  payments: Payment[];
  feedbacks?: Feedback[];
  agreements?: RentalAgreement[];
  inspections?: VehicleInspection[];
  documentAccessLogs?: DocumentAccessLog[];
  initialTab?: AdminTab;
  initialRecordId?: number | null;
  deepLinkTick?: number;
  liveNotice?: { type: string; summary: string; at: string } | null;
  onDismissNotice?: () => void;
  onNavigate: (path: string) => void;
  onLogout: () => void;
  onSaveVehicle: (vehicle: Omit<Vehicle, 'id'> & { id?: number }) => Promise<void> | void;
  onToggleVehicleAvailability: (vehicleId: number) => void;
  onDeleteVehicle?: (vehicleId: number) => Promise<void>;
  onUpdateReservationStatus: (
    resId: number,
    status: ReservationStatus,
    adminNote?: string,
    rejectionReason?: string,
  ) => void;
  onEditReservation?: (payload: {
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
  }) => Promise<void>;
  onDeleteReservation?: (resId: number) => Promise<void>;
  onUpdatePaymentStatus: (
    paymentId: number,
    status: PaymentStatus,
    rejectionReason?: string,
  ) => void;
  onEditPayment?: (payload: {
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
  }) => Promise<void>;
  onDeletePayment?: (paymentId: number) => Promise<void>;
  onUpdateCustomerBan: (
    userId: number,
    banned: boolean,
    banReason?: string,
    banRemarks?: string,
  ) => void;
  onVerifyCustomerLicense: (
    userId: number,
    status: Exclude<LicenseVerificationStatus, 'Not uploaded'>,
    verificationNotes?: string,
  ) => void;
  onFetchPrivateDocument?: (
    userId: number,
    docType: 'license' | 'gov_id',
  ) => Promise<{
    dataUrl: string;
    fileName: string;
    expiresAt: string;
    signedUrl: string;
  }>;
  onSubmitVehicleInspection?: (payload: {
    reservationId: number;
    phase: 'checkout' | 'checkin';
    fuelLevel: FuelLevel;
    mileageKm: number;
    damageNotes: string;
    photos: string[];
    lateFeePhp?: number;
    damageChargePhp?: number;
    chargeNotes?: string;
  }) => Promise<unknown>;
  onEditUser?: (payload: {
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
  }) => Promise<void>;
  onDeleteUser?: (userId: number) => Promise<void>;
  onEditFeedback?: (payload: {
    id: number;
    rating: number;
    driverRating?: number | null;
    comment: string;
  }) => Promise<void>;
  onDeleteFeedback?: (feedbackId: number) => Promise<void>;
  onUpdateProfile: (updates: {
    first: string;
    last: string;
    phone: string;
    license: string;
    licenseExpiry?: string;
    licenseFileName?: string;
    licenseDataUrl?: string;
    licenseStatus?: LicenseVerificationStatus;
    dob?: string;
    address?: string;
  }) => Promise<void> | void;
  onChangePassword: (currentPw: string, newPw: string) => Promise<boolean>;
  onUpdateUserRole?: (userId: number, role: 'admin' | 'customer') => void;
  feedbacksCount?: number;
  notificationsCount?: number;
  onResetBookingsAndCalendar?: () => Promise<{ deletedCount: number }>;
}

export function AdminDashboardPage({
  user,
  vehicles: allVehicles,
  users,
  reservations: allReservations,
  payments: allPayments,
  feedbacks = [],
  agreements = [],
  inspections = [],
  documentAccessLogs = [],
  initialTab,
  initialRecordId,
  deepLinkTick = 0,
  liveNotice,
  onDismissNotice,
  onNavigate,
  onLogout,
  onSaveVehicle,
  onToggleVehicleAvailability,
  onDeleteVehicle,
  onUpdateReservationStatus,
  onEditReservation,
  onDeleteReservation,
  onUpdatePaymentStatus,
  onEditPayment,
  onDeletePayment,
  onUpdateCustomerBan,
  onVerifyCustomerLicense,
  onFetchPrivateDocument,
  onSubmitVehicleInspection,
  onEditUser,
  onDeleteUser,
  onEditFeedback,
  onDeleteFeedback,
  onUpdateProfile,
  onChangePassword,
  onUpdateUserRole,
  feedbacksCount = 0,
  notificationsCount = 0,
  onResetBookingsAndCalendar,
}: AdminDashboardPageProps) {
  const isSuperAdmin = isSuperAdminRole(user?.role);
  const isOwnerUnverified = !isSuperAdmin && user?.licenseStatus !== 'Verified';
  const [tab, setTab] = useState<AdminTab>(() =>
    (initialTab === 'customers' || initialTab === 'reviews') && !isSuperAdmin
      ? 'overview'
      : initialTab || 'overview',
  );
  const [period, setPeriod] = useState<'month' | 'all'>('all');
  const [ownerFilter, setOwnerFilter] = useState<string>('All');

  const activeTab: AdminTab =
    !isSuperAdmin && (tab === 'customers' || tab === 'reviews') ? 'overview' : tab;

  const selectTab = (nextTab: AdminTab) => {
    const resolvedTab: AdminTab =
      !isSuperAdmin && (nextTab === 'customers' || nextTab === 'reviews')
        ? 'overview'
        : nextTab;
    setTab(resolvedTab);
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/admin')) {
      const targetUrl = resolvedTab === 'overview' ? '/admin' : `/admin?tab=${resolvedTab}`;
      if (window.location.pathname + window.location.search !== targetUrl) {
        window.history.replaceState({}, '', targetUrl);
      }
    }
  };

  const vehicles = useMemo(
    () =>
      !user
        ? []
        : isSuperAdmin
        ? allVehicles
        : allVehicles.filter((v) => v.ownerId === user.id),
    [allVehicles, user, isSuperAdmin],
  );
  const ownedVehicleIds = useMemo(
    () => new Set(vehicles.map((v) => v.id)),
    [vehicles],
  );
  const reservations = useMemo(
    () =>
      isSuperAdmin
        ? allReservations
        : allReservations.filter((r) => ownedVehicleIds.has(r.vehicleId)),
    [allReservations, ownedVehicleIds, isSuperAdmin],
  );
  const ownedReservationIds = useMemo(
    () => new Set(reservations.map((r) => r.id)),
    [reservations],
  );
  const payments = useMemo(
    () =>
      isSuperAdmin
        ? allPayments
        : allPayments.filter((p) => ownedReservationIds.has(p.resId)),
    [allPayments, ownedReservationIds, isSuperAdmin],
  );

  const ownerAccounts = useMemo(
    () =>
      users
        .filter((u) => isAdminRole(u.role))
        .slice()
        .sort((a, b) => `${a.first} ${a.last}`.localeCompare(`${b.first} ${b.last}`)),
    [users],
  );

  const getOwnerLabel = (ownerId?: number) => {
    if (!ownerId) return 'Platform Owner';
    const owner = users.find((u) => u.id === ownerId);
    return owner ? `${owner.first} ${owner.last}`.trim() : `Owner #${ownerId}`;
  };

  // Vehicles filters + CRUD
  const [vehSearch, setVehSearch] = useState('');
  const [vehAvailFilter, setVehAvailFilter] = useState<'All' | 'Available' | 'Unavailable'>('All');
  const [editingVehicle, setEditingVehicle] = useState<Partial<Vehicle> | null>(null);
  const [vehicleFormError, setVehicleFormError] = useState('');
  const [vehicleSaveBusy, setVehicleSaveBusy] = useState(false);
  const [uploadingAngles, setUploadingAngles] = useState<
    Partial<Record<'front' | 'side' | 'rear' | 'interior', boolean>>
  >({});
  const [blockFrom, setBlockFrom] = useState('');
  const [blockTo, setBlockTo] = useState('');

  // Reservations master-detail
  const [resSearch, setResSearch] = useState('');
  const [resFilter, setResFilter] = useState<string>('All');
  const [selectedResId, setSelectedResId] = useState<number | null>(
    reservations[0]?.id ?? null,
  );
  const [resNoteDraft, setResNoteDraft] = useState('');
  const [rejectingResId, setRejectingResId] = useState<number | null>(null);
  const [resRejectReason, setResRejectReason] = useState('Vehicle under scheduled maintenance');

  // Payments master-detail
  const [paySearch, setPaySearch] = useState('');
  const [payFilter, setPayFilter] = useState<string>('All');
  const [selectedPayId, setSelectedPayId] = useState<number | null>(
    payments[0]?.id ?? null,
  );
  const [rejectingPayId, setRejectingPayId] = useState<number | null>(null);
  const [payRejectReason, setPayRejectReason] = useState('Invalid or mismatched payment reference');

  // Entities governance (Super Admin: Car Owners & Customers)
  const [custSearch, setCustSearch] = useState('');
  const [custFilter, setCustFilter] = useState<
    'All' | 'Owners' | 'Customers' | 'PendingLTO' | 'Active' | 'Banned'
  >('All');
  const [selectedCustId, setSelectedCustId] = useState<number | null>(
    users.find((u) => u.role !== 'super_admin' && u.id !== user?.id)?.id ?? null,
  );
  const [banReason, setBanReason] = useState('Late return');
  const [banRemarks, setBanRemarks] = useState('');

  // Logged-in Owner / Admin credential editor
  const [admFirst, setAdmFirst] = useState(user?.first || '');
  const [admLast, setAdmLast] = useState(user?.last || '');
  const [admPhone, setAdmPhone] = useState(user?.phone || '');
  const [admAddress, setAdmAddress] = useState(user?.address || 'Metro Manila Hub');
  const [admLicense, setAdmLicense] = useState(user?.license || '');
  const [admLicenseExpiry, setAdmLicenseExpiry] = useState(user?.licenseExpiry || '');
  const [admLicenseFileName, setAdmLicenseFileName] = useState(user?.licenseFileName || '');
  const [admLicenseDataUrl, setAdmLicenseDataUrl] = useState<string | undefined>(
    user?.licenseDataUrl,
  );
  const [admErr, setAdmErr] = useState('');
  const [admSavedMsg, setAdmSavedMsg] = useState('');
  const [admCurPw, setAdmCurPw] = useState('');
  const [admNewPw, setAdmNewPw] = useState('');
  const [admConfPw, setAdmConfPw] = useState('');
  const [admPwErr, setAdmPwErr] = useState('');
  const [admPwMsg, setAdmPwMsg] = useState('');
  const [admPwBusy, setAdmPwBusy] = useState(false);

  // Admin "View" popup inspector for entity credentials, reservations & payments
  const [detailModal, setDetailModal] = useState<
    | { kind: 'reservation'; id: number }
    | { kind: 'payment'; id: number }
    | { kind: 'customer'; id: number }
    | null
  >(null);

  const [confirmResetKind, setConfirmResetKind] = useState<'bookings' | null>(null);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetStatusMsg, setResetStatusMsg] = useState('');

  // Super Admin Full Edit / Delete states
  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'vehicle' | 'reservation' | 'payment' | 'user' | 'feedback';
    id: number;
    label: string;
  } | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const [saEditRes, setSaEditRes] = useState<{
    id: number;
    vehicleId: number;
    start: string;
    end: string;
    pickupHub: string;
    withDriver: boolean;
    status: ReservationStatus;
    total: number;
    note: string;
    adminNote: string;
    rejectionReason: string;
  } | null>(null);

  const [saEditPay, setSaEditPay] = useState<{
    id: number;
    method: PaymentMethod;
    accountName: string;
    accountNumber: string;
    ref: string;
    amount: number;
    status: PaymentStatus;
    rejectionReason: string;
    refundStatus: 'None' | 'Processing' | 'Refunded';
    refundAmount: number;
    refundRef: string;
  } | null>(null);

  const [saEditUser, setSaEditUser] = useState<{
    userId: number;
    first: string;
    last: string;
    email: string;
    phone: string;
    license: string;
    licenseExpiry: string;
    licenseStatus: LicenseVerificationStatus;
    dob: string;
    address: string;
    role: 'admin' | 'customer';
    banned: boolean;
    banReason: string;
    banRemarks: string;
  } | null>(null);

  const [verificationNotesDraft, setVerificationNotesDraft] = useState('');
  const [docViewer, setDocViewer] = useState<{
    userId: number;
    userName: string;
    docType: 'license' | 'gov_id';
    loading: boolean;
    error?: string;
    dataUrl?: string;
    fileName?: string;
    expiresAt?: string;
  } | null>(null);

  const [inspectionModal, setInspectionModal] = useState<{
    reservationId: number;
    phase: 'checkout' | 'checkin';
    fuelLevel: FuelLevel;
    mileageKm: string;
    damageNotes: string;
    photos: string[];
    lateFeePhp: string;
    damageChargePhp: string;
    chargeNotes: string;
    error: string;
    busy: boolean;
  } | null>(null);

  const [saEditFeedback, setSaEditFeedback] = useState<{
    id: number;
    rating: number;
    driverRating: number;
    withDriver: boolean;
    comment: string;
  } | null>(null);

  const [saModalBusy, setSaModalBusy] = useState(false);
  const [saModalError, setSaModalError] = useState('');
  const [reviewSearch, setReviewSearch] = useState('');

  useEffect(() => {
    if (initialTab) {
      setTab(
        (initialTab === 'customers' || initialTab === 'reviews') && !isSuperAdmin
          ? 'overview'
          : initialTab,
      );
    }
    if (initialRecordId) {
      if (initialTab === 'reservations') {
        setResFilter('All');
        setResSearch('');
        setSelectedResId(initialRecordId);
        const matched = reservations.find((r) => r.id === initialRecordId);
        setResNoteDraft(matched?.adminNote || '');
        setDetailModal({ kind: 'reservation', id: initialRecordId });
      } else if (initialTab === 'payments') {
        setPayFilter('All');
        setPaySearch('');
        setSelectedPayId(initialRecordId);
        setDetailModal({ kind: 'payment', id: initialRecordId });
      } else if (initialTab === 'customers' && isSuperAdmin) {
        setCustFilter('All');
        setCustSearch('');
        setSelectedCustId(initialRecordId);
        const matchedCust = users.find((u) => u.id === initialRecordId);
        setVerificationNotesDraft(matchedCust?.verificationNotes || '');
        setDetailModal({ kind: 'customer', id: initialRecordId });
      }
    }
  }, [initialTab, initialRecordId, deepLinkTick, isSuperAdmin]);

  useEffect(() => {
    if (!initialRecordId || initialTab !== 'reservations') return;
    const matched = reservations.find((r) => r.id === initialRecordId);
    if (matched) {
      setResNoteDraft((prev) => prev || matched.adminNote || '');
    }
  }, [initialTab, initialRecordId, reservations]);

  useEffect(() => {
    if (!user) return;
    setAdmFirst(user.first);
    setAdmLast(user.last);
    setAdmPhone(user.phone);
    setAdmAddress(user.address || 'Metro Manila Hub');
    setAdmLicense(user.license || '');
    setAdmLicenseExpiry(user.licenseExpiry || '');
    setAdmLicenseFileName(user.licenseFileName || '');
    setAdmLicenseDataUrl(user.licenseDataUrl);
  }, [user]);

  useEffect(() => {
    setRejectingResId(null);
    const matched = reservations.find((r) => r.id === selectedResId);
    setResNoteDraft(matched?.adminNote || '');
  }, [selectedResId]);

  useEffect(() => {
    setRejectingPayId(null);
  }, [selectedPayId]);

  useEffect(() => {
    if (!detailModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDetailModal(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [detailModal]);

  const currentMonthKey = getTodayISO().slice(0, 7);
  const currentMonthLabel = new Date().toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
  });

  const scopedReservations = useMemo(() => {
    if (period === 'all') return reservations;
    return reservations.filter((r) => r.start.startsWith(currentMonthKey));
  }, [reservations, period, currentMonthKey]);

  const scopedPayments = useMemo(() => {
    if (period === 'all') return payments;
    return payments.filter((p) => p.submittedAt.startsWith(currentMonthKey));
  }, [payments, period, currentMonthKey]);

  const dashboardStats = useMemo(() => {
    const avail = vehicles.filter((v) => v.available === 'Available').length;
    const unavail = vehicles.length - avail;
    const pending = scopedReservations.filter((r) => r.status === 'Pending').length;
    const unconfirmed = scopedReservations.filter((r) => r.status === 'Unconfirmed').length;
    const completed = scopedReservations.filter((r) => r.status === 'Completed').length;
    const verifiedPaid = scopedPayments
      .filter((p) => p.status === 'Verified')
      .reduce((sum, p) => sum + p.amount, 0);

    return {
      registered: vehicles.length,
      avail,
      unavail,
      pending,
      unconfirmed,
      completed,
      verifiedPaid,
    };
  }, [vehicles, scopedReservations, scopedPayments]);

  const monthlyRevenue = useMemo(() => {
    const now = new Date();
    const months = Array.from({ length: 4 }, (_, idx) => {
      const dt = new Date(now.getFullYear(), now.getMonth() - (3 - idx), 1);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const label = dt.toLocaleDateString('en-US', { month: 'short' });
      return { key, label };
    });
    return months.map((m) => {
      const rev = payments
        .filter((p) => p.status === 'Verified' && p.submittedAt.startsWith(m.key))
        .reduce((s, p) => s + p.amount, 0);
      return { label: m.label, revenue: rev };
    });
  }, [payments]);

  const statusBreakdown = useMemo(() => {
    const statuses: ReservationStatus[] = [
      'Pending',
      'Unconfirmed',
      'Cancel Requested',
      'Approved',
      'Ongoing',
      'Completed',
    ];
    return statuses.map((s) => ({
      label: s,
      count: scopedReservations.filter((r) => r.status === s).length,
    }));
  }, [scopedReservations]);

  const pilotMetrics = useMemo(() => {
    const now = Date.now();
    const thirtyDaysAgoIso = new Date(now - 29 * 86_400_000).toISOString().slice(0, 10);
    const todayIso = getTodayISO();
    const utilizedDayKeys = new Set<string>();
    reservations.forEach((r) => {
      if (r.status === 'Approved' || r.status === 'Ongoing' || r.status === 'Completed') {
        expandDateRange(r.start, r.end).forEach((d) => {
          if (d >= thirtyDaysAgoIso && d <= todayIso) {
            utilizedDayKeys.add(`${r.vehicleId}:${d}`);
          }
        });
      }
    });
    const capacityDays = Math.max(1, vehicles.length) * 30;
    const utilizationRate = Math.min(100, Math.round((utilizedDayKeys.size / capacityDays) * 100));

    const totalPays = payments.length;
    const verifiedPays = payments.filter((p) => p.status === 'Verified').length;
    const webhookVerifiedPays = payments.filter((p) => Boolean(p.webhookEventId)).length;
    const paymentSuccessRate = totalPays > 0 ? Math.round((verifiedPays / totalPays) * 100) : 0;

    const turnaroundHours: number[] = [];
    users.forEach((u) => {
      if (u.licenseStatus === 'Verified' && u.registeredAt && u.verifiedAt) {
        const startMs = Date.parse(u.registeredAt);
        const endMs = Date.parse(u.verifiedAt);
        if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs >= startMs) {
          turnaroundHours.push((endMs - startMs) / 3_600_000);
        }
      }
    });
    const avgTurnaroundHours =
      turnaroundHours.length > 0
        ? Math.round((turnaroundHours.reduce((a, b) => a + b, 0) / turnaroundHours.length) * 10) / 10
        : null;

    const approvedOrDone = reservations.filter((r) =>
      ['Approved', 'Ongoing', 'Completed'].includes(r.status),
    ).length;

    return {
      utilizationRate,
      utilizedVehicleDays: utilizedDayKeys.size,
      totalBookings: reservations.length,
      approvedOrDone,
      paymentSuccessRate,
      webhookVerifiedPays,
      avgTurnaroundHours,
    };
  }, [vehicles, reservations, payments, users]);

  if (!user || !isAdminRole(user.role)) {
    return (
      <div className="min-h-screen bg-[#F3F4F6] px-4 py-16 text-[#1C1F26]">
        <div className="mx-auto max-w-md rounded-2xl border border-[#E2E5EC] bg-white p-8 text-center">
          <p className="text-xs font-semibold text-[#6B47E9]">Owner &amp; Admin Portal</p>
          <h1 className="font-display mt-1 text-2xl font-extrabold">Admin sign-in required</h1>
          <p className="mt-2 text-sm text-[#5B606B]">
            Log in with a car owner/admin email &amp; password account to manage vehicle listings, approve reservations, and verify payment proofs.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="h-10 rounded-lg bg-[#6B47E9] px-5 text-sm font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
            >
              Go to login
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="h-10 rounded-lg border border-[#D5D8DE] bg-white px-5 text-sm font-semibold text-[#1C1F26] cursor-pointer"
            >
              Browse vehicles
            </button>
          </div>
        </div>
      </div>
    );
  }

  const maxRev = Math.max(1, ...monthlyRevenue.map((m) => m.revenue));
  const maxStatusCount = Math.max(1, ...statusBreakdown.map((s) => s.count));

  const openNewVehicleForm = () => {
    if (isOwnerUnverified) return;
    setVehicleFormError('');
    setEditingVehicle({
      brand: '',
      model: '',
      year: 2025,
      type: 'Sedan',
      color: 'Silver',
      plateNumber: '',
      seats: 5,
      trans: 'Automatic',
      fuel: 'Gasoline',
      rate: 1800,
      rating: 5.0,
      available: 'Available',
      hub: METRO_MANILA_HUBS[0],
      description: '',
      withDriverAvailable: true,
      driverRate: 850,
      blocked: [],
      gallery: {},
    });
    setBlockFrom('');
    setBlockTo('');
  };

  const handleSaveVehicleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingVehicle || vehicleSaveBusy) return;
    setVehicleFormError('');
    if (!editingVehicle.brand?.trim() || !editingVehicle.model?.trim()) {
      setVehicleFormError('Brand and model are required.');
      return;
    }
    const cleanPlate = editingVehicle.plateNumber?.trim().toUpperCase();
    if (!cleanPlate) {
      setVehicleFormError('A unique plate number is required.');
      return;
    }

    const coverImage = editingVehicle.gallery?.front || editingVehicle.imageUrl;
    setVehicleSaveBusy(true);
    try {
      await onSaveVehicle({
        id: editingVehicle.id,
        ...(isSuperAdmin && editingVehicle.ownerId ? { ownerId: editingVehicle.ownerId } : {}),
        brand: editingVehicle.brand.trim(),
        model: editingVehicle.model.trim(),
        year: Number(editingVehicle.year) || 2025,
        type: (editingVehicle.type as VehicleCategory) || 'Sedan',
        color: editingVehicle.color?.trim() || 'Silver',
        plateNumber: cleanPlate,
        seats: Number(editingVehicle.seats) || 5,
        trans: (editingVehicle.trans as TransmissionType) || 'Automatic',
        fuel: (editingVehicle.fuel as FuelType) || 'Gasoline',
        rate: Number(editingVehicle.rate) || 1500,
        rating: Number(editingVehicle.rating) || 4.8,
        available: editingVehicle.available === 'Unavailable' ? 'Unavailable' : 'Available',
        hub: editingVehicle.hub || METRO_MANILA_HUBS[0],
        description:
          editingVehicle.description?.trim() ||
          'Well-maintained Metro Manila rental vehicle.',
        withDriverAvailable: Boolean(editingVehicle.withDriverAvailable),
        driverRate: editingVehicle.withDriverAvailable
          ? Number(editingVehicle.driverRate) || 800
          : 0,
        blocked: editingVehicle.blocked || [],
        imageUrl: coverImage,
        gallery: {
          side: editingVehicle.gallery?.side,
          rear: editingVehicle.gallery?.rear,
          interior: editingVehicle.gallery?.interior,
        },
      });
      setEditingVehicle(null);
    } catch (err) {
      setVehicleFormError(
        err instanceof Error ? err.message : 'Unable to save vehicle listing.',
      );
    } finally {
      setVehicleSaveBusy(false);
    }
  };

  const handleAddBlockRange = () => {
    if (!editingVehicle || !blockFrom) return;
    const end = blockTo && blockTo >= blockFrom ? blockTo : blockFrom;
    const expanded = expandDateRange(blockFrom, end);
    const merged = Array.from(new Set([...(editingVehicle.blocked || []), ...expanded])).sort();
    setEditingVehicle({ ...editingVehicle, blocked: merged });
    setBlockFrom('');
    setBlockTo('');
  };

  const handleVehicleAngleImage = (
    angle: 'front' | 'side' | 'rear' | 'interior',
    value?: string,
  ) => {
    setEditingVehicle((prev) => {
      if (!prev) return prev;
      if (angle === 'front') {
        const { front: _omit, ...restGallery } = prev.gallery || {};
        return {
          ...prev,
          imageUrl: value,
          gallery: restGallery,
        };
      }
      return {
        ...prev,
        gallery: { ...(prev.gallery || {}), [angle]: value },
      };
    });
  };

  const handleVehicleImageUpload = async (
    angle: 'front' | 'side' | 'rear' | 'interior',
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editingVehicle) return;
    setUploadingAngles((prev) => ({ ...prev, [angle]: true }));
    try {
      const compressed = await compressImageFile(file, {
        maxDimension: 860,
        quality: 0.76,
        maxDataUrlLength: 180_000,
      });
      handleVehicleAngleImage(angle, compressed);
    } finally {
      setUploadingAngles((prev) => ({ ...prev, [angle]: false }));
    }
  };

  const pendingBookingCount = reservations.filter(
    (r) => r.status === 'Pending' || r.status === 'Unconfirmed',
  ).length;
  const cancelReqCount = reservations.filter(
    (r) => r.status === 'Cancel Requested',
  ).length;
  const pendingResCount = pendingBookingCount + cancelReqCount;
  const pendingPayCount = payments.filter((p) => p.status === 'Pending').length;
  const managedEntities = users.filter(
    (u) => u.id !== user.id && u.role !== 'super_admin',
  );
  const ownerEntitiesCount = managedEntities.filter((u) => u.role === 'admin').length;
  const customerEntitiesCount = managedEntities.filter((u) => u.role === 'customer').length;
  const bannedEntitiesCount = managedEntities.filter((u) => u.banned).length;
  const pendingLtoCount = managedEntities.filter(
    (u) =>
      u.licenseStatus === 'Pending' ||
      (u.role === 'admin' && u.licenseStatus !== 'Verified'),
  ).length;

  const navSections: Array<{
    heading: string;
    items: Array<{
      id: AdminTab;
      label: string;
      icon: typeof BarChart3;
      badge?: number;
      urgent?: boolean;
    }>;
  }> = [
    {
      heading: isSuperAdmin ? 'Platform Operations' : 'Operations',
      items: [
        { id: 'overview', label: 'Dashboard', icon: BarChart3 },
        { id: 'vehicles', label: isSuperAdmin ? 'All Vehicles' : 'Vehicles', icon: Car, badge: vehicles.length },
        {
          id: 'reservations',
          label: 'Reservations',
          icon: CalendarClock,
          badge: pendingResCount > 0 ? pendingResCount : reservations.length,
          urgent: pendingResCount > 0,
        },
        {
          id: 'payments',
          label: 'Payments',
          icon: CreditCard,
          badge: pendingPayCount > 0 ? pendingPayCount : payments.length,
          urgent: pendingPayCount > 0,
        },
      ],
    },
    ...(isSuperAdmin
      ? [
          {
            heading: 'Super Admin Governance',
            items: [
              {
                id: 'customers' as AdminTab,
                label: 'Owners & Customers',
                icon: Users,
                badge: pendingLtoCount > 0 ? pendingLtoCount : managedEntities.length,
                urgent: pendingLtoCount > 0,
              },
              {
                id: 'reviews' as AdminTab,
                label: 'Reviews & Ratings',
                icon: MessageSquare,
                badge: feedbacks.length,
              },
            ],
          },
        ]
      : []),
    {
      heading: 'Settings',
      items: [{ id: 'account', label: 'My Account', icon: UserCog }],
    },
  ];
  const allNavItems = navSections.flatMap((s) => s.items);

  const handleAdminLicenseUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAdmLicenseFileName(file.name);
    const compressed = await compressImageFile(file, {
      maxDimension: 1080,
      quality: 0.78,
    });
    setAdmLicenseDataUrl(compressed);
  };

  const handleAdminProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdmErr('');
    setAdmSavedMsg('');
    if (!admFirst.trim() || !admLast.trim()) return;
    const resolvedPhone = admPhone.trim() || (isSuperAdmin ? '0917 555 0000' : '');
    const phoneErr = validatePhoneNumber(resolvedPhone);
    if (phoneErr) {
      setAdmErr(phoneErr);
      return;
    }
    const cleanLic = admLicense.trim().toUpperCase();
    if (!isSuperAdmin && (!cleanLic || !/^[A-Z0-9-]{6,20}$/.test(cleanLic))) {
      setAdmErr("Enter a valid LTO driver's license number (e.g. N01-23-000123).");
      return;
    }
    const licenseChanged =
      cleanLic !== (user?.license || '') ||
      admLicenseFileName !== (user?.licenseFileName || '') ||
      admLicenseDataUrl !== user?.licenseDataUrl;
    const nextLicenseStatus: LicenseVerificationStatus = isSuperAdmin
      ? 'Verified'
      : licenseChanged
      ? admLicenseFileName || admLicenseDataUrl || cleanLic
        ? 'Pending'
        : 'Not uploaded'
      : user?.licenseStatus ||
        (admLicenseFileName || admLicenseDataUrl || cleanLic ? 'Pending' : 'Not uploaded');

    try {
      await onUpdateProfile({
        first: admFirst.trim(),
        last: admLast.trim(),
        phone: resolvedPhone,
        license: isSuperAdmin ? cleanLic || 'SUPER-ADMIN' : cleanLic,
        licenseExpiry: admLicenseExpiry || undefined,
        licenseFileName: admLicenseFileName || undefined,
        licenseDataUrl: admLicenseDataUrl,
        licenseStatus: nextLicenseStatus,
        address: admAddress.trim() || 'Metro Manila Hub',
      });
      setAdmSavedMsg(
        isSuperAdmin
          ? 'Super Admin profile saved and synced.'
          : licenseChanged
          ? 'Profile saved and LTO license submitted for Super Admin approval.'
          : 'Owner profile saved and synced.',
      );
      window.setTimeout(() => setAdmSavedMsg(''), 4000);
    } catch (err) {
      setAdmErr(
        err instanceof Error ? err.message : 'Unable to save profile details.',
      );
    }
  };

  const handleAdminPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdmPwErr('');
    setAdmPwMsg('');
    const pwErr = validatePasswordChange(admCurPw, admNewPw, admConfPw);
    if (pwErr) {
      setAdmPwErr(pwErr);
      return;
    }
    setAdmPwBusy(true);
    try {
      const ok = await onChangePassword(admCurPw, admNewPw);
      if (!ok) {
        setAdmPwErr('Current password is incorrect (or re-login required for cloud change).');
        return;
      }
      setAdmCurPw('');
      setAdmNewPw('');
      setAdmConfPw('');
      setAdmPwMsg('Admin password updated and synced.');
    } catch (err) {
      setAdmPwErr(
        err instanceof Error ? err.message : 'Unable to change password.',
      );
    } finally {
      setAdmPwBusy(false);
    }
  };

  const executeResetRecords = async () => {
    if (!onResetBookingsAndCalendar) return;
    setResetBusy(true);
    setResetStatusMsg('');
    try {
      const result = await onResetBookingsAndCalendar();
      setConfirmResetKind(null);
      setDetailModal(null);
      setSelectedResId(null);
      setSelectedPayId(null);
      setResetStatusMsg(
        result.deletedCount > 0
          ? `Cleared ${result.deletedCount} bookings, availability calendar items, payments, reviews, and notifications for your listed vehicles.`
          : 'All bookings, availability calendar blocks, payments, reviews, and notifications for your vehicles are already clean.',
      );
    } catch (err) {
      setResetStatusMsg(
        err instanceof Error
          ? err.message
          : 'Unable to clear records right now. Please try again.',
      );
    } finally {
      setResetBusy(false);
    }
  };

  const openPrivateDocModal = async (targetUser: User, docType: 'license' | 'gov_id') => {
    if (!onFetchPrivateDocument) return;
    setDocViewer({
      userId: targetUser.id,
      userName: `${targetUser.first} ${targetUser.last}`.trim(),
      docType,
      loading: true,
    });
    try {
      const doc = await onFetchPrivateDocument(targetUser.id, docType);
      setDocViewer({
        userId: targetUser.id,
        userName: `${targetUser.first} ${targetUser.last}`.trim(),
        docType,
        loading: false,
        dataUrl: doc.dataUrl,
        fileName: doc.fileName,
        expiresAt: doc.expiresAt,
      });
    } catch (err) {
      setDocViewer({
        userId: targetUser.id,
        userName: `${targetUser.first} ${targetUser.last}`.trim(),
        docType,
        loading: false,
        error: err instanceof Error ? err.message : 'Unable to load encrypted document.',
      });
    }
  };

  const openInspectionModal = (res: Reservation, phase: 'checkout' | 'checkin') => {
    const existing = inspections.find(
      (i) => i.reservationId === res.id && i.phase === phase,
    );
    setInspectionModal({
      reservationId: res.id,
      phase,
      fuelLevel: existing?.fuelLevel || 'Full',
      mileageKm: existing ? String(existing.mileageKm) : '',
      damageNotes: existing?.damageNotes || '',
      photos: existing?.photos || [],
      lateFeePhp: existing?.lateFeePhp ? String(existing.lateFeePhp) : '0',
      damageChargePhp: existing?.damageChargePhp ? String(existing.damageChargePhp) : '0',
      chargeNotes: existing?.chargeNotes || '',
      error: '',
      busy: false,
    });
  };

  const handleInspectionPhotoAdd = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 4);
    e.target.value = '';
    if (files.length === 0 || !inspectionModal) return;
    const compressedList: string[] = [];
    for (const f of files) {
      const dataUrl = await compressImageFile(f, {
        maxDimension: 900,
        quality: 0.72,
        maxDataUrlLength: 140_000,
      });
      compressedList.push(dataUrl);
    }
    setInspectionModal((prev) =>
      prev
        ? {
            ...prev,
            photos: [...prev.photos, ...compressedList].slice(0, 4),
          }
        : prev,
    );
  };

  const handleSubmitInspectionForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectionModal || !onSubmitVehicleInspection || inspectionModal.busy) return;
    const mileage = Number(inspectionModal.mileageKm);
    if (!Number.isFinite(mileage) || mileage < 0) {
      setInspectionModal((prev) =>
        prev ? { ...prev, error: 'Enter a valid odometer reading in kilometers.' } : prev,
      );
      return;
    }
    if (inspectionModal.photos.length === 0) {
      setInspectionModal((prev) =>
        prev ? { ...prev, error: 'Upload at least 1 condition photo before submitting.' } : prev,
      );
      return;
    }
    setInspectionModal((prev) => (prev ? { ...prev, busy: true, error: '' } : prev));
    try {
      await onSubmitVehicleInspection({
        reservationId: inspectionModal.reservationId,
        phase: inspectionModal.phase,
        fuelLevel: inspectionModal.fuelLevel,
        mileageKm: Math.round(mileage),
        damageNotes: inspectionModal.damageNotes.trim() || 'No visible damage noted.',
        photos: inspectionModal.photos,
        ...(inspectionModal.phase === 'checkin'
          ? {
              lateFeePhp: Math.max(0, Number(inspectionModal.lateFeePhp) || 0),
              damageChargePhp: Math.max(0, Number(inspectionModal.damageChargePhp) || 0),
              chargeNotes: inspectionModal.chargeNotes.trim() || undefined,
            }
          : {}),
      });
      setInspectionModal(null);
    } catch (err) {
      setInspectionModal((prev) =>
        prev
          ? {
              ...prev,
              busy: false,
              error: err instanceof Error ? err.message : 'Unable to save inspection.',
            }
          : prev,
      );
    }
  };

  const statusColor = (status: string) => {
    if (
      status === 'Approved' ||
      status === 'Completed' ||
      status === 'Verified' ||
      status === 'Available' ||
      status === 'Active'
    ) {
      return 'text-[#1E6B34]';
    }
    if (status === 'Refunded') {
      return 'text-[#6B47E9]';
    }
    if (
      status === 'Pending' ||
      status === 'Unconfirmed' ||
      status === 'Ongoing' ||
      status === 'Cancel Requested' ||
      status === 'Resubmission Requested'
    ) {
      return 'text-[#B45309]';
    }
    return 'text-[#B3261E]';
  };

  const filteredVehicles = vehicles.filter((v) => {
    const q = vehSearch.trim().toLowerCase();
    const ownerLabel = getOwnerLabel(v.ownerId).toLowerCase();
    const matchText =
      !q || `${v.brand} ${v.model} ${v.plateNumber} ${ownerLabel}`.toLowerCase().includes(q);
    const matchAvail = vehAvailFilter === 'All' || v.available === vehAvailFilter;
    const matchOwner =
      !isSuperAdmin || ownerFilter === 'All' || String(v.ownerId ?? '') === ownerFilter;
    return matchText && matchAvail && matchOwner;
  });

  const filteredReservations = reservations
    .filter((r) => {
      const cust = users.find((u) => u.id === r.userId);
      const veh = vehicles.find((v) => v.id === r.vehicleId);
      const ownerLabel = getOwnerLabel(veh?.ownerId).toLowerCase();
      const q = resSearch.trim().toLowerCase();
      const matchText =
        !q ||
        `#${r.id} ${cust?.first || ''} ${cust?.last || ''} ${veh?.brand || ''} ${veh?.model || ''} ${ownerLabel}`
          .toLowerCase()
          .includes(q);
      const matchStatus = resFilter === 'All' || r.status === resFilter;
      const matchOwner =
        !isSuperAdmin || ownerFilter === 'All' || String(veh?.ownerId ?? '') === ownerFilter;
      return matchText && matchStatus && matchOwner;
    })
    .slice()
    .sort((a, b) => b.id - a.id);

  const activeRes =
    filteredReservations.find((r) => r.id === selectedResId) ||
    filteredReservations[0] ||
    null;

  const filteredPayments = payments
    .filter((p) => {
      const cust = users.find((u) => u.id === p.userId);
      const linkedRes = reservations.find((r) => r.id === p.resId);
      const veh = linkedRes ? vehicles.find((v) => v.id === linkedRes.vehicleId) : undefined;
      const ownerLabel = getOwnerLabel(veh?.ownerId).toLowerCase();
      const q = paySearch.trim().toLowerCase();
      const matchText =
        !q ||
        `#${p.id} ${p.ref} ${cust?.first || ''} ${cust?.last || ''} ${ownerLabel}`
          .toLowerCase()
          .includes(q);
      const matchStatus = payFilter === 'All' || p.status === payFilter;
      const matchOwner =
        !isSuperAdmin || ownerFilter === 'All' || String(veh?.ownerId ?? '') === ownerFilter;
      return matchText && matchStatus && matchOwner;
    })
    .slice()
    .sort((a, b) => b.id - a.id);

  const activePay =
    filteredPayments.find((p) => p.id === selectedPayId) ||
    filteredPayments[0] ||
    null;

  const filteredCustomers = managedEntities
    .filter((c) => {
      const q = custSearch.trim().toLowerCase();
      const matchText =
        !q ||
        `${c.first} ${c.last} ${c.email} ${c.phone} ${c.license}`.toLowerCase().includes(q);
      const matchStatus =
        custFilter === 'All' ||
        (custFilter === 'Owners'
          ? c.role === 'admin'
          : custFilter === 'Customers'
          ? c.role === 'customer'
          : custFilter === 'PendingLTO'
          ? c.licenseStatus === 'Pending' || (c.role === 'admin' && c.licenseStatus !== 'Verified')
          : custFilter === 'Active'
          ? !c.banned
          : c.banned);
      return matchText && matchStatus;
    })
    .slice()
    .sort((a, b) => {
      if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
      return b.id - a.id;
    });

  const activeCust =
    filteredCustomers.find((c) => c.id === selectedCustId) ||
    filteredCustomers[0] ||
    null;

  const totalVerifiedReceived = payments
    .filter((p) => p.status === 'Verified')
    .reduce((sum, p) => sum + p.amount, 0);

  const totalRefunded = payments
    .filter((p) => p.refundStatus === 'Refunded' || p.status === 'Refunded')
    .reduce((sum, p) => sum + (p.refundAmount ?? p.amount), 0);

  const ownerFullName = `${user.first} ${user.last}`.trim() || (isSuperAdmin ? 'Super Admin' : 'Car Owner');

  return (
    <div className="min-h-screen bg-[#F3F4F6] text-[#1C1F26] lg:grid lg:grid-cols-[272px_1fr]">
      {/* Sidebar */}
      <aside className="flex flex-col border-b border-[#E2E5EC] bg-white p-5 lg:min-h-screen lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="font-display text-xl font-extrabold tracking-tight text-[#1C1F26] cursor-pointer"
          >
            <span className="text-[#6B47E9]">Velo</span>Rent
          </button>
          {isSuperAdmin ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-[#F3EEFF] px-2 py-0.5 text-[11px] font-bold text-[#6B47E9]">
              <Crown className="h-3 w-3" />
              Super Admin
            </span>
          ) : (
            <span className="text-xs font-semibold text-[#6B47E9]">Owner Portal</span>
          )}
        </div>

        <button
          type="button"
          onClick={() => selectTab('account')}
          className="mt-4 w-full rounded-xl border border-[#ECEDF2] bg-[#F8F9FB] px-3.5 py-2.5 text-left transition-colors hover:border-[#6B47E9] cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-xs font-bold text-[#1C1F26]">{ownerFullName}</p>
            <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-[#6B47E9]">
              {isSuperAdmin ? 'Authority' : 'Owner'}
            </span>
          </div>
          <p className="truncate text-[11px] text-[#5B606B]">{user.email}</p>
          <p className="mt-0.5 text-[11px] font-semibold text-[#6B47E9]">
            {isSuperAdmin ? 'Manage authority profile →' : 'Edit owner profile →'}
          </p>
        </button>

        <nav className="mt-5 space-y-5" aria-label="Portal navigation">
          {navSections.map((section) => (
            <div key={section.heading}>
              <p className="mb-1.5 px-2 text-[10px] font-bold uppercase tracking-wider text-[#7B8190]">
                {section.heading}
              </p>
              <div className="flex flex-wrap gap-1.5 lg:flex-col">
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectTab(item.id)}
                      className={`inline-flex h-10 items-center justify-between gap-2 rounded-lg px-3.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer lg:w-full ${
                        active
                          ? 'bg-[#6B47E9] text-white'
                          : 'text-[#4A4F5A] hover:bg-[#F4F5F7] hover:text-[#1C1F26]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{item.label}</span>
                      </span>
                      {typeof item.badge === 'number' && (
                        <span
                          className={`font-mono-num rounded-md px-1.5 py-0.5 text-[11px] font-bold ${
                            active
                              ? 'bg-white/20 text-white'
                              : item.urgent
                              ? 'bg-[#FEF3C7] text-[#B45309]'
                              : 'bg-[#F3F4F6] text-[#5B606B]'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="mt-6 flex flex-wrap gap-2 border-t border-[#ECEDF2] pt-5 lg:mt-auto lg:flex-col">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#D5D8DE] bg-white px-3.5 text-sm font-medium text-[#1C1F26] hover:bg-[#F4F5F7] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Public storefront</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex h-10 items-center gap-2 rounded-lg px-3.5 text-sm font-medium text-[#B3261E] hover:bg-[#FEF2F2] cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Log out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="min-w-0 p-5 sm:p-8">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DDE0E7] pb-5">
          <div>
            <p className="text-xs font-semibold text-[#6B47E9]">
              {isSuperAdmin ? 'Super Admin Authority' : ownerFullName} /{' '}
              {allNavItems.find((i) => i.id === activeTab)?.label}
            </p>
            <h1 className="font-display mt-1 text-2xl font-extrabold tracking-tight">
              {activeTab === 'overview' && (isSuperAdmin ? 'Super Admin Dashboard' : 'Dashboard')}
              {activeTab === 'vehicles' && (isSuperAdmin ? 'Platform Car & Vehicle Management' : 'Vehicle management')}
              {activeTab === 'reservations' && (isSuperAdmin ? 'All Reservations' : 'Reservation management')}
              {activeTab === 'payments' && (isSuperAdmin ? 'Platform Payments' : 'Payment management')}
              {activeTab === 'customers' && 'Owners & Customers Governance'}
              {activeTab === 'reviews' && 'Platform Reviews & Ratings Moderation'}
              {activeTab === 'account' &&
                (isSuperAdmin ? 'Super Admin Credentials & Sync' : 'Owner credentials & sync')}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {activeTab === 'overview' && (
              <>
                <select
                  aria-label="Dashboard period"
                  value={period}
                  onChange={(e) => setPeriod(e.target.value as 'month' | 'all')}
                  className="h-9 rounded-lg border border-[#D5D8DE] bg-white px-3 text-xs font-semibold"
                >
                  <option value="all">Period: All time</option>
                  <option value="month">Period: This month ({currentMonthLabel})</option>
                </select>
                <button
                  type="button"
                  disabled={isOwnerUnverified}
                  title={
                    isOwnerUnverified
                      ? 'LTO driver’s license approval by Super Admin required first'
                      : undefined
                  }
                  onClick={() => {
                    selectTab('vehicles');
                    openNewVehicleForm();
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#6B47E9] px-3.5 text-xs font-semibold text-white hover:bg-[#5935D6] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add vehicle</span>
                </button>
              </>
            )}

            {activeTab === 'vehicles' && !editingVehicle && (
              <button
                type="button"
                disabled={isOwnerUnverified}
                title={
                  isOwnerUnverified
                    ? 'LTO driver’s license approval by Super Admin required first'
                    : undefined
                }
                onClick={openNewVehicleForm}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#6B47E9] px-4 text-sm font-semibold text-white hover:bg-[#5935D6] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Add vehicle</span>
              </button>
            )}

            {activeTab === 'payments' && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="rounded-xl border border-[#E2E5EC] bg-white px-4 py-2 text-xs">
                  Total received:{' '}
                  <strong className="font-mono-num text-sm text-[#1C1F26]">
                    {formatPeso(totalVerifiedReceived)}
                  </strong>
                </div>
                {totalRefunded > 0 && (
                  <div className="rounded-xl border border-[#D8CEF9] bg-[#F6F3FF] px-4 py-2 text-xs text-[#5935D6]">
                    Refunded:{' '}
                    <strong className="font-mono-num text-sm">
                      {formatPeso(totalRefunded)}
                    </strong>
                  </div>
                )}
              </div>
            )}

            <NotificationBell onNavigate={onNavigate} />
          </div>
        </header>

        {liveNotice && (
          <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-[#D8CEF9] bg-[#F6F3FF] px-4 py-2.5 text-xs text-[#1C1F26]">
            <span>
              <strong className="font-semibold text-[#6B47E9]">Live update:</strong>{' '}
              {liveNotice.summary}{' '}
              <span className="text-[#5B606B]">({liveNotice.at})</span>
            </span>
            {onDismissNotice && (
              <button
                type="button"
                onClick={onDismissNotice}
                className="font-semibold text-[#5B606B] hover:text-[#1C1F26] cursor-pointer"
              >
                Dismiss
              </button>
            )}
          </div>
        )}

        {isOwnerUnverified && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F3D8A8] bg-[#FFFBEB] px-4 py-3 text-xs text-[#78350F]">
            <div className="flex items-start gap-2.5">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
              <div>
                <p className="font-bold text-[#92400E]">
                  Limited Car Owner access — LTO driver&apos;s license approval required
                </p>
                <p className="mt-0.5 leading-relaxed text-[#78350F]">
                  Current LTO status: <strong>{user.licenseStatus || 'Not uploaded'}</strong>. You can view your dashboard and update your LTO license credentials, while adding cars, editing listings, and approving bookings or payments stay locked until the Super Admin verifies your license.
                </p>
                {user.verificationNotes && (
                  <p className="mt-1 font-semibold text-[#92400E]">
                    Reviewer note: {user.verificationNotes}
                  </p>
                )}
              </div>
            </div>
            {activeTab !== 'account' && (
              <button
                type="button"
                onClick={() => selectTab('account')}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-[#B45309] px-3 text-xs font-semibold text-white hover:bg-[#92400E] cursor-pointer"
              >
                <span>Update LTO license</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        {/* TAB 1: DASHBOARD OVERVIEW */}
        {activeTab === 'overview' && (
          <div className="mt-6 space-y-6">
            {/* Quick Action Queue */}
            {(pendingBookingCount > 0 ||
              cancelReqCount > 0 ||
              pendingPayCount > 0 ||
              (isSuperAdmin && pendingLtoCount > 0)) && (
              <section className="rounded-2xl border border-[#D8CEF9] bg-gradient-to-r from-[#FAF8FF] via-white to-[#FAF8FF] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#1C1F26]">
                    <AlertCircle className="h-4 w-4 text-[#6B47E9]" />
                    <span>Attention needed</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {pendingBookingCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setResFilter('Pending');
                          selectTab('reservations');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#F3D8A8] bg-[#FFFBEB] px-3 py-1.5 text-xs font-semibold text-[#B45309] hover:border-[#B45309] cursor-pointer"
                      >
                        <span>
                          {pendingBookingCount} pending booking
                          {pendingBookingCount === 1 ? '' : 's'}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {cancelReqCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setResFilter('Cancel Requested');
                          selectTab('reservations');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#F2C6C2] bg-[#FEF2F2] px-3 py-1.5 text-xs font-semibold text-[#B3261E] hover:border-[#B3261E] cursor-pointer"
                      >
                        <span>
                          {cancelReqCount} cancellation request
                          {cancelReqCount === 1 ? '' : 's'}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {pendingPayCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setPayFilter('Pending');
                          selectTab('payments');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8CEF9] bg-[#F6F3FF] px-3 py-1.5 text-xs font-semibold text-[#6B47E9] hover:border-[#6B47E9] cursor-pointer"
                      >
                        <span>{pendingPayCount} payment{pendingPayCount === 1 ? '' : 's'} to verify</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {isSuperAdmin && pendingLtoCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setCustFilter('PendingLTO');
                          selectTab('customers');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#B7DFC2] bg-[#ECFDF3] px-3 py-1.5 text-xs font-semibold text-[#1E6B34] hover:border-[#1E6B34] cursor-pointer"
                      >
                        <span>{pendingLtoCount} LTO license{pendingLtoCount === 1 ? '' : 's'} pending</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </section>
            )}

            {/* Super Admin Platform Governance Summary */}
            {isSuperAdmin && (
              <div>
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-[#6B47E9]">
                    Platform governance (Sole Super Admin authority)
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      setCustFilter('All');
                      selectTab('customers');
                    }}
                    className="text-xs font-semibold text-[#6B47E9] hover:underline cursor-pointer"
                  >
                    Manage all entities →
                  </button>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-4 xl:grid-cols-4">
                  <button
                    type="button"
                    onClick={() => {
                      setCustFilter('Owners');
                      selectTab('customers');
                    }}
                    className="rounded-xl border border-[#E2E5EC] bg-white p-4 text-left transition-colors hover:border-[#6B47E9] cursor-pointer"
                  >
                    <p className="text-xs text-[#5B606B]">Car owners</p>
                    <p className="font-display mt-1 text-2xl font-extrabold text-[#6B47E9] tabular-nums">
                      {ownerEntitiesCount}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#7B8190]">Manage roles &amp; access</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCustFilter('Customers');
                      selectTab('customers');
                    }}
                    className="rounded-xl border border-[#E2E5EC] bg-white p-4 text-left transition-colors hover:border-[#6B47E9] cursor-pointer"
                  >
                    <p className="text-xs text-[#5B606B]">Customers</p>
                    <p className="font-display mt-1 text-2xl font-extrabold tabular-nums">
                      {customerEntitiesCount}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#7B8190]">
                      {pendingLtoCount} pending LTO · {bannedEntitiesCount} banned
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOwnerFilter('All');
                      selectTab('vehicles');
                    }}
                    className="rounded-xl border border-[#E2E5EC] bg-white p-4 text-left transition-colors hover:border-[#6B47E9] cursor-pointer"
                  >
                    <p className="text-xs text-[#5B606B]">Total platform cars</p>
                    <p className="font-display mt-1 text-2xl font-extrabold tabular-nums">
                      {vehicles.length}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#7B8190]">Across all owner accounts</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => selectTab('payments')}
                    className="rounded-xl border border-[#E2E5EC] bg-white p-4 text-left transition-colors hover:border-[#6B47E9] cursor-pointer"
                  >
                    <p className="text-xs text-[#5B606B]">Platform verified total</p>
                    <p className="font-display mt-1 text-2xl font-extrabold text-[#1E6B34] tabular-nums">
                      {formatPeso(totalVerifiedReceived)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#7B8190]">All verified bookings</p>
                  </button>
                </div>
              </div>
            )}

            <div>
              <h2 className="text-xs font-semibold text-[#5B606B]">
                {isSuperAdmin ? 'Vehicle availability' : 'Vehicles'}
              </h2>
              <div className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => {
                    setVehAvailFilter('All');
                    selectTab('vehicles');
                  }}
                  className="rounded-xl border border-[#E2E5EC] bg-white p-4 text-left transition-colors hover:border-[#6B47E9] cursor-pointer"
                >
                  <p className="text-xs text-[#5B606B]">Registered vehicles</p>
                  <p className="font-display mt-1 text-2xl font-extrabold tabular-nums">
                    {dashboardStats.registered}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVehAvailFilter('Available');
                    selectTab('vehicles');
                  }}
                  className="rounded-xl border border-[#E2E5EC] bg-white p-4 text-left transition-colors hover:border-[#6B47E9] cursor-pointer"
                >
                  <p className="text-xs text-[#5B606B]">Available</p>
                  <p className="font-display mt-1 text-2xl font-extrabold text-[#1E6B34] tabular-nums">
                    {dashboardStats.avail}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVehAvailFilter('Unavailable');
                    selectTab('vehicles');
                  }}
                  className="rounded-xl border border-[#E2E5EC] bg-white p-4 text-left transition-colors hover:border-[#6B47E9] cursor-pointer"
                >
                  <p className="text-xs text-[#5B606B]">Unavailable</p>
                  <p className="font-display mt-1 text-2xl font-extrabold text-[#B3261E] tabular-nums">
                    {dashboardStats.unavail}
                  </p>
                </button>
              </div>
            </div>

            <div>
              <h2 className="text-xs font-semibold text-[#5B606B]">
                Reservations and payments
              </h2>
              <div className="mt-2 grid grid-cols-2 gap-4 xl:grid-cols-4">
                <button
                  type="button"
                  onClick={() => {
                    setResFilter('Pending');
                    selectTab('reservations');
                  }}
                  className="rounded-xl border border-[#E2E5EC] bg-white p-4 text-left transition-colors hover:border-[#6B47E9] cursor-pointer"
                >
                  <p className="text-xs text-[#5B606B]">Pending</p>
                  <p className="font-display mt-1 text-2xl font-extrabold tabular-nums">
                    {dashboardStats.pending}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setResFilter('Unconfirmed');
                    selectTab('reservations');
                  }}
                  className="rounded-xl border border-[#E2E5EC] bg-white p-4 text-left transition-colors hover:border-[#6B47E9] cursor-pointer"
                >
                  <p className="text-xs text-[#5B606B]">Unconfirmed</p>
                  <p className="font-display mt-1 text-2xl font-extrabold tabular-nums">
                    {dashboardStats.unconfirmed}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setResFilter('Completed');
                    selectTab('reservations');
                  }}
                  className="rounded-xl border border-[#E2E5EC] bg-white p-4 text-left transition-colors hover:border-[#6B47E9] cursor-pointer"
                >
                  <p className="text-xs text-[#5B606B]">Completed</p>
                  <p className="font-display mt-1 text-2xl font-extrabold tabular-nums">
                    {dashboardStats.completed}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => selectTab('payments')}
                  className="rounded-xl border border-[#E2E5EC] bg-white p-4 text-left transition-colors hover:border-[#6B47E9] cursor-pointer"
                >
                  <p className="text-xs text-[#5B606B]">Total payments received</p>
                  <p className="font-display mt-1 text-2xl font-extrabold text-[#6B47E9] tabular-nums">
                    {formatPeso(dashboardStats.verifiedPaid)}
                  </p>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <section className="rounded-2xl border border-[#E2E5EC] bg-white p-6">
                <h2 className="font-display text-base font-bold">
                  Payments received over time
                </h2>
                <p className="mt-0.5 text-xs text-[#5B606B]">Verified collections by month</p>
                <div className="mt-6 flex h-44 items-end gap-5 border-b border-[#ECEDF2] pb-2">
                  {monthlyRevenue.map((m) => (
                    <div key={m.label} className="flex flex-1 flex-col items-center gap-2">
                      <span className="font-mono-num text-[11px] font-semibold">
                        {formatPeso(m.revenue)}
                      </span>
                      <div className="flex h-28 w-full items-end justify-center">
                        <div
                          className="w-10 rounded-t-md bg-[#6B47E9]"
                          style={{
                            height: `${Math.max(10, Math.round((m.revenue / maxRev) * 100))}%`,
                          }}
                        />
                      </div>
                      <span className="text-xs font-medium text-[#5B606B]">{m.label}</span>
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-2xl border border-[#E2E5EC] bg-white p-6">
                <h2 className="font-display text-base font-bold">Reservations by status</h2>
                <p className="mt-0.5 text-xs text-[#5B606B]">
                  Current pipeline distribution
                </p>
                <div className="mt-6 space-y-3">
                  {statusBreakdown.map((item) => (
                    <div key={item.label} className="flex items-center gap-3 text-xs">
                      <span className="w-24 font-medium text-[#5B606B]">{item.label}</span>
                      <div className="h-3 flex-1 overflow-hidden rounded-full bg-[#ECEDF2]">
                        <div
                          className="h-full rounded-full bg-[#6B47E9]"
                          style={{
                            width: `${Math.round((item.count / maxStatusCount) * 100)}%`,
                          }}
                        />
                      </div>
                      <span className="font-mono-num w-6 text-right font-bold">
                        {item.count}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            <section className="rounded-2xl border border-[#E2E5EC] bg-white p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-[#1C1F26]">
                    Pilot Launch KPIs &amp; Operations Health
                  </h2>
                  <p className="text-xs text-[#5B606B]">
                    30-day fleet utilization, webhook payment success, and identity verification turnaround
                  </p>
                </div>
                <span className="rounded-md bg-[#F3EEFF] px-2.5 py-1 text-[11px] font-semibold text-[#6B47E9]">
                  Metro Manila Pilot
                </span>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-4 xl:grid-cols-4">
                <div className="rounded-xl border border-[#ECEDF2] bg-[#F8F9FB] p-4">
                  <p className="text-xs text-[#5B606B]">30-day utilization</p>
                  <p className="font-display mt-1 text-2xl font-extrabold text-[#1C1F26] tabular-nums">
                    {pilotMetrics.utilizationRate}%
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#7B8190]">
                    {pilotMetrics.utilizedVehicleDays} booked vehicle-days
                  </p>
                </div>
                <div className="rounded-xl border border-[#ECEDF2] bg-[#F8F9FB] p-4">
                  <p className="text-xs text-[#5B606B]">Confirmed bookings</p>
                  <p className="font-display mt-1 text-2xl font-extrabold text-[#6B47E9] tabular-nums">
                    {pilotMetrics.approvedOrDone} / {pilotMetrics.totalBookings}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#7B8190]">
                    Approved, ongoing, or completed
                  </p>
                </div>
                <div className="rounded-xl border border-[#ECEDF2] bg-[#F8F9FB] p-4">
                  <p className="text-xs text-[#5B606B]">Payment success rate</p>
                  <p className="font-display mt-1 text-2xl font-extrabold text-[#1E6B34] tabular-nums">
                    {pilotMetrics.paymentSuccessRate}%
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#7B8190]">
                    {pilotMetrics.webhookVerifiedPays} confirmed via webhook
                  </p>
                </div>
                <div className="rounded-xl border border-[#ECEDF2] bg-[#F8F9FB] p-4">
                  <p className="text-xs text-[#5B606B]">Avg ID turnaround</p>
                  <p className="font-display mt-1 text-2xl font-extrabold text-[#1C1F26] tabular-nums">
                    {pilotMetrics.avgTurnaroundHours === null
                      ? '—'
                      : `${pilotMetrics.avgTurnaroundHours}h`}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#7B8190]">
                    Signup to Verified status
                  </p>
                </div>
              </div>
            </section>

            {isSuperAdmin && (
              <section className="rounded-2xl border border-[#E2E5EC] bg-white p-6">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#1C1F26]">
                      Private Document Access Audit Log
                    </h2>
                    <p className="text-xs text-[#5B606B]">
                      Every expiring signed URL issued and document view under RA 10173
                    </p>
                  </div>
                  <span className="font-mono-num text-xs font-semibold text-[#5B606B]">
                    {documentAccessLogs.length} events
                  </span>
                </div>
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E2E5EC] bg-[#F8F9FB] font-semibold text-[#5B606B]">
                        <th className="px-3 py-2">Timestamp</th>
                        <th className="px-3 py-2">Actor</th>
                        <th className="px-3 py-2">Target User</th>
                        <th className="px-3 py-2">Document</th>
                        <th className="px-3 py-2">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECEDF2]">
                      {documentAccessLogs.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-3 py-5 text-center text-[#5B606B]">
                            No private document accesses logged yet.
                          </td>
                        </tr>
                      ) : (
                        documentAccessLogs.slice(0, 10).map((log) => {
                          const actor = users.find((u) => u.id === log.accessedByUserId);
                          const target = users.find((u) => u.id === log.targetUserId);
                          return (
                            <tr key={log.id} className="hover:bg-[#F9FAFB]">
                              <td className="font-mono-num px-3 py-2 text-[#5B606B]">
                                {log.accessedAt.slice(0, 19).replace('T', ' ')}
                              </td>
                              <td className="px-3 py-2 font-medium">
                                {actor ? `${actor.first} ${actor.last}` : log.accessedByEmail || `User #${log.accessedByUserId}`}
                              </td>
                              <td className="px-3 py-2">
                                {target ? `${target.first} ${target.last}` : `User #${log.targetUserId}`}
                              </td>
                              <td className="px-3 py-2 uppercase">{log.docType}</td>
                              <td className="px-3 py-2 font-semibold text-[#6B47E9]">{log.action}</td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            <section className="rounded-2xl border border-[#E2E5EC] bg-white p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold">
                  Recent reservation requests
                </h2>
                <button
                  type="button"
                  onClick={() => selectTab('reservations')}
                  className="text-xs font-semibold text-[#6B47E9] hover:underline cursor-pointer"
                >
                  View all
                </button>
              </div>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E5EC] bg-[#F8F9FB] text-xs font-semibold text-[#5B606B]">
                      <th className="px-3 py-2.5">ID</th>
                      <th className="px-3 py-2.5">Customer</th>
                      <th className="px-3 py-2.5">Vehicle</th>
                      {isSuperAdmin && <th className="px-3 py-2.5">Owner</th>}
                      <th className="px-3 py-2.5">Dates</th>
                      <th className="px-3 py-2.5 text-right">Total</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEDF2]">
                    {reservations.length === 0 ? (
                      <tr>
                        <td
                          colSpan={isSuperAdmin ? 8 : 7}
                          className="px-3 py-8 text-center text-xs text-[#5B606B]"
                        >
                          No reservation requests yet.
                        </td>
                      </tr>
                    ) : (
                      reservations
                        .slice()
                        .reverse()
                        .slice(0, 6)
                        .map((r) => {
                          const cust = users.find((u) => u.id === r.userId);
                          const veh = vehicles.find((v) => v.id === r.vehicleId);
                          return (
                            <tr key={r.id} className="hover:bg-[#F9FAFB]">
                              <td className="font-mono-num px-3 py-2.5 text-xs">#{r.id}</td>
                              <td className="px-3 py-2.5 font-medium">
                                {cust ? `${cust.first} ${cust.last}` : 'Unknown'}
                              </td>
                              <td className="px-3 py-2.5">
                                {veh ? `${veh.brand} ${veh.model}` : 'Vehicle'}
                              </td>
                              {isSuperAdmin && (
                                <td className="px-3 py-2.5 text-xs text-[#5B606B]">
                                  {getOwnerLabel(veh?.ownerId)}
                                </td>
                              )}
                              <td className="font-mono-num px-3 py-2.5 text-xs text-[#5B606B]">
                                {r.start} → {r.end}
                              </td>
                              <td className="font-mono-num px-3 py-2.5 text-right font-semibold">
                                {formatPeso(r.total)}
                              </td>
                              <td className={`px-3 py-2.5 text-xs font-semibold ${statusColor(r.status)}`}>
                                {r.status}
                              </td>
                              <td className="px-3 py-2.5 text-right">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedResId(r.id);
                                    setResNoteDraft(r.adminNote || '');
                                    setDetailModal({ kind: 'reservation', id: r.id });
                                  }}
                                  className="h-7 rounded-lg border border-[#D5D8DE] bg-white px-2.5 text-xs font-semibold hover:border-[#6B47E9] hover:text-[#6B47E9] cursor-pointer"
                                >
                                  View
                                </button>
                              </td>
                            </tr>
                          );
                        })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: VEHICLES (Wireframe Pages 10 & 11) */}
        {activeTab === 'vehicles' && (
          <div className="mt-6 space-y-6">
            {editingVehicle ? (
              <form
                onSubmit={handleSaveVehicleSubmit}
                className="rounded-2xl border border-[#E2E5EC] bg-white p-6"
              >
                <div className="flex items-center justify-between border-b border-[#ECEDF2] pb-4">
                  <h2 className="font-display text-lg font-bold">
                    {editingVehicle.id ? 'Edit vehicle' : 'Add vehicle'}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setEditingVehicle(null)}
                    className="text-xs font-semibold text-[#5B606B] hover:text-[#1C1F26] cursor-pointer"
                  >
                    ← Back to vehicles
                  </button>
                </div>

                {/* Vehicle Images: 4 Perspectives matching Wireframe Page 11 */}
                <div className="mt-5 rounded-xl border border-dashed border-[#C5C9D6] bg-[#F8F9FB] p-5">
                  <div className="mb-3">
                    <p className="text-sm font-semibold text-[#1C1F26]">
                      Vehicle images (4 perspectives)
                    </p>
                    <p className="text-xs text-[#5B606B]">
                      Upload photos or paste URLs for Front (Cover), Side, Rear, and Interior views.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {(
                      [
                        { key: 'front', label: 'Front / Cover' },
                        { key: 'side', label: 'Side' },
                        { key: 'rear', label: 'Rear' },
                        { key: 'interior', label: 'Interior' },
                      ] as const
                    ).map((slot) => {
                      const currentSrc =
                        slot.key === 'front'
                          ? editingVehicle.gallery?.front || editingVehicle.imageUrl
                          : editingVehicle.gallery?.[slot.key];
                      return (
                        <div
                          key={slot.key}
                          className="flex flex-col rounded-xl border border-[#DCE0E8] bg-white p-3"
                        >
                          <span className="mb-2 text-xs font-bold text-[#1C1F26]">
                            {slot.label}
                          </span>
                          <div className="h-24 w-full overflow-hidden rounded-lg border border-[#ECEDF2]">
                            <VehicleMedia
                              src={currentSrc}
                              alt={`${slot.label} preview`}
                              brand={editingVehicle.brand || 'Vehicle'}
                              model={editingVehicle.model || slot.label}
                              type={(editingVehicle.type as VehicleCategory) || 'Sedan'}
                              emptyLabel={slot.label}
                              className="h-full w-full"
                            />
                          </div>
                          <div className="mt-2.5 flex items-center gap-1.5">
                            <label className="inline-flex h-8 flex-1 cursor-pointer items-center justify-center rounded-lg bg-[#6B47E9] px-2 text-[11px] font-semibold text-white hover:bg-[#5935D6]">
                              <span>{uploadingAngles[slot.key] ? 'Optimizing...' : 'Upload'}</span>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={(e) => {
                                  void handleVehicleImageUpload(slot.key, e);
                                }}
                                className="sr-only"
                              />
                            </label>
                            {currentSrc && (
                              <button
                                type="button"
                                onClick={() => handleVehicleAngleImage(slot.key, undefined)}
                                className="h-8 rounded-lg border border-[#D5D8DE] bg-white px-2 text-[11px] font-semibold text-[#5B606B] hover:text-[#B3261E] cursor-pointer"
                              >
                                Remove
                              </button>
                            )}
                          </div>
                          <input
                            type="url"
                            placeholder="Or paste image URL..."
                            value={currentSrc && !currentSrc.startsWith('data:') ? currentSrc : ''}
                            onChange={(e) =>
                              handleVehicleAngleImage(
                                slot.key,
                                e.target.value.trim() || undefined,
                              )
                            }
                            className="mt-2 h-8 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-[11px]"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#5B606B]">Brand</label>
                    <input
                      required
                      value={editingVehicle.brand || ''}
                      onChange={(e) =>
                        setEditingVehicle({ ...editingVehicle, brand: e.target.value })
                      }
                      className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#5B606B]">Model</label>
                    <input
                      required
                      value={editingVehicle.model || ''}
                      onChange={(e) =>
                        setEditingVehicle({ ...editingVehicle, model: e.target.value })
                      }
                      className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#5B606B]">Year</label>
                    <input
                      type="number"
                      value={editingVehicle.year || 2025}
                      onChange={(e) =>
                        setEditingVehicle({ ...editingVehicle, year: Number(e.target.value) })
                      }
                      className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#5B606B]">Plate number</label>
                    <input
                      required
                      placeholder="ABC-1234"
                      value={editingVehicle.plateNumber || ''}
                      onChange={(e) =>
                        setEditingVehicle({ ...editingVehicle, plateNumber: e.target.value })
                      }
                      className="font-mono-num h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm uppercase"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#5B606B]">Seating capacity</label>
                    <input
                      type="number"
                      min={2}
                      max={18}
                      value={editingVehicle.seats || 5}
                      onChange={(e) =>
                        setEditingVehicle({ ...editingVehicle, seats: Number(e.target.value) })
                      }
                      className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#5B606B]">Transmission</label>
                    <select
                      value={editingVehicle.trans || 'Automatic'}
                      onChange={(e) =>
                        setEditingVehicle({
                          ...editingVehicle,
                          trans: e.target.value as TransmissionType,
                        })
                      }
                      className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                    >
                      <option value="Automatic">Automatic</option>
                      <option value="Manual">Manual</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#5B606B]">Fuel type</label>
                    <select
                      value={editingVehicle.fuel || 'Gasoline'}
                      onChange={(e) =>
                        setEditingVehicle({
                          ...editingVehicle,
                          fuel: e.target.value as FuelType,
                        })
                      }
                      className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                    >
                      <option value="Gasoline">Gasoline</option>
                      <option value="Diesel">Diesel</option>
                      <option value="Hybrid">Hybrid</option>
                      <option value="Electric">Electric</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#5B606B]">Rental price per day (₱)</label>
                    <input
                      type="number"
                      min={500}
                      step={100}
                      value={editingVehicle.rate || 1500}
                      onChange={(e) =>
                        setEditingVehicle({ ...editingVehicle, rate: Number(e.target.value) })
                      }
                      className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#5B606B]">Availability</label>
                    <select
                      value={editingVehicle.available || 'Available'}
                      onChange={(e) =>
                        setEditingVehicle({
                          ...editingVehicle,
                          available: e.target.value as 'Available' | 'Unavailable',
                        })
                      }
                      className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                    >
                      <option value="Available">Available</option>
                      <option value="Unavailable">Unavailable</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#5B606B]">Pickup hub</label>
                    <select
                      value={editingVehicle.hub || METRO_MANILA_HUBS[0]}
                      onChange={(e) =>
                        setEditingVehicle({ ...editingVehicle, hub: e.target.value })
                      }
                      className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                    >
                      {METRO_MANILA_HUBS.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#5B606B]">
                      Optional driver rate (₱/day)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={50}
                      value={editingVehicle.driverRate || 0}
                      onChange={(e) =>
                        setEditingVehicle({
                          ...editingVehicle,
                          driverRate: Number(e.target.value),
                          withDriverAvailable: Number(e.target.value) > 0,
                        })
                      }
                      className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                    />
                  </div>
                  {isSuperAdmin && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#6B47E9]">
                        Assigned vehicle owner (Super Admin)
                      </label>
                      <select
                        value={editingVehicle.ownerId ?? user.id}
                        onChange={(e) =>
                          setEditingVehicle({
                            ...editingVehicle,
                            ownerId: Number(e.target.value),
                          })
                        }
                        className="h-10 w-full rounded-lg border border-[#D8CEF9] bg-[#FAF8FF] px-3 text-sm font-medium"
                      >
                        {ownerAccounts.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.first} {o.last} ({o.role === 'super_admin' ? 'Super Admin' : 'Owner'})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div className="mt-4">
                  <label className="mb-1 block text-xs font-semibold text-[#5B606B]">
                    Description and other specifications
                  </label>
                  <textarea
                    rows={2}
                    value={editingVehicle.description || ''}
                    onChange={(e) =>
                      setEditingVehicle({ ...editingVehicle, description: e.target.value })
                    }
                    className="w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] p-3 text-sm"
                  />
                </div>

                {/* Block unavailable date range (Wireframe Page 11) */}
                <div className="mt-5 rounded-xl border border-dashed border-[#D5D8DE] p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                    <div className="sm:mr-auto sm:self-center">
                      <span className="block text-xs font-bold text-[#1C1F26]">
                        Block unavailable dates
                      </span>
                      {(editingVehicle.blocked || []).length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingVehicle({ ...editingVehicle, blocked: [] })
                          }
                          className="mt-1 text-[11px] font-semibold text-[#B3261E] hover:underline cursor-pointer"
                        >
                          Clear all blocked dates ({(editingVehicle.blocked || []).length})
                        </button>
                      )}
                    </div>
                    <div className="min-w-[155px]">
                      <label className="mb-1 block text-xs text-[#5B606B]">From</label>
                      <ThemedDatePicker
                        min={getTodayISO()}
                        max={getOneYearLaterISO()}
                        yearRange={[
                          Number(getTodayISO().slice(0, 4)),
                          Number(getOneYearLaterISO().slice(0, 4)),
                        ]}
                        value={blockFrom}
                        rangeStart={blockFrom}
                        rangeEnd={blockTo}
                        placeholder="Start date"
                        onChange={(next) => {
                          setBlockFrom(next);
                          if (blockTo && next && next > blockTo) {
                            setBlockTo(next);
                          }
                        }}
                      />
                    </div>
                    <div className="min-w-[155px]">
                      <label className="mb-1 block text-xs text-[#5B606B]">To</label>
                      <ThemedDatePicker
                        min={blockFrom || getTodayISO()}
                        max={getOneYearLaterISO()}
                        yearRange={[
                          Number(getTodayISO().slice(0, 4)),
                          Number(getOneYearLaterISO().slice(0, 4)),
                        ]}
                        value={blockTo}
                        rangeStart={blockFrom}
                        rangeEnd={blockTo}
                        placeholder="End date"
                        onChange={setBlockTo}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleAddBlockRange}
                      className="h-9 rounded-lg border border-[#1C1F26] bg-white px-4 text-xs font-semibold cursor-pointer"
                    >
                      Add block
                    </button>
                  </div>

                  {(editingVehicle.blocked || []).length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2 text-xs">
                      {(editingVehicle.blocked || []).map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() =>
                            setEditingVehicle({
                              ...editingVehicle,
                              blocked: (editingVehicle.blocked || []).filter((x) => x !== d),
                            })
                          }
                          className="font-mono-num rounded border border-[#D5D8DE] bg-white px-2 py-0.5 hover:border-[#B3261E] hover:text-[#B3261E] cursor-pointer"
                        >
                          {d} ×
                        </button>
                      ))}
                    </div>
                  )}

                  {editingVehicle.id && (() => {
                    const activeBookingsForUnit = reservations.filter(
                      (r) =>
                        r.vehicleId === editingVehicle.id &&
                        ['Pending', 'Unconfirmed', 'Cancel Requested', 'Approved', 'Ongoing'].includes(r.status),
                    );
                    if (activeBookingsForUnit.length === 0) return null;
                    return (
                      <div className="mt-3 border-t border-[#ECEDF2] pt-2.5 text-[11px] text-[#5B606B]">
                        <span className="font-semibold text-[#1C1F26]">
                          Active reservation schedules ({activeBookingsForUnit.length}):
                        </span>{' '}
                        {activeBookingsForUnit
                          .map((r) => `#${r.id} (${r.start} → ${r.end}, ${r.status})`)
                          .join(', ')}
                      </div>
                    );
                  })()}
                </div>

                {vehicleFormError && (
                  <p className="mt-4 rounded-xl border border-[#F2C6C2] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-semibold text-[#B3261E]">
                    {vehicleFormError}
                  </p>
                )}

                <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
                  {editingVehicle.id && onDeleteVehicle && (
                    <button
                      type="button"
                      disabled={isOwnerUnverified}
                      onClick={() => {
                        if (isOwnerUnverified) return;
                        setDeleteError('');
                        setConfirmDelete({
                          kind: 'vehicle',
                          id: editingVehicle.id!,
                          label: `${editingVehicle.brand || ''} ${editingVehicle.model || ''} (${editingVehicle.plateNumber || ''})`.trim(),
                        });
                      }}
                      className="mr-auto inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#F1C5C2] bg-white px-4 text-sm font-semibold text-[#B3261E] hover:bg-[#FEF2F2] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                      Delete vehicle
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setVehicleFormError('');
                      setEditingVehicle(null);
                    }}
                    className="h-10 rounded-lg border border-[#D5D8DE] bg-white px-4 text-sm font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isOwnerUnverified || vehicleSaveBusy || Object.values(uploadingAngles).some(Boolean)}
                    className="h-10 rounded-lg bg-[#6B47E9] px-5 text-sm font-semibold text-white hover:bg-[#5935D6] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
                  >
                    {Object.values(uploadingAngles).some(Boolean)
                      ? 'Processing photos...'
                      : vehicleSaveBusy
                      ? 'Saving...'
                      : 'Save vehicle'}
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#E2E5EC] bg-white p-4">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5B606B]" />
                    <input
                      type="search"
                      placeholder={
                        isSuperAdmin
                          ? 'Search brand, model, plate or owner...'
                          : 'Search brand, model or plate...'
                      }
                      value={vehSearch}
                      onChange={(e) => setVehSearch(e.target.value)}
                      className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] pr-3 pl-9 text-sm"
                    />
                  </div>
                  {isSuperAdmin && (
                    <select
                      aria-label="Filter by car owner"
                      value={ownerFilter}
                      onChange={(e) => setOwnerFilter(e.target.value)}
                      className="h-10 rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm font-medium"
                    >
                      <option value="All">All owners</option>
                      {ownerAccounts.map((o) => (
                        <option key={o.id} value={String(o.id)}>
                          {o.first} {o.last}
                        </option>
                      ))}
                    </select>
                  )}
                  <select
                    value={vehAvailFilter}
                    onChange={(e) =>
                      setVehAvailFilter(
                        e.target.value as 'All' | 'Available' | 'Unavailable',
                      )
                    }
                    className="h-10 rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm font-medium"
                  >
                    <option value="All">All availability</option>
                    <option value="Available">Available</option>
                    <option value="Unavailable">Unavailable</option>
                  </select>
                </div>

                <div className="overflow-x-auto rounded-2xl border border-[#E2E5EC] bg-white">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#E2E5EC] bg-[#F8F9FB] text-xs font-semibold text-[#5B606B]">
                        <th className="px-4 py-3">Image</th>
                        <th className="px-4 py-3">Vehicle</th>
                        {isSuperAdmin && <th className="px-4 py-3">Owner</th>}
                        <th className="px-4 py-3">Specifications</th>
                        <th className="px-4 py-3 text-right">Rate / day</th>
                        <th className="px-4 py-3">Availability</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECEDF2]">
                      {filteredVehicles.length === 0 ? (
                        <tr>
                          <td colSpan={isSuperAdmin ? 7 : 6} className="px-4 py-10 text-center">
                            <p className="text-sm font-semibold text-[#1C1F26]">
                              {vehicles.length === 0
                                ? 'No vehicles listed yet'
                                : 'No vehicles match your search or filter'}
                            </p>
                            {vehicles.length === 0 && (
                              <button
                                type="button"
                                disabled={isOwnerUnverified}
                                onClick={openNewVehicleForm}
                                className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#6B47E9] px-4 text-xs font-semibold text-white hover:bg-[#5935D6] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                <span>Add your first vehicle</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      ) : (
                        filteredVehicles.map((v) => (
                          <tr key={v.id} className="hover:bg-[#F9FAFB]">
                            <td className="px-4 py-3">
                              <div className="h-12 w-16 overflow-hidden rounded-lg border border-[#ECEDF2]">
                                <VehicleMedia
                                  src={v.imageUrl}
                                  alt={`${v.brand} ${v.model}`}
                                  brand={v.brand}
                                  model={v.model}
                                  type={v.type}
                                  className="h-full w-full"
                                />
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-semibold text-[#1C1F26]">
                                {v.brand} {v.model}
                              </div>
                              <div className="font-mono-num text-xs text-[#5B606B]">
                                {v.plateNumber}
                              </div>
                            </td>
                            {isSuperAdmin && (
                              <td className="px-4 py-3 text-xs font-medium text-[#4A4F5A]">
                                {getOwnerLabel(v.ownerId)}
                              </td>
                            )}
                            <td className="px-4 py-3 text-xs text-[#5B606B]">
                              <div>
                                {v.seats} seats · {v.trans} · {v.fuel}
                              </div>
                              {v.blocked.length > 0 && (
                                <div className="mt-0.5 text-[11px] font-medium text-[#B45309]">
                                  {v.blocked.length} owner-blocked {v.blocked.length === 1 ? 'date' : 'dates'}
                                </div>
                              )}
                            </td>
                            <td className="font-mono-num px-4 py-3 text-right font-semibold">
                              {formatPeso(v.rate)}
                            </td>
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                disabled={isOwnerUnverified}
                                onClick={() => onToggleVehicleAvailability(v.id)}
                                className={`h-8 rounded-lg px-3 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer ${
                                  v.available === 'Available'
                                    ? 'bg-[#1C1F26] text-white'
                                    : 'border border-[#D5D8DE] bg-white text-[#5B606B]'
                                }`}
                              >
                                {v.available}
                              </button>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={isOwnerUnverified}
                                  onClick={() => {
                                    if (!isOwnerUnverified) {
                                      setVehicleFormError('');
                                      setEditingVehicle(v);
                                    }
                                  }}
                                  className="inline-flex h-8 items-center gap-1 rounded-md border border-[#D5D8DE] px-2.5 text-xs font-semibold hover:bg-[#F4F5F7] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                  Edit
                                </button>
                                {onDeleteVehicle && (
                                  <button
                                    type="button"
                                    disabled={isOwnerUnverified}
                                    aria-label={`Delete ${v.brand} ${v.model}`}
                                    onClick={() => {
                                      if (isOwnerUnverified) return;
                                      setDeleteError('');
                                      setConfirmDelete({
                                        kind: 'vehicle',
                                        id: v.id,
                                        label: `${v.brand} ${v.model} (${v.plateNumber})`,
                                      });
                                    }}
                                    className="inline-flex h-8 items-center gap-1 rounded-md border border-[#F1C5C2] bg-white px-2.5 text-xs font-semibold text-[#B3261E] hover:bg-[#FEF2F2] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    Delete
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 3: RESERVATIONS MASTER-DETAIL (Wireframe Page 12) */}
        {activeTab === 'reservations' && (
          <div className="mt-6 space-y-5">
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#E2E5EC] bg-white p-4">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5B606B]" />
                <input
                  type="search"
                  placeholder={
                    isSuperAdmin
                      ? 'Search ID, customer, vehicle or owner...'
                      : 'Search ID, customer or vehicle...'
                  }
                  value={resSearch}
                  onChange={(e) => setResSearch(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] pr-3 pl-9 text-sm"
                />
              </div>
              {isSuperAdmin && (
                <select
                  aria-label="Filter reservations by owner"
                  value={ownerFilter}
                  onChange={(e) => setOwnerFilter(e.target.value)}
                  className="h-10 rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm font-medium"
                >
                  <option value="All">All owners</option>
                  {ownerAccounts.map((o) => (
                    <option key={o.id} value={String(o.id)}>
                      {o.first} {o.last}
                    </option>
                  ))}
                </select>
              )}
              <select
                value={resFilter}
                onChange={(e) => setResFilter(e.target.value)}
                className="h-10 rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm font-medium"
              >
                {['All', 'Pending', 'Unconfirmed', 'Cancel Requested', 'Approved', 'Ongoing', 'Completed', 'Rejected', 'Cancelled'].map(
                  (s) => (
                    <option key={s} value={s}>
                      {s === 'All' ? 'All statuses' : s}
                    </option>
                  ),
                )}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.4fr_1fr] xl:items-start">
              <div className="overflow-x-auto rounded-2xl border border-[#E2E5EC] bg-white">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E5EC] bg-[#F8F9FB] text-xs font-semibold text-[#5B606B]">
                      <th className="px-4 py-3">ID</th>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3">Vehicle</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEDF2]">
                    {filteredReservations.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-10 text-center text-xs text-[#5B606B]">
                          No reservations found.
                        </td>
                      </tr>
                    ) : (
                      filteredReservations.map((r) => {
                        const cust = users.find((u) => u.id === r.userId);
                        const veh = vehicles.find((v) => v.id === r.vehicleId);
                        const selected = activeRes?.id === r.id;
                        return (
                          <tr
                            key={r.id}
                            className={selected ? 'bg-[#F5F2FF]' : 'hover:bg-[#F9FAFB]'}
                          >
                            <td className="font-mono-num px-4 py-3 text-xs">#{r.id}</td>
                            <td className="px-4 py-3 font-medium">
                              {cust ? `${cust.first} ${cust.last}` : 'Unknown'}
                            </td>
                            <td className="px-4 py-3">
                              <div>{veh ? `${veh.brand} ${veh.model}` : 'Vehicle'}</div>
                              {isSuperAdmin && veh && (
                                <div className="text-[11px] text-[#5B606B]">
                                  Owner: {getOwnerLabel(veh.ownerId)}
                                </div>
                              )}
                            </td>
                            <td className={`px-4 py-3 text-xs font-semibold ${statusColor(r.status)}`}>
                              {r.status}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedResId(r.id);
                                  setResNoteDraft(r.adminNote || '');
                                  setDetailModal({ kind: 'reservation', id: r.id });
                                }}
                                className="h-8 rounded-lg border border-[#D5D8DE] bg-white px-3 text-xs font-semibold hover:border-[#6B47E9] hover:text-[#6B47E9] cursor-pointer"
                              >
                                View
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Right Reservation Inspector */}
              <aside className="rounded-2xl border border-[#E2E5EC] bg-white p-6">
                {activeRes ? (
                  (() => {
                    const cust = users.find((u) => u.id === activeRes.userId);
                    const veh = vehicles.find((v) => v.id === activeRes.vehicleId);
                    const pay = payments.find((p) => p.resId === activeRes.id);
                    const activeAgreement = agreements.find((a) => a.reservationId === activeRes.id);
                    const checkoutInsp = inspections.find(
                      (i) => i.reservationId === activeRes.id && i.phase === 'checkout',
                    );
                    const checkinInsp = inspections.find(
                      (i) => i.reservationId === activeRes.id && i.phase === 'checkin',
                    );
                    const days = countDays(activeRes.start, activeRes.end);
                    return (
                      <div className="space-y-4">
                        <div>
                          <h2 className="font-display text-lg font-bold">
                            Reservation #{activeRes.id}
                          </h2>
                          <p className={`text-xs font-semibold ${statusColor(activeRes.status)}`}>
                            Status: {activeRes.status}
                          </p>
                          <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-semibold">
                            <span
                              className={`rounded px-2 py-0.5 ${
                                cust?.licenseStatus === 'Verified'
                                  ? 'bg-[#ECFDF3] text-[#1E6B34]'
                                  : 'bg-[#FFFBEB] text-[#B45309]'
                              }`}
                            >
                              ID: {cust?.licenseStatus || 'Pending'}
                            </span>
                            <span
                              className={`rounded px-2 py-0.5 ${
                                activeAgreement
                                  ? 'bg-[#ECFDF3] text-[#1E6B34]'
                                  : 'bg-[#F4F5F7] text-[#5B606B]'
                              }`}
                            >
                              {activeAgreement ? 'Agreement Signed' : 'Agreement Unsigned'}
                            </span>
                            {pay?.webhookEventId && (
                              <span className="rounded bg-[#F3EEFF] px-2 py-0.5 text-[#6B47E9]">
                                Webhook Verified
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="space-y-2 border-t border-[#ECEDF2] pt-4 text-xs">
                          <p className="font-semibold text-[#1C1F26]">Customer &amp; credentials</p>
                          <p className="text-[#5B606B]">
                            {cust ? `${cust.first} ${cust.last} · ${cust.phone} · ${cust.email}` : 'Unknown'}
                          </p>
                          {cust && (
                            <div className="space-y-1 text-[#5B606B]">
                              <p>
                                LTO License:{' '}
                                <span className="font-mono-num font-semibold text-[#1C1F26]">
                                  {cust.license}
                                </span>{' '}
                                ({cust.licenseStatus || 'Pending'}){' '}
                                {isSuperAdmin && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedCustId(cust.id);
                                      setBanReason(cust.banReason || 'Late return');
                                      setBanRemarks(cust.banRemarks || '');
                                      setVerificationNotesDraft(cust.verificationNotes || '');
                                      setDetailModal({ kind: 'customer', id: cust.id });
                                    }}
                                    className="ml-1 font-semibold text-[#6B47E9] underline cursor-pointer"
                                  >
                                    Manage user
                                  </button>
                                )}
                              </p>
                              {onFetchPrivateDocument && (cust.hasLicenseDoc || cust.hasGovIdDoc) && (
                                <div className="flex flex-wrap gap-2 pt-0.5">
                                  {cust.hasLicenseDoc && (
                                    <button
                                      type="button"
                                      onClick={() => void openPrivateDocModal(cust, 'license')}
                                      className="inline-flex items-center gap-1 rounded border border-[#D5D8DE] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#1C1F26] hover:border-[#6B47E9] cursor-pointer"
                                    >
                                      <Eye className="h-3 w-3 text-[#6B47E9]" />
                                      View License
                                    </button>
                                  )}
                                  {cust.hasGovIdDoc && (
                                    <button
                                      type="button"
                                      onClick={() => void openPrivateDocModal(cust, 'gov_id')}
                                      className="inline-flex items-center gap-1 rounded border border-[#D5D8DE] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#1C1F26] hover:border-[#6B47E9] cursor-pointer"
                                    >
                                      <Eye className="h-3 w-3 text-[#6B47E9]" />
                                      View Gov ID
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                          <p className="pt-1 font-semibold text-[#1C1F26]">Vehicle</p>
                          <p className="text-[#5B606B]">
                            {veh ? `${veh.brand} ${veh.model} · ${veh.plateNumber}` : 'Vehicle'}
                            {isSuperAdmin && veh ? ` · Owner: ${getOwnerLabel(veh.ownerId)}` : ''}
                          </p>
                          <p className="pt-1 font-semibold text-[#1C1F26]">Rental period</p>
                          <p className="font-mono-num text-[#5B606B]">
                            {activeRes.start} to {activeRes.end} ({days}{' '}
                            {days === 1 ? 'day' : 'days'}) ·{' '}
                            {activeRes.withDriver ? 'With driver' : 'Self-drive'}
                          </p>
                          <p className="pt-1 font-semibold text-[#1C1F26]">Payment</p>
                          <p className="text-[#5B606B] tabular-nums">
                            {formatPeso(activeRes.total)} ·{' '}
                            {pay ? `${pay.status} (${pay.method})` : 'No proof submitted'}{' '}
                            {pay && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedPayId(pay.id);
                                  selectTab('payments');
                                }}
                                className="ml-1 font-semibold text-[#6B47E9] underline cursor-pointer"
                              >
                                View payment
                              </button>
                            )}
                          </p>
                          {activeAgreement && (
                            <p className="pt-1 text-[#1E6B34]">
                              <FileCheck2 className="mr-1 inline h-3.5 w-3.5" />
                              Signed {activeAgreement.templateVersion} by{' '}
                              <strong>{activeAgreement.signerName}</strong>
                            </p>
                          )}
                          {(checkoutInsp || checkinInsp) && (
                            <div className="mt-2 space-y-1.5 rounded-xl border border-[#ECEDF2] bg-[#F8F9FB] p-2.5 text-[11px]">
                              {checkoutInsp && (
                                <p>
                                  <strong>Check-Out:</strong> {checkoutInsp.fuelLevel} fuel ·{' '}
                                  {checkoutInsp.mileageKm} km · {checkoutInsp.damageNotes}
                                </p>
                              )}
                              {checkinInsp && (
                                <p>
                                  <strong>Check-In:</strong> {checkinInsp.fuelLevel} fuel ·{' '}
                                  {checkinInsp.mileageKm} km · {checkinInsp.damageNotes}
                                  {(checkinInsp.lateFeePhp || checkinInsp.damageChargePhp) ? (
                                    <span className="ml-1 font-semibold text-[#B3261E]">
                                      (Fees: {formatPeso((checkinInsp.lateFeePhp || 0) + (checkinInsp.damageChargePhp || 0))})
                                    </span>
                                  ) : null}
                                </p>
                              )}
                            </div>
                          )}
                        </div>

                        {(() => {
                          const canDecide =
                            activeRes.status === 'Pending' ||
                            activeRes.status === 'Unconfirmed';
                          const isRejectConfirmOpen = rejectingResId === activeRes.id;
                          const isPaymentVerified = pay?.status === 'Verified';
                          const hasResOverlap = allReservations.some(
                            (r) =>
                              r.id !== activeRes.id &&
                              r.vehicleId === activeRes.vehicleId &&
                              (ACTIVE_RESERVATION_STATUSES as readonly string[]).includes(r.status) &&
                              activeRes.start <= r.end &&
                              r.start <= activeRes.end,
                          );
                          const hasBlockedConflict =
                            veh?.available !== 'Available' ||
                            Boolean(
                              veh?.blocked.some(
                                (d) => d >= activeRes.start && d <= activeRes.end,
                              ),
                            );
                          const canApproveNow =
                            isPaymentVerified && !hasResOverlap && !hasBlockedConflict;

                          return (
                            <>
                              {canDecide ? (
                                <div className="space-y-3 pt-2">
                                  {!isPaymentVerified && (
                                    <div className="rounded-xl border border-[#F3D8A8] bg-[#FFFBEB] p-3 text-xs text-[#78350F]">
                                      <p className="font-bold">Payment verification required first</p>
                                      <p className="mt-0.5 leading-relaxed">
                                        {pay
                                          ? `Payment #${pay.id} is currently ${pay.status}. Verify the payment proof before approving this booking.`
                                          : 'The renter has not submitted verified payment proof yet. Approval unlocks once payment is Verified.'}
                                      </p>
                                      {pay && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setSelectedPayId(pay.id);
                                            selectTab('payments');
                                          }}
                                          className="mt-2 font-semibold text-[#6B47E9] underline cursor-pointer"
                                        >
                                          Go to payment proof #{pay.id} →
                                        </button>
                                      )}
                                    </div>
                                  )}

                                  {(hasResOverlap || hasBlockedConflict) && (
                                    <div className="rounded-xl border border-[#F2C6C2] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]">
                                      <p className="font-bold">Overlapping schedule conflict</p>
                                      <p className="mt-0.5">
                                        This booking overlaps with another active reservation or blocked/unavailable dates and cannot be approved.
                                      </p>
                                    </div>
                                  )}

                                  <div className="grid grid-cols-2 gap-2.5">
                                    <button
                                      type="button"
                                      disabled={!canApproveNow || isOwnerUnverified}
                                      onClick={() => {
                                        setRejectingResId(null);
                                        onUpdateReservationStatus(
                                          activeRes.id,
                                          'Approved',
                                          resNoteDraft,
                                        );
                                      }}
                                      className="h-10 rounded-lg bg-[#6B47E9] text-xs font-semibold text-white hover:bg-[#5935D6] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                                    >
                                      Approve
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isOwnerUnverified}
                                      onClick={() => {
                                        setRejectingResId(
                                          isRejectConfirmOpen ? null : activeRes.id,
                                        );
                                        setResRejectReason(
                                          resNoteDraft.trim() ||
                                            'Vehicle under scheduled maintenance',
                                        );
                                      }}
                                      className="h-10 rounded-lg border border-[#F1C5C2] bg-white text-xs font-semibold text-[#B3261E] hover:bg-[#FEF2F2] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                                    >
                                      Reject
                                    </button>
                                  </div>

                                  {isRejectConfirmOpen && (
                                    <div className="space-y-2.5 rounded-xl border border-[#F2C6C2] bg-[#FEF2F2] p-3.5 text-xs">
                                      <p className="font-bold text-[#991B1B]">
                                        Select or enter rejection reason
                                      </p>
                                      <div className="flex flex-wrap gap-1.5">
                                        {[
                                          'Vehicle under scheduled maintenance',
                                          'Invalid or unverified LTO license',
                                          'Selected dates unavailable',
                                          'Incomplete verification requirements',
                                        ].map((preset) => (
                                          <button
                                            key={preset}
                                            type="button"
                                            onClick={() => setResRejectReason(preset)}
                                            className={`rounded-md border px-2 py-1 text-[11px] font-medium cursor-pointer ${
                                              resRejectReason === preset
                                                ? 'border-[#B3261E] bg-[#B3261E] text-white'
                                                : 'border-[#F2C6C2] bg-white text-[#7F1D1D]'
                                            }`}
                                          >
                                            {preset}
                                          </button>
                                        ))}
                                      </div>
                                      <textarea
                                        rows={2}
                                        value={resRejectReason}
                                        onChange={(e) => setResRejectReason(e.target.value)}
                                        placeholder="Write a clear reason visible to the customer..."
                                        className="w-full rounded-lg border border-[#F2C6C2] bg-white p-2 text-xs text-[#1C1F26]"
                                      />
                                      {pay && pay.status !== 'Refunded' && (
                                        <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[#5935D6]">
                                          <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                                          <span>
                                            Auto-refund of {formatPeso(pay.amount)} will be issued to customer.
                                          </span>
                                        </p>
                                      )}
                                      <div className="flex gap-2">
                                        <button
                                          type="button"
                                          disabled={isOwnerUnverified || !resRejectReason.trim()}
                                          onClick={() => {
                                            onUpdateReservationStatus(
                                              activeRes.id,
                                              'Rejected',
                                              resNoteDraft || resRejectReason,
                                              resRejectReason.trim(),
                                            );
                                            setRejectingResId(null);
                                          }}
                                          className="h-9 flex-1 rounded-lg bg-[#B3261E] px-3 text-xs font-semibold text-white hover:bg-[#991B1B] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                                        >
                                          {pay && pay.status !== 'Refunded'
                                            ? 'Confirm Reject & Auto-Refund'
                                            : 'Confirm Rejection'}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setRejectingResId(null)}
                                          className="h-9 rounded-lg border border-[#D5D8DE] bg-white px-3 text-xs font-semibold text-[#1C1F26] cursor-pointer"
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              ) : activeRes.status === 'Cancel Requested' ? (
                                <div className="space-y-3 pt-2">
                                  <div className="space-y-1.5 rounded-xl border border-[#F3D8A8] bg-[#FFFBEB] p-3 text-xs text-[#78350F]">
                                    <p className="font-bold text-[#92400E]">
                                      Cancellation requested by renter
                                    </p>
                                    <p>
                                      {activeRes.rejectionReason ||
                                        activeRes.adminNote ||
                                        'Customer submitted a cancellation request.'}
                                    </p>
                                    {pay && pay.status !== 'Refunded' && pay.status !== 'Rejected' && (
                                      <p className="flex items-center gap-1.5 pt-0.5 text-[11px] font-semibold text-[#5935D6]">
                                        <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                                        <span>
                                          Approving issues an automatic refund of {formatPeso(pay.amount)}.
                                        </span>
                                      </p>
                                    )}
                                  </div>
                                  <div className="grid grid-cols-2 gap-2.5">
                                    <button
                                      type="button"
                                      disabled={isOwnerUnverified}
                                      onClick={() =>
                                        onUpdateReservationStatus(
                                          activeRes.id,
                                          'Cancelled',
                                          resNoteDraft,
                                          activeRes.rejectionReason ||
                                            activeRes.adminNote ||
                                            'Cancellation approved by car owner',
                                        )
                                      }
                                      className="h-10 rounded-lg bg-[#B3261E] px-2 text-xs font-semibold text-white hover:bg-[#991B1B] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                                    >
                                      Approve cancellation
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isOwnerUnverified}
                                      onClick={() =>
                                        onUpdateReservationStatus(
                                          activeRes.id,
                                          pay?.status === 'Verified' ? 'Approved' : 'Pending',
                                          resNoteDraft.trim() ||
                                            'Cancellation request declined by car owner',
                                        )
                                      }
                                      className="h-10 rounded-lg border border-[#D5D8DE] bg-white px-2 text-xs font-semibold text-[#1C1F26] hover:border-[#6B47E9] hover:text-[#6B47E9] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                                    >
                                      Decline request
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div className="space-y-2.5 pt-2">
                                  <div className="flex items-center gap-2 rounded-xl border border-[#E2E5EC] bg-[#F8F9FB] px-3 py-2.5 text-xs">
                                    <Lock className="h-3.5 w-3.5 shrink-0 text-[#5B606B]" />
                                    <span className="font-semibold text-[#1C1F26]">
                                      Decision finalized: {activeRes.status}
                                    </span>
                                  </div>

                                  {(activeRes.status === 'Rejected' || activeRes.status === 'Cancelled') && (
                                    <div className="space-y-1.5 rounded-xl border border-[#F2C6C2] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]">
                                      <p className="font-bold">
                                        {activeRes.status === 'Cancelled'
                                          ? 'Renter cancellation reason'
                                          : 'Rejection reason'}
                                      </p>
                                      <p>
                                        {activeRes.rejectionReason ||
                                          activeRes.adminNote ||
                                          (activeRes.status === 'Cancelled'
                                            ? 'Cancelled by customer.'
                                            : 'Reservation declined by owner.')}
                                      </p>
                                      {pay?.refundStatus === 'Refunded' && (
                                        <p className="mt-1 font-semibold text-[#5935D6]">
                                          Refunded {formatPeso(pay.refundAmount ?? pay.amount)} ({pay.refundRef})
                                        </p>
                                      )}
                                    </div>
                                  )}

                                  {activeRes.status === 'Approved' && (() => {
                                    const renterVerified = cust?.licenseStatus === 'Verified';
                                    const agreementSigned = Boolean(activeAgreement);
                                    const handoverBlockedReason = !renterVerified
                                      ? 'Renter verification must be Verified before vehicle handover.'
                                      : !agreementSigned
                                      ? 'Renter must e-sign the Rental Agreement before handover.'
                                      : '';
                                    return (
                                      <div className="space-y-2">
                                        {handoverBlockedReason && (
                                          <p className="rounded-lg border border-[#F3D8A8] bg-[#FFFBEB] px-3 py-2 text-[11px] font-medium text-[#78350F]">
                                            {handoverBlockedReason}
                                          </p>
                                        )}
                                        <button
                                          type="button"
                                          disabled={isOwnerUnverified || Boolean(handoverBlockedReason) || !onSubmitVehicleInspection}
                                          onClick={() => openInspectionModal(activeRes, 'checkout')}
                                          className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[#1C1F26] px-3 text-xs font-semibold text-white hover:bg-[#2F3441] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                                        >
                                          <ClipboardCheck className="h-3.5 w-3.5" />
                                          Check-Out Inspection &amp; Handover
                                        </button>
                                      </div>
                                    );
                                  })()}

                                  {activeRes.status === 'Ongoing' && (
                                    <button
                                      type="button"
                                      disabled={isOwnerUnverified || !onSubmitVehicleInspection}
                                      onClick={() => openInspectionModal(activeRes, 'checkin')}
                                      className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[#1E6B34] px-3 text-xs font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                                    >
                                      <ClipboardCheck className="h-3.5 w-3.5" />
                                      Check-In Inspection &amp; Complete
                                    </button>
                                  )}
                                </div>
                              )}
                            </>
                          );
                        })()}

                        <div>
                          <label className="mb-1 block text-xs font-semibold text-[#5B606B]">
                            Note to customer
                          </label>
                          <textarea
                            rows={2}
                            placeholder="Pickup instructions or remarks"
                            value={resNoteDraft || activeRes.adminNote || ''}
                            onChange={(e) => setResNoteDraft(e.target.value)}
                            className="w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] p-2.5 text-xs"
                          />
                        </div>

                        {isSuperAdmin && (onEditReservation || onDeleteReservation) && (
                          <div className="flex flex-wrap gap-2 border-t border-[#ECEDF2] pt-3">
                            {onEditReservation && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSaModalError('');
                                  setSaEditRes({
                                    id: activeRes.id,
                                    vehicleId: activeRes.vehicleId,
                                    start: activeRes.start,
                                    end: activeRes.end,
                                    pickupHub: activeRes.pickupHub,
                                    withDriver: activeRes.withDriver,
                                    status: activeRes.status,
                                    total: activeRes.total,
                                    note: activeRes.note || '',
                                    adminNote: activeRes.adminNote || '',
                                    rejectionReason: activeRes.rejectionReason || '',
                                  });
                                }}
                                className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#D8CEF9] bg-[#FAF8FF] px-3 text-xs font-semibold text-[#6B47E9] hover:border-[#6B47E9] cursor-pointer"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                Edit record
                              </button>
                            )}
                            {onDeleteReservation && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDeleteError('');
                                  setConfirmDelete({
                                    kind: 'reservation',
                                    id: activeRes.id,
                                    label: `Reservation #${activeRes.id} (${activeRes.start} → ${activeRes.end})`,
                                  });
                                }}
                                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[#F1C5C2] bg-white px-3 text-xs font-semibold text-[#B3261E] hover:bg-[#FEF2F2] cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Delete
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()
                ) : (
                  <p className="text-sm text-[#5B606B]">No reservation selected.</p>
                )}
              </aside>
            </div>
          </div>
        )}

        {/* TAB 4: PAYMENTS MASTER-DETAIL (Wireframe Page 13) */}
        {activeTab === 'payments' && (
          <div className="mt-6 space-y-5">
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#E2E5EC] bg-white p-4">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5B606B]" />
                <input
                  type="search"
                  placeholder={
                    isSuperAdmin
                      ? 'Search transaction, reference, customer or owner...'
                      : 'Search transaction, reference or customer...'
                  }
                  value={paySearch}
                  onChange={(e) => setPaySearch(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] pr-3 pl-9 text-sm"
                />
              </div>
              {isSuperAdmin && (
                <select
                  aria-label="Filter payments by owner"
                  value={ownerFilter}
                  onChange={(e) => setOwnerFilter(e.target.value)}
                  className="h-10 rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm font-medium"
                >
                  <option value="All">All owners</option>
                  {ownerAccounts.map((o) => (
                    <option key={o.id} value={String(o.id)}>
                      {o.first} {o.last}
                    </option>
                  ))}
                </select>
              )}
              <select
                value={payFilter}
                onChange={(e) => setPayFilter(e.target.value)}
                className="h-10 rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm font-medium"
              >
                <option value="All">All statuses</option>
                <option value="Pending">Pending</option>
                <option value="Verified">Verified</option>
                <option value="Rejected">Rejected</option>
                <option value="Refunded">Refunded</option>
              </select>
            </div>

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.4fr_1fr] xl:items-start">
              <div className="overflow-x-auto rounded-2xl border border-[#E2E5EC] bg-white">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E5EC] bg-[#F8F9FB] text-xs font-semibold text-[#5B606B]">
                      <th className="px-4 py-3">Transaction</th>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEDF2]">
                    {filteredPayments.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-10 text-center text-xs text-[#5B606B]">
                          No payment records found.
                        </td>
                      </tr>
                    ) : (
                      filteredPayments.map((p) => {
                        const cust = users.find((u) => u.id === p.userId);
                        const linkedRes = reservations.find((r) => r.id === p.resId);
                        const veh = linkedRes
                          ? vehicles.find((v) => v.id === linkedRes.vehicleId)
                          : undefined;
                        const selected = activePay?.id === p.id;
                        return (
                          <tr
                            key={p.id}
                            className={selected ? 'bg-[#F5F2FF]' : 'hover:bg-[#F9FAFB]'}
                          >
                            <td className="font-mono-num px-4 py-3 text-xs">#{p.id}</td>
                            <td className="px-4 py-3">
                              <div className="font-medium">
                                {cust ? `${cust.first} ${cust.last}` : 'Unknown'}
                              </div>
                              {isSuperAdmin && veh && (
                                <div className="text-[11px] text-[#5B606B]">
                                  {veh.brand} {veh.model} · {getOwnerLabel(veh.ownerId)}
                                </div>
                              )}
                            </td>
                            <td className="font-mono-num px-4 py-3 text-right font-semibold">
                              {formatPeso(p.amount)}
                            </td>
                            <td className={`px-4 py-3 text-xs font-semibold ${statusColor(p.status)}`}>
                              {p.status}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedPayId(p.id);
                                  setDetailModal({ kind: 'payment', id: p.id });
                                }}
                                className="h-8 rounded-lg border border-[#D5D8DE] bg-white px-3 text-xs font-semibold hover:border-[#6B47E9] hover:text-[#6B47E9] cursor-pointer"
                              >
                                View
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <aside className="rounded-2xl border border-[#E2E5EC] bg-white p-6">
                {activePay ? (
                  (() => {
                    const cust = users.find((u) => u.id === activePay.userId);
                    const linkedRes = reservations.find((r) => r.id === activePay.resId);
                    const veh = linkedRes
                      ? vehicles.find((v) => v.id === linkedRes.vehicleId)
                      : undefined;
                    return (
                      <div className="space-y-4">
                        <div>
                          <h2 className="font-display text-lg font-bold">
                            Payment #{activePay.id}
                          </h2>
                          <p className={`text-xs font-semibold ${statusColor(activePay.status)}`}>
                            Status: {activePay.status}
                          </p>
                        </div>

                        <dl className="space-y-1.5 border-t border-[#ECEDF2] pt-4 text-xs">
                          <div className="flex justify-between">
                            <dt className="text-[#5B606B]">Customer</dt>
                            <dd className="font-semibold">
                              {cust ? `${cust.first} ${cust.last}` : 'Unknown'}
                            </dd>
                          </div>
                          {isSuperAdmin && veh && (
                            <div className="flex justify-between">
                              <dt className="text-[#5B606B]">Vehicle owner</dt>
                              <dd className="font-semibold">{getOwnerLabel(veh.ownerId)}</dd>
                            </div>
                          )}
                          <div className="flex justify-between">
                            <dt className="text-[#5B606B]">Reservation</dt>
                            <dd className="font-mono-num font-semibold">#{activePay.resId}</dd>
                          </div>
                          <div className="flex justify-between">
                            <dt className="text-[#5B606B]">Method</dt>
                            <dd className="font-semibold">{activePay.method}</dd>
                          </div>
                          <div className="flex justify-between">
                            <dt className="text-[#5B606B]">Account name</dt>
                            <dd className="font-semibold">
                              {activePay.accountName || (cust ? `${cust.first} ${cust.last}` : '—')}
                            </dd>
                          </div>
                          <div className="flex justify-between">
                            <dt className="text-[#5B606B]">Reference no.</dt>
                            <dd className="font-mono-num font-semibold">{activePay.ref}</dd>
                          </div>
                          <div className="flex justify-between">
                            <dt className="text-[#5B606B]">Amount submitted</dt>
                            <dd className="font-mono-num font-bold text-[#1C1F26]">
                              {formatPeso(activePay.amount)}
                            </dd>
                          </div>
                          <div className="flex justify-between">
                            <dt className="text-[#5B606B]">Date submitted</dt>
                            <dd className="font-mono-num">{activePay.submittedAt}</dd>
                          </div>
                        </dl>

                        <div className="rounded-xl border border-dashed border-[#D5D8DE] bg-[#F8F9FB] p-4 text-center">
                          {activePay.proofDataUrl ? (
                            <img
                              src={activePay.proofDataUrl}
                              alt={`Payment proof ${activePay.ref}`}
                              className="mx-auto max-h-40 rounded-lg object-contain"
                            />
                          ) : (
                            <p className="text-xs text-[#5B606B]">
                              Proof attachment: <strong>{activePay.proofName || 'Receipt logged'}</strong>
                            </p>
                          )}
                        </div>

                        {activePay.status === 'Pending' ? (() => {
                          const hasPayOverlapConflict = linkedRes
                            ? allReservations.some(
                                (r) =>
                                  r.id !== linkedRes.id &&
                                  r.vehicleId === linkedRes.vehicleId &&
                                  (ACTIVE_RESERVATION_STATUSES as readonly string[]).includes(
                                    r.status,
                                  ) &&
                                  linkedRes.start <= r.end &&
                                  r.start <= linkedRes.end,
                              ) ||
                              Boolean(
                                veh?.blocked.some(
                                  (d) => d >= linkedRes.start && d <= linkedRes.end,
                                ),
                              ) ||
                              veh?.available !== 'Available'
                            : false;

                          return (
                          <div className="space-y-3">
                            {hasPayOverlapConflict && (
                              <div className="rounded-xl border border-[#F2C6C2] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]">
                                <p className="font-bold">Schedule conflict detected</p>
                                <p className="mt-0.5">
                                  Reservation #{activePay.resId} overlaps another active booking or blocked dates. Verification is disabled — reject &amp; refund instead.
                                </p>
                              </div>
                            )}
                            <div className="grid grid-cols-2 gap-2.5">
                              <button
                                type="button"
                                disabled={isOwnerUnverified || hasPayOverlapConflict}
                                onClick={() => {
                                  setRejectingPayId(null);
                                  onUpdatePaymentStatus(activePay.id, 'Verified');
                                }}
                                className="h-10 rounded-lg bg-[#6B47E9] text-xs font-semibold text-white hover:bg-[#5935D6] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                              >
                                Verify payment
                              </button>
                              <button
                                type="button"
                                disabled={isOwnerUnverified}
                                onClick={() => {
                                  setRejectingPayId(
                                    rejectingPayId === activePay.id ? null : activePay.id,
                                  );
                                  setPayRejectReason('Invalid or mismatched payment reference');
                                }}
                                className="h-10 rounded-lg border border-[#F1C5C2] bg-white text-xs font-semibold text-[#B3261E] hover:bg-[#FEF2F2] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                              >
                                Reject &amp; Refund
                              </button>
                            </div>

                            {rejectingPayId === activePay.id && (
                              <div className="space-y-2.5 rounded-xl border border-[#F2C6C2] bg-[#FEF2F2] p-3.5 text-xs">
                                <p className="font-bold text-[#991B1B]">
                                  Payment rejection reason
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                  {[
                                    'Invalid or mismatched payment reference',
                                    'Unreadable proof screenshot',
                                    'Amount paid does not match booking total',
                                    'Duplicate or expired receipt',
                                  ].map((preset) => (
                                    <button
                                      key={preset}
                                      type="button"
                                      onClick={() => setPayRejectReason(preset)}
                                      className={`rounded-md border px-2 py-1 text-[11px] font-medium cursor-pointer ${
                                        payRejectReason === preset
                                          ? 'border-[#B3261E] bg-[#B3261E] text-white'
                                          : 'border-[#F2C6C2] bg-white text-[#7F1D1D]'
                                      }`}
                                    >
                                      {preset}
                                    </button>
                                  ))}
                                </div>
                                <textarea
                                  rows={2}
                                  value={payRejectReason}
                                  onChange={(e) => setPayRejectReason(e.target.value)}
                                  placeholder="Explain why payment proof was rejected..."
                                  className="w-full rounded-lg border border-[#F2C6C2] bg-white p-2 text-xs text-[#1C1F26]"
                                />
                                <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[#5935D6]">
                                  <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                                  <span>
                                    Issues automatic refund record of {formatPeso(activePay.amount)}.
                                  </span>
                                </p>
                                <div className="flex gap-2">
                                  <button
                                    type="button"
                                    disabled={isOwnerUnverified || !payRejectReason.trim()}
                                    onClick={() => {
                                      onUpdatePaymentStatus(
                                        activePay.id,
                                        'Rejected',
                                        payRejectReason.trim(),
                                      );
                                      setRejectingPayId(null);
                                    }}
                                    className="h-9 flex-1 rounded-lg bg-[#B3261E] px-3 text-xs font-semibold text-white hover:bg-[#991B1B] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                                  >
                                    Confirm Reject &amp; Refund
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setRejectingPayId(null)}
                                    className="h-9 rounded-lg border border-[#D5D8DE] bg-white px-3 text-xs font-semibold text-[#1C1F26] cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                          );
                        })() : (
                          <div className="space-y-2.5">
                            <div className="flex items-center gap-2 rounded-xl border border-[#E2E5EC] bg-[#F8F9FB] px-3 py-2.5 text-xs">
                              {activePay.status === 'Verified' ? (
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#1E6B34]" />
                              ) : (
                                <Lock className="h-3.5 w-3.5 shrink-0 text-[#5B606B]" />
                              )}
                              <span className="font-semibold text-[#1C1F26]">
                                Decision finalized: {activePay.status}
                              </span>
                            </div>

                            {(activePay.status === 'Rejected' ||
                              activePay.status === 'Refunded') && (
                              <div className="space-y-1.5 rounded-xl border border-[#F2C6C2] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]">
                                {activePay.rejectionReason && (
                                  <p>
                                    <strong>Reason:</strong> {activePay.rejectionReason}
                                  </p>
                                )}
                                {activePay.refundStatus === 'Refunded' && (
                                  <p className="font-semibold text-[#5935D6]">
                                    Refunded {formatPeso(activePay.refundAmount ?? activePay.amount)} ·{' '}
                                    {activePay.refundRef} ({activePay.refundedAt})
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {isSuperAdmin && (onEditPayment || onDeletePayment) && (
                          <div className="flex flex-wrap gap-2 border-t border-[#ECEDF2] pt-3">
                            {onEditPayment && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSaModalError('');
                                  setSaEditPay({
                                    id: activePay.id,
                                    method: activePay.method,
                                    accountName: activePay.accountName || '',
                                    accountNumber: activePay.accountNumber || '',
                                    ref: activePay.ref,
                                    amount: activePay.amount,
                                    status: activePay.status,
                                    rejectionReason: activePay.rejectionReason || '',
                                    refundStatus: activePay.refundStatus || 'None',
                                    refundAmount: activePay.refundAmount ?? activePay.amount,
                                    refundRef: activePay.refundRef || '',
                                  });
                                }}
                                className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#D8CEF9] bg-[#FAF8FF] px-3 text-xs font-semibold text-[#6B47E9] hover:border-[#6B47E9] cursor-pointer"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                Edit record
                              </button>
                            )}
                            {onDeletePayment && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDeleteError('');
                                  setConfirmDelete({
                                    kind: 'payment',
                                    id: activePay.id,
                                    label: `Payment #${activePay.id} (${activePay.ref})`,
                                  });
                                }}
                                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[#F1C5C2] bg-white px-3 text-xs font-semibold text-[#B3261E] hover:bg-[#FEF2F2] cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Delete
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()
                ) : (
                  <p className="text-sm text-[#5B606B]">No payment record selected.</p>
                )}
              </aside>
            </div>
          </div>
        )}

        {/* TAB 5: SUPER ADMIN GOVERNANCE — OWNERS & CUSTOMERS */}
        {activeTab === 'customers' && isSuperAdmin && (
          <div className="mt-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#D8CEF9] bg-[#FAF8FF] px-4 py-3 text-xs text-[#4A4F5A]">
              <div className="flex items-center gap-2">
                <Crown className="h-4 w-4 shrink-0 text-[#6B47E9]" />
                <span>
                  <strong className="text-[#1C1F26]">Sole Super Admin Authority:</strong> Only your account can verify customer LTO licenses, ban or restore Car Owners and Customers, and promote or demote portal access.
                </span>
              </div>
              <span className="font-mono-num font-semibold text-[#6B47E9]">
                {ownerEntitiesCount} owners · {customerEntitiesCount} customers
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#E2E5EC] bg-white p-4">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5B606B]" />
                <input
                  type="search"
                  placeholder="Search owner or customer by name, email, phone, or license..."
                  value={custSearch}
                  onChange={(e) => setCustSearch(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] pr-3 pl-9 text-sm"
                />
              </div>
              <select
                value={custFilter}
                onChange={(e) =>
                  setCustFilter(
                    e.target.value as
                      | 'All'
                      | 'Owners'
                      | 'Customers'
                      | 'PendingLTO'
                      | 'Active'
                      | 'Banned',
                  )
                }
                className="h-10 rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm font-medium"
              >
                <option value="All">All entities ({managedEntities.length})</option>
                <option value="Owners">Car Owners ({ownerEntitiesCount})</option>
                <option value="Customers">Customers ({customerEntitiesCount})</option>
                <option value="PendingLTO">Pending LTO ({pendingLtoCount})</option>
                <option value="Active">Active</option>
                <option value="Banned">Banned ({bannedEntitiesCount})</option>
              </select>
            </div>

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.4fr_1fr] xl:items-start">
              <div className="overflow-x-auto rounded-2xl border border-[#E2E5EC] bg-white">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E5EC] bg-[#F8F9FB] text-xs font-semibold text-[#5B606B] whitespace-nowrap">
                      <th className="px-4 py-3">Entity</th>
                      <th className="px-4 py-3">Email</th>
                      <th className="px-4 py-3">Role</th>
                      <th className="px-4 py-3">Verification</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEDF2]">
                    {filteredCustomers.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-xs text-[#5B606B]">
                          No owner or customer accounts match your current filter.
                        </td>
                      </tr>
                    ) : (
                      filteredCustomers.map((c) => {
                        const selected = activeCust?.id === c.id;
                        const ownedCount = allVehicles.filter((v) => v.ownerId === c.id).length;
                        return (
                          <tr
                            key={c.id}
                            className={selected ? 'bg-[#F5F2FF]' : 'hover:bg-[#F9FAFB]'}
                          >
                            <td className="px-4 py-3 whitespace-nowrap">
                              <div className="font-medium">
                                {c.first} {c.last}
                              </div>
                              {c.role === 'admin' && (
                                <div className="text-[11px] text-[#5B606B]">
                                  {ownedCount} {ownedCount === 1 ? 'vehicle' : 'vehicles'} listed
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3 text-xs text-[#5B606B]">{c.email}</td>
                            <td className="px-4 py-3 text-xs font-semibold whitespace-nowrap">
                              <span
                                className={
                                  c.role === 'admin' ? 'text-[#6B47E9]' : 'text-[#5B606B]'
                                }
                              >
                                {c.role === 'admin' ? 'Car Owner' : 'Customer'}
                              </span>
                            </td>
                            <td
                              className={`px-4 py-3 text-xs font-semibold whitespace-nowrap ${
                                c.licenseStatus === 'Verified'
                                  ? 'text-[#1E6B34]'
                                  : c.licenseStatus === 'Pending'
                                  ? 'text-[#B45309]'
                                  : 'text-[#5B606B]'
                              }`}
                            >
                              {c.licenseStatus || 'Not uploaded'}
                            </td>
                            <td
                              className={`px-4 py-3 text-xs font-semibold whitespace-nowrap ${statusColor(
                                c.banned ? 'Banned' : 'Active',
                              )}`}
                            >
                              {c.banned ? 'Banned' : 'Active'}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedCustId(c.id);
                                  setBanReason(c.banReason || 'Late return');
                                  setBanRemarks(c.banRemarks || '');
                                  setDetailModal({ kind: 'customer', id: c.id });
                                }}
                                className="h-8 rounded-lg border border-[#D5D8DE] bg-white px-3 text-xs font-semibold hover:border-[#6B47E9] hover:text-[#6B47E9] cursor-pointer"
                              >
                                Manage
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <aside className="rounded-2xl border border-[#E2E5EC] bg-white p-6">
                {activeCust ? (
                  (() => {
                    const custRes = reservations.filter(
                      (r) => r.userId === activeCust.id,
                    );
                    const completedCount = custRes.filter(
                      (r) => r.status === 'Completed',
                    ).length;
                    const ownedCars = allVehicles.filter((v) => v.ownerId === activeCust.id);
                    const isOwnerEntity = activeCust.role === 'admin';

                    return (
                      <div className="space-y-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h2 className="font-display text-lg font-bold">
                              {activeCust.first} {activeCust.last}
                            </h2>
                            <p
                              className={`text-xs font-semibold ${statusColor(
                                activeCust.banned ? 'Banned' : 'Active',
                              )}`}
                            >
                              Account: {activeCust.banned ? 'Banned' : 'Active'}
                            </p>
                          </div>
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                              isOwnerEntity
                                ? 'bg-[#F3EEFF] text-[#6B47E9]'
                                : 'bg-[#F3F4F6] text-[#4A4F5A]'
                            }`}
                          >
                            {isOwnerEntity ? 'Car Owner' : 'Customer'}
                          </span>
                        </div>

                        <dl className="space-y-1.5 border-t border-[#ECEDF2] pt-4 text-xs">
                          <div className="flex justify-between gap-2">
                            <dt className="text-[#5B606B]">Email</dt>
                            <dd className="font-medium">{activeCust.email}</dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt className="text-[#5B606B]">Contact</dt>
                            <dd className="font-mono-num font-medium">{activeCust.phone}</dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt className="text-[#5B606B]">Driver&apos;s license</dt>
                            <dd className="font-mono-num font-medium">{activeCust.license}</dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt className="text-[#5B606B]">License expiry</dt>
                            <dd className="font-mono-num font-medium">
                              {activeCust.licenseExpiry || 'Not set'}
                            </dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt className="text-[#5B606B]">Secondary Gov ID</dt>
                            <dd className="font-mono-num font-medium">
                              {activeCust.govIdType
                                ? `${activeCust.govIdType} (${activeCust.govIdNumber || '—'})`
                                : 'Not uploaded'}
                            </dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt className="text-[#5B606B]">License status</dt>
                            <dd className={`font-semibold ${statusColor(activeCust.licenseStatus || 'Pending')}`}>
                              {activeCust.licenseStatus || 'Pending'}
                            </dd>
                          </div>
                          {activeCust.privacyConsentAt && (
                            <div className="flex justify-between gap-2">
                              <dt className="text-[#5B606B]">RA 10173 Consent</dt>
                              <dd className="font-mono-num text-[11px] font-medium text-[#1E6B34]">
                                {activeCust.privacyConsentAt.slice(0, 10)}
                              </dd>
                            </div>
                          )}
                          <div className="flex justify-between gap-2">
                            <dt className="text-[#5B606B]">Address</dt>
                            <dd className="text-right font-medium">
                              {activeCust.address || 'Metro Manila'}
                            </dd>
                          </div>
                          {isOwnerEntity && (
                            <div className="flex justify-between gap-2">
                              <dt className="text-[#5B606B]">Listed cars</dt>
                              <dd className="font-medium tabular-nums">
                                {ownedCars.length} {ownedCars.length === 1 ? 'vehicle' : 'vehicles'}
                              </dd>
                            </div>
                          )}
                          <div className="flex justify-between gap-2">
                            <dt className="text-[#5B606B]">Rental record</dt>
                            <dd className="font-medium tabular-nums">
                              {custRes.length} total · {completedCount} completed
                            </dd>
                          </div>
                        </dl>

                        <div className="space-y-2.5 rounded-xl border border-dashed border-[#D5D8DE] bg-[#F8F9FB] p-3 text-xs">
                          <div className="flex flex-wrap gap-2">
                            {onFetchPrivateDocument && activeCust.hasLicenseDoc && (
                              <button
                                type="button"
                                onClick={() => void openPrivateDocModal(activeCust, 'license')}
                                className="inline-flex items-center gap-1 rounded-md border border-[#D5D8DE] bg-white px-2.5 py-1 font-semibold text-[#1C1F26] hover:border-[#6B47E9] cursor-pointer"
                              >
                                <Eye className="h-3.5 w-3.5 text-[#6B47E9]" />
                                View License (Signed)
                              </button>
                            )}
                            {onFetchPrivateDocument && activeCust.hasGovIdDoc && (
                              <button
                                type="button"
                                onClick={() => void openPrivateDocModal(activeCust, 'gov_id')}
                                className="inline-flex items-center gap-1 rounded-md border border-[#D5D8DE] bg-white px-2.5 py-1 font-semibold text-[#1C1F26] hover:border-[#6B47E9] cursor-pointer"
                              >
                                <Eye className="h-3.5 w-3.5 text-[#6B47E9]" />
                                View Gov ID (Signed)
                              </button>
                            )}
                          </div>
                          {!activeCust.hasLicenseDoc && !activeCust.hasGovIdDoc && (
                            <span className="block text-[#5B606B]">
                              {activeCust.licenseFileName || 'No encrypted document uploaded yet'}
                            </span>
                          )}
                          {activeCust.verificationNotes && (
                            <p className="text-[11px] text-[#5B606B]">
                              Last note: {activeCust.verificationNotes}
                            </p>
                          )}
                          <input
                            type="text"
                            placeholder="Review notes (required for rejection / resubmission)..."
                            value={verificationNotesDraft}
                            onChange={(e) => setVerificationNotesDraft(e.target.value)}
                            className="h-8 w-full rounded-md border border-[#D5D8DE] bg-white px-2.5 text-xs"
                          />
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                onVerifyCustomerLicense(
                                  activeCust.id,
                                  'Verified',
                                  verificationNotesDraft.trim() || 'Documents verified.',
                                )
                              }
                              className="rounded-md bg-[#1E6B34] px-2.5 py-1 font-semibold text-white hover:opacity-90 cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onVerifyCustomerLicense(
                                  activeCust.id,
                                  'Resubmission Requested',
                                  verificationNotesDraft.trim() ||
                                    'Please upload a clearer photo of your LTO license and Gov ID.',
                                )
                              }
                              className="rounded-md border border-[#F3D8A8] bg-[#FFFBEB] px-2.5 py-1 font-semibold text-[#B45309] cursor-pointer"
                            >
                              Request Resubmission
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onVerifyCustomerLicense(
                                  activeCust.id,
                                  'Rejected',
                                  verificationNotesDraft.trim() ||
                                    'Submitted identification could not be verified.',
                                )
                              }
                              className="rounded-md border border-[#F1C5C2] bg-white px-2.5 py-1 font-semibold text-[#B3261E] hover:bg-[#FEF2F2] cursor-pointer"
                            >
                              Reject
                            </button>
                          </div>
                        </div>

                        <div className="space-y-3 border-t border-[#ECEDF2] pt-4">
                          <div>
                            <label className="mb-1 block text-xs font-semibold text-[#5B606B]">
                              Policy violated
                            </label>
                            <select
                              value={banReason}
                              onChange={(e) => setBanReason(e.target.value)}
                              className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                            >
                              <option value="Late return">Late return</option>
                              <option value="Unpaid balance">Unpaid balance</option>
                              <option value="Vehicle damage">Vehicle damage</option>
                              <option value="Policy breach">Policy breach</option>
                            </select>
                          </div>
                          <div>
                            <label className="mb-1 block text-xs font-semibold text-[#5B606B]">
                              Remarks
                            </label>
                            <textarea
                              rows={2}
                              placeholder="Optional moderation remarks"
                              value={banRemarks}
                              onChange={(e) => setBanRemarks(e.target.value)}
                              className="w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] p-2.5 text-xs"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateCustomerBan(
                                activeCust.id,
                                !activeCust.banned,
                                banReason,
                                banRemarks,
                              )
                            }
                            className={`h-10 w-full rounded-lg text-xs font-semibold cursor-pointer ${
                              activeCust.banned
                                ? 'bg-[#1E6B34] text-white hover:opacity-90'
                                : 'bg-[#6B47E9] text-white hover:bg-[#5935D6]'
                            }`}
                          >
                            {activeCust.banned
                              ? `Restore ${isOwnerEntity ? 'Car Owner' : 'Customer'} access`
                              : `Ban ${isOwnerEntity ? 'Car Owner' : 'Customer'}`}
                          </button>

                          {onUpdateUserRole && (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateUserRole(
                                  activeCust.id,
                                  isOwnerEntity ? 'customer' : 'admin',
                                )
                              }
                              className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-white text-xs font-semibold text-[#1C1F26] hover:border-[#6B47E9] hover:text-[#6B47E9] cursor-pointer"
                            >
                              {isOwnerEntity
                                ? 'Demote to Customer'
                                : 'Promote to Car Owner'}
                            </button>
                          )}

                          {isSuperAdmin && (onEditUser || onDeleteUser) && (
                            <div className="flex gap-2 pt-1">
                              {onEditUser && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSaModalError('');
                                    setSaEditUser({
                                      userId: activeCust.id,
                                      first: activeCust.first,
                                      last: activeCust.last,
                                      email: activeCust.email,
                                      phone: activeCust.phone,
                                      license: activeCust.license,
                                      licenseExpiry: activeCust.licenseExpiry || '',
                                      licenseStatus: activeCust.licenseStatus || 'Pending',
                                      dob: activeCust.dob || '',
                                      address: activeCust.address || '',
                                      role: activeCust.role === 'admin' ? 'admin' : 'customer',
                                      banned: activeCust.banned,
                                      banReason: activeCust.banReason || 'Late return',
                                      banRemarks: activeCust.banRemarks || '',
                                    });
                                  }}
                                  className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#D8CEF9] bg-[#FAF8FF] px-3 text-xs font-semibold text-[#6B47E9] hover:border-[#6B47E9] cursor-pointer"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                  Edit account
                                </button>
                              )}
                              {onDeleteUser && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeleteError('');
                                    setConfirmDelete({
                                      kind: 'user',
                                      id: activeCust.id,
                                      label: `${activeCust.first} ${activeCust.last} (${activeCust.email})`,
                                    });
                                  }}
                                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[#F1C5C2] bg-white px-3 text-xs font-semibold text-[#B3261E] hover:bg-[#FEF2F2] cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  Delete
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  <p className="text-sm text-[#5B606B]">No entity selected.</p>
                )}
              </aside>
            </div>
          </div>
        )}

        {/* TAB 5B: SUPER ADMIN REVIEWS & RATINGS MODERATION */}
        {activeTab === 'reviews' && isSuperAdmin && (() => {
          const rq = reviewSearch.trim().toLowerCase();
          const filteredReviews = feedbacks.filter((f) => {
            if (!rq) return true;
            const veh = vehicles.find((v) => v.id === f.vehicleId);
            return `${f.userName} ${f.comment} ${veh ? `${veh.brand} ${veh.model}` : ''}`
              .toLowerCase()
              .includes(rq);
          });
          return (
            <div className="mt-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E5EC] bg-white p-4">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5B606B]" />
                  <input
                    type="search"
                    placeholder="Search reviews by customer, vehicle, or comment..."
                    value={reviewSearch}
                    onChange={(e) => setReviewSearch(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] pr-3 pl-9 text-sm"
                  />
                </div>
                <span className="font-mono-num text-xs font-semibold text-[#6B47E9]">
                  {filteredReviews.length} review{filteredReviews.length === 1 ? '' : 's'}
                </span>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-[#E2E5EC] bg-white">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E5EC] bg-[#F8F9FB] text-xs font-semibold text-[#5B606B] whitespace-nowrap">
                      <th className="px-4 py-3">ID</th>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3">Vehicle</th>
                      <th className="px-4 py-3">Rating</th>
                      <th className="px-4 py-3">Comment</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEDF2]">
                    {filteredReviews.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-10 text-center text-xs text-[#5B606B]">
                          No customer reviews recorded yet.
                        </td>
                      </tr>
                    ) : (
                      filteredReviews.map((fb) => {
                        const veh = vehicles.find((v) => v.id === fb.vehicleId);
                        return (
                          <tr key={fb.id} className="hover:bg-[#F9FAFB]">
                            <td className="font-mono-num px-4 py-3 text-xs">#{fb.id}</td>
                            <td className="px-4 py-3 font-medium whitespace-nowrap">{fb.userName}</td>
                            <td className="px-4 py-3 text-xs whitespace-nowrap">
                              {veh ? `${veh.brand} ${veh.model}` : `Vehicle #${fb.vehicleId}`}
                            </td>
                            <td className="px-4 py-3 text-xs font-semibold text-[#6B47E9] whitespace-nowrap">
                              ★ {fb.rating}/5
                              {fb.withDriver && fb.driverRating ? ` (Driver ${fb.driverRating}/5)` : ''}
                            </td>
                            <td className="px-4 py-3 text-xs text-[#4A4F5A] max-w-sm">
                              {fb.comment}
                            </td>
                            <td className="font-mono-num px-4 py-3 text-xs text-[#5B606B] whitespace-nowrap">
                              {fb.date}
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-2">
                                {onEditFeedback && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSaModalError('');
                                      setSaEditFeedback({
                                        id: fb.id,
                                        rating: fb.rating,
                                        driverRating: fb.driverRating ?? 5,
                                        withDriver: fb.withDriver,
                                        comment: fb.comment,
                                      });
                                    }}
                                    className="inline-flex h-8 items-center gap-1 rounded-md border border-[#D5D8DE] bg-white px-2.5 text-xs font-semibold hover:border-[#6B47E9] hover:text-[#6B47E9] cursor-pointer"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                    Edit
                                  </button>
                                )}
                                {onDeleteFeedback && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDeleteError('');
                                      setConfirmDelete({
                                        kind: 'feedback',
                                        id: fb.id,
                                        label: `Review #${fb.id} by ${fb.userName}`,
                                      });
                                    }}
                                    className="inline-flex h-8 items-center gap-1 rounded-md border border-[#F1C5C2] bg-white px-2.5 text-xs font-semibold text-[#B3261E] hover:bg-[#FEF2F2] cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    Delete
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}

        {/* TAB 6: OWNER / SUPER ADMIN ACCOUNT CREDENTIALS & SYNC */}
        {activeTab === 'account' && (
          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
            <form
              onSubmit={handleAdminProfileSave}
              className="rounded-2xl border border-[#E2E5EC] bg-white p-6 space-y-4"
            >
              <div>
                <h2 className="font-display text-lg font-bold text-[#1C1F26]">
                  {isSuperAdmin ? 'Super Admin Credentials' : 'Owner / Admin Credentials'}
                </h2>
                <p className="mt-1 text-xs text-[#5B606B]">
                  {isSuperAdmin
                    ? 'Updates your Super Admin authority profile across platform records.'
                    : 'Updates your owner display name across the portal, customer bookings, and synced cloud records.'}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="adm-first" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                    First name
                  </label>
                  <input
                    id="adm-first"
                    required
                    value={admFirst}
                    onChange={(e) => setAdmFirst(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="adm-last" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                    Last name
                  </label>
                  <input
                    id="adm-last"
                    required
                    value={admLast}
                    onChange={(e) => setAdmLast(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="adm-email" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                    Account email (read-only)
                  </label>
                  <input
                    id="adm-email"
                    disabled
                    value={user.email}
                    className="h-10 w-full rounded-lg border border-[#E2E5EC] bg-[#ECEDF2] px-3 text-sm text-[#5B606B]"
                  />
                </div>
                <div>
                  <label htmlFor="adm-phone" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                    Owner contact number
                  </label>
                  <input
                    id="adm-phone"
                    value={admPhone}
                    onChange={(e) => setAdmPhone(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="adm-address" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                  Primary pickup hub / office address
                </label>
                <input
                  id="adm-address"
                  value={admAddress}
                  onChange={(e) => setAdmAddress(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label htmlFor="adm-lic" className="block text-xs font-semibold text-[#5B606B]">
                    {isSuperAdmin ? 'Authority / LTO reference ID' : "LTO driver's license number"}
                  </label>
                  <span
                    className={`text-xs font-bold ${
                      (user.licenseStatus || 'Not uploaded') === 'Verified'
                        ? 'text-[#1E6B34]'
                        : (user.licenseStatus || 'Not uploaded') === 'Pending'
                        ? 'text-[#B45309]'
                        : 'text-[#5B606B]'
                    }`}
                  >
                    LTO Status: {isSuperAdmin ? 'Verified' : user.licenseStatus || 'Not uploaded'}
                  </span>
                </div>
                <input
                  id="adm-lic"
                  required={!isSuperAdmin}
                  placeholder={isSuperAdmin ? 'SUPER-ADMIN' : 'N01-23-000123'}
                  value={admLicense}
                  onChange={(e) => setAdmLicense(e.target.value)}
                  className="font-mono-num h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                />
              </div>

              {!isSuperAdmin && (
                <>
                  <div>
                    <label
                      htmlFor="adm-lic-exp"
                      className="mb-1 block text-xs font-semibold text-[#5B606B]"
                    >
                      LTO license expiration date
                    </label>
                    <ThemedDatePicker
                      id="adm-lic-exp"
                      min={getTodayISO()}
                      value={admLicenseExpiry}
                      onChange={setAdmLicenseExpiry}
                      placeholder="Select expiration date"
                    />
                  </div>

                  <div>
                    <span className="mb-1 block text-xs font-semibold text-[#5B606B]">
                      LTO driver&apos;s license scan / photo
                    </span>
                    <label
                      htmlFor="adm-lic-upload"
                      className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#C5C9D6] bg-[#F8F9FB] px-4 py-4 text-center transition-colors hover:border-[#6B47E9]"
                    >
                      <UploadCloud className="h-5 w-5 text-[#6B47E9]" />
                      <span className="mt-1.5 text-xs font-semibold text-[#1C1F26]">
                        {admLicenseFileName || 'Click to upload LTO license image (JPG/PNG)'}
                      </span>
                      <span className="mt-0.5 text-[11px] text-[#5B606B]">
                        Submitted to Super Admin for owner verification
                      </span>
                      <input
                        id="adm-lic-upload"
                        type="file"
                        accept="image/*"
                        onChange={handleAdminLicenseUpload}
                        className="sr-only"
                      />
                    </label>
                    {admLicenseDataUrl ? (
                      <div className="mt-2 rounded-lg border border-[#ECEDF2] bg-[#F8F9FB] p-2 text-center">
                        <img
                          src={admLicenseDataUrl}
                          alt="Uploaded LTO license preview"
                          className="mx-auto max-h-36 rounded object-contain"
                        />
                      </div>
                    ) : user.hasLicenseDoc ? (
                      <p className="mt-2 text-[11px] font-semibold text-[#1E6B34]">
                        Encrypted LTO license scan on file ({user.licenseFileName || 'saved'}). Upload a new photo above only if you want to replace it.
                      </p>
                    ) : null}
                    {user.verificationNotes && (
                      <p className="mt-2 rounded-lg border border-[#F3D8A8] bg-[#FFFBEB] px-3 py-2 text-xs text-[#78350F]">
                        <strong>Super Admin note:</strong> {user.verificationNotes}
                      </p>
                    )}
                  </div>
                </>
              )}

              {admErr && <p className="text-xs font-semibold text-[#B3261E]">{admErr}</p>}
              {admSavedMsg && (
                <p className="text-xs font-semibold text-[#1E6B34]">{admSavedMsg}</p>
              )}

              <button
                type="submit"
                className="h-10 rounded-lg bg-[#6B47E9] px-5 text-sm font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
              >
                Save &amp; sync owner profile
              </button>
            </form>

            <div className="space-y-6">
              <form
                onSubmit={(e) => void handleAdminPasswordSubmit(e)}
                className="rounded-2xl border border-[#E2E5EC] bg-white p-6 space-y-4"
              >
                <div>
                  <h2 className="font-display text-lg font-bold text-[#1C1F26]">
                    Security &amp; Password
                  </h2>
                  <p className="mt-1 text-xs text-[#5B606B]">
                    Change your login password across all devices.
                  </p>
                </div>

                <div>
                  <label htmlFor="adm-cur-pw" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                    Current password
                  </label>
                  <PasswordInput
                    id="adm-cur-pw"
                    value={admCurPw}
                    onChange={setAdmCurPw}
                  />
                </div>
                <div>
                  <label htmlFor="adm-new-pw" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                    New password (min 8 chars)
                  </label>
                  <PasswordInput
                    id="adm-new-pw"
                    value={admNewPw}
                    onChange={setAdmNewPw}
                  />
                </div>
                <div>
                  <label htmlFor="adm-conf-pw" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                    Confirm new password
                  </label>
                  <PasswordInput
                    id="adm-conf-pw"
                    value={admConfPw}
                    onChange={setAdmConfPw}
                  />
                </div>

                {admPwErr && <p className="text-xs text-[#B3261E]">{admPwErr}</p>}
                {admPwMsg && <p className="text-xs font-semibold text-[#1E6B34]">{admPwMsg}</p>}

                <button
                  type="submit"
                  disabled={admPwBusy}
                  className="h-10 rounded-lg border border-[#1C1F26] bg-white px-5 text-sm font-semibold text-[#1C1F26] hover:bg-[#F8F9FB] disabled:opacity-60 cursor-pointer"
                >
                  {admPwBusy ? 'Updating...' : 'Update password'}
                </button>
              </form>

              <div className="rounded-2xl border border-[#E2E5EC] bg-white p-6 space-y-2.5 text-xs">
                <h3 className="font-display text-base font-bold text-[#1C1F26]">
                  Account &amp; booking sync
                </h3>
                <p className="font-semibold text-[#1E6B34]">
                  Connected and synced across all your devices
                </p>
                <p className="leading-relaxed text-[#5B606B]">
                  Your account, listed cars, calendar availability, bookings, payments, and alerts stay updated in one shared place.
                </p>
              </div>

              {onResetBookingsAndCalendar && (
                <div className="rounded-2xl border border-[#F2C6C2] bg-white p-6 space-y-3 text-xs">
                  <h3 className="font-display text-base font-bold text-[#1C1F26]">
                    Clear bookings &amp; calendar blocks
                  </h3>
                  <p className="leading-relaxed text-[#5B606B]">
                    Clear bookings, payment records, reviews, notifications, and blocked calendar dates for your listed vehicles while keeping all recorded vehicles preserved.
                  </p>
                  <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#ECEDF2] bg-[#F8F9FB] p-3 text-[11px] sm:grid-cols-3">
                    <span>
                      Your vehicles: <strong className="font-mono-num text-[#1C1F26]">{vehicles.length}</strong>
                    </span>
                    <span>
                      Calendar blocks:{' '}
                      <strong className="font-mono-num text-[#1C1F26]">
                        {reservations.filter((r) => ['Pending', 'Unconfirmed', 'Cancel Requested', 'Approved', 'Ongoing'].includes(r.status)).length +
                          vehicles.reduce((s, v) => s + v.blocked.length, 0)}
                      </strong>
                    </span>
                    <span>
                      Bookings: <strong className="font-mono-num text-[#1C1F26]">{reservations.length}</strong>
                    </span>
                    <span>
                      Payments: <strong className="font-mono-num text-[#1C1F26]">{payments.length}</strong>
                    </span>
                    <span>
                      Reviews: <strong className="font-mono-num text-[#1C1F26]">{feedbacksCount}</strong>
                    </span>
                    <span>
                      Notifications:{' '}
                      <strong className="font-mono-num text-[#1C1F26]">{notificationsCount}</strong>
                    </span>
                  </div>
                  {resetStatusMsg && (
                    <p className="font-semibold text-[#1E6B34]">{resetStatusMsg}</p>
                  )}
                  {confirmResetKind ? (
                    <div className="space-y-2 rounded-xl border border-[#F2C6C2] bg-[#FEF2F2] p-3">
                      <p className="font-semibold text-[#7F1D1D]">
                        Confirm calendar &amp; bookings reset? This removes bookings, payments, reviews, notifications, and blocked dates for your listed vehicles while keeping all recorded cars.
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={resetBusy}
                          onClick={() => void executeResetRecords()}
                          className="h-9 rounded-lg bg-[#B3261E] px-4 font-semibold text-white hover:bg-[#991B1B] disabled:opacity-60 cursor-pointer"
                        >
                          {resetBusy ? 'Clearing records...' : 'Yes, clear bookings & calendar'}
                        </button>
                        <button
                          type="button"
                          disabled={resetBusy}
                          onClick={() => setConfirmResetKind(null)}
                          className="h-9 rounded-lg border border-[#D5D8DE] bg-white px-4 font-semibold text-[#1C1F26] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isOwnerUnverified}
                        onClick={() => {
                          setConfirmResetKind('bookings');
                          setResetStatusMsg('');
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#D5D8DE] bg-white px-4 font-semibold text-[#1C1F26] hover:border-[#6B47E9] hover:text-[#6B47E9] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Clear bookings, calendar &amp; payments</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Admin View Inspector Modal (Customer Credentials, Reservations & Payment Proofs) */}
      {detailModal && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setDetailModal(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4 py-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#E2E5EC] bg-white shadow-2xl"
          >
            {detailModal.kind === 'customer' && (() => {
              const cust = users.find((u) => u.id === detailModal.id);
              if (!cust) {
                return (
                  <div className="p-6 text-center text-sm">
                    <p className="font-bold text-[#1C1F26]">Customer record not found</p>
                    <p className="mt-1 text-xs text-[#5B606B]">
                      This account may no longer exist or belongs to another session.
                    </p>
                    <button
                      type="button"
                      onClick={() => setDetailModal(null)}
                      className="mt-4 h-9 rounded-lg border border-[#D5D8DE] bg-white px-4 text-xs font-semibold text-[#1C1F26] cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                );
              }
              const custRes = reservations.filter((r) => r.userId === cust.id);
              const completedCount = custRes.filter((r) => r.status === 'Completed').length;
              const isOwnerEntity = cust.role === 'admin';
              const canGovernEntity = isSuperAdmin && cust.id !== user.id && cust.role !== 'super_admin';

              return (
                <>
                  <div className="flex items-start justify-between gap-3 border-b border-[#ECEDF2] px-6 py-4">
                    <div>
                      <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6B47E9]">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>
                          {isOwnerEntity
                            ? 'Car Owner Credentials & Governance'
                            : 'Customer Credentials & LTO Verification'}
                        </span>
                      </p>
                      <h2 className="font-display mt-0.5 text-lg font-extrabold text-[#1C1F26]">
                        {cust.first} {cust.last}
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDetailModal(null)}
                      aria-label="Close customer credentials"
                      className="rounded-lg p-1.5 text-[#5B606B] hover:bg-[#F4F5F7] hover:text-[#1C1F26] cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5 text-xs">
                    <dl className="grid grid-cols-1 gap-3 rounded-xl border border-[#ECEDF2] bg-[#F8F9FB] p-4 sm:grid-cols-2">
                      <div>
                        <dt className="text-[#5B606B]">Account role &amp; status</dt>
                        <dd className={`mt-0.5 font-bold ${statusColor(cust.banned ? 'Banned' : 'Active')}`}>
                          {cust.role === 'super_admin'
                            ? 'Super Admin'
                            : isOwnerEntity
                            ? 'Car Owner'
                            : 'Customer'}{' '}
                          · {cust.banned ? 'Banned' : 'Active'}
                          {cust.banned && cust.banReason ? ` · ${cust.banReason}` : ''}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#5B606B]">Registered</dt>
                        <dd className="font-mono-num mt-0.5 font-semibold text-[#1C1F26]">
                          {cust.registeredAt || '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#5B606B]">Email address</dt>
                        <dd className="mt-0.5 font-semibold text-[#1C1F26] break-all">{cust.email}</dd>
                      </div>
                      <div>
                        <dt className="text-[#5B606B]">Contact number</dt>
                        <dd className="font-mono-num mt-0.5 font-semibold text-[#1C1F26]">{cust.phone}</dd>
                      </div>
                      <div>
                        <dt className="text-[#5B606B]">Date of birth</dt>
                        <dd className="font-mono-num mt-0.5 font-semibold text-[#1C1F26]">
                          {cust.dob || 'Not provided'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#5B606B]">Address</dt>
                        <dd className="mt-0.5 font-semibold text-[#1C1F26]">
                          {cust.address || 'Not provided'}
                        </dd>
                      </div>
                    </dl>

                    <div className="rounded-xl border border-[#E2E5EC] p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                          LTO Driver&apos;s License Credentials
                        </h3>
                        <span
                          className={`font-semibold ${
                            cust.licenseStatus === 'Verified'
                              ? 'text-[#1E6B34]'
                              : cust.licenseStatus === 'Pending'
                              ? 'text-[#B45309]'
                              : 'text-[#5B606B]'
                          }`}
                        >
                          {cust.licenseStatus || 'Pending'}
                        </span>
                      </div>

                      <dl className="grid grid-cols-2 gap-3">
                        <div>
                          <dt className="text-[#5B606B]">License number</dt>
                          <dd className="font-mono-num mt-0.5 text-sm font-bold text-[#1C1F26]">
                            {cust.license}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[#5B606B]">Expiration date</dt>
                          <dd className="font-mono-num mt-0.5 text-sm font-semibold text-[#1C1F26]">
                            {cust.licenseExpiry || 'Not provided'}
                          </dd>
                        </div>
                      </dl>

                      <div className="rounded-lg border border-dashed border-[#D5D8DE] bg-[#F8F9FB] p-3 text-center space-y-2">
                        <div className="flex flex-wrap justify-center gap-2">
                          {onFetchPrivateDocument && cust.hasLicenseDoc && (
                            <button
                              type="button"
                              onClick={() => void openPrivateDocModal(cust, 'license')}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D5D8DE] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C1F26] hover:border-[#6B47E9] cursor-pointer"
                            >
                              <Eye className="h-3.5 w-3.5 text-[#6B47E9]" />
                              View Encrypted LTO License (Signed URL)
                            </button>
                          )}
                          {onFetchPrivateDocument && cust.hasGovIdDoc && (
                            <button
                              type="button"
                              onClick={() => void openPrivateDocModal(cust, 'gov_id')}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D5D8DE] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C1F26] hover:border-[#6B47E9] cursor-pointer"
                            >
                              <Eye className="h-3.5 w-3.5 text-[#6B47E9]" />
                              View Secondary Gov ID (Signed URL)
                            </button>
                          )}
                        </div>
                        {!cust.hasLicenseDoc && !cust.hasGovIdDoc && (
                          <p className="py-2 text-[#5B606B]">
                            No encrypted documents uploaded yet.
                          </p>
                        )}
                        {cust.govIdType && (
                          <p className="text-[11px] text-[#5B606B]">
                            Secondary ID: <strong>{cust.govIdType}</strong> ({cust.govIdNumber || '—'})
                          </p>
                        )}
                      </div>

                      {canGovernEntity && (
                        <div className="space-y-2">
                          <input
                            type="text"
                            placeholder="Review notes for approval / resubmission / rejection..."
                            value={verificationNotesDraft}
                            onChange={(e) => setVerificationNotesDraft(e.target.value)}
                            className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-xs"
                          />
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                onVerifyCustomerLicense(
                                  cust.id,
                                  'Verified',
                                  verificationNotesDraft.trim() || 'Documents verified.',
                                )
                              }
                              className="h-9 rounded-lg bg-[#1E6B34] px-3.5 text-xs font-semibold text-white hover:opacity-90 cursor-pointer"
                            >
                              Approve Verification
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onVerifyCustomerLicense(
                                  cust.id,
                                  'Resubmission Requested',
                                  verificationNotesDraft.trim() ||
                                    'Please upload clearer copies of your license and secondary ID.',
                                )
                              }
                              className="h-9 rounded-lg border border-[#F3D8A8] bg-[#FFFBEB] px-3 text-xs font-semibold text-[#B45309] cursor-pointer"
                            >
                              Request Resubmission
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onVerifyCustomerLicense(
                                  cust.id,
                                  'Rejected',
                                  verificationNotesDraft.trim() ||
                                    'Submitted identification failed verification.',
                                )
                              }
                              className="h-9 rounded-lg border border-[#F1C5C2] bg-white px-3 text-xs font-semibold text-[#B3261E] hover:bg-[#FEF2F2] cursor-pointer"
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="rounded-xl border border-[#ECEDF2] p-4">
                      <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                        Rental History ({custRes.length} total · {completedCount} completed)
                      </h3>
                      {custRes.length === 0 ? (
                        <p className="mt-2 text-[#5B606B]">No reservations made by this account yet.</p>
                      ) : (
                        <ul className="mt-2.5 space-y-1.5">
                          {custRes.slice(0, 5).map((r) => {
                            const v = vehicles.find((item) => item.id === r.vehicleId);
                            return (
                              <li
                                key={r.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F8F9FB] px-3 py-2"
                              >
                                <span className="font-medium text-[#1C1F26]">
                                  #{r.id} · {v ? `${v.brand} ${v.model}` : 'Vehicle'} ({r.start} → {r.end})
                                </span>
                                <span className={`font-semibold ${statusColor(r.status)}`}>{r.status}</span>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#ECEDF2] bg-[#F8F9FB] px-6 py-3.5">
                    {canGovernEntity && onEditUser && (
                      <button
                        type="button"
                        onClick={() => {
                          setSaModalError('');
                          setSaEditUser({
                            userId: cust.id,
                            first: cust.first,
                            last: cust.last,
                            email: cust.email,
                            phone: cust.phone,
                            license: cust.license,
                            licenseExpiry: cust.licenseExpiry || '',
                            licenseStatus: cust.licenseStatus || 'Pending',
                            dob: cust.dob || '',
                            address: cust.address || '',
                            role: isOwnerEntity ? 'admin' : 'customer',
                            banned: cust.banned,
                            banReason: cust.banReason || 'Late return',
                            banRemarks: cust.banRemarks || '',
                          });
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#D8CEF9] bg-white px-3.5 text-xs font-semibold text-[#6B47E9] hover:border-[#6B47E9] cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit account
                      </button>
                    )}
                    {canGovernEntity && onDeleteUser && (
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError('');
                          setConfirmDelete({
                            kind: 'user',
                            id: cust.id,
                            label: `${cust.first} ${cust.last} (${cust.email})`,
                          });
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#F1C5C2] bg-white px-3.5 text-xs font-semibold text-[#B3261E] hover:bg-[#FEF2F2] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    )}
                    {canGovernEntity && onUpdateUserRole && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateUserRole(cust.id, isOwnerEntity ? 'customer' : 'admin')
                        }
                        className="h-9 rounded-lg border border-[#D5D8DE] bg-white px-3.5 text-xs font-semibold text-[#1C1F26] hover:border-[#6B47E9] hover:text-[#6B47E9] cursor-pointer"
                      >
                        {isOwnerEntity ? 'Demote to Customer' : 'Promote to Car Owner'}
                      </button>
                    )}
                    {canGovernEntity && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateCustomerBan(
                            cust.id,
                            !cust.banned,
                            banReason,
                            banRemarks,
                          )
                        }
                        className={`h-9 rounded-lg px-4 text-xs font-semibold cursor-pointer ${
                          cust.banned
                            ? 'bg-[#1E6B34] text-white'
                            : 'border border-[#F1C5C2] bg-white text-[#B3261E] hover:bg-[#FEF2F2]'
                        }`}
                      >
                        {cust.banned
                          ? `Restore ${isOwnerEntity ? 'Car Owner' : 'Customer'}`
                          : `Ban ${isOwnerEntity ? 'Car Owner' : 'Customer'}`}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDetailModal(null)}
                      className="h-9 rounded-lg border border-[#D5D8DE] bg-white px-4 text-xs font-semibold text-[#1C1F26] cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                </>
              );
            })()}

            {detailModal.kind === 'reservation' && (() => {
              const resItem = reservations.find((r) => r.id === detailModal.id);
              if (!resItem) {
                return (
                  <div className="p-6 text-center text-sm">
                    <p className="font-bold text-[#1C1F26]">Reservation #{detailModal.id} not found</p>
                    <p className="mt-1 text-xs text-[#5B606B]">
                      It may still be syncing or was created in a separate offline session.
                    </p>
                    <button
                      type="button"
                      onClick={() => setDetailModal(null)}
                      className="mt-4 h-9 rounded-lg border border-[#D5D8DE] bg-white px-4 text-xs font-semibold text-[#1C1F26] cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                );
              }
              const cust = users.find((u) => u.id === resItem.userId);
              const veh = vehicles.find((v) => v.id === resItem.vehicleId);
              const pay = payments.find((p) => p.resId === resItem.id);
              const days = countDays(resItem.start, resItem.end);

              return (
                <>
                  <div className="flex items-start justify-between gap-3 border-b border-[#ECEDF2] px-6 py-4">
                    <div>
                      <p className="text-xs font-semibold text-[#6B47E9]">Reservation details</p>
                      <h2 className="font-display mt-0.5 text-lg font-extrabold text-[#1C1F26]">
                        Reservation #{resItem.id} ·{' '}
                        <span className={statusColor(resItem.status)}>{resItem.status}</span>
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDetailModal(null)}
                      aria-label="Close reservation details"
                      className="rounded-lg p-1.5 text-[#5B606B] hover:bg-[#F4F5F7] hover:text-[#1C1F26] cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5 text-xs">
                    <dl className="grid grid-cols-1 gap-3 rounded-xl border border-[#ECEDF2] bg-[#F8F9FB] p-4 sm:grid-cols-2">
                      <div>
                        <dt className="text-[#5B606B]">Vehicle</dt>
                        <dd className="mt-0.5 font-semibold text-[#1C1F26]">
                          {veh ? `${veh.brand} ${veh.model} (${veh.plateNumber})` : 'Vehicle'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#5B606B]">Pickup hub</dt>
                        <dd className="mt-0.5 font-semibold text-[#1C1F26]">{resItem.pickupHub}</dd>
                      </div>
                      <div>
                        <dt className="text-[#5B606B]">Rental period</dt>
                        <dd className="font-mono-num mt-0.5 font-semibold text-[#1C1F26]">
                          {resItem.start} → {resItem.end} ({days} {days === 1 ? 'day' : 'days'})
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#5B606B]">Drive option &amp; total</dt>
                        <dd className="mt-0.5 font-semibold text-[#1C1F26] tabular-nums">
                          {resItem.withDriver ? 'With driver' : 'Self-drive'} · {formatPeso(resItem.total)}
                        </dd>
                      </div>
                      {resItem.note && (
                        <div className="sm:col-span-2">
                          <dt className="text-[#5B606B]">Customer pickup note</dt>
                          <dd className="mt-0.5 text-[#1C1F26]">{resItem.note}</dd>
                        </div>
                      )}
                    </dl>

                    {cust && (
                      <div className="rounded-xl border border-[#E2E5EC] p-4 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                            Customer Credentials
                          </h3>
                          {isSuperAdmin && (
                            <button
                              type="button"
                              onClick={() => setDetailModal({ kind: 'customer', id: cust.id })}
                              className="font-semibold text-[#6B47E9] hover:underline cursor-pointer"
                            >
                              Manage customer →
                            </button>
                          )}
                        </div>
                        <p className="text-[#4A4F5A]">
                          <strong>{cust.first} {cust.last}</strong> · {cust.phone} · {cust.email}
                        </p>
                        <p className="text-[#4A4F5A]">
                          LTO License:{' '}
                          <span className="font-mono-num font-semibold text-[#1C1F26]">
                            {cust.license}
                          </span>{' '}
                          ({cust.licenseStatus || 'Pending'})
                        </p>
                        {onFetchPrivateDocument && (cust.hasLicenseDoc || cust.hasGovIdDoc) && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {cust.hasLicenseDoc && (
                              <button
                                type="button"
                                onClick={() => void openPrivateDocModal(cust, 'license')}
                                className="inline-flex items-center gap-1 rounded-md border border-[#D5D8DE] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1C1F26] hover:border-[#6B47E9] cursor-pointer"
                              >
                                <Eye className="h-3 w-3 text-[#6B47E9]" />
                                View LTO License
                              </button>
                            )}
                            {cust.hasGovIdDoc && (
                              <button
                                type="button"
                                onClick={() => void openPrivateDocModal(cust, 'gov_id')}
                                className="inline-flex items-center gap-1 rounded-md border border-[#D5D8DE] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1C1F26] hover:border-[#6B47E9] cursor-pointer"
                              >
                                <Eye className="h-3 w-3 text-[#6B47E9]" />
                                View Secondary Gov ID
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="rounded-xl border border-[#E2E5EC] p-4 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[#1C1F26]">Payment status</p>
                        <p className="text-[#5B606B]">
                          {pay
                            ? `${pay.status} · ${pay.method} · Ref ${pay.ref}`
                            : 'No payment proof submitted yet'}
                        </p>
                      </div>
                      {pay && (
                        <button
                          type="button"
                          onClick={() => setDetailModal({ kind: 'payment', id: pay.id })}
                          className="h-8 rounded-lg border border-[#D5D8DE] bg-white px-3 font-semibold text-[#6B47E9] hover:border-[#6B47E9] cursor-pointer"
                        >
                          View payment proof
                        </button>
                      )}
                    </div>

                    {resItem.status === 'Cancel Requested' && (
                      <div className="rounded-xl border border-[#F3D8A8] bg-[#FFFBEB] p-3.5 text-xs text-[#78350F]">
                        <p className="font-bold text-[#92400E]">
                          Cancellation requested by renter
                        </p>
                        <p className="mt-1">
                          {resItem.rejectionReason ||
                            resItem.adminNote ||
                            'Customer requested cancellation for this reservation.'}
                        </p>
                        {pay && pay.status !== 'Refunded' && pay.status !== 'Rejected' && (
                          <p className="mt-1.5 font-semibold text-[#5935D6]">
                            Approving issues an automatic refund of {formatPeso(pay.amount)}.
                          </p>
                        )}
                      </div>
                    )}

                    {(resItem.status === 'Rejected' || resItem.status === 'Cancelled') && (
                      <div className="rounded-xl border border-[#F2C6C2] bg-[#FEF2F2] p-3.5 text-xs text-[#991B1B]">
                        <p className="font-bold">
                          {resItem.status === 'Cancelled'
                            ? 'Renter cancellation reason'
                            : 'Rejection reason'}
                        </p>
                        <p className="mt-1">
                          {resItem.rejectionReason ||
                            resItem.adminNote ||
                            (resItem.status === 'Cancelled'
                              ? 'Cancelled by customer.'
                              : 'Reservation declined by owner.')}
                        </p>
                        {pay?.refundStatus === 'Refunded' && (
                          <p className="mt-1.5 font-semibold text-[#5935D6]">
                            Auto-refund issued: {formatPeso(pay.refundAmount ?? pay.amount)} ({pay.refundRef})
                          </p>
                        )}
                      </div>
                    )}

                    {(resItem.status === 'Pending' || resItem.status === 'Unconfirmed') && (() => {
                      const modalPayVerified = pay?.status === 'Verified';
                      const modalHasOverlap = allReservations.some(
                        (r) =>
                          r.id !== resItem.id &&
                          r.vehicleId === resItem.vehicleId &&
                          (ACTIVE_RESERVATION_STATUSES as readonly string[]).includes(r.status) &&
                          resItem.start <= r.end &&
                          r.start <= resItem.end,
                      );
                      const modalBlockedConflict =
                        veh?.available !== 'Available' ||
                        Boolean(
                          veh?.blocked.some((d) => d >= resItem.start && d <= resItem.end),
                        );

                      return (
                      <>
                        {!modalPayVerified && (
                          <div className="rounded-xl border border-[#F3D8A8] bg-[#FFFBEB] p-3 text-xs text-[#78350F]">
                            <p className="font-bold">Payment must be verified before approving</p>
                            <p className="mt-0.5">
                              {pay
                                ? `Payment #${pay.id} is ${pay.status}. Verify the payment proof first to unlock approval.`
                                : 'No payment proof has been verified for this booking yet.'}
                            </p>
                            {pay && (
                              <button
                                type="button"
                                onClick={() => setDetailModal({ kind: 'payment', id: pay.id })}
                                className="mt-1.5 font-semibold text-[#6B47E9] underline cursor-pointer"
                              >
                                Inspect &amp; verify payment #{pay.id} →
                              </button>
                            )}
                          </div>
                        )}
                        {(modalHasOverlap || modalBlockedConflict) && (
                          <div className="rounded-xl border border-[#F2C6C2] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]">
                            <p className="font-bold">Overlapping dates conflict</p>
                            <p className="mt-0.5">
                              This booking overlaps with another active reservation or blocked dates and cannot be approved.
                            </p>
                          </div>
                        )}
                        <div>
                          <label className="mb-1 block font-semibold text-[#5B606B]">
                            Note / rejection reason for customer
                          </label>
                          <textarea
                            rows={2}
                            placeholder="Pickup instructions or rejection reason"
                            value={resNoteDraft || resItem.adminNote || ''}
                            onChange={(e) => setResNoteDraft(e.target.value)}
                            className="w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] p-2.5 text-xs"
                          />
                        </div>

                        {rejectingResId === resItem.id && (
                          <div className="space-y-2 rounded-xl border border-[#F2C6C2] bg-[#FEF2F2] p-3 text-xs">
                            <p className="font-bold text-[#991B1B]">Confirm rejection reason</p>
                            <div className="flex flex-wrap gap-1.5">
                              {[
                                'Vehicle under scheduled maintenance',
                                'Invalid or unverified LTO license',
                                'Selected dates unavailable',
                              ].map((preset) => (
                                <button
                                  key={preset}
                                  type="button"
                                  onClick={() => setResRejectReason(preset)}
                                  className={`rounded border px-2 py-1 text-[11px] cursor-pointer ${
                                    resRejectReason === preset
                                      ? 'border-[#B3261E] bg-[#B3261E] text-white'
                                      : 'border-[#F2C6C2] bg-white text-[#7F1D1D]'
                                  }`}
                                >
                                  {preset}
                                </button>
                              ))}
                            </div>
                            <input
                              type="text"
                              value={resRejectReason}
                              onChange={(e) => setResRejectReason(e.target.value)}
                              className="h-9 w-full rounded-lg border border-[#F2C6C2] bg-white px-2.5 text-xs text-[#1C1F26]"
                            />
                            {pay && pay.status !== 'Refunded' && (
                              <p className="font-semibold text-[#5935D6]">
                                Auto-refund of {formatPeso(pay.amount)} will be processed immediately.
                              </p>
                            )}
                          </div>
                        )}
                      </>
                      );
                    })()}
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#ECEDF2] bg-[#F8F9FB] px-6 py-3.5">
                    {isSuperAdmin && onEditReservation && (
                      <button
                        type="button"
                        onClick={() => {
                          setSaModalError('');
                          setSaEditRes({
                            id: resItem.id,
                            vehicleId: resItem.vehicleId,
                            start: resItem.start,
                            end: resItem.end,
                            pickupHub: resItem.pickupHub,
                            withDriver: resItem.withDriver,
                            status: resItem.status,
                            total: resItem.total,
                            note: resItem.note || '',
                            adminNote: resItem.adminNote || '',
                            rejectionReason: resItem.rejectionReason || '',
                          });
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#D8CEF9] bg-white px-3.5 text-xs font-semibold text-[#6B47E9] hover:border-[#6B47E9] cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit record
                      </button>
                    )}
                    {isSuperAdmin && onDeleteReservation && (
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError('');
                          setConfirmDelete({
                            kind: 'reservation',
                            id: resItem.id,
                            label: `Reservation #${resItem.id} (${resItem.start} → ${resItem.end})`,
                          });
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#F1C5C2] bg-white px-3.5 text-xs font-semibold text-[#B3261E] hover:bg-[#FEF2F2] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    )}
                    {resItem.status === 'Pending' || resItem.status === 'Unconfirmed' ? (() => {
                      const canApproveModal =
                        pay?.status === 'Verified' &&
                        !allReservations.some(
                          (r) =>
                            r.id !== resItem.id &&
                            r.vehicleId === resItem.vehicleId &&
                            (ACTIVE_RESERVATION_STATUSES as readonly string[]).includes(r.status) &&
                            resItem.start <= r.end &&
                            r.start <= resItem.end,
                        ) &&
                        veh?.available === 'Available' &&
                        !veh?.blocked.some((d) => d >= resItem.start && d <= resItem.end);

                      return (
                      <>
                        {rejectingResId === resItem.id ? (
                          <button
                            type="button"
                            disabled={isOwnerUnverified || !resRejectReason.trim()}
                            onClick={() => {
                              onUpdateReservationStatus(
                                resItem.id,
                                'Rejected',
                                resNoteDraft || resRejectReason,
                                resRejectReason.trim(),
                              );
                              setRejectingResId(null);
                            }}
                            className="h-9 rounded-lg bg-[#B3261E] px-4 text-xs font-semibold text-white hover:bg-[#991B1B] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                          >
                            {pay && pay.status !== 'Refunded'
                              ? 'Confirm Reject & Auto-Refund'
                              : 'Confirm Rejection'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isOwnerUnverified}
                            onClick={() => {
                              setRejectingResId(resItem.id);
                              setResRejectReason(
                                resNoteDraft.trim() || 'Vehicle under scheduled maintenance',
                              );
                            }}
                            className="h-9 rounded-lg border border-[#F1C5C2] bg-white px-4 text-xs font-semibold text-[#B3261E] hover:bg-[#FEF2F2] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                          >
                            Reject
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isOwnerUnverified || !canApproveModal}
                          onClick={() => {
                            setRejectingResId(null);
                            onUpdateReservationStatus(
                              resItem.id,
                              'Approved',
                              resNoteDraft,
                            );
                          }}
                          className="h-9 rounded-lg bg-[#6B47E9] px-4 text-xs font-semibold text-white hover:bg-[#5935D6] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                        >
                          Approve reservation
                        </button>
                      </>
                      );
                    })() : resItem.status === 'Cancel Requested' ? (
                      <>
                        <button
                          type="button"
                          disabled={isOwnerUnverified}
                          onClick={() =>
                            onUpdateReservationStatus(
                              resItem.id,
                              pay?.status === 'Verified' ? 'Approved' : 'Pending',
                              resNoteDraft.trim() || 'Cancellation request declined by car owner',
                            )
                          }
                          className="h-9 rounded-lg border border-[#D5D8DE] bg-white px-4 text-xs font-semibold text-[#1C1F26] hover:border-[#6B47E9] hover:text-[#6B47E9] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                        >
                          Decline request
                        </button>
                        <button
                          type="button"
                          disabled={isOwnerUnverified}
                          onClick={() =>
                            onUpdateReservationStatus(
                              resItem.id,
                              'Cancelled',
                              resNoteDraft,
                              resItem.rejectionReason ||
                                resItem.adminNote ||
                                'Cancellation approved by car owner',
                            )
                          }
                          className="h-9 rounded-lg bg-[#B3261E] px-4 text-xs font-semibold text-white hover:bg-[#991B1B] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                        >
                          Approve cancellation
                        </button>
                      </>
                    ) : resItem.status === 'Approved' ? (
                      <>
                        <span className="mr-auto inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E6B34]">
                          <FileCheck2 className="h-3.5 w-3.5" />
                          {agreements.some((a) => a.reservationId === resItem.id)
                            ? 'Agreement Signed'
                            : 'Awaiting Agreement'}
                        </span>
                        <button
                          type="button"
                          disabled={
                            isOwnerUnverified ||
                            cust?.licenseStatus !== 'Verified' ||
                            !agreements.some((a) => a.reservationId === resItem.id) ||
                            !onSubmitVehicleInspection
                          }
                          onClick={() => {
                            setDetailModal(null);
                            openInspectionModal(resItem, 'checkout');
                          }}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1C1F26] px-4 text-xs font-semibold text-white hover:bg-[#2F3441] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                        >
                          <ClipboardCheck className="h-3.5 w-3.5" />
                          Check-Out Inspection
                        </button>
                      </>
                    ) : resItem.status === 'Ongoing' ? (
                      <button
                        type="button"
                        disabled={isOwnerUnverified || !onSubmitVehicleInspection}
                        onClick={() => {
                          setDetailModal(null);
                          openInspectionModal(resItem, 'checkin');
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1E6B34] px-4 text-xs font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                      >
                        <ClipboardCheck className="h-3.5 w-3.5" />
                        Check-In &amp; Complete
                      </button>
                    ) : (
                      <span className="mr-auto inline-flex items-center gap-1.5 text-xs font-semibold text-[#5B606B]">
                        <Lock className="h-3.5 w-3.5" />
                        Decision finalized ({resItem.status})
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setDetailModal(null)}
                      className="h-9 rounded-lg border border-[#D5D8DE] bg-white px-4 text-xs font-semibold text-[#1C1F26] cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                </>
              );
            })()}

            {detailModal.kind === 'payment' && (() => {
              const pay = payments.find((p) => p.id === detailModal.id);
              if (!pay) {
                return (
                  <div className="p-6 text-center text-sm">
                    <p className="font-bold text-[#1C1F26]">Payment #{detailModal.id} not found</p>
                    <p className="mt-1 text-xs text-[#5B606B]">
                      It may still be syncing or was created in a separate offline session.
                    </p>
                    <button
                      type="button"
                      onClick={() => setDetailModal(null)}
                      className="mt-4 h-9 rounded-lg border border-[#D5D8DE] bg-white px-4 text-xs font-semibold text-[#1C1F26] cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                );
              }
              const cust = users.find((u) => u.id === pay.userId);

              return (
                <>
                  <div className="flex items-start justify-between gap-3 border-b border-[#ECEDF2] px-6 py-4">
                    <div>
                      <p className="text-xs font-semibold text-[#6B47E9]">Payment verification</p>
                      <h2 className="font-display mt-0.5 text-lg font-extrabold text-[#1C1F26]">
                        Payment #{pay.id} ·{' '}
                        <span className={statusColor(pay.status)}>{pay.status}</span>
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDetailModal(null)}
                      aria-label="Close payment details"
                      className="rounded-lg p-1.5 text-[#5B606B] hover:bg-[#F4F5F7] hover:text-[#1C1F26] cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5 text-xs">
                    <dl className="grid grid-cols-2 gap-3 rounded-xl border border-[#ECEDF2] bg-[#F8F9FB] p-4">
                      <div>
                        <dt className="text-[#5B606B]">Customer</dt>
                        <dd className="mt-0.5 font-semibold text-[#1C1F26]">
                          {cust ? `${cust.first} ${cust.last}` : 'Unknown'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#5B606B]">Reservation</dt>
                        <dd className="font-mono-num mt-0.5 font-semibold text-[#1C1F26]">
                          #{pay.resId}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#5B606B]">Method</dt>
                        <dd className="mt-0.5 font-semibold text-[#1C1F26]">{pay.method}</dd>
                      </div>
                      <div>
                        <dt className="text-[#5B606B]">Reference no.</dt>
                        <dd className="font-mono-num mt-0.5 font-semibold text-[#1C1F26]">{pay.ref}</dd>
                      </div>
                      <div>
                        <dt className="text-[#5B606B]">Account name</dt>
                        <dd className="mt-0.5 font-semibold text-[#1C1F26]">
                          {pay.accountName || (cust ? `${cust.first} ${cust.last}` : '—')}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#5B606B]">Amount submitted</dt>
                        <dd className="font-mono-num mt-0.5 font-bold text-[#1C1F26]">
                          {formatPeso(pay.amount)}
                        </dd>
                      </div>
                    </dl>

                    <div className="rounded-xl border border-dashed border-[#D5D8DE] bg-[#F8F9FB] p-4 text-center">
                      {pay.proofDataUrl ? (
                        <img
                          src={pay.proofDataUrl}
                          alt={`Payment proof ${pay.ref}`}
                          className="mx-auto max-h-72 w-full rounded-lg object-contain"
                        />
                      ) : (
                        <p className="py-6 text-[#5B606B]">
                          Proof attachment: <strong>{pay.proofName || 'Receipt logged'}</strong>
                        </p>
                      )}
                    </div>

                    {pay.status === 'Pending' && rejectingPayId === pay.id && (
                      <div className="space-y-2 rounded-xl border border-[#F2C6C2] bg-[#FEF2F2] p-3 text-xs">
                        <p className="font-bold text-[#991B1B]">Payment rejection reason</p>
                        <div className="flex flex-wrap gap-1.5">
                          {[
                            'Invalid or mismatched payment reference',
                            'Unreadable proof screenshot',
                            'Amount paid does not match booking total',
                          ].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setPayRejectReason(preset)}
                              className={`rounded border px-2 py-1 text-[11px] cursor-pointer ${
                                payRejectReason === preset
                                  ? 'border-[#B3261E] bg-[#B3261E] text-white'
                                  : 'border-[#F2C6C2] bg-white text-[#7F1D1D]'
                              }`}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                        <input
                          type="text"
                          value={payRejectReason}
                          onChange={(e) => setPayRejectReason(e.target.value)}
                          className="h-9 w-full rounded-lg border border-[#F2C6C2] bg-white px-2.5 text-xs text-[#1C1F26]"
                        />
                        <p className="font-semibold text-[#5935D6]">
                          Confirming automatically records a refund of {formatPeso(pay.amount)}.
                        </p>
                      </div>
                    )}

                    {(pay.status === 'Rejected' || pay.status === 'Refunded') && (
                      <div className="space-y-1 rounded-xl border border-[#F2C6C2] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]">
                        {pay.rejectionReason && (
                          <p>
                            <strong>Reason:</strong> {pay.rejectionReason}
                          </p>
                        )}
                        {pay.refundStatus === 'Refunded' && (
                          <p className="font-semibold text-[#5935D6]">
                            Refund issued: {formatPeso(pay.refundAmount ?? pay.amount)} ({pay.refundRef})
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#ECEDF2] bg-[#F8F9FB] px-6 py-3.5">
                    {isSuperAdmin && onEditPayment && (
                      <button
                        type="button"
                        onClick={() => {
                          setSaModalError('');
                          setSaEditPay({
                            id: pay.id,
                            method: pay.method,
                            accountName: pay.accountName || '',
                            accountNumber: pay.accountNumber || '',
                            ref: pay.ref,
                            amount: pay.amount,
                            status: pay.status,
                            rejectionReason: pay.rejectionReason || '',
                            refundStatus: pay.refundStatus || 'None',
                            refundAmount: pay.refundAmount ?? pay.amount,
                            refundRef: pay.refundRef || '',
                          });
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#D8CEF9] bg-white px-3.5 text-xs font-semibold text-[#6B47E9] hover:border-[#6B47E9] cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit record
                      </button>
                    )}
                    {isSuperAdmin && onDeletePayment && (
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError('');
                          setConfirmDelete({
                            kind: 'payment',
                            id: pay.id,
                            label: `Payment #${pay.id} (${pay.ref})`,
                          });
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#F1C5C2] bg-white px-3.5 text-xs font-semibold text-[#B3261E] hover:bg-[#FEF2F2] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    )}
                    {pay.status === 'Pending' ? (() => {
                      const linkedResModal = reservations.find((r) => r.id === pay.resId);
                      const linkedVehModal = linkedResModal
                        ? vehicles.find((v) => v.id === linkedResModal.vehicleId)
                        : undefined;
                      const payModalConflict = linkedResModal
                        ? allReservations.some(
                            (r) =>
                              r.id !== linkedResModal.id &&
                              r.vehicleId === linkedResModal.vehicleId &&
                              (ACTIVE_RESERVATION_STATUSES as readonly string[]).includes(r.status) &&
                              linkedResModal.start <= r.end &&
                              r.start <= linkedResModal.end,
                          ) ||
                          Boolean(
                            linkedVehModal?.blocked.some(
                              (d) => d >= linkedResModal.start && d <= linkedResModal.end,
                            ),
                          ) ||
                          linkedVehModal?.available !== 'Available'
                        : false;

                      return (
                      <>
                        {rejectingPayId === pay.id ? (
                          <button
                            type="button"
                            disabled={isOwnerUnverified || !payRejectReason.trim()}
                            onClick={() => {
                              onUpdatePaymentStatus(
                                pay.id,
                                'Rejected',
                                payRejectReason.trim(),
                              );
                              setRejectingPayId(null);
                            }}
                            className="h-9 rounded-lg bg-[#B3261E] px-4 text-xs font-semibold text-white hover:bg-[#991B1B] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                          >
                            Confirm Reject &amp; Refund
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isOwnerUnverified}
                            onClick={() => {
                              setRejectingPayId(pay.id);
                              setPayRejectReason('Invalid or mismatched payment reference');
                            }}
                            className="h-9 rounded-lg border border-[#F1C5C2] bg-white px-4 text-xs font-semibold text-[#B3261E] hover:bg-[#FEF2F2] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                          >
                            Reject &amp; Refund
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isOwnerUnverified || payModalConflict}
                          title={
                            isOwnerUnverified
                              ? 'LTO driver’s license approval by Super Admin required first'
                              : payModalConflict
                              ? 'Overlapping reservation dates conflict prevents verification'
                              : undefined
                          }
                          onClick={() => {
                            setRejectingPayId(null);
                            onUpdatePaymentStatus(pay.id, 'Verified');
                          }}
                          className="h-9 rounded-lg bg-[#6B47E9] px-4 text-xs font-semibold text-white hover:bg-[#5935D6] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                        >
                          Verify payment
                        </button>
                      </>
                      );
                    })() : (
                      <span className="mr-auto inline-flex items-center gap-1.5 text-xs font-semibold text-[#5B606B]">
                        <Lock className="h-3.5 w-3.5" />
                        Decision finalized ({pay.status})
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setDetailModal(null)}
                      className="h-9 rounded-lg border border-[#D5D8DE] bg-white px-4 text-xs font-semibold text-[#1C1F26] cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* Super Admin Full Edit Modal: Reservation */}
      {isSuperAdmin && saEditRes && onEditReservation && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => !saModalBusy && setSaEditRes(null)}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 px-4 py-6"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              if (saModalBusy) return;
              setSaModalError('');
              setSaModalBusy(true);
              try {
                await onEditReservation({
                  id: saEditRes.id,
                  vehicleId: saEditRes.vehicleId,
                  start: saEditRes.start,
                  end: saEditRes.end,
                  pickupHub: saEditRes.pickupHub,
                  withDriver: saEditRes.withDriver,
                  status: saEditRes.status,
                  total: saEditRes.total,
                  note: saEditRes.note,
                  adminNote: saEditRes.adminNote || null,
                  rejectionReason: saEditRes.rejectionReason || null,
                });
                setSaEditRes(null);
              } catch (err) {
                setSaModalError(
                  err instanceof Error ? err.message : 'Unable to save reservation changes.',
                );
              } finally {
                setSaModalBusy(false);
              }
            }}
            className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#E2E5EC] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#ECEDF2] px-6 py-4">
              <div>
                <p className="text-xs font-semibold text-[#6B47E9]">Super Admin Override</p>
                <h2 className="font-display text-lg font-extrabold text-[#1C1F26]">
                  Edit Reservation #{saEditRes.id}
                </h2>
              </div>
              <button
                type="button"
                disabled={saModalBusy}
                onClick={() => setSaEditRes(null)}
                className="rounded-lg p-1.5 text-[#5B606B] hover:bg-[#F4F5F7] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto px-6 py-5 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-[#5B606B]">Vehicle</label>
                  <select
                    value={saEditRes.vehicleId}
                    onChange={(e) =>
                      setSaEditRes({ ...saEditRes, vehicleId: Number(e.target.value) })
                    }
                    className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                  >
                    {allVehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        #{v.id} · {v.brand} {v.model} ({v.plateNumber})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#5B606B]">Status</label>
                  <select
                    value={saEditRes.status}
                    onChange={(e) =>
                      setSaEditRes({ ...saEditRes, status: e.target.value as ReservationStatus })
                    }
                    className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                  >
                    {['Pending', 'Unconfirmed', 'Cancel Requested', 'Approved', 'Ongoing', 'Completed', 'Rejected', 'Cancelled'].map(
                      (s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ),
                    )}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#5B606B]">Start date</label>
                  <input
                    type="date"
                    required
                    value={saEditRes.start}
                    onChange={(e) => setSaEditRes({ ...saEditRes, start: e.target.value })}
                    className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#5B606B]">End date</label>
                  <input
                    type="date"
                    required
                    value={saEditRes.end}
                    onChange={(e) => setSaEditRes({ ...saEditRes, end: e.target.value })}
                    className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#5B606B]">Pickup hub</label>
                  <select
                    value={saEditRes.pickupHub}
                    onChange={(e) => setSaEditRes({ ...saEditRes, pickupHub: e.target.value })}
                    className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                  >
                    {METRO_MANILA_HUBS.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#5B606B]">Total (₱)</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={saEditRes.total}
                    onChange={(e) => setSaEditRes({ ...saEditRes, total: Number(e.target.value) })}
                    className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 font-semibold text-[#1C1F26]">
                <input
                  type="checkbox"
                  checked={saEditRes.withDriver}
                  onChange={(e) => setSaEditRes({ ...saEditRes, withDriver: e.target.checked })}
                  className="h-4 w-4 accent-[#6B47E9]"
                />
                Include chauffeur service
              </label>
              <div>
                <label className="mb-1 block font-semibold text-[#5B606B]">Customer note</label>
                <textarea
                  rows={2}
                  value={saEditRes.note}
                  onChange={(e) => setSaEditRes({ ...saEditRes, note: e.target.value })}
                  className="w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] p-2.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[#5B606B]">Owner / Admin note</label>
                <textarea
                  rows={2}
                  value={saEditRes.adminNote}
                  onChange={(e) => setSaEditRes({ ...saEditRes, adminNote: e.target.value })}
                  className="w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] p-2.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[#5B606B]">
                  Rejection / Cancellation reason
                </label>
                <input
                  type="text"
                  value={saEditRes.rejectionReason}
                  onChange={(e) => setSaEditRes({ ...saEditRes, rejectionReason: e.target.value })}
                  className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                />
              </div>
              {saModalError && <p className="font-medium text-[#B3261E]">{saModalError}</p>}
            </div>
            <div className="flex justify-end gap-2 border-t border-[#ECEDF2] bg-[#F8F9FB] px-6 py-3.5">
              <button
                type="button"
                disabled={saModalBusy}
                onClick={() => setSaEditRes(null)}
                className="h-9 rounded-lg border border-[#D5D8DE] bg-white px-4 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saModalBusy}
                className="h-9 rounded-lg bg-[#6B47E9] px-5 text-xs font-semibold text-white hover:bg-[#5935D6] disabled:opacity-60 cursor-pointer"
              >
                {saModalBusy ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Super Admin Full Edit Modal: Payment */}
      {isSuperAdmin && saEditPay && onEditPayment && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => !saModalBusy && setSaEditPay(null)}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 px-4 py-6"
        >
          <form
            noValidate
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              if (saModalBusy) return;
              setSaModalError('');
              const nameErr = validatePaymentAccountName(saEditPay.accountName);
              if (nameErr) {
                setSaModalError(nameErr);
                return;
              }
              const acctErr = validatePaymentAccountNumber(
                saEditPay.method,
                saEditPay.accountNumber,
              );
              if (acctErr) {
                setSaModalError(acctErr);
                return;
              }
              const refErr = validatePaymentReference(saEditPay.method, saEditPay.ref);
              if (refErr) {
                setSaModalError(refErr);
                return;
              }
              setSaModalBusy(true);
              try {
                await onEditPayment({
                  id: saEditPay.id,
                  method: saEditPay.method,
                  accountName: saEditPay.accountName.trim(),
                  accountNumber: saEditPay.accountNumber.trim(),
                  ref: saEditPay.ref.trim(),
                  amount: saEditPay.amount,
                  status: saEditPay.status,
                  rejectionReason: saEditPay.rejectionReason || null,
                  refundStatus: saEditPay.refundStatus,
                  refundAmount: saEditPay.refundStatus === 'Refunded' ? saEditPay.refundAmount : null,
                  refundRef: saEditPay.refundStatus === 'Refunded' ? saEditPay.refundRef || null : null,
                });
                setSaEditPay(null);
              } catch (err) {
                setSaModalError(
                  err instanceof Error ? err.message : 'Unable to save payment changes.',
                );
              } finally {
                setSaModalBusy(false);
              }
            }}
            className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#E2E5EC] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#ECEDF2] px-6 py-4">
              <div>
                <p className="text-xs font-semibold text-[#6B47E9]">Super Admin Override</p>
                <h2 className="font-display text-lg font-extrabold text-[#1C1F26]">
                  Edit Payment #{saEditPay.id}
                </h2>
              </div>
              <button
                type="button"
                disabled={saModalBusy}
                onClick={() => setSaEditPay(null)}
                className="rounded-lg p-1.5 text-[#5B606B] hover:bg-[#F4F5F7] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto px-6 py-5 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-[#5B606B]">Method</label>
                  <select
                    value={saEditPay.method}
                    onChange={(e) =>
                      setSaEditPay({ ...saEditPay, method: e.target.value as PaymentMethod })
                    }
                    className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                  >
                    <option value="E-wallet">E-wallet</option>
                    <option value="Bank transfer">Bank transfer</option>
                    <option value="Credit/Debit Card">Credit/Debit Card</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#5B606B]">Status</label>
                  <select
                    value={saEditPay.status}
                    onChange={(e) =>
                      setSaEditPay({ ...saEditPay, status: e.target.value as PaymentStatus })
                    }
                    className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                  >
                    {['Pending', 'Verified', 'Rejected', 'Refunded'].map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#5B606B]">Account name</label>
                  <input
                    required
                    value={saEditPay.accountName}
                    onChange={(e) => setSaEditPay({ ...saEditPay, accountName: e.target.value })}
                    className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#5B606B]">Account number</label>
                  <input
                    required
                    value={saEditPay.accountNumber}
                    onChange={(e) => setSaEditPay({ ...saEditPay, accountNumber: e.target.value })}
                    className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#5B606B]">Reference no.</label>
                  <input
                    required
                    value={saEditPay.ref}
                    onChange={(e) => setSaEditPay({ ...saEditPay, ref: e.target.value })}
                    className="font-mono-num h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#5B606B]">Amount (₱)</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={saEditPay.amount}
                    onChange={(e) => setSaEditPay({ ...saEditPay, amount: Number(e.target.value) })}
                    className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#5B606B]">Refund status</label>
                  <select
                    value={saEditPay.refundStatus}
                    onChange={(e) =>
                      setSaEditPay({
                        ...saEditPay,
                        refundStatus: e.target.value as 'None' | 'Processing' | 'Refunded',
                      })
                    }
                    className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                  >
                    <option value="None">None</option>
                    <option value="Processing">Processing</option>
                    <option value="Refunded">Refunded</option>
                  </select>
                </div>
                {saEditPay.refundStatus === 'Refunded' && (
                  <>
                    <div>
                      <label className="mb-1 block font-semibold text-[#5B606B]">
                        Refund amount (₱)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={saEditPay.refundAmount}
                        onChange={(e) =>
                          setSaEditPay({ ...saEditPay, refundAmount: Number(e.target.value) })
                        }
                        className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block font-semibold text-[#5B606B]">Refund ref</label>
                      <input
                        value={saEditPay.refundRef}
                        onChange={(e) => setSaEditPay({ ...saEditPay, refundRef: e.target.value })}
                        placeholder="Auto-generated if left blank"
                        className="font-mono-num h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                      />
                    </div>
                  </>
                )}
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[#5B606B]">Rejection reason</label>
                <input
                  value={saEditPay.rejectionReason}
                  onChange={(e) => setSaEditPay({ ...saEditPay, rejectionReason: e.target.value })}
                  className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                />
              </div>
              {saModalError && <p className="font-medium text-[#B3261E]">{saModalError}</p>}
            </div>
            <div className="flex justify-end gap-2 border-t border-[#ECEDF2] bg-[#F8F9FB] px-6 py-3.5">
              <button
                type="button"
                disabled={saModalBusy}
                onClick={() => setSaEditPay(null)}
                className="h-9 rounded-lg border border-[#D5D8DE] bg-white px-4 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saModalBusy}
                className="h-9 rounded-lg bg-[#6B47E9] px-5 text-xs font-semibold text-white hover:bg-[#5935D6] disabled:opacity-60 cursor-pointer"
              >
                {saModalBusy ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Super Admin Full Edit Modal: Account */}
      {isSuperAdmin && saEditUser && onEditUser && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => !saModalBusy && setSaEditUser(null)}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 px-4 py-6"
        >
          <form
            noValidate
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              if (saModalBusy) return;
              setSaModalError('');
              if (!saEditUser.first.trim() || !saEditUser.last.trim()) {
                setSaModalError('First and last name are required.');
                return;
              }
              const emailErr = validateEmailWithDomainCheck(saEditUser.email);
              if (emailErr) {
                setSaModalError(emailErr);
                return;
              }
              const phoneErr = validatePhoneNumber(saEditUser.phone);
              if (phoneErr) {
                setSaModalError(phoneErr);
                return;
              }
              setSaModalBusy(true);
              try {
                await onEditUser({
                  userId: saEditUser.userId,
                  first: saEditUser.first.trim(),
                  last: saEditUser.last.trim(),
                  email: saEditUser.email.trim(),
                  phone: saEditUser.phone.trim(),
                  license: saEditUser.license,
                  licenseExpiry: saEditUser.licenseExpiry || null,
                  licenseStatus: saEditUser.licenseStatus,
                  dob: saEditUser.dob || null,
                  address: saEditUser.address || null,
                  role: saEditUser.role,
                  banned: saEditUser.banned,
                  banReason: saEditUser.banned ? saEditUser.banReason || 'Policy violation' : null,
                  banRemarks: saEditUser.banned ? saEditUser.banRemarks || null : null,
                });
                setSaEditUser(null);
              } catch (err) {
                setSaModalError(
                  err instanceof Error ? err.message : 'Unable to save account changes.',
                );
              } finally {
                setSaModalBusy(false);
              }
            }}
            className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#E2E5EC] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#ECEDF2] px-6 py-4">
              <div>
                <p className="text-xs font-semibold text-[#6B47E9]">Super Admin Override</p>
                <h2 className="font-display text-lg font-extrabold text-[#1C1F26]">
                  Edit Account #{saEditUser.userId}
                </h2>
              </div>
              <button
                type="button"
                disabled={saModalBusy}
                onClick={() => setSaEditUser(null)}
                className="rounded-lg p-1.5 text-[#5B606B] hover:bg-[#F4F5F7] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto px-6 py-5 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-[#5B606B]">First name</label>
                  <input
                    required
                    value={saEditUser.first}
                    onChange={(e) => setSaEditUser({ ...saEditUser, first: e.target.value })}
                    className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#5B606B]">Last name</label>
                  <input
                    required
                    value={saEditUser.last}
                    onChange={(e) => setSaEditUser({ ...saEditUser, last: e.target.value })}
                    className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#5B606B]">Email</label>
                  <input
                    type="email"
                    required
                    value={saEditUser.email}
                    onChange={(e) => setSaEditUser({ ...saEditUser, email: e.target.value })}
                    className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#5B606B]">Phone</label>
                  <input
                    required
                    value={saEditUser.phone}
                    onChange={(e) => setSaEditUser({ ...saEditUser, phone: e.target.value })}
                    className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#5B606B]">Role</label>
                  <select
                    value={saEditUser.role}
                    onChange={(e) =>
                      setSaEditUser({ ...saEditUser, role: e.target.value as 'admin' | 'customer' })
                    }
                    className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                  >
                    <option value="customer">Customer</option>
                    <option value="admin">Car Owner</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#5B606B]">LTO License Status</label>
                  <select
                    value={saEditUser.licenseStatus}
                    onChange={(e) =>
                      setSaEditUser({
                        ...saEditUser,
                        licenseStatus: e.target.value as LicenseVerificationStatus,
                      })
                    }
                    className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                  >
                    <option value="Verified">Verified</option>
                    <option value="Pending">Pending</option>
                    <option value="Resubmission Requested">Resubmission Requested</option>
                    <option value="Rejected">Rejected</option>
                    <option value="Not uploaded">Not uploaded</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#5B606B]">LTO License No.</label>
                  <input
                    required
                    value={saEditUser.license}
                    onChange={(e) => setSaEditUser({ ...saEditUser, license: e.target.value })}
                    className="font-mono-num h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#5B606B]">License Expiry</label>
                  <input
                    type="date"
                    value={saEditUser.licenseExpiry}
                    onChange={(e) =>
                      setSaEditUser({ ...saEditUser, licenseExpiry: e.target.value })
                    }
                    className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#5B606B]">Date of birth</label>
                  <input
                    type="date"
                    value={saEditUser.dob}
                    onChange={(e) => setSaEditUser({ ...saEditUser, dob: e.target.value })}
                    className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#5B606B]">Address</label>
                  <input
                    value={saEditUser.address}
                    onChange={(e) => setSaEditUser({ ...saEditUser, address: e.target.value })}
                    className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 font-semibold text-[#B3261E]">
                <input
                  type="checkbox"
                  checked={saEditUser.banned}
                  onChange={(e) => setSaEditUser({ ...saEditUser, banned: e.target.checked })}
                  className="h-4 w-4 accent-[#B3261E]"
                />
                Account restricted / banned
              </label>
              {saEditUser.banned && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-semibold text-[#5B606B]">Ban reason</label>
                    <input
                      value={saEditUser.banReason}
                      onChange={(e) => setSaEditUser({ ...saEditUser, banReason: e.target.value })}
                      className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-[#5B606B]">Ban remarks</label>
                    <input
                      value={saEditUser.banRemarks}
                      onChange={(e) => setSaEditUser({ ...saEditUser, banRemarks: e.target.value })}
                      className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                    />
                  </div>
                </div>
              )}
              {saModalError && <p className="font-medium text-[#B3261E]">{saModalError}</p>}
            </div>
            <div className="flex justify-end gap-2 border-t border-[#ECEDF2] bg-[#F8F9FB] px-6 py-3.5">
              <button
                type="button"
                disabled={saModalBusy}
                onClick={() => setSaEditUser(null)}
                className="h-9 rounded-lg border border-[#D5D8DE] bg-white px-4 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saModalBusy}
                className="h-9 rounded-lg bg-[#6B47E9] px-5 text-xs font-semibold text-white hover:bg-[#5935D6] disabled:opacity-60 cursor-pointer"
              >
                {saModalBusy ? 'Saving...' : 'Save account'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Super Admin Full Edit Modal: Review */}
      {isSuperAdmin && saEditFeedback && onEditFeedback && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => !saModalBusy && setSaEditFeedback(null)}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 px-4 py-6"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              if (saModalBusy) return;
              setSaModalError('');
              setSaModalBusy(true);
              try {
                await onEditFeedback({
                  id: saEditFeedback.id,
                  rating: saEditFeedback.rating,
                  driverRating: saEditFeedback.withDriver ? saEditFeedback.driverRating : null,
                  comment: saEditFeedback.comment,
                });
                setSaEditFeedback(null);
              } catch (err) {
                setSaModalError(
                  err instanceof Error ? err.message : 'Unable to save review changes.',
                );
              } finally {
                setSaModalBusy(false);
              }
            }}
            className="w-full max-w-md overflow-hidden rounded-2xl border border-[#E2E5EC] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#ECEDF2] px-6 py-4">
              <div>
                <p className="text-xs font-semibold text-[#6B47E9]">Super Admin Override</p>
                <h2 className="font-display text-lg font-extrabold text-[#1C1F26]">
                  Edit Review #{saEditFeedback.id}
                </h2>
              </div>
              <button
                type="button"
                disabled={saModalBusy}
                onClick={() => setSaEditFeedback(null)}
                className="rounded-lg p-1.5 text-[#5B606B] hover:bg-[#F4F5F7] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 px-6 py-5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-[#5B606B]">Vehicle rating</label>
                  <select
                    value={saEditFeedback.rating}
                    onChange={(e) =>
                      setSaEditFeedback({ ...saEditFeedback, rating: Number(e.target.value) })
                    }
                    className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                  >
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>
                        {n} / 5 Stars
                      </option>
                    ))}
                  </select>
                </div>
                {saEditFeedback.withDriver && (
                  <div>
                    <label className="mb-1 block font-semibold text-[#5B606B]">Driver rating</label>
                    <select
                      value={saEditFeedback.driverRating}
                      onChange={(e) =>
                        setSaEditFeedback({
                          ...saEditFeedback,
                          driverRating: Number(e.target.value),
                        })
                      }
                      className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                    >
                      {[5, 4, 3, 2, 1].map((n) => (
                        <option key={n} value={n}>
                          {n} / 5 Stars
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[#5B606B]">Comment</label>
                <textarea
                  rows={3}
                  required
                  value={saEditFeedback.comment}
                  onChange={(e) =>
                    setSaEditFeedback({ ...saEditFeedback, comment: e.target.value })
                  }
                  className="w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] p-2.5 text-xs"
                />
              </div>
              {saModalError && <p className="font-medium text-[#B3261E]">{saModalError}</p>}
            </div>
            <div className="flex justify-end gap-2 border-t border-[#ECEDF2] bg-[#F8F9FB] px-6 py-3.5">
              <button
                type="button"
                disabled={saModalBusy}
                onClick={() => setSaEditFeedback(null)}
                className="h-9 rounded-lg border border-[#D5D8DE] bg-white px-4 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saModalBusy}
                className="h-9 rounded-lg bg-[#6B47E9] px-5 text-xs font-semibold text-white hover:bg-[#5935D6] disabled:opacity-60 cursor-pointer"
              >
                {saModalBusy ? 'Saving...' : 'Save review'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Record Confirmation Modal */}
      {confirmDelete && (isSuperAdmin || (confirmDelete.kind === 'vehicle' && !isOwnerUnverified)) && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => !deleteBusy && setConfirmDelete(null)}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 px-4 py-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md overflow-hidden rounded-2xl border border-[#F2C6C2] bg-white shadow-2xl"
          >
            <div className="border-b border-[#ECEDF2] px-6 py-4">
              <p className="text-xs font-semibold text-[#B3261E]">
                {isSuperAdmin ? 'Super Admin Permanent Delete' : 'Permanent Vehicle Delete'}
              </p>
              <h2 className="font-display mt-0.5 text-lg font-extrabold text-[#1C1F26]">
                Delete {confirmDelete.kind} record?
              </h2>
            </div>
            <div className="space-y-3 px-6 py-5 text-xs">
              <p className="text-[#4A4F5A] leading-relaxed">
                You are about to permanently remove{' '}
                <strong className="text-[#1C1F26]">{confirmDelete.label}</strong>
                {confirmDelete.kind === 'vehicle'
                  ? ' along with any linked reservations, payments, and reviews.'
                  : confirmDelete.kind === 'user'
                  ? ' along with their owned listings, bookings, payments, and reviews.'
                  : confirmDelete.kind === 'reservation'
                  ? ' along with any linked payment and review.'
                  : '.'}{' '}
                This action cannot be undone.
              </p>
              {deleteError && <p className="font-medium text-[#B3261E]">{deleteError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={deleteBusy}
                  onClick={() => setConfirmDelete(null)}
                  className="h-9 rounded-lg border border-[#D5D8DE] bg-white px-4 font-semibold text-[#1C1F26] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleteBusy}
                  onClick={async () => {
                    if (deleteBusy) return;
                    setDeleteBusy(true);
                    setDeleteError('');
                    try {
                      if (confirmDelete.kind === 'vehicle' && onDeleteVehicle) {
                        await onDeleteVehicle(confirmDelete.id);
                        setEditingVehicle(null);
                      } else if (confirmDelete.kind === 'reservation' && onDeleteReservation) {
                        await onDeleteReservation(confirmDelete.id);
                        if (detailModal?.kind === 'reservation' && detailModal.id === confirmDelete.id) {
                          setDetailModal(null);
                        }
                      } else if (confirmDelete.kind === 'payment' && onDeletePayment) {
                        await onDeletePayment(confirmDelete.id);
                        if (detailModal?.kind === 'payment' && detailModal.id === confirmDelete.id) {
                          setDetailModal(null);
                        }
                      } else if (confirmDelete.kind === 'user' && onDeleteUser) {
                        await onDeleteUser(confirmDelete.id);
                        if (detailModal?.kind === 'customer' && detailModal.id === confirmDelete.id) {
                          setDetailModal(null);
                        }
                      } else if (confirmDelete.kind === 'feedback' && onDeleteFeedback) {
                        await onDeleteFeedback(confirmDelete.id);
                      }
                      setConfirmDelete(null);
                    } catch (err) {
                      setDeleteError(
                        err instanceof Error ? err.message : 'Unable to delete record.',
                      );
                    } finally {
                      setDeleteBusy(false);
                    }
                  }}
                  className="h-9 rounded-lg bg-[#B3261E] px-4 font-semibold text-white hover:bg-[#991B1B] disabled:opacity-60 cursor-pointer"
                >
                  {deleteBusy ? 'Deleting...' : 'Confirm delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Encrypted Private Document Viewer Modal (Signed URL Ephemeral Preview) */}
      {docViewer && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setDocViewer(null)}
          className="fixed inset-0 z-[75] flex items-center justify-center bg-black/60 px-4 py-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#E2E5EC] bg-white shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#ECEDF2] px-6 py-4">
              <div>
                <p className="text-xs font-semibold text-[#6B47E9]">
                  Private Encrypted Vault · Audit Logged
                </p>
                <h2 className="font-display text-lg font-extrabold text-[#1C1F26]">
                  {docViewer.docType === 'license' ? "LTO Driver's License" : 'Secondary Government ID'} — {docViewer.userName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setDocViewer(null)}
                className="rounded-lg p-1.5 text-[#5B606B] hover:bg-[#F4F5F7] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-6 text-center text-xs">
              {docViewer.loading ? (
                <p className="py-10 text-[#5B606B]">Decrypting signed document URL...</p>
              ) : docViewer.error ? (
                <p className="rounded-xl border border-[#F2C6C2] bg-[#FEF2F2] p-4 font-semibold text-[#B3261E]">
                  {docViewer.error}
                </p>
              ) : (
                <>
                  <img
                    src={docViewer.dataUrl}
                    alt={`${docViewer.docType} of ${docViewer.userName}`}
                    className="mx-auto max-h-80 w-full rounded-xl border border-[#ECEDF2] object-contain"
                  />
                  <p className="mt-3 text-[#5B606B]">
                    File: <strong>{docViewer.fileName}</strong>
                    {docViewer.expiresAt ? ` · Signed URL expires ${new Date(docViewer.expiresAt).toLocaleTimeString()}` : ''}
                  </p>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Vehicle Check-Out / Check-In Inspection Modal */}
      {inspectionModal && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => !inspectionModal.busy && setInspectionModal(null)}
          className="fixed inset-0 z-[75] flex items-center justify-center bg-black/60 px-4 py-6"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSubmitInspectionForm}
            className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#E2E5EC] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#ECEDF2] px-6 py-4">
              <div>
                <p className="text-xs font-semibold text-[#6B47E9]">
                  Phase 4 Vehicle Condition Record
                </p>
                <h2 className="font-display text-lg font-extrabold text-[#1C1F26]">
                  {inspectionModal.phase === 'checkout'
                    ? `Check-Out Handover — Booking #${inspectionModal.reservationId}`
                    : `Check-In Return — Booking #${inspectionModal.reservationId}`}
                </h2>
              </div>
              <button
                type="button"
                disabled={inspectionModal.busy}
                onClick={() => setInspectionModal(null)}
                className="rounded-lg p-1.5 text-[#5B606B] hover:bg-[#F4F5F7] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto px-6 py-5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-[#5B606B]">Fuel level</label>
                  <select
                    value={inspectionModal.fuelLevel}
                    onChange={(e) =>
                      setInspectionModal({
                        ...inspectionModal,
                        fuelLevel: e.target.value as FuelLevel,
                      })
                    }
                    className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                  >
                    {(['Full', '3/4', '1/2', '1/4', 'Empty'] as FuelLevel[]).map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#5B606B]">Odometer (km)</label>
                  <input
                    type="number"
                    min={0}
                    required
                    placeholder="e.g. 24580"
                    value={inspectionModal.mileageKm}
                    onChange={(e) =>
                      setInspectionModal({ ...inspectionModal, mileageKm: e.target.value })
                    }
                    className="font-mono-num h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-2.5 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[#5B606B]">
                  Damage &amp; exterior condition notes
                </label>
                <textarea
                  rows={2}
                  required
                  placeholder="Note existing scratches, tire state, tools, or clean condition..."
                  value={inspectionModal.damageNotes}
                  onChange={(e) =>
                    setInspectionModal({ ...inspectionModal, damageNotes: e.target.value })
                  }
                  className="w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] p-2.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[#5B606B]">
                  Required inspection photos ({inspectionModal.photos.length}/4)
                </label>
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#C5C9D6] bg-[#F8F9FB] px-3 py-3 font-semibold text-[#1C1F26] hover:border-[#6B47E9]">
                  <UploadCloud className="h-4 w-4 text-[#6B47E9]" />
                  <span>Upload condition photos (JPG/PNG)</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleInspectionPhotoAdd}
                    className="sr-only"
                  />
                </label>
                {inspectionModal.photos.length > 0 && (
                  <div className="mt-2 grid grid-cols-4 gap-2">
                    {inspectionModal.photos.map((src, idx) => (
                      <div key={idx} className="relative overflow-hidden rounded-lg border border-[#ECEDF2]">
                        <img
                          src={src}
                          alt={`Inspection ${idx + 1}`}
                          className="h-16 w-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setInspectionModal((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    photos: prev.photos.filter((_, i) => i !== idx),
                                  }
                                : prev,
                            )
                          }
                          className="absolute top-1 right-1 rounded bg-black/70 px-1 text-[10px] text-white cursor-pointer"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {inspectionModal.phase === 'checkin' && (
                <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#ECEDF2] bg-[#F8F9FB] p-3">
                  <div>
                    <label className="mb-1 block font-semibold text-[#5B606B]">
                      Manual Late Fee (₱)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={inspectionModal.lateFeePhp}
                      onChange={(e) =>
                        setInspectionModal({ ...inspectionModal, lateFeePhp: e.target.value })
                      }
                      className="font-mono-num h-9 w-full rounded-lg border border-[#D5D8DE] bg-white px-2.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-[#5B606B]">
                      Manual Damage Charge (₱)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={inspectionModal.damageChargePhp}
                      onChange={(e) =>
                        setInspectionModal({
                          ...inspectionModal,
                          damageChargePhp: e.target.value,
                        })
                      }
                      className="font-mono-num h-9 w-full rounded-lg border border-[#D5D8DE] bg-white px-2.5 text-xs"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="mb-1 block font-semibold text-[#5B606B]">
                      Fee breakdown notes (optional)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. 2 hours late return / fuel top-up"
                      value={inspectionModal.chargeNotes}
                      onChange={(e) =>
                        setInspectionModal({ ...inspectionModal, chargeNotes: e.target.value })
                      }
                      className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-white px-2.5 text-xs"
                    />
                  </div>
                </div>
              )}

              {inspectionModal.error && (
                <p className="font-semibold text-[#B3261E]">{inspectionModal.error}</p>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-[#ECEDF2] bg-[#F8F9FB] px-6 py-3.5">
              <button
                type="button"
                disabled={inspectionModal.busy}
                onClick={() => setInspectionModal(null)}
                className="h-9 rounded-lg border border-[#D5D8DE] bg-white px-4 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={inspectionModal.busy}
                className="h-9 rounded-lg bg-[#6B47E9] px-5 text-xs font-semibold text-white hover:bg-[#5935D6] disabled:opacity-60 cursor-pointer"
              >
                {inspectionModal.busy
                  ? 'Saving...'
                  : inspectionModal.phase === 'checkout'
                  ? 'Save & Start Trip (Ongoing)'
                  : 'Save & Complete Trip'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
