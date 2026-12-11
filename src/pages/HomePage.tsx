import { useMemo, useState } from 'react';
import {
  Search,
  SlidersHorizontal,
  ArrowRight,
  RotateCcw,
  ShieldCheck,
  CalendarCheck,
  UserCheck,
  FileCheck2,
} from 'lucide-react';
import { Feedback, FuelType, isAdminRole, Reservation, TransmissionType, User, Vehicle } from '../types';
import {
  METRO_MANILA_HUBS,
  formatPeso,
  getOneYearLaterISO,
  getTodayISO,
  hasDateConflict,
} from '../utils/rentalHelpers';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { VehicleMedia } from '../components/VehicleMedia';
import { ScrollReveal } from '../components/ScrollReveal';
import { ThemedDatePicker } from '../components/ThemedDatePicker';

interface HomePageProps {
  vehicles: Vehicle[];
  reservations: Reservation[];
  feedbacks?: Feedback[];
  user: User | null;
  onNavigate: (path: string) => void;
  onLogout: () => void;
}

const ITEMS_PER_PAGE = 6;
const MAX_PRICE_CEILING = 5000;

const RENTER_STEPS = [
  {
    num: '01',
    title: 'Browse & filter cars',
    desc: 'Compare verified cars by seating, transmission, fuel type, hub, and transparent ₱ daily rate.',
  },
  {
    num: '02',
    title: 'Check dates & drive mode',
    desc: 'Pick available dates on the live calendar and choose self-drive or an included driver.',
  },
  {
    num: '03',
    title: 'Upload payment proof',
    desc: 'Log your transfer reference and receipt screenshot directly on your booking.',
  },
  {
    num: '04',
    title: 'Pick up & rate trip',
    desc: 'Collect the car at your hub and rate both the vehicle and driver after return.',
  },
];

const OWNER_STEPS = [
  {
    num: '01',
    title: 'List your vehicle',
    desc: 'Add vehicle specifications, daily rates, pickup hub, and available dates.',
  },
  {
    num: '02',
    title: 'Approve bookings',
    desc: 'Review reservation dates and verified driver’s license details before confirming.',
  },
  {
    num: '03',
    title: 'Verify payments',
    desc: 'Inspect submitted references and proof images before confirming the trip.',
  },
  {
    num: '04',
    title: 'Track completed trips',
    desc: 'Mark rentals complete and monitor rental earnings from your owner portal.',
  },
];

const WHY_CARDS = [
  {
    icon: ShieldCheck,
    title: 'Verified Renter Licenses',
    desc: 'LTO driver’s license numbers and uploaded ID scans are reviewed before vehicle handoff.',
  },
  {
    icon: CalendarCheck,
    title: 'Zero Double-Bookings',
    desc: 'Live 1-year availability calendars block overlapping dates and owner maintenance automatically.',
  },
  {
    icon: UserCheck,
    title: 'Self-Drive or Chauffeur',
    desc: 'Add an affiliated Metro Manila driver at an upfront daily rate with separate trip ratings.',
  },
  {
    icon: FileCheck2,
    title: 'Clear Reservation History',
    desc: 'Booking statuses, pickup hubs, and payment records stay organized in one dashboard.',
  },
];

export function HomePage({
  vehicles,
  reservations,
  feedbacks = [],
  user,
  onNavigate,
  onLogout,
}: HomePageProps) {
  const today = getTodayISO();
  const maxBookingDate = getOneYearLaterISO();
  const bookingYearRange: [number, number] = [
    Number(today.slice(0, 4)),
    Number(maxBookingDate.slice(0, 4)),
  ];

  const [searchQuery, setSearchQuery] = useState('');
  const [hubFilter, setHubFilter] = useState('');
  const [pickupDate, setPickupDate] = useState('');
  const [returnDate, setReturnDate] = useState('');
  const [driveOption, setDriveOption] = useState<'all' | 'self' | 'driver'>('all');

  const [brandFilter, setBrandFilter] = useState('');
  const [modelFilter, setModelFilter] = useState('');
  const [seatsFilter, setSeatsFilter] = useState('');
  const [selectedTrans, setSelectedTrans] = useState<TransmissionType[]>([]);
  const [selectedFuels, setSelectedFuels] = useState<FuelType[]>([]);
  const [maxPrice, setMaxPrice] = useState<number>(MAX_PRICE_CEILING);
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [sortBy, setSortBy] = useState<'lo' | 'hi' | 'rt' | 'seats'>('lo');
  const [page, setPage] = useState(1);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [howTab, setHowTab] = useState<'rent' | 'own'>('rent');

  const filterOptions = useMemo(() => {
    const brands = [...new Set(vehicles.map((v) => v.brand))].sort();
    const models = [...new Set(vehicles.map((v) => v.model))].sort();
    const seats = [...new Set(vehicles.map((v) => v.seats))].sort((a, b) => a - b);
    return { brands, models, seats };
  }, [vehicles]);

  const toggleTrans = (t: TransmissionType) => {
    setSelectedTrans((prev) =>
      prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t],
    );
    setPage(1);
  };

  const toggleFuel = (f: FuelType) => {
    setSelectedFuels((prev) =>
      prev.includes(f) ? prev.filter((x) => x !== f) : [...prev, f],
    );
    setPage(1);
  };

  const filteredVehicles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const validDates = Boolean(pickupDate && returnDate && returnDate >= pickupDate);

    const list = vehicles.filter((v) => {
      const textMatch =
        !q ||
        `${v.brand} ${v.model} ${v.hub} ${v.type}`.toLowerCase().includes(q);
      const brandMatch = !brandFilter || v.brand === brandFilter;
      const modelMatch = !modelFilter || v.model === modelFilter;
      const seatsMatch = !seatsFilter || String(v.seats) === seatsFilter;
      const transMatch =
        selectedTrans.length === 0 || selectedTrans.includes(v.trans);
      const fuelMatch =
        selectedFuels.length === 0 || selectedFuels.includes(v.fuel);
      const hubMatch = !hubFilter || v.hub === hubFilter;
      const priceMatch = maxPrice >= MAX_PRICE_CEILING || v.rate <= maxPrice;
      const driveMatch =
        driveOption === 'all' ||
        (driveOption === 'driver' ? v.withDriverAvailable : true);
      const availStatusMatch = !onlyAvailable || v.available === 'Available';
      const dateConflictMatch = validDates
        ? v.available === 'Available' &&
          !hasDateConflict(v, reservations, pickupDate, returnDate)
        : true;

      return (
        textMatch &&
        brandMatch &&
        modelMatch &&
        seatsMatch &&
        transMatch &&
        fuelMatch &&
        hubMatch &&
        priceMatch &&
        driveMatch &&
        availStatusMatch &&
        dateConflictMatch
      );
    });

    list.sort((a, b) => {
      if (sortBy === 'lo') return a.rate - b.rate;
      if (sortBy === 'hi') return b.rate - a.rate;
      if (sortBy === 'seats') return b.seats - a.seats;
      return b.rating - a.rating;
    });

    return list;
  }, [
    vehicles,
    reservations,
    searchQuery,
    brandFilter,
    modelFilter,
    seatsFilter,
    selectedTrans,
    selectedFuels,
    hubFilter,
    maxPrice,
    driveOption,
    onlyAvailable,
    pickupDate,
    returnDate,
    sortBy,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredVehicles.length / ITEMS_PER_PAGE));
  const currentPage = Math.min(page, totalPages);
  const paginatedVehicles = filteredVehicles.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE,
  );

  const resetAllFilters = () => {
    setSearchQuery('');
    setHubFilter('');
    setPickupDate('');
    setReturnDate('');
    setDriveOption('all');
    setBrandFilter('');
    setModelFilter('');
    setSeatsFilter('');
    setSelectedTrans([]);
    setSelectedFuels([]);
    setMaxPrice(MAX_PRICE_CEILING);
    setOnlyAvailable(false);
    setPage(1);
  };

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    document.getElementById('vehicles')?.scrollIntoView({ behavior: 'smooth' });
  };

  const openVehicle = (vehicleId: number) => {
    const params = new URLSearchParams();
    if (pickupDate) params.set('start', pickupDate);
    if (returnDate) params.set('end', returnDate);
    if (driveOption === 'driver') params.set('driver', '1');
    const qs = params.toString();
    onNavigate(`/vehicle/${vehicleId}${qs ? `?${qs}` : ''}`);
  };

  const activeSteps = howTab === 'rent' ? RENTER_STEPS : OWNER_STEPS;

  return (
    <div className="min-h-screen bg-[#F3F4F6] text-[#1C1F26]">
      {/* Dark slate-violet hero band */}
      <section className="relative bg-gradient-to-br from-[#171923] via-[#1C1D2E] to-[#2B2250] pb-12 text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <div className="absolute -top-24 -right-24 h-96 w-96 rounded-full bg-[#6B47E9]/25 blur-3xl" />
        </div>

        <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
          <Navbar
            user={user}
            currentPath="/"
            onNavigate={onNavigate}
            onLogout={onLogout}
            variant="hero"
          />

          <div className="mt-12 max-w-3xl pb-10">
            <p className="text-xs font-semibold tracking-wide text-[#B7B4D4]">
              Metro Manila peer-to-peer car rentals
            </p>
            <h1 className="font-display mt-3 text-[clamp(2.25rem,4.5vw,3.75rem)] font-extrabold leading-[1.08] tracking-tight [text-wrap:balance]">
              <span className="block text-white">Skip the back-and-forth.</span>
              <span className="block text-[#C4B5FD]">
                Book verified cars across Metro Manila.
              </span>
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-[#D0D3E2]">
              Connect directly with local vehicle owners—offering transparent daily rates in PHP (₱), live date availability, optional drivers, and verified rental records in one place.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-[#B8BCCC]">
              <span>Zero double-bookings</span>
              <span aria-hidden="true">·</span>
              <span>Verified driver&apos;s licenses</span>
              <span aria-hidden="true">·</span>
              <span>Self-drive or chauffeur option</span>
            </div>
          </div>

          {/* Quick availability bar */}
          <form
            onSubmit={handleHeroSearch}
            className="grid grid-cols-1 gap-3 rounded-2xl border border-white/10 bg-white p-4 text-[#1C1F26] shadow-lg sm:grid-cols-2 lg:grid-cols-5 lg:items-end"
          >
            <div>
              <label
                htmlFor="hero-hub"
                className="mb-1.5 block text-xs font-semibold text-[#5B606B]"
              >
                Pickup hub
              </label>
              <select
                id="hero-hub"
                value={hubFilter}
                onChange={(e) => {
                  setHubFilter(e.target.value);
                  setPage(1);
                }}
                className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm text-[#1C1F26]"
              >
                <option value="">All Metro Manila hubs</option>
                {METRO_MANILA_HUBS.map((hub) => (
                  <option key={hub} value={hub}>
                    {hub}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="hero-start"
                className="mb-1.5 block text-xs font-semibold text-[#5B606B]"
              >
                Pickup date
              </label>
              <ThemedDatePicker
                id="hero-start"
                min={today}
                max={maxBookingDate}
                yearRange={bookingYearRange}
                value={pickupDate}
                rangeStart={pickupDate}
                rangeEnd={returnDate}
                placeholder="Choose pickup"
                onChange={(next) => {
                  setPickupDate(next);
                  if (returnDate && next && next > returnDate) {
                    setReturnDate(next);
                  }
                  setPage(1);
                }}
              />
            </div>

            <div>
              <label
                htmlFor="hero-end"
                className="mb-1.5 block text-xs font-semibold text-[#5B606B]"
              >
                Return date
              </label>
              <ThemedDatePicker
                id="hero-end"
                min={pickupDate && pickupDate >= today ? pickupDate : today}
                max={maxBookingDate}
                yearRange={bookingYearRange}
                value={returnDate}
                rangeStart={pickupDate}
                rangeEnd={returnDate}
                placeholder="Choose return"
                onChange={(next) => {
                  setReturnDate(next);
                  setPage(1);
                }}
              />
            </div>

            <div>
              <label
                htmlFor="hero-drive"
                className="mb-1.5 block text-xs font-semibold text-[#5B606B]"
              >
                Drive option
              </label>
              <select
                id="hero-drive"
                value={driveOption}
                onChange={(e) => {
                  setDriveOption(e.target.value as 'all' | 'self' | 'driver');
                  setPage(1);
                }}
                className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm text-[#1C1F26]"
              >
                <option value="all">Self-drive or with driver</option>
                <option value="self">Self-drive only</option>
                <option value="driver">Driver available</option>
              </select>
            </div>

            <button
              type="submit"
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#6B47E9] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#5935D6] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Check availability</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>
      </section>

      {/* Main Vehicle Catalog Section */}
      <main id="vehicles" className="mx-auto max-w-6xl px-4 pt-14 sm:px-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold tracking-wide text-[#6B47E9]">
              Available Metro Manila cars
            </p>
            <h2 className="font-display mt-1 text-2xl font-bold tracking-tight text-[#1C1F26] sm:text-3xl">
              Explore available vehicles
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 sm:w-64 sm:flex-none">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5B606B]" />
              <input
                type="search"
                aria-label="Search brand, model, or hub"
                placeholder="Search brand, model, or hub..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-white pr-3 pl-9 text-sm text-[#1C1F26] placeholder:text-[#7B8190]"
              />
            </div>

            <select
              aria-label="Sort vehicles"
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as 'lo' | 'hi' | 'rt' | 'seats');
                setPage(1);
              }}
              className="h-10 rounded-lg border border-[#D5D8DE] bg-white px-3 text-sm font-medium text-[#1C1F26]"
            >
              <option value="lo">Price: low to high</option>
              <option value="hi">Price: high to low</option>
              <option value="rt">Rating: highest first</option>
              <option value="seats">Capacity: largest first</option>
            </select>

            <button
              type="button"
              onClick={() => setMobileFiltersOpen((prev) => !prev)}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#D5D8DE] bg-white px-3.5 text-sm font-semibold text-[#1C1F26] lg:hidden"
            >
              <SlidersHorizontal className="h-4 w-4" />
              <span>Filters</span>
            </button>
          </div>
        </div>

        <div className="mt-7 grid grid-cols-1 gap-6 lg:grid-cols-[248px_1fr] lg:items-start">
          {/* Clean, compact sidebar filters */}
          <aside
            className={`${
              mobileFiltersOpen ? 'block' : 'hidden'
            } rounded-2xl border border-[#E2E5EC] bg-white p-5 lg:block`}
          >
            <div className="flex items-center justify-between border-b border-[#ECEDF2] pb-3">
              <h3 className="font-display text-sm font-bold text-[#1C1F26]">Filters</h3>
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#6B47E9] hover:underline cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Clear
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              <div>
                <label htmlFor="f-brand" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                  Brand
                </label>
                <select
                  id="f-brand"
                  value={brandFilter}
                  onChange={(e) => {
                    setBrandFilter(e.target.value);
                    setPage(1);
                  }}
                  className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                >
                  <option value="">All brands</option>
                  {filterOptions.brands.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="f-model" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                  Model
                </label>
                <select
                  id="f-model"
                  value={modelFilter}
                  onChange={(e) => {
                    setModelFilter(e.target.value);
                    setPage(1);
                  }}
                  className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                >
                  <option value="">All models</option>
                  {filterOptions.models.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="f-seats" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                  Seating capacity
                </label>
                <select
                  id="f-seats"
                  value={seatsFilter}
                  onChange={(e) => {
                    setSeatsFilter(e.target.value);
                    setPage(1);
                  }}
                  className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                >
                  <option value="">Any</option>
                  {filterOptions.seats.map((s) => (
                    <option key={s} value={String(s)}>
                      {s} seats
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <p className="mb-1 text-xs font-semibold text-[#5B606B]">Transmission</p>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {(['Automatic', 'Manual'] as TransmissionType[]).map((t) => (
                    <label
                      key={t}
                      className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#1C1F26]"
                    >
                      <input
                        type="checkbox"
                        checked={selectedTrans.includes(t)}
                        onChange={() => toggleTrans(t)}
                        className="h-4 w-4 rounded border-[#D5D8DE] accent-[#6B47E9]"
                      />
                      <span>{t}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-1 text-xs font-semibold text-[#5B606B]">Fuel type</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['Gasoline', 'Diesel', 'Hybrid', 'Electric'] as FuelType[]).map((f) => (
                    <label
                      key={f}
                      className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#1C1F26]"
                    >
                      <input
                        type="checkbox"
                        checked={selectedFuels.includes(f)}
                        onChange={() => toggleFuel(f)}
                        className="h-4 w-4 rounded border-[#D5D8DE] accent-[#6B47E9]"
                      />
                      <span>{f}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs font-semibold text-[#5B606B]">
                  <label htmlFor="f-price-range">Max daily rate</label>
                  <span className="font-mono-num text-[#6B47E9]">
                    {maxPrice >= MAX_PRICE_CEILING ? 'Any' : formatPeso(maxPrice)}
                  </span>
                </div>
                <input
                  id="f-price-range"
                  type="range"
                  min={1200}
                  max={MAX_PRICE_CEILING}
                  step={100}
                  value={maxPrice}
                  onChange={(e) => {
                    setMaxPrice(Number(e.target.value));
                    setPage(1);
                  }}
                  className="w-full accent-[#6B47E9] cursor-pointer"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 border-t border-[#ECEDF2] pt-3 text-xs font-semibold text-[#1C1F26]">
                <input
                  type="checkbox"
                  checked={onlyAvailable}
                  onChange={(e) => {
                    setOnlyAvailable(e.target.checked);
                    setPage(1);
                  }}
                  className="h-4 w-4 rounded border-[#D5D8DE] accent-[#6B47E9]"
                />
                <span>Available vehicles only</span>
              </label>
            </div>
          </aside>

          {/* Vehicle Results Grid */}
          <section>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5B606B]">
              <span>
                Available vehicles (<strong className="font-semibold text-[#1C1F26] tabular-nums">{filteredVehicles.length}</strong>)
                {pickupDate && returnDate && returnDate >= pickupDate
                  ? ` · ${pickupDate} to ${returnDate}`
                  : ''}
              </span>
              {!user && (
                <button
                  type="button"
                  onClick={() => onNavigate('/login')}
                  className="font-semibold text-[#6B47E9] hover:underline cursor-pointer"
                >
                  Log in to reserve
                </button>
              )}
            </div>

            {vehicles.length === 0 ? (
              <div className="rounded-2xl border border-[#E2E5EC] bg-white p-10 text-center">
                <p className="font-display text-lg font-bold text-[#1C1F26]">
                  No vehicles listed yet
                </p>
                <p className="mx-auto mt-1.5 max-w-md text-sm text-[#5B606B]">
                  {isAdminRole(user?.role)
                    ? 'Start listing your vehicles by adding car details, daily PHP rates, and pickup hubs in the Owner Portal.'
                    : !user
                    ? 'Sign up or log in to register a car owner or customer account, list vehicles, and book trips across Metro Manila.'
                    : 'No vehicles are available right now. Check back soon as car owners add new listings.'}
                </p>
                {isAdminRole(user?.role) ? (
                  <button
                    type="button"
                    onClick={() => onNavigate('/admin')}
                    className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-[#6B47E9] px-5 text-sm font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
                  >
                    <span>Add vehicles in Owner Portal</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                ) : !user ? (
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => onNavigate('/signup')}
                      className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#6B47E9] px-5 text-sm font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
                    >
                      <span>Sign up</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('/login')}
                      className="inline-flex h-10 items-center rounded-lg border border-[#D5D8DE] bg-white px-5 text-sm font-semibold text-[#1C1F26] hover:border-[#6B47E9] hover:text-[#6B47E9] cursor-pointer"
                    >
                      Log in
                    </button>
                  </div>
                ) : null}
              </div>
            ) : paginatedVehicles.length === 0 ? (
              <div className="rounded-2xl border border-[#E2E5EC] bg-white p-10 text-center">
                <p className="font-display text-base font-bold text-[#1C1F26]">
                  No vehicles match your current filters
                </p>
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="mt-4 inline-flex h-10 items-center rounded-lg bg-[#6B47E9] px-4 text-sm font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {paginatedVehicles.map((v, idx) => (
                  <ScrollReveal key={v.id} delay={Math.min(idx * 0.05, 0.25)}>
                    <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-[#E2E5EC] bg-white transition-colors hover:border-[#6B47E9]/40">
                      <VehicleMedia
                        src={v.imageUrl}
                        alt={`${v.brand} ${v.model} (${v.year})`}
                        brand={v.brand}
                        model={v.model}
                        type={v.type}
                        className="h-44 w-full"
                      />

                      <div className="flex flex-1 flex-col p-5">
                        <div className="flex items-start justify-between gap-3">
                          <h3 className="font-display text-lg font-bold tracking-tight text-[#1C1F26]">
                            {v.brand} {v.model}
                          </h3>
                          <span
                            className={`text-xs font-semibold whitespace-nowrap ${
                              v.available === 'Available'
                                ? 'text-[#1E6B34]'
                                : 'text-[#B3261E]'
                            }`}
                          >
                            {v.available}
                          </span>
                        </div>

                        <p className="mt-1.5 text-xs text-[#5B606B]">
                          {(() => {
                            const vReviews = feedbacks.filter((f) => f.vehicleId === v.id);
                            const liveRating =
                              vReviews.length > 0
                                ? vReviews.reduce((s, f) => s + f.rating, 0) / vReviews.length
                                : v.rating;
                            return `${v.seats} seats · ${v.trans} · ${v.fuel} · ★ ${liveRating.toFixed(1)}`;
                          })()}
                        </p>

                        <p className="mt-1 truncate text-xs text-[#7B8190]">{v.hub}</p>

                        <div className="mt-auto flex items-center justify-between border-t border-[#ECEDF2] pt-4">
                          <div>
                            <span className="font-display text-lg font-bold text-[#1C1F26] tabular-nums">
                              {formatPeso(v.rate)}
                            </span>
                            <span className="text-xs text-[#5B606B]"> / day</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => openVehicle(v.id)}
                            className="inline-flex h-9 items-center rounded-lg border border-[#1C1F26] bg-white px-3.5 text-xs font-semibold text-[#1C1F26] transition-colors hover:border-[#6B47E9] hover:bg-[#6B47E9] hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            View details
                          </button>
                        </div>
                      </div>
                    </article>
                  </ScrollReveal>
                ))}
              </div>
            )}

            {/* Pagination */}
            {totalPages > 1 && (
              <nav
                aria-label="Vehicle catalog pages"
                className="mt-8 flex items-center justify-center gap-2"
              >
                <button
                  type="button"
                  disabled={currentPage === 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="h-9 rounded-lg border border-[#D5D8DE] bg-white px-3 text-xs font-semibold text-[#1C1F26] disabled:opacity-40 cursor-pointer"
                >
                  Previous
                </button>
                {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPage(p)}
                    className={`h-9 min-w-9 rounded-lg px-3 text-sm font-semibold tabular-nums transition-colors cursor-pointer ${
                      p === currentPage
                        ? 'bg-[#6B47E9] text-white'
                        : 'border border-[#D5D8DE] bg-white text-[#1C1F26] hover:bg-[#F4F5F7]'
                    }`}
                  >
                    {p}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={currentPage === totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="h-9 rounded-lg border border-[#D5D8DE] bg-white px-3 text-xs font-semibold text-[#1C1F26] disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </nav>
            )}
          </section>
        </div>

        {/* HOW IT WORKS: Interactive Dual-Audience Step-by-Step Section */}
        <section id="how-it-works" className="mt-24">
          <ScrollReveal>
            <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs font-semibold tracking-wide text-[#6B47E9]">
                  How it works
                </p>
                <h2 className="font-display mt-1 text-2xl font-bold tracking-tight text-[#1C1F26] sm:text-3xl">
                  A clear journey in four steps
                </h2>
              </div>

              <div
                role="tablist"
                aria-label="Choose your journey"
                className="inline-flex rounded-xl border border-[#DCE0E8] bg-white p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={howTab === 'rent'}
                  onClick={() => setHowTab('rent')}
                  className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    howTab === 'rent'
                      ? 'bg-[#6B47E9] text-white'
                      : 'text-[#5B606B] hover:text-[#1C1F26]'
                  }`}
                >
                  I Want to Rent a Car
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={howTab === 'own'}
                  onClick={() => setHowTab('own')}
                  className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    howTab === 'own'
                      ? 'bg-[#6B47E9] text-white'
                      : 'text-[#5B606B] hover:text-[#1C1F26]'
                  }`}
                >
                  I Own a Vehicle
                </button>
              </div>
            </div>
          </ScrollReveal>

          <div className="mt-7 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {activeSteps.map((step, idx) => (
              <ScrollReveal key={`${howTab}-${step.num}`} delay={idx * 0.06}>
                <div className="flex h-full flex-col rounded-2xl border border-[#E2E5EC] bg-white p-6">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#6B47E9]/12 font-mono-num text-xs font-bold text-[#6B47E9]">
                    {step.num}
                  </span>
                  <h3 className="font-display mt-4 text-base font-bold text-[#1C1F26]">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#5B606B]">
                    {step.desc}
                  </p>
                </div>
              </ScrollReveal>
            ))}
          </div>

          <ScrollReveal delay={0.1}>
            <div className="mt-6 flex flex-col items-start justify-between gap-4 rounded-2xl border border-[#D8CEF9] bg-gradient-to-r from-[#F6F3FF] via-white to-[#F6F3FF] p-6 sm:flex-row sm:items-center">
              <div>
                <p className="text-xs font-semibold text-[#6B47E9]">
                  For Metro Manila vehicle owners
                </p>
                <h3 className="font-display mt-1 text-lg font-bold text-[#1C1F26]">
                  Have an idle car in Metro Manila? Turn it into steady income.
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(isAdminRole(user?.role) ? '/admin' : '/signup')}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#6B47E9] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#5935D6] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>List your vehicle</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </ScrollReveal>
        </section>

        {/* WHY VELORENT: 4 Concise Cards */}
        <section id="why-velorent" className="mt-24">
          <ScrollReveal>
            <div className="max-w-xl">
              <p className="text-xs font-semibold tracking-wide text-[#6B47E9]">
                Why VeloRent
              </p>
              <h2 className="font-display mt-1 text-2xl font-bold tracking-tight text-[#1C1F26] sm:text-3xl">
                The smarter, safer rental choice
              </h2>
            </div>
          </ScrollReveal>

          <div className="mt-7 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {WHY_CARDS.map((card, idx) => {
              const Icon = card.icon;
              return (
                <ScrollReveal key={card.title} delay={idx * 0.06}>
                  <article className="flex h-full flex-col rounded-2xl border border-[#E2E5EC] bg-white p-6">
                    <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#6B47E9]/10 text-[#6B47E9]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="font-display mt-4 text-base font-bold text-[#1C1F26]">
                      {card.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#5B606B]">
                      {card.desc}
                    </p>
                  </article>
                </ScrollReveal>
              );
            })}
          </div>
        </section>
      </main>

      <Footer onNavigate={onNavigate} />
    </div>
  );
}
