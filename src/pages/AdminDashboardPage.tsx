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
} from 'lucide-react';
import {
  FuelType,
  isAdminRole,
  isSuperAdminRole,
  Payment,
  PaymentStatus,
  Reservation,
  ReservationStatus,
  TransmissionType,
  User,
  Vehicle,
  VehicleCategory,
} from '../types';
import {
  METRO_MANILA_HUBS,
  countDays,
  expandDateRange,
  formatPeso,
  getOneYearLaterISO,
  getTodayISO,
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
  | 'account';

interface AdminDashboardPageProps {
  user: User | null;
  vehicles: Vehicle[];
  users: User[];
  reservations: Reservation[];
  payments: Payment[];
  initialTab?: AdminTab;
  initialRecordId?: number | null;
  deepLinkTick?: number;
  liveNotice?: { type: string; summary: string; at: string } | null;
  onDismissNotice?: () => void;
  onNavigate: (path: string) => void;
  onLogout: () => void;
  onSaveVehicle: (vehicle: Omit<Vehicle, 'id'> & { id?: number }) => void;
  onToggleVehicleAvailability: (vehicleId: number) => void;
  onUpdateReservationStatus: (
    resId: number,
    status: ReservationStatus,
    adminNote?: string,
    rejectionReason?: string,
  ) => void;
  onUpdatePaymentStatus: (
    paymentId: number,
    status: PaymentStatus,
    rejectionReason?: string,
  ) => void;
  onUpdateCustomerBan: (
    userId: number,
    banned: boolean,
    banReason?: string,
    banRemarks?: string,
  ) => void;
  onVerifyCustomerLicense: (userId: number, status: 'Verified' | 'Pending') => void;
  onUpdateProfile: (updates: {
    first: string;
    last: string;
    phone: string;
    license: string;
    licenseExpiry?: string;
    licenseFileName?: string;
    licenseDataUrl?: string;
    licenseStatus?: 'Verified' | 'Pending' | 'Not uploaded';
    dob?: string;
    address?: string;
  }) => void;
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
  initialTab,
  initialRecordId,
  deepLinkTick = 0,
  liveNotice,
  onDismissNotice,
  onNavigate,
  onLogout,
  onSaveVehicle,
  onToggleVehicleAvailability,
  onUpdateReservationStatus,
  onUpdatePaymentStatus,
  onUpdateCustomerBan,
  onVerifyCustomerLicense,
  onUpdateProfile,
  onChangePassword,
  onUpdateUserRole,
  feedbacksCount = 0,
  notificationsCount = 0,
  onResetBookingsAndCalendar,
}: AdminDashboardPageProps) {
  const isSuperAdmin = isSuperAdminRole(user?.role);
  const [tab, setTab] = useState<AdminTab>(() =>
    initialTab === 'customers' && !isSuperAdmin ? 'overview' : initialTab || 'overview',
  );
  const [period, setPeriod] = useState<'month' | 'all'>('all');
  const [ownerFilter, setOwnerFilter] = useState<string>('All');

  const activeTab: AdminTab = !isSuperAdmin && tab === 'customers' ? 'overview' : tab;

  const selectTab = (nextTab: AdminTab) => {
    const resolvedTab: AdminTab = !isSuperAdmin && nextTab === 'customers' ? 'overview' : nextTab;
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
  const [admLicense, setAdmLicense] = useState(user?.license || 'OWNER-ADMIN');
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

  useEffect(() => {
    if (initialTab) {
      setTab(initialTab === 'customers' && !isSuperAdmin ? 'overview' : initialTab);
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
    setAdmLicense(user.license || 'OWNER-ADMIN');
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
      'Approved',
      'Ongoing',
      'Completed',
    ];
    return statuses.map((s) => ({
      label: s,
      count: scopedReservations.filter((r) => r.status === s).length,
    }));
  }, [scopedReservations]);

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

  const handleSaveVehicleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingVehicle) return;
    if (!editingVehicle.brand?.trim() || !editingVehicle.model?.trim()) return;

    const coverImage = editingVehicle.gallery?.front || editingVehicle.imageUrl;

    onSaveVehicle({
      id: editingVehicle.id,
      brand: editingVehicle.brand.trim(),
      model: editingVehicle.model.trim(),
      year: Number(editingVehicle.year) || 2025,
      type: (editingVehicle.type as VehicleCategory) || 'Sedan',
      color: editingVehicle.color?.trim() || 'Silver',
      plateNumber: editingVehicle.plateNumber?.trim() || 'TBA-000',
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

  const pendingResCount = reservations.filter(
    (r) => r.status === 'Pending' || r.status === 'Unconfirmed',
  ).length;
  const pendingPayCount = payments.filter((p) => p.status === 'Pending').length;
  const managedEntities = users.filter(
    (u) => u.id !== user.id && u.role !== 'super_admin',
  );
  const ownerEntitiesCount = managedEntities.filter((u) => u.role === 'admin').length;
  const customerEntitiesCount = managedEntities.filter((u) => u.role === 'customer').length;
  const bannedEntitiesCount = managedEntities.filter((u) => u.banned).length;
  const pendingLtoCount = managedEntities.filter(
    (u) => u.role === 'customer' && u.licenseStatus === 'Pending',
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

  const handleAdminProfileSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!admFirst.trim() || !admLast.trim()) return;
    onUpdateProfile({
      first: admFirst.trim(),
      last: admLast.trim(),
      phone: admPhone.trim() || '0917 555 0000',
      license: admLicense.trim().toUpperCase() || 'OWNER-ADMIN',
      licenseStatus: 'Verified',
      address: admAddress.trim() || 'Metro Manila Hub',
    });
    setAdmSavedMsg('Owner credentials saved and synced.');
    window.setTimeout(() => setAdmSavedMsg(''), 3500);
  };

  const handleAdminPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdmPwErr('');
    setAdmPwMsg('');
    if (admNewPw.length < 8) {
      setAdmPwErr('New password must be at least 8 characters.');
      return;
    }
    if (admNewPw !== admConfPw) {
      setAdmPwErr('New passwords do not match.');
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
    if (status === 'Pending' || status === 'Unconfirmed' || status === 'Ongoing') {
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
          ? c.role === 'customer' && c.licenseStatus === 'Pending'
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
              {activeTab === 'vehicles' && (isSuperAdmin ? 'Platform Fleet Management' : 'Vehicle management')}
              {activeTab === 'reservations' && (isSuperAdmin ? 'All Reservations' : 'Reservation management')}
              {activeTab === 'payments' && (isSuperAdmin ? 'Platform Payments' : 'Payment management')}
              {activeTab === 'customers' && 'Owners & Customers Governance'}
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
                  onClick={() => {
                    selectTab('vehicles');
                    openNewVehicleForm();
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#6B47E9] px-3.5 text-xs font-semibold text-white hover:bg-[#5935D6] whitespace-nowrap cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add vehicle</span>
                </button>
              </>
            )}

            {activeTab === 'vehicles' && !editingVehicle && (
              <button
                type="button"
                onClick={openNewVehicleForm}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#6B47E9] px-4 text-sm font-semibold text-white hover:bg-[#5935D6] whitespace-nowrap cursor-pointer"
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

        {/* TAB 1: DASHBOARD OVERVIEW */}
        {activeTab === 'overview' && (
          <div className="mt-6 space-y-6">
            {/* Quick Action Queue */}
            {(pendingResCount > 0 || pendingPayCount > 0 || (isSuperAdmin && pendingLtoCount > 0)) && (
              <section className="rounded-2xl border border-[#D8CEF9] bg-gradient-to-r from-[#FAF8FF] via-white to-[#FAF8FF] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#1C1F26]">
                    <AlertCircle className="h-4 w-4 text-[#6B47E9]" />
                    <span>Attention needed</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {pendingResCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setResFilter('Pending');
                          selectTab('reservations');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#F3D8A8] bg-[#FFFBEB] px-3 py-1.5 text-xs font-semibold text-[#B45309] hover:border-[#B45309] cursor-pointer"
                      >
                        <span>{pendingResCount} pending booking{pendingResCount === 1 ? '' : 's'}</span>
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
                    <p className="text-xs text-[#5B606B]">Total platform fleet</p>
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
                {isSuperAdmin ? 'Fleet availability' : 'Vehicles'}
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
                      value={editingVehicle.plateNumber || ''}
                      onChange={(e) =>
                        setEditingVehicle({ ...editingVehicle, plateNumber: e.target.value })
                      }
                      className="font-mono-num h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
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
                        ['Pending', 'Unconfirmed', 'Approved', 'Ongoing'].includes(r.status),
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

                <div className="mt-5 flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setEditingVehicle(null)}
                    className="h-10 rounded-lg border border-[#D5D8DE] bg-white px-4 text-sm font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={Object.values(uploadingAngles).some(Boolean)}
                    className="h-10 rounded-lg bg-[#6B47E9] px-5 text-sm font-semibold text-white hover:bg-[#5935D6] disabled:opacity-60 cursor-pointer"
                  >
                    {Object.values(uploadingAngles).some(Boolean)
                      ? 'Processing photos...'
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
                                onClick={openNewVehicleForm}
                                className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#6B47E9] px-4 text-xs font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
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
                                onClick={() => onToggleVehicleAvailability(v.id)}
                                className={`h-8 rounded-lg px-3 text-xs font-semibold cursor-pointer ${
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
                                  onClick={() => setEditingVehicle(v)}
                                  className="inline-flex h-8 items-center gap-1 rounded-md border border-[#D5D8DE] px-2.5 text-xs font-semibold hover:bg-[#F4F5F7] cursor-pointer"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                  Edit
                                </button>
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
                {['All', 'Pending', 'Unconfirmed', 'Approved', 'Ongoing', 'Completed', 'Rejected', 'Cancelled'].map(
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
                        </div>

                        <div className="space-y-2 border-t border-[#ECEDF2] pt-4 text-xs">
                          <p className="font-semibold text-[#1C1F26]">Customer &amp; credentials</p>
                          <p className="text-[#5B606B]">
                            {cust ? `${cust.first} ${cust.last} · ${cust.phone} · ${cust.email}` : 'Unknown'}
                          </p>
                          {cust && (
                            <p className="text-[#5B606B]">
                              LTO License:{' '}
                              <span className="font-mono-num font-semibold text-[#1C1F26]">
                                {cust.license}
                              </span>{' '}
                              ({cust.licenseStatus || 'Pending'}){' '}
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedCustId(cust.id);
                                  setBanReason(cust.banReason || 'Late return');
                                  setBanRemarks(cust.banRemarks || '');
                                  setDetailModal({ kind: 'customer', id: cust.id });
                                }}
                                className="ml-1 font-semibold text-[#6B47E9] underline cursor-pointer"
                              >
                                View credentials
                              </button>
                            </p>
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
                        </div>

                        {(() => {
                          const canDecide =
                            activeRes.status === 'Pending' ||
                            activeRes.status === 'Unconfirmed';
                          const isRejectConfirmOpen = rejectingResId === activeRes.id;

                          return (
                            <>
                              {canDecide ? (
                                <div className="space-y-3 pt-2">
                                  <div className="grid grid-cols-2 gap-2.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRejectingResId(null);
                                        onUpdateReservationStatus(
                                          activeRes.id,
                                          'Approved',
                                          resNoteDraft,
                                        );
                                      }}
                                      className="h-10 rounded-lg bg-[#6B47E9] text-xs font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
                                    >
                                      Approve
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRejectingResId(
                                          isRejectConfirmOpen ? null : activeRes.id,
                                        );
                                        setResRejectReason(
                                          resNoteDraft.trim() ||
                                            'Vehicle under scheduled maintenance',
                                        );
                                      }}
                                      className="h-10 rounded-lg border border-[#F1C5C2] bg-white text-xs font-semibold text-[#B3261E] hover:bg-[#FEF2F2] cursor-pointer"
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
                                          disabled={!resRejectReason.trim()}
                                          onClick={() => {
                                            onUpdateReservationStatus(
                                              activeRes.id,
                                              'Rejected',
                                              resNoteDraft || resRejectReason,
                                              resRejectReason.trim(),
                                            );
                                            setRejectingResId(null);
                                          }}
                                          className="h-9 flex-1 rounded-lg bg-[#B3261E] px-3 text-xs font-semibold text-white hover:bg-[#991B1B] disabled:opacity-50 cursor-pointer"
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
                              ) : (
                                <div className="space-y-2.5 pt-2">
                                  <div className="flex items-center gap-2 rounded-xl border border-[#E2E5EC] bg-[#F8F9FB] px-3 py-2.5 text-xs">
                                    <Lock className="h-3.5 w-3.5 shrink-0 text-[#5B606B]" />
                                    <span className="font-semibold text-[#1C1F26]">
                                      Decision finalized: {activeRes.status}
                                    </span>
                                  </div>

                                  {activeRes.status === 'Rejected' && (
                                    <div className="space-y-1.5 rounded-xl border border-[#F2C6C2] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]">
                                      <p className="font-bold">Rejection reason</p>
                                      <p>
                                        {activeRes.rejectionReason ||
                                          activeRes.adminNote ||
                                          'Reservation declined by owner.'}
                                      </p>
                                      {pay?.refundStatus === 'Refunded' && (
                                        <p className="mt-1 font-semibold text-[#5935D6]">
                                          Refunded {formatPeso(pay.refundAmount ?? pay.amount)} ({pay.refundRef})
                                        </p>
                                      )}
                                    </div>
                                  )}

                                  {activeRes.status === 'Approved' && (
                                    <div className="grid grid-cols-2 gap-2">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onUpdateReservationStatus(
                                            activeRes.id,
                                            'Ongoing',
                                            resNoteDraft,
                                          )
                                        }
                                        className="h-9 rounded-lg bg-[#1C1F26] text-xs font-semibold text-white hover:bg-[#2F3441] cursor-pointer"
                                      >
                                        Mark ongoing
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onUpdateReservationStatus(
                                            activeRes.id,
                                            'Completed',
                                            resNoteDraft,
                                          )
                                        }
                                        className="h-9 rounded-lg border border-[#1E6B34] bg-white text-xs font-semibold text-[#1E6B34] hover:bg-[#ECFDF3] cursor-pointer"
                                      >
                                        Mark completed
                                      </button>
                                    </div>
                                  )}

                                  {activeRes.status === 'Ongoing' && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onUpdateReservationStatus(
                                          activeRes.id,
                                          'Completed',
                                          resNoteDraft,
                                        )
                                      }
                                      className="h-9 w-full rounded-lg bg-[#1E6B34] text-xs font-semibold text-white hover:opacity-90 cursor-pointer"
                                    >
                                      Mark trip completed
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

                        {activePay.status === 'Pending' ? (
                          <div className="space-y-3">
                            <div className="grid grid-cols-2 gap-2.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectingPayId(null);
                                  onUpdatePaymentStatus(activePay.id, 'Verified');
                                }}
                                className="h-10 rounded-lg bg-[#6B47E9] text-xs font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
                              >
                                Verify payment
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectingPayId(
                                    rejectingPayId === activePay.id ? null : activePay.id,
                                  );
                                  setPayRejectReason('Invalid or mismatched payment reference');
                                }}
                                className="h-10 rounded-lg border border-[#F1C5C2] bg-white text-xs font-semibold text-[#B3261E] hover:bg-[#FEF2F2] cursor-pointer"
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
                                    disabled={!payRejectReason.trim()}
                                    onClick={() => {
                                      onUpdatePaymentStatus(
                                        activePay.id,
                                        'Rejected',
                                        payRejectReason.trim(),
                                      );
                                      setRejectingPayId(null);
                                    }}
                                    className="h-9 flex-1 rounded-lg bg-[#B3261E] px-3 text-xs font-semibold text-white hover:bg-[#991B1B] disabled:opacity-50 cursor-pointer"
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
                        ) : (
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
                            <dt className="text-[#5B606B]">License status</dt>
                            <dd
                              className={`font-semibold ${
                                activeCust.licenseStatus === 'Verified'
                                  ? 'text-[#1E6B34]'
                                  : 'text-[#B45309]'
                              }`}
                            >
                              {activeCust.licenseStatus || 'Pending'}
                            </dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt className="text-[#5B606B]">Address</dt>
                            <dd className="text-right font-medium">
                              {activeCust.address || 'Metro Manila'}
                            </dd>
                          </div>
                          {isOwnerEntity && (
                            <div className="flex justify-between gap-2">
                              <dt className="text-[#5B606B]">Listed fleet</dt>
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

                        <div className="rounded-xl border border-dashed border-[#D5D8DE] bg-[#F8F9FB] p-3 text-xs">
                          {activeCust.licenseDataUrl ? (
                            <img
                              src={activeCust.licenseDataUrl}
                              alt={`License of ${activeCust.first}`}
                              className="mb-2 max-h-32 w-full rounded object-contain"
                            />
                          ) : null}
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-[#5B606B]">
                              {activeCust.licenseFileName || 'No scan uploaded'}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                onVerifyCustomerLicense(
                                  activeCust.id,
                                  activeCust.licenseStatus === 'Verified'
                                    ? 'Pending'
                                    : 'Verified',
                                )
                              }
                              className="shrink-0 rounded-md border border-[#D5D8DE] bg-white px-2.5 py-1 font-semibold text-[#1C1F26] hover:border-[#6B47E9] cursor-pointer"
                            >
                              {activeCust.licenseStatus === 'Verified'
                                ? 'Mark pending'
                                : 'Verify license'}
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
                <label htmlFor="adm-lic" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                  Owner / Operator reference ID
                </label>
                <input
                  id="adm-lic"
                  value={admLicense}
                  onChange={(e) => setAdmLicense(e.target.value)}
                  className="font-mono-num h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                />
              </div>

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
                  Centralized database sync
                </h3>
                <p className="font-semibold text-[#1E6B34]">
                  Connected to centralized SQL database (synced across all devices)
                </p>
                <p className="leading-relaxed text-[#5B606B]">
                  All accounts, vehicle listings, availability calendars, reservations, payments, and notifications share one central database without third-party sign-in redirects.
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
                        {reservations.filter((r) => ['Pending', 'Unconfirmed', 'Approved', 'Ongoing'].includes(r.status)).length +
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
                        onClick={() => {
                          setConfirmResetKind('bookings');
                          setResetStatusMsg('');
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#D5D8DE] bg-white px-4 font-semibold text-[#1C1F26] hover:border-[#6B47E9] hover:text-[#6B47E9] cursor-pointer"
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

                      <div className="rounded-lg border border-dashed border-[#D5D8DE] bg-[#F8F9FB] p-3 text-center">
                        {cust.licenseDataUrl ? (
                          <img
                            src={cust.licenseDataUrl}
                            alt={`LTO license of ${cust.first} ${cust.last}`}
                            className="mx-auto max-h-60 w-full rounded object-contain"
                          />
                        ) : (
                          <p className="py-4 text-[#5B606B]">
                            No scanned copy of driver&apos;s license uploaded yet.
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[#5B606B] truncate">
                          File: {cust.licenseFileName || 'None'}
                        </span>
                        {canGovernEntity && (
                          <button
                            type="button"
                            onClick={() =>
                              onVerifyCustomerLicense(
                                cust.id,
                                cust.licenseStatus === 'Verified' ? 'Pending' : 'Verified',
                              )
                            }
                            className="h-9 rounded-lg bg-[#6B47E9] px-3.5 text-xs font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
                          >
                            {cust.licenseStatus === 'Verified'
                              ? 'Mark license pending'
                              : 'Verify LTO license'}
                          </button>
                        )}
                      </div>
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
                          <button
                            type="button"
                            onClick={() => setDetailModal({ kind: 'customer', id: cust.id })}
                            className="font-semibold text-[#6B47E9] hover:underline cursor-pointer"
                          >
                            Inspect LTO license &amp; scan →
                          </button>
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

                    {resItem.status === 'Rejected' && (
                      <div className="rounded-xl border border-[#F2C6C2] bg-[#FEF2F2] p-3.5 text-xs text-[#991B1B]">
                        <p className="font-bold">Rejection reason</p>
                        <p className="mt-1">
                          {resItem.rejectionReason ||
                            resItem.adminNote ||
                            'Reservation declined by owner.'}
                        </p>
                        {pay?.refundStatus === 'Refunded' && (
                          <p className="mt-1.5 font-semibold text-[#5935D6]">
                            Auto-refund issued: {formatPeso(pay.refundAmount ?? pay.amount)} ({pay.refundRef})
                          </p>
                        )}
                      </div>
                    )}

                    {(resItem.status === 'Pending' || resItem.status === 'Unconfirmed') && (
                      <>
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
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#ECEDF2] bg-[#F8F9FB] px-6 py-3.5">
                    {resItem.status === 'Pending' || resItem.status === 'Unconfirmed' ? (
                      <>
                        {rejectingResId === resItem.id ? (
                          <button
                            type="button"
                            disabled={!resRejectReason.trim()}
                            onClick={() => {
                              onUpdateReservationStatus(
                                resItem.id,
                                'Rejected',
                                resNoteDraft || resRejectReason,
                                resRejectReason.trim(),
                              );
                              setRejectingResId(null);
                            }}
                            className="h-9 rounded-lg bg-[#B3261E] px-4 text-xs font-semibold text-white hover:bg-[#991B1B] disabled:opacity-50 cursor-pointer"
                          >
                            {pay && pay.status !== 'Refunded'
                              ? 'Confirm Reject & Auto-Refund'
                              : 'Confirm Rejection'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setRejectingResId(resItem.id);
                              setResRejectReason(
                                resNoteDraft.trim() || 'Vehicle under scheduled maintenance',
                              );
                            }}
                            className="h-9 rounded-lg border border-[#F1C5C2] bg-white px-4 text-xs font-semibold text-[#B3261E] hover:bg-[#FEF2F2] cursor-pointer"
                          >
                            Reject
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setRejectingResId(null);
                            onUpdateReservationStatus(
                              resItem.id,
                              'Approved',
                              resNoteDraft,
                            );
                          }}
                          className="h-9 rounded-lg bg-[#6B47E9] px-4 text-xs font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
                        >
                          Approve reservation
                        </button>
                      </>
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
                    {pay.status === 'Pending' ? (
                      <>
                        {rejectingPayId === pay.id ? (
                          <button
                            type="button"
                            disabled={!payRejectReason.trim()}
                            onClick={() => {
                              onUpdatePaymentStatus(
                                pay.id,
                                'Rejected',
                                payRejectReason.trim(),
                              );
                              setRejectingPayId(null);
                            }}
                            className="h-9 rounded-lg bg-[#B3261E] px-4 text-xs font-semibold text-white hover:bg-[#991B1B] disabled:opacity-50 cursor-pointer"
                          >
                            Confirm Reject &amp; Refund
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setRejectingPayId(pay.id);
                              setPayRejectReason('Invalid or mismatched payment reference');
                            }}
                            className="h-9 rounded-lg border border-[#F1C5C2] bg-white px-4 text-xs font-semibold text-[#B3261E] hover:bg-[#FEF2F2] cursor-pointer"
                          >
                            Reject &amp; Refund
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setRejectingPayId(null);
                            onUpdatePaymentStatus(pay.id, 'Verified');
                          }}
                          className="h-9 rounded-lg bg-[#6B47E9] px-4 text-xs font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
                        >
                          Verify payment
                        </button>
                      </>
                    ) : (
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
    </div>
  );
}
