import { useMemo, useState } from 'react';
import { ArrowLeft, Calendar, Star } from 'lucide-react';
import { Feedback, Reservation, User, Vehicle } from '../types';
import {
  METRO_MANILA_HUBS,
  calculateRentalPrice,
  focusFieldById,
  formatPeso,
  getOneYearLaterISO,
  getTodayISO,
  getVehicleBlockedRanges,
  hasDateConflict,
  toISO,
} from '../utils/rentalHelpers';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { VehicleMedia } from '../components/VehicleMedia';
import { ThemedDatePicker } from '../components/ThemedDatePicker';

interface VehicleDetailsPageProps {
  vehicleId: number;
  initialStart?: string;
  initialEnd?: string;
  initialDriver?: boolean;
  vehicles: Vehicle[];
  reservations: Reservation[];
  feedbacks: Feedback[];
  user: User | null;
  onNavigate: (path: string) => void;
  onLogout: () => void;
  onCreateReservation: (payload: {
    vehicleId: number;
    start: string;
    end: string;
    pickupHub: string;
    withDriver: boolean;
    note: string;
  }) => Promise<Reservation>;
}

type GalleryAngle = 'Front' | 'Side' | 'Rear' | 'Interior';

export function VehicleDetailsPage({
  vehicleId,
  initialStart = '',
  initialEnd = '',
  initialDriver = false,
  vehicles,
  reservations,
  feedbacks,
  user,
  onNavigate,
  onLogout,
  onCreateReservation,
}: VehicleDetailsPageProps) {
  const today = getTodayISO();
  const maxBookingDate = getOneYearLaterISO();
  const bookingYearRange: [number, number] = [
    Number(today.slice(0, 4)),
    Number(maxBookingDate.slice(0, 4)),
  ];
  const vehicle = vehicles.find((v) => v.id === vehicleId);

  const safeInitialStart =
    initialStart && initialStart >= today && initialStart <= maxBookingDate
      ? initialStart
      : '';
  const safeInitialEnd =
    initialEnd &&
    initialEnd >= (safeInitialStart || today) &&
    initialEnd <= maxBookingDate
      ? initialEnd
      : '';

  const [angle, setAngle] = useState<GalleryAngle>('Front');
  const [start, setStart] = useState(safeInitialStart);
  const [end, setEnd] = useState(safeInitialEnd);
  const [pickupHub, setPickupHub] = useState(vehicle?.hub || METRO_MANILA_HUBS[0]);
  const [withDriver, setWithDriver] = useState(
    Boolean(initialDriver && vehicle?.withDriverAvailable),
  );
  const [note, setNote] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [bookingBusy, setBookingBusy] = useState(false);

  const vehicleFeedbacks = useMemo(
    () => feedbacks.filter((f) => f.vehicleId === vehicleId),
    [feedbacks, vehicleId],
  );

  const blockedRanges = useMemo(() => {
    if (!vehicle) return [];
    return getVehicleBlockedRanges(vehicle, reservations);
  }, [vehicle, reservations]);

  const [calView, setCalView] = useState<{ year: number; month: number }>(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  const minMonthDate = useMemo(() => {
    const d = new Date(today + 'T00:00:00');
    return { year: d.getFullYear(), month: d.getMonth() };
  }, [today]);

  const maxMonthDate = useMemo(() => {
    const d = new Date(maxBookingDate + 'T00:00:00');
    return { year: d.getFullYear(), month: d.getMonth() };
  }, [maxBookingDate]);

  const canGoPrevMonth =
    calView.year > minMonthDate.year ||
    (calView.year === minMonthDate.year && calView.month > minMonthDate.month);

  const canGoNextMonth =
    calView.year < maxMonthDate.year ||
    (calView.year === maxMonthDate.year && calView.month < maxMonthDate.month);

  const calMonthLabel = useMemo(
    () =>
      new Date(calView.year, calView.month, 1).toLocaleDateString('en-US', {
        month: 'long',
        year: 'numeric',
      }),
    [calView],
  );

  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(calView.year, calView.month, 1);
    const leadingEmpty = firstOfMonth.getDay();
    const daysInMonth = new Date(calView.year, calView.month + 1, 0).getDate();
    const cells: Array<{
      iso: string;
      dayNum: number;
      monthLabel: string;
      isBooked: boolean;
      isOutOfRange: boolean;
    } | null> = [];

    for (let i = 0; i < leadingEmpty; i += 1) {
      cells.push(null);
    }

    for (let dayNum = 1; dayNum <= daysInMonth; dayNum += 1) {
      const dateObj = new Date(calView.year, calView.month, dayNum);
      const iso = toISO(dateObj);
      const isOutOfRange = iso < today || iso > maxBookingDate;
      const isBooked = blockedRanges.some((q) => q.start <= iso && iso <= q.end);
      cells.push({
        iso,
        dayNum,
        monthLabel: dateObj.toLocaleDateString('en-US', { month: 'short' }),
        isBooked,
        isOutOfRange,
      });
    }
    return cells;
  }, [blockedRanges, calView.month, calView.year, maxBookingDate, today]);

  if (!vehicle) {
    return (
      <div className="min-h-screen bg-[#F3F4F6] text-[#1C1F26]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <Navbar user={user} currentPath="/vehicle" onNavigate={onNavigate} onLogout={onLogout} />
          <div className="mt-10 rounded-2xl border border-[#E2E5EC] bg-white p-10 text-center">
            <h1 className="font-display text-xl font-bold">Vehicle not found</h1>
            <p className="mt-2 text-sm text-[#5B606B]">
              This listing may have been removed by its owner.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="mt-5 inline-flex h-10 items-center rounded-lg bg-[#6B47E9] px-5 text-sm font-semibold text-white cursor-pointer"
            >
              Back to vehicles
            </button>
          </div>
        </div>
      </div>
    );
  }

  const pricing = calculateRentalPrice({
    start,
    end,
    rate: vehicle.rate,
    driverRate: vehicle.driverRate,
    withDriverAvailable: vehicle.withDriverAvailable,
    withDriver,
  });
  const days = pricing.days;
  const baseTotal = pricing.baseTotal;
  const driverTotal = pricing.driverFeeTotal;
  const grandTotal = pricing.total;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bookingBusy) return;
    setErrorMsg('');

    if (!user) {
      setErrorMsg('Please log in or sign up to reserve a vehicle.');
      return;
    }
    if (user.banned) {
      setErrorMsg('Your account is currently restricted from making new reservations.');
      return;
    }
    if (!start) {
      setErrorMsg('Please choose a pick-up date.');
      focusFieldById('book-start');
      return;
    }
    if (!end) {
      setErrorMsg('Please choose a return date.');
      focusFieldById('book-end');
      return;
    }
    if (start < today) {
      setErrorMsg('Pick-up date cannot be in the past.');
      focusFieldById('book-start');
      return;
    }
    if (start > maxBookingDate || end > maxBookingDate) {
      setErrorMsg(`Booking dates can only be scheduled up to 1 year in advance (through ${maxBookingDate}).`);
      focusFieldById(start > maxBookingDate ? 'book-start' : 'book-end');
      return;
    }
    if (end < start) {
      setErrorMsg('Return date must be on or after the pick-up date.');
      focusFieldById('book-end');
      return;
    }
    if (vehicle.available !== 'Available') {
      setErrorMsg('This vehicle is currently marked unavailable by its owner.');
      return;
    }
    if (hasDateConflict(vehicle, reservations, start, end)) {
      setErrorMsg('Selected dates overlap with an existing reservation or blocked schedule.');
      return;
    }

    setBookingBusy(true);
    try {
      const res = await onCreateReservation({
        vehicleId: vehicle.id,
        start,
        end,
        pickupHub,
        withDriver: withDriver && vehicle.withDriverAvailable,
        note: note.trim(),
      });
      onNavigate(`/checkout/${res.id}`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not save your reservation right now. Please try again.',
      );
    } finally {
      setBookingBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F3F4F6] text-[#1C1F26]">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Navbar
          user={user}
          currentPath={`/vehicle/${vehicle.id}`}
          onNavigate={onNavigate}
          onLogout={onLogout}
        />

        <div className="mt-6">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="inline-flex items-center gap-2 text-sm font-medium text-[#5B606B] hover:text-[#1C1F26] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to vehicles</span>
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-[1.35fr_1fr] lg:items-start">
          {/* Left column matching Wireframes Page 2 & 4 */}
          <div className="space-y-6">
            <div className="rounded-2xl border border-[#E2E5EC] bg-white p-5">
              {(() => {
                const angleKey = angle.toLowerCase() as 'front' | 'side' | 'rear' | 'interior';
                const angleSrc =
                  angleKey === 'front'
                    ? vehicle.gallery?.front || vehicle.imageUrl
                    : vehicle.gallery?.[angleKey];
                return (
                  <div className="relative overflow-hidden rounded-xl border border-[#ECEDF2]">
                    <VehicleMedia
                      src={angleSrc}
                      alt={`${vehicle.brand} ${vehicle.model} - ${angle} view`}
                      brand={vehicle.brand}
                      model={vehicle.model}
                      type={vehicle.type}
                      emptyLabel={
                        angleKey !== 'front' && !angleSrc
                          ? `No ${angle} photo uploaded yet (add in Owner Portal → Edit vehicle)`
                          : undefined
                      }
                      className="h-72 w-full sm:h-80"
                    />
                    <div className="border-t border-[#ECEDF2] bg-[#F8F9FB] px-4 py-2 text-xs text-[#5B606B]">
                      Showing <strong className="text-[#1C1F26]">{angle}</strong> inspection view · Plate{' '}
                      <span className="font-mono-num text-[#1C1F26]">{vehicle.plateNumber}</span>
                    </div>
                  </div>
                );
              })()}

              {/* 4 Gallery Angle Tabs matching Wireframe Page 2 */}
              <div className="mt-3 grid grid-cols-4 gap-2.5">
                {(['Front', 'Side', 'Rear', 'Interior'] as GalleryAngle[]).map((tabAngle) => {
                  const tabKey = tabAngle.toLowerCase() as 'front' | 'side' | 'rear' | 'interior';
                  const hasPhoto =
                    tabKey === 'front'
                      ? Boolean(vehicle.gallery?.front || vehicle.imageUrl)
                      : Boolean(vehicle.gallery?.[tabKey]);
                  return (
                    <button
                      key={tabAngle}
                      type="button"
                      onClick={() => setAngle(tabAngle)}
                      className={`h-11 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                        angle === tabAngle
                          ? 'border-[#6B47E9] bg-[#F5F2FF] text-[#6B47E9]'
                          : 'border-[#D5D8DE] bg-white text-[#4A4F5A] hover:bg-[#F8F9FB]'
                      }`}
                    >
                      <span>{tabAngle}</span>
                      {!hasPhoto && tabAngle !== 'Front' && (
                        <span className="ml-1 text-[10px] font-normal text-[#8B919E]">· empty</span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="mt-6">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h1 className="font-display text-2xl font-extrabold tracking-tight text-[#1C1F26] sm:text-3xl">
                    {vehicle.brand} {vehicle.model} ({vehicle.year})
                  </h1>
                  <span
                    className={`text-xs font-semibold ${
                      vehicle.available === 'Available' ? 'text-[#1E6B34]' : 'text-[#B3261E]'
                    }`}
                  >
                    {vehicle.available}
                  </span>
                </div>
                <p className="mt-1.5 text-sm text-[#5B606B] tabular-nums">
                  {(() => {
                    const liveRating =
                      vehicleFeedbacks.length > 0
                        ? vehicleFeedbacks.reduce((s, f) => s + f.rating, 0) /
                          vehicleFeedbacks.length
                        : vehicle.rating;
                    return (
                      <>
                        ★ {liveRating.toFixed(1)} ({vehicleFeedbacks.length}{' '}
                        {vehicleFeedbacks.length === 1 ? 'review' : 'reviews'}) · {vehicle.type} ·{' '}
                        {vehicle.color}
                      </>
                    );
                  })()}
                </p>
                <p className="mt-3 text-sm leading-relaxed text-[#4A4F5A]">
                  {vehicle.description}
                </p>
              </div>

              {/* 6 Specification Tiles matching Wireframe Page 2 & 4 */}
              <div className="mt-6 border-t border-[#ECEDF2] pt-5">
                <h2 className="font-display text-base font-bold text-[#1C1F26]">
                  Specifications
                </h2>
                <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-[#ECEDF2] bg-[#F8F9FB] p-3.5">
                    <dt className="text-xs text-[#5B606B]">Brand</dt>
                    <dd className="mt-1 text-sm font-semibold">{vehicle.brand}</dd>
                  </div>
                  <div className="rounded-xl border border-[#ECEDF2] bg-[#F8F9FB] p-3.5">
                    <dt className="text-xs text-[#5B606B]">Model</dt>
                    <dd className="mt-1 text-sm font-semibold">{vehicle.model}</dd>
                  </div>
                  <div className="rounded-xl border border-[#ECEDF2] bg-[#F8F9FB] p-3.5">
                    <dt className="text-xs text-[#5B606B]">Seats</dt>
                    <dd className="mt-1 text-sm font-semibold tabular-nums">{vehicle.seats} seats</dd>
                  </div>
                  <div className="rounded-xl border border-[#ECEDF2] bg-[#F8F9FB] p-3.5">
                    <dt className="text-xs text-[#5B606B]">Transmission</dt>
                    <dd className="mt-1 text-sm font-semibold">{vehicle.trans}</dd>
                  </div>
                  <div className="rounded-xl border border-[#ECEDF2] bg-[#F8F9FB] p-3.5">
                    <dt className="text-xs text-[#5B606B]">Fuel type</dt>
                    <dd className="mt-1 text-sm font-semibold">{vehicle.fuel}</dd>
                  </div>
                  <div className="rounded-xl border border-[#ECEDF2] bg-[#F8F9FB] p-3.5">
                    <dt className="text-xs text-[#5B606B]">Rate</dt>
                    <dd className="mt-1 text-sm font-semibold tabular-nums">
                      {formatPeso(vehicle.rate)} / day
                    </dd>
                  </div>
                </dl>
              </div>
            </div>

            {/* Verified Customer Reviews */}
            <section className="rounded-2xl border border-[#E2E5EC] bg-white p-6">
              <div className="flex items-center justify-between border-b border-[#ECEDF2] pb-4">
                <h2 className="font-display text-lg font-bold">
                  Ratings and feedback
                </h2>
                <span className="inline-flex items-center gap-1 text-sm font-semibold tabular-nums">
                  <Star className="h-4 w-4 fill-[#D97706] text-[#D97706]" />
                  {vehicle.rating.toFixed(1)} ({vehicleFeedbacks.length})
                </span>
              </div>

              {vehicleFeedbacks.length === 0 ? (
                <p className="mt-4 text-sm text-[#5B606B]">
                  No reviews yet for this car.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {vehicleFeedbacks.map((fb) => (
                    <article
                      key={fb.id}
                      className="rounded-xl border border-[#ECEDF2] bg-[#F8F9FB] p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#1C1F26]">
                          {fb.userName} · ★ {fb.rating}/5
                          {fb.withDriver && fb.driverRating
                            ? ` · Driver ★ ${fb.driverRating}/5`
                            : ''}
                        </span>
                        <span className="font-mono-num text-xs text-[#5B606B]">{fb.date}</span>
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-[#4A4F5A]">
                        {fb.comment}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Right column: Reservation & Availability Calendar */}
          <aside className="rounded-2xl border border-[#E2E5EC] bg-white p-6 lg:sticky lg:top-6">
            <div className="flex items-baseline justify-between border-b border-[#ECEDF2] pb-4">
              <div>
                <span className="font-display text-2xl font-extrabold text-[#1C1F26] tabular-nums">
                  {formatPeso(vehicle.rate)}
                </span>
                <span className="text-sm text-[#5B606B]"> / day</span>
              </div>
              <span className="text-xs text-[#5B606B]">{vehicle.hub}</span>
            </div>

            <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="book-start" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                    Pick-up date
                  </label>
                  <ThemedDatePicker
                    id="book-start"
                    min={today}
                    max={maxBookingDate}
                    yearRange={bookingYearRange}
                    value={start}
                    rangeStart={start}
                    rangeEnd={end}
                    blockedRanges={blockedRanges}
                    placeholder="Select pick-up"
                    onChange={(next) => {
                      setStart(next);
                      if (end && next && next > end) {
                        setEnd(next);
                      }
                      setErrorMsg('');
                    }}
                  />
                </div>

                <div>
                  <label htmlFor="book-end" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                    Return date
                  </label>
                  <ThemedDatePicker
                    id="book-end"
                    min={start && start >= today ? start : today}
                    max={maxBookingDate}
                    yearRange={bookingYearRange}
                    value={end}
                    rangeStart={start}
                    rangeEnd={end}
                    blockedRanges={blockedRanges}
                    placeholder="Select return"
                    onChange={(next) => {
                      setEnd(next);
                      setErrorMsg('');
                    }}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="book-hub" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                  Pickup location
                </label>
                <select
                  id="book-hub"
                  value={pickupHub}
                  onChange={(e) => setPickupHub(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                >
                  {METRO_MANILA_HUBS.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>

              {vehicle.withDriverAvailable && (
                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[#E2E5EC] bg-[#F8F9FB] p-3.5">
                  <input
                    type="checkbox"
                    checked={withDriver}
                    onChange={(e) => setWithDriver(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#6B47E9]"
                  />
                  <span className="text-sm">
                    <strong className="block font-semibold text-[#1C1F26]">
                      Include a driver (+{formatPeso(vehicle.driverRate)} / day)
                    </strong>
                    <span className="text-xs text-[#5B606B]">
                      Great if you prefer a local driver who knows Metro Manila routes.
                    </span>
                  </span>
                </label>
              )}

              <div>
                <label htmlFor="book-note" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                  Pickup notes (optional)
                </label>
                <input
                  id="book-note"
                  type="text"
                  placeholder="e.g. Preferred pickup time or terminal gate"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                />
              </div>

              {/* Availability Calendar (current month up to 1 year ahead) */}
              <div className="rounded-xl border border-dashed border-[#D5D8DE] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#1C1F26]">
                    <Calendar className="h-3.5 w-3.5 text-[#6B47E9]" />
                    Availability calendar
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!canGoPrevMonth}
                      aria-label="Previous month"
                      onClick={() =>
                        setCalView((prev) => {
                          const d = new Date(prev.year, prev.month - 1, 1);
                          return { year: d.getFullYear(), month: d.getMonth() };
                        })
                      }
                      className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#D5D8DE] bg-white text-xs font-bold text-[#1C1F26] hover:border-[#6B47E9] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                    >
                      ‹
                    </button>
                    <span className="min-w-[104px] text-center font-semibold text-[#1C1F26]">
                      {calMonthLabel}
                    </span>
                    <button
                      type="button"
                      disabled={!canGoNextMonth}
                      aria-label="Next month"
                      onClick={() =>
                        setCalView((prev) => {
                          const d = new Date(prev.year, prev.month + 1, 1);
                          return { year: d.getFullYear(), month: d.getMonth() };
                        })
                      }
                      className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#D5D8DE] bg-white text-xs font-bold text-[#1C1F26] hover:border-[#6B47E9] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                    >
                      ›
                    </button>
                  </div>
                </div>
                <div className="mt-2.5 grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-[#7B8190]">
                  {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((wd) => (
                    <span key={wd}>{wd}</span>
                  ))}
                </div>
                <div className="mt-1 grid grid-cols-7 gap-1.5">
                  {calendarCells.map((d, idx) => {
                    if (!d) {
                      return <span key={`empty-${idx}`} aria-hidden="true" className="py-1.5" />;
                    }
                    const disabled = d.isBooked || d.isOutOfRange;
                    const inSelectedRange = Boolean(
                      !disabled && start && end && d.iso >= start && d.iso <= end,
                    );
                    return (
                      <button
                        key={d.iso}
                        type="button"
                        disabled={disabled}
                        title={`${d.monthLabel} ${d.dayNum} (${
                          d.isBooked
                            ? 'Booked / Blocked'
                            : d.isOutOfRange
                            ? 'Outside booking window'
                            : 'Available'
                        })`}
                        onClick={() => {
                          if (!start || (start && end)) {
                            setStart(d.iso);
                            setEnd(d.iso);
                          } else if (d.iso >= start) {
                            setEnd(d.iso);
                          } else {
                            setStart(d.iso);
                            setEnd(d.iso);
                          }
                          setErrorMsg('');
                        }}
                        className={`rounded-md py-1.5 text-center text-xs tabular-nums transition-colors ${
                          d.isBooked
                            ? 'cursor-not-allowed bg-[#E3E5EA] text-[#7D8392] line-through'
                            : d.isOutOfRange
                            ? 'cursor-not-allowed bg-[#F8F9FB] text-[#B4B9C4]'
                            : inSelectedRange
                            ? 'bg-[#6B47E9] font-bold text-white cursor-pointer'
                            : 'bg-[#F4F5F7] text-[#1C1F26] hover:bg-[#E4E0FA] cursor-pointer'
                        }`}
                      >
                        {d.dayNum}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-[11px] text-[#5B606B]">
                  Strikethrough dates are booked or blocked · Up to 1 year ahead ({maxBookingDate})
                </p>
              </div>

              {/* Price Breakdown */}
              <div className="space-y-1.5 border-t border-[#ECEDF2] pt-4 text-sm">
                <div className="flex justify-between text-[#5B606B]">
                  <span>
                    {formatPeso(vehicle.rate)} × {days} {days === 1 ? 'day' : 'days'}
                  </span>
                  <span className="font-medium text-[#1C1F26] tabular-nums">
                    {formatPeso(baseTotal)}
                  </span>
                </div>
                {withDriver && vehicle.withDriverAvailable && (
                  <div className="flex justify-between text-[#5B606B]">
                    <span>
                      Driver ({days} {days === 1 ? 'day' : 'days'})
                    </span>
                    <span className="font-medium text-[#1C1F26] tabular-nums">
                      {formatPeso(driverTotal)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between border-t border-[#ECEDF2] pt-2 text-base font-bold text-[#1C1F26]">
                  <span>Subtotal</span>
                  <span className="tabular-nums">{formatPeso(grandTotal)}</span>
                </div>
              </div>

              {errorMsg && (
                <p role="alert" className="text-xs font-medium text-[#B3261E]">
                  {errorMsg}
                </p>
              )}

              {user ? (
                <button
                  type="submit"
                  disabled={bookingBusy}
                  className="h-11 w-full rounded-lg bg-[#6B47E9] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#5935D6] disabled:opacity-60 cursor-pointer"
                >
                  {bookingBusy ? 'Reserving vehicle...' : 'Reserve this vehicle'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate('/login')}
                  className="h-11 w-full rounded-lg bg-[#6B47E9] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#5935D6] cursor-pointer"
                >
                  Log in or sign up to reserve
                </button>
              )}
            </form>
          </aside>
        </div>
      </div>

      <Footer onNavigate={onNavigate} />
    </div>
  );
}
