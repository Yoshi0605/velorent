import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Car,
  CalendarClock,
  CreditCard,
  Users,
  ArrowLeft,
  Plus,
  Trash2,
  Edit3,
  LogOut,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  FuelType,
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
} from '../store/velorentStore';
import { VehicleMedia } from '../components/VehicleMedia';
import { ThemedDatePicker } from '../components/ThemedDatePicker';

interface AdminDashboardPageProps {
  user: User | null;
  vehicles: Vehicle[];
  users: User[];
  reservations: Reservation[];
  payments: Payment[];
  liveNotice?: { type: string; summary: string; at: string } | null;
  onDismissNotice?: () => void;
  onNavigate: (path: string) => void;
  onLogout: () => void;
  onSaveVehicle: (vehicle: Omit<Vehicle, 'id'> & { id?: number }) => void;
  onDeleteVehicle: (vehicleId: number) => void;
  onToggleVehicleAvailability: (vehicleId: number) => void;
  onUpdateReservationStatus: (
    resId: number,
    status: ReservationStatus,
    adminNote?: string,
  ) => void;
  onUpdatePaymentStatus: (paymentId: number, status: PaymentStatus) => void;
  onUpdateCustomerBan: (
    userId: number,
    banned: boolean,
    banReason?: string,
    banRemarks?: string,
  ) => void;
  onVerifyCustomerLicense: (userId: number, status: 'Verified' | 'Pending') => void;
}

type AdminTab = 'overview' | 'vehicles' | 'reservations' | 'payments' | 'customers';

export function AdminDashboardPage({
  user,
  vehicles,
  users,
  reservations,
  payments,
  liveNotice,
  onDismissNotice,
  onNavigate,
  onLogout,
  onSaveVehicle,
  onDeleteVehicle,
  onToggleVehicleAvailability,
  onUpdateReservationStatus,
  onUpdatePaymentStatus,
  onUpdateCustomerBan,
  onVerifyCustomerLicense,
}: AdminDashboardPageProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [period, setPeriod] = useState<'month' | 'all'>('all');

  // Vehicles filters + CRUD
  const [vehSearch, setVehSearch] = useState('');
  const [vehAvailFilter, setVehAvailFilter] = useState<'All' | 'Available' | 'Unavailable'>('All');
  const [editingVehicle, setEditingVehicle] = useState<Partial<Vehicle> | null>(null);
  const [blockFrom, setBlockFrom] = useState('');
  const [blockTo, setBlockTo] = useState('');

  // Reservations master-detail
  const [resSearch, setResSearch] = useState('');
  const [resFilter, setResFilter] = useState<string>('All');
  const [selectedResId, setSelectedResId] = useState<number | null>(
    reservations[0]?.id ?? null,
  );
  const [resNoteDraft, setResNoteDraft] = useState('');

  // Payments master-detail
  const [paySearch, setPaySearch] = useState('');
  const [payFilter, setPayFilter] = useState<string>('All');
  const [selectedPayId, setSelectedPayId] = useState<number | null>(
    payments[0]?.id ?? null,
  );

  // Customers master-detail
  const [custSearch, setCustSearch] = useState('');
  const [custFilter, setCustFilter] = useState<'All' | 'Active' | 'Banned'>('All');
  const [selectedCustId, setSelectedCustId] = useState<number | null>(
    users.find((u) => u.role === 'customer')?.id ?? null,
  );
  const [banReason, setBanReason] = useState('Late return');
  const [banRemarks, setBanRemarks] = useState('');

  // Admin "View" popup inspector for allowed customer credentials, reservations & payments
  const [detailModal, setDetailModal] = useState<
    | { kind: 'reservation'; id: number }
    | { kind: 'payment'; id: number }
    | { kind: 'customer'; id: number }
    | null
  >(null);

  useEffect(() => {
    if (!detailModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDetailModal(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [detailModal]);

  const scopedReservations = useMemo(() => {
    if (period === 'all') return reservations;
    return reservations.filter((r) => r.start.startsWith('2026-12'));
  }, [reservations, period]);

  const scopedPayments = useMemo(() => {
    if (period === 'all') return payments;
    return payments.filter((p) => p.submittedAt.startsWith('2026-12'));
  }, [payments, period]);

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
    const months = [
      { key: '2026-09', label: 'Sep' },
      { key: '2026-10', label: 'Oct' },
      { key: '2026-11', label: 'Nov' },
      { key: '2026-12', label: 'Dec' },
    ];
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

  if (!user || user.role !== 'admin') {
    return (
      <div className="min-h-screen bg-[#F3F4F6] px-4 py-16 text-[#1C1F26]">
        <div className="mx-auto max-w-md rounded-2xl border border-[#E2E5EC] bg-white p-8 text-center">
          <p className="text-xs font-semibold text-[#6B47E9]">Owner &amp; Admin Portal</p>
          <h1 className="font-display mt-1 text-2xl font-extrabold">Admin sign-in required</h1>
          <p className="mt-2 text-sm text-[#5B606B]">
            Log in with an owner/admin account (e.g.{' '}
            <span className="font-mono-num">admin@velorent.ph</span>) to manage fleet listings, approve reservations, and verify payment proofs.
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
              Back to fleet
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
        ...editingVehicle.gallery,
        front: coverImage,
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
      const nextGallery = { ...(prev.gallery || {}), [angle]: value };
      return {
        ...prev,
        imageUrl: angle === 'front' ? value : prev.imageUrl,
        gallery: nextGallery,
      };
    });
  };

  const handleVehicleImageUpload = (
    angle: 'front' | 'side' | 'rear' | 'interior',
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file || !editingVehicle) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        handleVehicleAngleImage(angle, reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const navItems: Array<{ id: AdminTab; label: string; icon: typeof BarChart3 }> = [
    { id: 'overview', label: 'Dashboard', icon: BarChart3 },
    { id: 'vehicles', label: 'Vehicles', icon: Car },
    { id: 'reservations', label: 'Reservations', icon: CalendarClock },
    { id: 'payments', label: 'Payments', icon: CreditCard },
    { id: 'customers', label: 'Customers', icon: Users },
  ];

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
    if (status === 'Pending' || status === 'Unconfirmed' || status === 'Ongoing') {
      return 'text-[#B45309]';
    }
    return 'text-[#B3261E]';
  };

  const filteredVehicles = vehicles.filter((v) => {
    const q = vehSearch.trim().toLowerCase();
    const matchText =
      !q || `${v.brand} ${v.model} ${v.plateNumber}`.toLowerCase().includes(q);
    const matchAvail = vehAvailFilter === 'All' || v.available === vehAvailFilter;
    return matchText && matchAvail;
  });

  const filteredReservations = reservations
    .filter((r) => {
      const cust = users.find((u) => u.id === r.userId);
      const veh = vehicles.find((v) => v.id === r.vehicleId);
      const q = resSearch.trim().toLowerCase();
      const matchText =
        !q ||
        `#${r.id} ${cust?.first || ''} ${cust?.last || ''} ${veh?.brand || ''} ${veh?.model || ''}`
          .toLowerCase()
          .includes(q);
      const matchStatus = resFilter === 'All' || r.status === resFilter;
      return matchText && matchStatus;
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
      const q = paySearch.trim().toLowerCase();
      const matchText =
        !q ||
        `#${p.id} ${p.ref} ${cust?.first || ''} ${cust?.last || ''}`
          .toLowerCase()
          .includes(q);
      const matchStatus = payFilter === 'All' || p.status === payFilter;
      return matchText && matchStatus;
    })
    .slice()
    .sort((a, b) => b.id - a.id);

  const activePay =
    filteredPayments.find((p) => p.id === selectedPayId) ||
    filteredPayments[0] ||
    null;

  const filteredCustomers = users
    .filter((u) => u.role === 'customer')
    .filter((c) => {
      const q = custSearch.trim().toLowerCase();
      const matchText =
        !q ||
        `${c.first} ${c.last} ${c.email} ${c.phone}`.toLowerCase().includes(q);
      const matchStatus =
        custFilter === 'All' ||
        (custFilter === 'Active' ? !c.banned : c.banned);
      return matchText && matchStatus;
    });

  const activeCust =
    filteredCustomers.find((c) => c.id === selectedCustId) ||
    filteredCustomers[0] ||
    null;

  const totalVerifiedReceived = payments
    .filter((p) => p.status === 'Verified')
    .reduce((sum, p) => sum + p.amount, 0);

  return (
    <div className="min-h-screen bg-[#F3F4F6] text-[#1C1F26] lg:grid lg:grid-cols-[248px_1fr]">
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
          <span className="text-xs font-semibold text-[#5B606B]">Admin</span>
        </div>

        <nav className="mt-6 flex flex-wrap gap-1.5 lg:flex-col" aria-label="Owner dashboard navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex h-10 items-center gap-2.5 rounded-lg px-3.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#6B47E9] text-white'
                    : 'text-[#4A4F5A] hover:bg-[#F4F5F7] hover:text-[#1C1F26]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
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
              VeloRent Admin / {navItems.find((i) => i.id === tab)?.label}
            </p>
            <h1 className="font-display mt-1 text-2xl font-extrabold tracking-tight">
              {tab === 'overview' && 'Dashboard'}
              {tab === 'vehicles' && 'Vehicle management'}
              {tab === 'reservations' && 'Reservation management'}
              {tab === 'payments' && 'Payment management'}
              {tab === 'customers' && 'Customer management'}
            </h1>
          </div>

          {tab === 'overview' && (
            <select
              aria-label="Dashboard period"
              value={period}
              onChange={(e) => setPeriod(e.target.value as 'month' | 'all')}
              className="h-9 rounded-lg border border-[#D5D8DE] bg-white px-3 text-xs font-semibold"
            >
              <option value="all">Period: All time</option>
              <option value="month">Period: This month (Dec 2026)</option>
            </select>
          )}

          {tab === 'vehicles' && !editingVehicle && (
            <button
              type="button"
              onClick={openNewVehicleForm}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#6B47E9] px-4 text-sm font-semibold text-white hover:bg-[#5935D6] whitespace-nowrap cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Add vehicle</span>
            </button>
          )}

          {tab === 'payments' && (
            <div className="rounded-xl border border-[#E2E5EC] bg-white px-4 py-2 text-xs">
              Total received:{' '}
              <strong className="font-mono-num text-sm text-[#1C1F26]">
                {formatPeso(totalVerifiedReceived)}
              </strong>
            </div>
          )}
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

        {/* TAB 1: DASHBOARD OVERVIEW (Wireframe Page 9) */}
        {tab === 'overview' && (
          <div className="mt-6 space-y-6">
            <div>
              <h2 className="text-xs font-semibold text-[#5B606B]">Vehicles</h2>
              <div className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="rounded-xl border border-[#E2E5EC] bg-white p-4">
                  <p className="text-xs text-[#5B606B]">Registered vehicles</p>
                  <p className="font-display mt-1 text-2xl font-extrabold tabular-nums">
                    {dashboardStats.registered}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E2E5EC] bg-white p-4">
                  <p className="text-xs text-[#5B606B]">Available</p>
                  <p className="font-display mt-1 text-2xl font-extrabold text-[#1E6B34] tabular-nums">
                    {dashboardStats.avail}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E2E5EC] bg-white p-4">
                  <p className="text-xs text-[#5B606B]">Unavailable</p>
                  <p className="font-display mt-1 text-2xl font-extrabold text-[#B3261E] tabular-nums">
                    {dashboardStats.unavail}
                  </p>
                </div>
              </div>
            </div>

            <div>
              <h2 className="text-xs font-semibold text-[#5B606B]">
                Reservations and payments
              </h2>
              <div className="mt-2 grid grid-cols-2 gap-4 xl:grid-cols-4">
                <div className="rounded-xl border border-[#E2E5EC] bg-white p-4">
                  <p className="text-xs text-[#5B606B]">Pending</p>
                  <p className="font-display mt-1 text-2xl font-extrabold tabular-nums">
                    {dashboardStats.pending}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E2E5EC] bg-white p-4">
                  <p className="text-xs text-[#5B606B]">Unconfirmed</p>
                  <p className="font-display mt-1 text-2xl font-extrabold tabular-nums">
                    {dashboardStats.unconfirmed}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E2E5EC] bg-white p-4">
                  <p className="text-xs text-[#5B606B]">Completed</p>
                  <p className="font-display mt-1 text-2xl font-extrabold tabular-nums">
                    {dashboardStats.completed}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E2E5EC] bg-white p-4">
                  <p className="text-xs text-[#5B606B]">Total payments received</p>
                  <p className="font-display mt-1 text-2xl font-extrabold text-[#6B47E9] tabular-nums">
                    {formatPeso(dashboardStats.verifiedPaid)}
                  </p>
                </div>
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
                  onClick={() => setTab('reservations')}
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
                      <th className="px-3 py-2.5">Dates</th>
                      <th className="px-3 py-2.5 text-right">Total</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEDF2]">
                    {reservations.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-3 py-8 text-center text-xs text-[#5B606B]">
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
        {tab === 'vehicles' && (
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
                              <span>Upload</span>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={(e) => handleVehicleImageUpload(slot.key, e)}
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
                    <span className="text-xs font-bold text-[#1C1F26] sm:mr-auto sm:self-center">
                      Block unavailable dates
                    </span>
                    <div className="min-w-[155px]">
                      <label className="mb-1 block text-xs text-[#5B606B]">From</label>
                      <ThemedDatePicker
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
                        min={blockFrom}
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
                    className="h-10 rounded-lg bg-[#6B47E9] px-5 text-sm font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
                  >
                    Save vehicle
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
                      placeholder="Search brand, model or plate..."
                      value={vehSearch}
                      onChange={(e) => setVehSearch(e.target.value)}
                      className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] pr-3 pl-9 text-sm"
                    />
                  </div>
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
                        <th className="px-4 py-3">Specifications</th>
                        <th className="px-4 py-3 text-right">Rate / day</th>
                        <th className="px-4 py-3">Availability</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECEDF2]">
                      {filteredVehicles.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-4 py-10 text-center">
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
                            <td className="px-4 py-3 text-xs text-[#5B606B]">
                              {v.seats} seats · {v.trans} · {v.fuel}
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
                                <button
                                  type="button"
                                  onClick={() => onDeleteVehicle(v.id)}
                                  className="inline-flex h-8 items-center gap-1 rounded-md border border-[#F1C5C2] px-2.5 text-xs font-semibold text-[#B3261E] hover:bg-[#FEF2F2] cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  Delete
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
        {tab === 'reservations' && (
          <div className="mt-6 space-y-5">
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#E2E5EC] bg-white p-4">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5B606B]" />
                <input
                  type="search"
                  placeholder="Search ID, customer or vehicle..."
                  value={resSearch}
                  onChange={(e) => setResSearch(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] pr-3 pl-9 text-sm"
                />
              </div>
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
                              {veh ? `${veh.brand} ${veh.model}` : 'Vehicle'}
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
                                  setTab('payments');
                                }}
                                className="ml-1 font-semibold text-[#6B47E9] underline cursor-pointer"
                              >
                                View payment
                              </button>
                            )}
                          </p>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5 pt-2">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateReservationStatus(activeRes.id, 'Approved', resNoteDraft)
                            }
                            className="h-10 rounded-lg bg-[#6B47E9] text-xs font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateReservationStatus(activeRes.id, 'Rejected', resNoteDraft)
                            }
                            className="h-10 rounded-lg border border-[#F1C5C2] bg-white text-xs font-semibold text-[#B3261E] hover:bg-[#FEF2F2] cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>

                        <div>
                          <label className="mb-1 block text-xs font-semibold text-[#5B606B]">
                            Update status
                          </label>
                          <select
                            value={activeRes.status}
                            onChange={(e) =>
                              onUpdateReservationStatus(
                                activeRes.id,
                                e.target.value as ReservationStatus,
                                resNoteDraft,
                              )
                            }
                            className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                          >
                            {[
                              'Pending',
                              'Unconfirmed',
                              'Approved',
                              'Ongoing',
                              'Completed',
                              'Rejected',
                              'Cancelled',
                            ].map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="mb-1 block text-xs font-semibold text-[#5B606B]">
                            Note to customer
                          </label>
                          <textarea
                            rows={2}
                            placeholder="Reason for rejection or pickup instructions"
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
        {tab === 'payments' && (
          <div className="mt-6 space-y-5">
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#E2E5EC] bg-white p-4">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5B606B]" />
                <input
                  type="search"
                  placeholder="Search transaction, reference or customer..."
                  value={paySearch}
                  onChange={(e) => setPaySearch(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] pr-3 pl-9 text-sm"
                />
              </div>
              <select
                value={payFilter}
                onChange={(e) => setPayFilter(e.target.value)}
                className="h-10 rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm font-medium"
              >
                <option value="All">All statuses</option>
                <option value="Pending">Pending</option>
                <option value="Verified">Verified</option>
                <option value="Rejected">Rejected</option>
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
                        const selected = activePay?.id === p.id;
                        return (
                          <tr
                            key={p.id}
                            className={selected ? 'bg-[#F5F2FF]' : 'hover:bg-[#F9FAFB]'}
                          >
                            <td className="font-mono-num px-4 py-3 text-xs">#{p.id}</td>
                            <td className="px-4 py-3 font-medium">
                              {cust ? `${cust.first} ${cust.last}` : 'Unknown'}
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

                        <div className="grid grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            onClick={() => onUpdatePaymentStatus(activePay.id, 'Verified')}
                            className="h-10 rounded-lg bg-[#6B47E9] text-xs font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
                          >
                            Verify payment
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdatePaymentStatus(activePay.id, 'Rejected')}
                            className="h-10 rounded-lg border border-[#F1C5C2] bg-white text-xs font-semibold text-[#B3261E] hover:bg-[#FEF2F2] cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>

                        <div>
                          <label className="mb-1 block text-xs font-semibold text-[#5B606B]">
                            Update status
                          </label>
                          <select
                            value={activePay.status}
                            onChange={(e) =>
                              onUpdatePaymentStatus(
                                activePay.id,
                                e.target.value as PaymentStatus,
                              )
                            }
                            className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                          >
                            <option value="Pending">Pending</option>
                            <option value="Verified">Verified</option>
                            <option value="Rejected">Rejected</option>
                          </select>
                        </div>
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

        {/* TAB 5: CUSTOMERS MASTER-DETAIL (Wireframe Page 14) */}
        {tab === 'customers' && (
          <div className="mt-6 space-y-5">
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#E2E5EC] bg-white p-4">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5B606B]" />
                <input
                  type="search"
                  placeholder="Search name, email or contact number..."
                  value={custSearch}
                  onChange={(e) => setCustSearch(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] pr-3 pl-9 text-sm"
                />
              </div>
              <select
                value={custFilter}
                onChange={(e) =>
                  setCustFilter(e.target.value as 'All' | 'Active' | 'Banned')
                }
                className="h-10 rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm font-medium"
              >
                <option value="All">All accounts</option>
                <option value="Active">Active</option>
                <option value="Banned">Banned</option>
              </select>
            </div>

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.4fr_1fr] xl:items-start">
              <div className="overflow-x-auto rounded-2xl border border-[#E2E5EC] bg-white">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E5EC] bg-[#F8F9FB] text-xs font-semibold text-[#5B606B]">
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3">Email</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEDF2]">
                    {filteredCustomers.map((c) => {
                      const selected = activeCust?.id === c.id;
                      return (
                        <tr
                          key={c.id}
                          className={selected ? 'bg-[#F5F2FF]' : 'hover:bg-[#F9FAFB]'}
                        >
                          <td className="px-4 py-3 font-medium">
                            {c.first} {c.last}
                          </td>
                          <td className="px-4 py-3 text-xs text-[#5B606B]">{c.email}</td>
                          <td
                            className={`px-4 py-3 text-xs font-semibold ${statusColor(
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
                              View
                            </button>
                          </td>
                        </tr>
                      );
                    })}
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

                    return (
                      <div className="space-y-4">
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
                            {activeCust.banned ? 'Restore customer access' : 'Ban customer'}
                          </button>
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  <p className="text-sm text-[#5B606B]">No customer selected.</p>
                )}
              </aside>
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
              if (!cust) return null;
              const custRes = reservations.filter((r) => r.userId === cust.id);
              const completedCount = custRes.filter((r) => r.status === 'Completed').length;

              return (
                <>
                  <div className="flex items-start justify-between gap-3 border-b border-[#ECEDF2] px-6 py-4">
                    <div>
                      <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6B47E9]">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>Customer Credentials &amp; LTO Verification</span>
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
                        <dt className="text-[#5B606B]">Account status</dt>
                        <dd className={`mt-0.5 font-bold ${statusColor(cust.banned ? 'Banned' : 'Active')}`}>
                          {cust.banned ? 'Banned' : 'Active'}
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
                      </div>
                    </div>

                    <div className="rounded-xl border border-[#ECEDF2] p-4">
                      <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                        Rental History ({custRes.length} total · {completedCount} completed)
                      </h3>
                      {custRes.length === 0 ? (
                        <p className="mt-2 text-[#5B606B]">No reservations made by this customer yet.</p>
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

                  <div className="flex items-center justify-end gap-2 border-t border-[#ECEDF2] bg-[#F8F9FB] px-6 py-3.5">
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
                      {cust.banned ? 'Restore customer access' : 'Ban customer'}
                    </button>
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
              if (!resItem) return null;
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

                    <div>
                      <label className="mb-1 block font-semibold text-[#5B606B]">
                        Note to customer
                      </label>
                      <textarea
                        rows={2}
                        placeholder="Pickup instructions or rejection reason"
                        value={resNoteDraft || resItem.adminNote || ''}
                        onChange={(e) => setResNoteDraft(e.target.value)}
                        className="w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] p-2.5 text-xs"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#ECEDF2] bg-[#F8F9FB] px-6 py-3.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateReservationStatus(resItem.id, 'Rejected', resNoteDraft)
                      }
                      className="h-9 rounded-lg border border-[#F1C5C2] bg-white px-4 text-xs font-semibold text-[#B3261E] hover:bg-[#FEF2F2] cursor-pointer"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateReservationStatus(resItem.id, 'Approved', resNoteDraft)
                      }
                      className="h-9 rounded-lg bg-[#6B47E9] px-4 text-xs font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
                    >
                      Approve reservation
                    </button>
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
              if (!pay) return null;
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
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#ECEDF2] bg-[#F8F9FB] px-6 py-3.5">
                    <button
                      type="button"
                      onClick={() => onUpdatePaymentStatus(pay.id, 'Rejected')}
                      className="h-9 rounded-lg border border-[#F1C5C2] bg-white px-4 text-xs font-semibold text-[#B3261E] hover:bg-[#FEF2F2] cursor-pointer"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdatePaymentStatus(pay.id, 'Verified')}
                      className="h-9 rounded-lg bg-[#6B47E9] px-4 text-xs font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
                    >
                      Verify payment
                    </button>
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
