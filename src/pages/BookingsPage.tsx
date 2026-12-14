import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ClipboardCheck,
  FileSignature,
  FileText,
  Printer,
  RotateCcw,
  Star,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  Feedback,
  Payment,
  RentalAgreement,
  Reservation,
  User,
  Vehicle,
  VehicleInspection,
} from '../types';
import { countDays, formatPeso } from '../utils/rentalHelpers';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { VehicleMedia } from '../components/VehicleMedia';

interface BookingsPageProps {
  user: User | null;
  vehicles: Vehicle[];
  reservations: Reservation[];
  payments: Payment[];
  feedbacks: Feedback[];
  agreements?: RentalAgreement[];
  inspections?: VehicleInspection[];
  initialReceiptResId?: number | null;
  deepLinkTick?: number;
  onNavigate: (path: string) => void;
  onLogout: () => void;
  onCancelReservation: (resId: number, reason: string) => Promise<void> | void;
  onSubmitFeedback: (payload: {
    reservationId: number;
    vehicleId: number;
    rating: number;
    driverRating?: number;
    comment: string;
    withDriver: boolean;
  }) => void;
  onSignRentalAgreement?: (payload: {
    reservationId: number;
    signatureName: string;
    accepted: true;
  }) => Promise<RentalAgreement>;
}

const CANCEL_PRESET_REASONS = [
  'Change of travel plans',
  'Found another vehicle',
  'Wrong pickup dates or hub',
  'Personal or emergency schedule change',
  'Payment or budget adjustment',
  'Other',
] as const;

export function BookingsPage({
  user,
  vehicles,
  reservations,
  payments,
  feedbacks,
  agreements = [],
  inspections = [],
  initialReceiptResId,
  deepLinkTick = 0,
  onNavigate,
  onLogout,
  onCancelReservation,
  onSubmitFeedback,
  onSignRentalAgreement,
}: BookingsPageProps) {
  const [payFilter, setPayFilter] = useState<
    'All' | 'Pending' | 'Verified' | 'Rejected' | 'Refunded'
  >('All');
  const [ratingRes, setRatingRes] = useState<Reservation | null>(null);
  const [rating, setRating] = useState(5);
  const [driverRating, setDriverRating] = useState(5);
  const [comment, setComment] = useState('');
  const [receiptResId, setReceiptResId] = useState<number | null>(
    initialReceiptResId ?? null,
  );
  const [agreementResId, setAgreementResId] = useState<number | null>(null);
  const [sigName, setSigName] = useState('');
  const [sigAccepted, setSigAccepted] = useState(false);
  const [sigBusy, setSigBusy] = useState(false);
  const [sigErr, setSigErr] = useState('');
  const [cancelTargetRes, setCancelTargetRes] = useState<Reservation | null>(null);
  const [cancelPreset, setCancelPreset] = useState<string>(CANCEL_PRESET_REASONS[0]);
  const [cancelDetails, setCancelDetails] = useState('');
  const [cancelError, setCancelError] = useState('');
  const [cancelBusy, setCancelBusy] = useState(false);

  const myReservations = user
    ? reservations
        .filter((r) => r.userId === user.id)
        .slice()
        .sort((a, b) => b.id - a.id)
    : [];

  useEffect(() => {
    if (initialReceiptResId) {
      setPayFilter('All');
      setReceiptResId(initialReceiptResId);
      window.setTimeout(() => {
        const el = document.getElementById(`booking-res-${initialReceiptResId}`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 80);
    }
  }, [initialReceiptResId, deepLinkTick, myReservations.length]);

  useEffect(() => {
    if (receiptResId === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setReceiptResId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [receiptResId]);

  const activeReservations = myReservations.filter((r) =>
    ['Pending', 'Unconfirmed', 'Approved', 'Ongoing', 'Cancel Requested'].includes(r.status),
  );
  const previousReservations = myReservations.filter((r) =>
    ['Completed', 'Rejected', 'Cancelled'].includes(r.status),
  );

  const myPayments = user
    ? payments
        .filter((p) => p.userId === user.id)
        .filter((p) => (payFilter === 'All' ? true : p.status === payFilter))
        .slice()
        .sort((a, b) => b.id - a.id)
    : [];

  const statusTone = (status: string) => {
    if (status === 'Approved' || status === 'Completed' || status === 'Verified') {
      return 'text-[#1E6B34]';
    }
    if (status === 'Refunded') {
      return 'text-[#6B47E9]';
    }
    if (
      status === 'Pending' ||
      status === 'Unconfirmed' ||
      status === 'Ongoing' ||
      status === 'Cancel Requested'
    ) {
      return 'text-[#B45309]';
    }
    return 'text-[#B3261E]';
  };

  const handlePublishReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ratingRes || !comment.trim()) return;
    onSubmitFeedback({
      reservationId: ratingRes.id,
      vehicleId: ratingRes.vehicleId,
      rating,
      driverRating: ratingRes.withDriver ? driverRating : undefined,
      comment: comment.trim(),
      withDriver: ratingRes.withDriver,
    });
    setRatingRes(null);
    setComment('');
  };

  const receiptRes =
    receiptResId !== null
      ? myReservations.find((r) => r.id === receiptResId) || null
      : null;
  const receiptVehicle = receiptRes
    ? vehicles.find((v) => v.id === receiptRes.vehicleId) || null
    : null;
  const receiptPayment = receiptRes
    ? payments.find((p) => p.resId === receiptRes.id) || null
    : null;

  return (
    <div className="min-h-screen bg-[#F3F4F6] text-[#1C1F26]">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Navbar user={user} currentPath="/bookings" onNavigate={onNavigate} onLogout={onLogout} />

        <div className="mt-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#6B47E9]">Customer portal</p>
            <h1 className="font-display mt-1 text-3xl font-extrabold tracking-tight">
              My bookings
            </h1>
          </div>
          {user && (
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="h-10 rounded-lg border border-[#D5D8DE] bg-white px-4 text-sm font-semibold text-[#1C1F26] hover:bg-[#F7F8FA] cursor-pointer"
            >
              Browse vehicles
            </button>
          )}
        </div>

        {!user ? (
          <div className="mt-8 rounded-2xl border border-[#E2E5EC] bg-white p-10 text-center">
            <h2 className="font-display text-xl font-bold">Sign in to view your reservations</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-[#5B606B]">
              Track reservation approvals, upload payment proofs, and review completed trips in one place.
            </p>
            <div className="mt-6 flex justify-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('/login')}
                className="h-10 rounded-lg bg-[#6B47E9] px-5 text-sm font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
              >
                Log in
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/signup')}
                className="h-10 rounded-lg border border-[#1C1F26] bg-white px-5 text-sm font-semibold text-[#1C1F26] cursor-pointer"
              >
                Sign up
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-8 space-y-10">
            {/* Section 1: Ongoing & Active Reservations */}
            <section>
              <h2 className="font-display text-lg font-bold text-[#1C1F26]">
                Ongoing &amp; active reservations
              </h2>

              {activeReservations.length === 0 ? (
                <div className="mt-3 rounded-2xl border border-[#E2E5EC] bg-white p-6 text-sm text-[#5B606B]">
                  No active or pending bookings right now.
                </div>
              ) : (
                <div className="mt-3 space-y-3">
                  {activeReservations.map((res) => {
                    const vehicle = vehicles.find((v) => v.id === res.vehicleId);
                    const payment = payments.find((p) => p.resId === res.id);

                    return (
                      <article
                        key={res.id}
                        id={`booking-res-${res.id}`}
                        className={`rounded-2xl border bg-white p-5 space-y-3 ${
                          receiptResId === res.id
                            ? 'border-[#6B47E9] ring-2 ring-[#6B47E9]/15'
                            : 'border-[#E2E5EC]'
                        }`}
                      >
                        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex items-center gap-4">
                            <div className="h-20 w-28 shrink-0 overflow-hidden rounded-xl border border-[#ECEDF2]">
                              <VehicleMedia
                                src={vehicle?.imageUrl}
                                alt={vehicle ? `${vehicle.brand} ${vehicle.model}` : 'Vehicle'}
                                brand={vehicle?.brand || 'Car'}
                                model={vehicle?.model || ''}
                                type={vehicle?.type || 'Sedan'}
                                className="h-full w-full"
                              />
                            </div>
                            <div>
                              <p className="text-sm font-bold text-[#1C1F26]">
                                <span className="font-mono-num text-[#5B606B]">#{res.id}</span> ·{' '}
                                {vehicle ? `${vehicle.brand} ${vehicle.model}` : `Vehicle #${res.vehicleId}`}
                              </p>
                              <p className="mt-1 text-xs text-[#5B606B] tabular-nums">
                                <span className="font-mono-num">{res.start}</span> to{' '}
                                <span className="font-mono-num">{res.end}</span> ·{' '}
                                <strong className="text-[#1C1F26]">{formatPeso(res.total)}</strong> ·{' '}
                                {res.withDriver ? 'With driver' : 'Self-drive'}
                              </p>
                              <p className="mt-1.5 text-xs">
                                Reservation:{' '}
                                <strong className={statusTone(res.status)}>{res.status}</strong> ·
                                Payment:{' '}
                                <strong className={payment ? statusTone(payment.status) : 'text-[#5B606B]'}>
                                  {payment ? payment.status : 'Awaiting proof'}
                                </strong>
                                {payment?.webhookVerified ? ' (Webhook)' : ''} · Agreement:{' '}
                                <strong
                                  className={
                                    agreements.some((a) => a.reservationId === res.id)
                                      ? 'text-[#1E6B34]'
                                      : 'text-[#B45309]'
                                  }
                                >
                                  {agreements.some((a) => a.reservationId === res.id)
                                    ? 'E-signed'
                                    : 'Unsigned'}
                                </strong>
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setAgreementResId(res.id);
                                setSigName(user ? `${user.first} ${user.last}`.trim() : '');
                                setSigAccepted(false);
                                setSigErr('');
                              }}
                              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#D5D8DE] bg-white px-3 text-xs font-semibold text-[#1C1F26] hover:bg-[#F8F9FB] cursor-pointer"
                            >
                              <FileSignature className="h-3.5 w-3.5 text-[#6B47E9]" />
                              {agreements.some((a) => a.reservationId === res.id)
                                ? 'Contract'
                                : 'Sign Agreement'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setReceiptResId(res.id)}
                              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#D5D8DE] bg-white px-3 text-xs font-semibold text-[#1C1F26] hover:bg-[#F8F9FB] cursor-pointer"
                            >
                              <FileText className="h-3.5 w-3.5" />
                              Receipt
                            </button>
                            <button
                              type="button"
                              onClick={() => onNavigate(`/vehicle/${res.vehicleId}`)}
                              className="h-9 rounded-lg border border-[#D5D8DE] bg-white px-3.5 text-xs font-semibold text-[#1C1F26] hover:bg-[#F8F9FB] cursor-pointer"
                            >
                              View details
                            </button>
                            {res.status !== 'Cancel Requested' && (!payment || payment.status === 'Rejected') && (
                              <button
                                type="button"
                                onClick={() => onNavigate(`/checkout/${res.id}`)}
                                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#6B47E9] px-3.5 text-xs font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
                              >
                                <UploadCloud className="h-3.5 w-3.5" />
                                {payment?.status === 'Rejected' ? 'Resubmit payment' : 'Review & pay'}
                              </button>
                            )}
                            {(res.status === 'Pending' ||
                              res.status === 'Unconfirmed' ||
                              res.status === 'Approved') && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCancelTargetRes(res);
                                  setCancelPreset(CANCEL_PRESET_REASONS[0]);
                                  setCancelDetails('');
                                  setCancelError('');
                                }}
                                className="h-9 rounded-lg border border-[#F1C5C2] bg-white px-3.5 text-xs font-semibold text-[#B3261E] hover:bg-[#FEF2F2] cursor-pointer"
                              >
                                Request cancellation
                              </button>
                            )}
                          </div>
                        </div>

                        {res.status === 'Cancel Requested' && (
                          <div className="flex items-start gap-2 rounded-xl border border-[#F3D8A8] bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#78350F]">
                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
                            <div>
                              <p className="font-bold">Cancellation request pending owner approval</p>
                              <p className="mt-0.5">
                                Submitted reason: {res.rejectionReason || 'Awaiting review'}
                              </p>
                            </div>
                          </div>
                        )}

                        {res.adminNote && (
                          <div className="rounded-xl border border-[#E2E5EC] bg-[#F8F9FB] px-3.5 py-2.5 text-xs text-[#4A4F5A]">
                            <strong className="text-[#1C1F26]">Owner note:</strong> {res.adminNote}
                          </div>
                        )}

                        {(() => {
                          const resInsp = inspections.filter((i) => i.reservationId === res.id);
                          if (resInsp.length === 0) return null;
                          return (
                            <div className="rounded-xl border border-[#E2E5EC] bg-[#F8F9FB] px-3.5 py-2.5 text-xs text-[#4A4F5A] space-y-1">
                              <p className="inline-flex items-center gap-1.5 font-bold text-[#1C1F26]">
                                <ClipboardCheck className="h-3.5 w-3.5 text-[#1E6B34]" />
                                <span>Vehicle Condition Inspections</span>
                              </p>
                              {resInsp.map((insp) => (
                                <p key={insp.id} className="text-[11px]">
                                  <strong className="uppercase">{insp.phase}:</strong> Fuel {insp.fuelLevel} ·{' '}
                                  {insp.mileageKm.toLocaleString()} km · Notes: {insp.damageNotes}
                                  {(insp.lateFeePhp > 0 || insp.damageChargePhp > 0) && (
                                    <span className="ml-1.5 font-semibold text-[#B3261E]">
                                      (Charges: Late {formatPeso(insp.lateFeePhp)}, Damage {formatPeso(insp.damageChargePhp)})
                                    </span>
                                  )}
                                </p>
                              ))}
                            </div>
                          );
                        })()}

                        {payment?.status === 'Rejected' && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F2C6C2] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]">
                            <div className="flex items-start gap-2">
                              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B3261E]" />
                              <div>
                                <p className="font-bold">
                                  Payment proof rejected
                                  {payment.refundStatus === 'Refunded'
                                    ? ` · Refunded ${formatPeso(payment.refundAmount ?? payment.amount)} (${payment.refundRef})`
                                    : ''}
                                </p>
                                <p className="mt-0.5">
                                  Reason: {payment.rejectionReason || 'Proof could not be verified.'}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => onNavigate(`/checkout/${res.id}`)}
                              className="h-8 rounded-lg bg-[#B3261E] px-3 text-xs font-semibold text-white hover:bg-[#991B1B] cursor-pointer"
                            >
                              Upload new proof
                            </button>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Section 2: Previous Reservations + Interactive Rate Your Rental card */}
            <section className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_310px] lg:items-start">
              <div className="min-w-0">
                <h2 className="font-display text-lg font-bold text-[#1C1F26]">
                  Previous reservations
                </h2>
                <div className="mt-3 overflow-x-auto rounded-2xl border border-[#E2E5EC] bg-white">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#E2E5EC] bg-[#F8F9FB] text-xs font-semibold text-[#5B606B] whitespace-nowrap">
                        <th className="px-4 py-3">ID</th>
                        <th className="px-4 py-3">Vehicle</th>
                        <th className="px-4 py-3">Dates</th>
                        <th className="px-4 py-3">Status &amp; Details</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECEDF2]">
                      {previousReservations.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-6 text-center text-xs text-[#5B606B]">
                            No past reservations yet.
                          </td>
                        </tr>
                      ) : (
                        previousReservations.map((res) => {
                          const veh = vehicles.find((v) => v.id === res.vehicleId);
                          const fb = feedbacks.find((f) => f.reservationId === res.id);
                          const pay = payments.find((p) => p.resId === res.id);
                          const reasonText =
                            res.status === 'Rejected'
                              ? res.rejectionReason ||
                                res.adminNote ||
                                'Declined by car owner'
                              : res.status === 'Cancelled'
                              ? res.rejectionReason || 'Cancelled by renter'
                              : '';

                          return (
                            <tr
                              key={res.id}
                              id={`booking-res-${res.id}`}
                              className={`align-middle ${
                                receiptResId === res.id
                                  ? 'bg-[#F5F2FF]'
                                  : 'hover:bg-[#FAFBFD]'
                              }`}
                            >
                              <td className="font-mono-num px-4 py-3.5 text-xs whitespace-nowrap text-[#5B606B]">
                                #{res.id}
                              </td>
                              <td className="px-4 py-3.5 font-semibold text-[#1C1F26] whitespace-nowrap">
                                {veh ? `${veh.brand} ${veh.model}` : 'Vehicle'}
                              </td>
                              <td className="font-mono-num px-4 py-3.5 text-xs text-[#5B606B] whitespace-nowrap tabular-nums">
                                {res.start} → {res.end}
                              </td>
                              <td className="px-4 py-3.5 text-xs min-w-[180px]">
                                <span className={`font-semibold ${statusTone(res.status)}`}>
                                  {res.status}
                                </span>
                                {(res.status === 'Rejected' || res.status === 'Cancelled') && (
                                  <div className="mt-1 space-y-0.5">
                                    <p className="text-[11px] leading-snug text-[#991B1B]">
                                      <span className="font-semibold">Reason:</span> {reasonText}
                                    </p>
                                    {pay?.refundStatus === 'Refunded' && (
                                      <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5935D6] whitespace-nowrap">
                                        <RotateCcw className="h-3 w-3 shrink-0" />
                                        <span>
                                          Refunded {formatPeso(pay.refundAmount ?? pay.amount)}
                                        </span>
                                      </p>
                                    )}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3.5 text-right whitespace-nowrap">
                                <div className="inline-flex items-center justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAgreementResId(res.id);
                                      setSigName(user ? `${user.first} ${user.last}`.trim() : '');
                                      setSigAccepted(false);
                                      setSigErr('');
                                    }}
                                    className="h-8 rounded-lg border border-[#D5D8DE] bg-white px-2.5 text-xs font-semibold text-[#1C1F26] hover:bg-[#F8F9FB] whitespace-nowrap shrink-0 cursor-pointer"
                                  >
                                    Contract
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setReceiptResId(res.id)}
                                    className="h-8 rounded-lg border border-[#D5D8DE] bg-white px-3 text-xs font-semibold text-[#1C1F26] hover:bg-[#F8F9FB] whitespace-nowrap shrink-0 cursor-pointer"
                                  >
                                    Receipt
                                  </button>
                                  {res.status === 'Completed' ? (
                                    fb ? (
                                      <span className="px-1 text-xs font-semibold text-[#1E6B34] whitespace-nowrap">
                                        ★ {fb.rating}/5
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setRatingRes(res);
                                          setRating(5);
                                          setDriverRating(5);
                                          setComment('');
                                        }}
                                        className="h-8 rounded-lg bg-[#6B47E9] px-3 text-xs font-semibold text-white hover:bg-[#5935D6] whitespace-nowrap shrink-0 cursor-pointer"
                                      >
                                        Rate vehicle
                                      </button>
                                    )
                                  ) : res.status === 'Rejected' ? (
                                    <button
                                      type="button"
                                      onClick={() => onNavigate('/')}
                                      className="h-8 rounded-lg bg-[#6B47E9] px-3 text-xs font-semibold text-white hover:bg-[#5935D6] whitespace-nowrap shrink-0 cursor-pointer"
                                    >
                                      Book another
                                    </button>
                                  ) : null}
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

              {/* Rate Your Rental side card */}
              <aside className="rounded-2xl border border-[#E2E5EC] bg-white p-5">
                <h3 className="font-display text-base font-bold text-[#1C1F26]">
                  Rate your rental
                </h3>
                {ratingRes ? (
                  <form onSubmit={handlePublishReview} className="mt-3 space-y-3">
                    <p className="text-xs text-[#5B606B]">
                      {(() => {
                        const v = vehicles.find((x) => x.id === ratingRes.vehicleId);
                        return v ? `${v.brand} ${v.model} · #${ratingRes.id}` : `#${ratingRes.id}`;
                      })()}
                    </p>
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setRating(star)}
                          aria-label={`Rate ${star} stars`}
                          className="rounded-md p-1.5 hover:bg-[#F4F5F7] cursor-pointer"
                        >
                          <Star
                            className={`h-5 w-5 ${
                              star <= rating
                                ? 'fill-[#6B47E9] text-[#6B47E9]'
                                : 'text-[#D5D8DE]'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                    {ratingRes.withDriver && (
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[#5B606B]">
                          Driver rating
                        </label>
                        <select
                          value={driverRating}
                          onChange={(e) => setDriverRating(Number(e.target.value))}
                          className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-xs"
                        >
                          {[5, 4, 3, 2, 1].map((n) => (
                            <option key={n} value={n}>
                              {n} / 5 Stars
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#5B606B]">
                        Your feedback
                      </label>
                      <textarea
                        rows={3}
                        required
                        placeholder="How was the car and pickup experience?"
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        className="w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] p-3 text-sm"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        className="h-10 flex-1 rounded-lg bg-[#6B47E9] px-4 text-xs font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
                      >
                        Submit review
                      </button>
                      <button
                        type="button"
                        onClick={() => setRatingRes(null)}
                        className="h-10 rounded-lg border border-[#D5D8DE] px-3 text-xs font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <p className="mt-2 text-xs leading-relaxed text-[#5B606B]">
                    Select <strong>Rate vehicle</strong> on any completed trip to submit a rating and written review.
                  </p>
                )}
              </aside>
            </section>

            {/* Section 3: Payments and Transaction History */}
            <section>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-lg font-bold text-[#1C1F26]">
                  Payments and transaction history
                </h2>
                <select
                  aria-label="Filter payments by status"
                  value={payFilter}
                  onChange={(e) =>
                    setPayFilter(
                      e.target.value as
                        | 'All'
                        | 'Pending'
                        | 'Verified'
                        | 'Rejected'
                        | 'Refunded',
                    )
                  }
                  className="h-9 rounded-lg border border-[#D5D8DE] bg-white px-3 text-xs font-semibold"
                >
                  <option value="All">Status: All</option>
                  <option value="Pending">Pending</option>
                  <option value="Verified">Verified</option>
                  <option value="Rejected">Rejected</option>
                  <option value="Refunded">Refunded</option>
                </select>
              </div>

              <div className="mt-3 overflow-x-auto rounded-2xl border border-[#E2E5EC] bg-white">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E5EC] bg-[#F8F9FB] text-xs font-semibold text-[#5B606B] whitespace-nowrap">
                      <th className="px-4 py-3">Transaction</th>
                      <th className="px-4 py-3">Reservation</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Method &amp; Ref</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-4 py-3">Status &amp; Refund</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEDF2]">
                    {myPayments.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-6 text-center text-xs text-[#5B606B]">
                          No payment records found for this filter.
                        </td>
                      </tr>
                    ) : (
                      myPayments.map((p) => {
                        const linkedRes = myReservations.find((r) => r.id === p.resId);
                        const canResubmit =
                          p.status === 'Rejected' &&
                          linkedRes &&
                          linkedRes.status !== 'Cancel Requested' &&
                          linkedRes.status !== 'Rejected' &&
                          linkedRes.status !== 'Cancelled';

                        return (
                          <tr key={p.id} className="align-middle hover:bg-[#FAFBFD]">
                            <td className="font-mono-num px-4 py-3.5 text-xs whitespace-nowrap">#{p.id}</td>
                            <td className="font-mono-num px-4 py-3.5 text-xs whitespace-nowrap">#{p.resId}</td>
                            <td className="font-mono-num px-4 py-3.5 text-xs text-[#5B606B] whitespace-nowrap">
                              {p.submittedAt}
                            </td>
                            <td className="px-4 py-3.5 text-xs whitespace-nowrap">
                              <span className="font-medium">{p.method}</span> ·{' '}
                              <span className="font-mono-num text-[#5B606B]">{p.ref}</span>
                            </td>
                            <td className="font-mono-num px-4 py-3.5 text-right font-semibold whitespace-nowrap">
                              {formatPeso(p.amount)}
                            </td>
                            <td className="px-4 py-3.5 text-xs">
                              <span className={`font-semibold ${statusTone(p.status)}`}>
                                {p.status}
                              </span>
                              {(p.status === 'Rejected' || p.status === 'Refunded') && (
                                <div className="mt-1 space-y-0.5">
                                  {p.rejectionReason && (
                                    <p className="text-[11px] text-[#991B1B]">
                                      Reason: {p.rejectionReason}
                                    </p>
                                  )}
                                  {p.refundStatus === 'Refunded' && (
                                    <p className="text-[11px] font-semibold text-[#5935D6] whitespace-nowrap">
                                      Refunded {formatPeso(p.refundAmount ?? p.amount)} ·{' '}
                                      {p.refundRef}
                                    </p>
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-right text-xs whitespace-nowrap">
                              <div className="inline-flex items-center justify-end gap-2.5">
                                {canResubmit && (
                                  <button
                                    type="button"
                                    onClick={() => onNavigate(`/checkout/${p.resId}`)}
                                    className="font-semibold text-[#6B47E9] hover:underline cursor-pointer"
                                  >
                                    Resubmit
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setReceiptResId(p.resId)}
                                  className="font-semibold text-[#1C1F26] hover:text-[#6B47E9] hover:underline cursor-pointer"
                                >
                                  Receipt
                                </button>
                                {p.proofDataUrl && (
                                  <a
                                    href={p.proofDataUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="font-semibold text-[#6B47E9] hover:underline"
                                  >
                                    Proof
                                  </a>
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
            </section>
          </div>
        )}
      </div>

      {/* Customized Printable VeloRent Official Receipt Modal */}
      {receiptRes && user && (() => {
        const tripDays = countDays(receiptRes.start, receiptRes.end);
        const vehicleRentalSubtotal = Math.max(
          0,
          receiptRes.total - (receiptRes.driverFeeTotal || 0),
        );
        const dailyRateDerived =
          receiptVehicle?.rate ?? Math.round(vehicleRentalSubtotal / Math.max(1, tripDays));
        const receiptCode = `VR-${String(receiptRes.id).padStart(4, '0')}`;

        return (
          <div
            role="dialog"
            aria-modal="true"
            onClick={() => setReceiptResId(null)}
            className="receipt-print-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-4 py-6"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="receipt-print-shell flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#D5D8DE] bg-white shadow-2xl"
            >
              {/* Screen-only close strip */}
              <div className="no-print flex items-center justify-between border-b border-[#ECEDF2] bg-[#F8F9FB] px-5 py-2.5 text-xs">
                <span className="font-semibold text-[#5B606B]">
                  Printable Official Receipt ({receiptCode})
                </span>
                <button
                  type="button"
                  onClick={() => setReceiptResId(null)}
                  aria-label="Close receipt"
                  className="rounded-lg p-1 text-[#5B606B] hover:bg-[#ECEDF2] hover:text-[#1C1F26] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Printable Official Receipt Document */}
              <div className="flex-1 overflow-y-auto">
                <div
                  id="velorent-printable-receipt"
                  className="bg-white text-[#1C1F26]"
                >
                  {/* Branded VeloRent Header */}
                  <div className="border-b-4 border-[#6B47E9] bg-[#1C1F26] px-6 py-5 text-white">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <div className="font-display text-2xl font-extrabold tracking-tight">
                          <span className="text-[#A78BFA]">Velo</span>Rent
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#D1D5DB]">
                          Metro Manila Car &amp; Chauffeur Mobility
                        </p>
                      </div>
                      <div className="text-left sm:text-right">
                        <p className="text-[11px] font-bold tracking-widest uppercase text-[#A78BFA]">
                          Official Booking Receipt
                        </p>
                        <p className="font-mono-num mt-0.5 text-base font-extrabold text-white">
                          {receiptCode} · #{receiptRes.id}
                        </p>
                        <p className="font-mono-num text-[11px] text-[#D1D5DB]">
                          Issued: {receiptRes.createdAt || '—'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Body */}
                  <div className="space-y-4 px-6 py-5 text-xs">
                    {/* Customer & Status Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ECEDF2] pb-4">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5B606B]">
                          Billed to customer
                        </p>
                        <p className="mt-0.5 text-sm font-bold text-[#1C1F26]">
                          {user.first} {user.last}
                        </p>
                        <p className="text-[#4A4F5A]">
                          {user.email}
                          {user.phone ? ` · ${user.phone}` : ''}
                        </p>
                        {user.license && (
                          <p className="font-mono-num text-[11px] text-[#5B606B]">
                            LTO License: {user.license}
                          </p>
                        )}
                      </div>
                      <div className="text-left sm:text-right">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5B606B]">
                          Booking status
                        </p>
                        <p className={`font-display mt-0.5 text-base font-extrabold ${statusTone(receiptRes.status)}`}>
                          {receiptRes.status}
                        </p>
                        <p className="text-[11px] text-[#5B606B]">
                          {receiptRes.withDriver ? 'With Professional Driver' : 'Self-Drive'}
                        </p>
                      </div>
                    </div>

                    {/* Vehicle & Schedule */}
                    <dl className="grid grid-cols-2 gap-3 rounded-xl border border-[#ECEDF2] bg-[#F8F9FB] p-4">
                      <div>
                        <dt className="text-[#5B606B]">Vehicle unit</dt>
                        <dd className="mt-0.5 font-bold text-[#1C1F26]">
                          {receiptVehicle
                            ? `${receiptVehicle.brand} ${receiptVehicle.model} (${receiptVehicle.year})`
                            : `Vehicle #${receiptRes.vehicleId}`}
                        </dd>
                        {receiptVehicle?.plateNumber && (
                          <dd className="font-mono-num text-[11px] text-[#5B606B]">
                            Plate: {receiptVehicle.plateNumber}
                          </dd>
                        )}
                      </div>
                      <div>
                        <dt className="text-[#5B606B]">Pickup &amp; return hub</dt>
                        <dd className="mt-0.5 font-semibold text-[#1C1F26]">
                          {receiptRes.pickupHub}
                        </dd>
                      </div>
                      <div className="col-span-2">
                        <dt className="text-[#5B606B]">Rental schedule</dt>
                        <dd className="font-mono-num mt-0.5 font-semibold text-[#1C1F26]">
                          {receiptRes.start} → {receiptRes.end} ({tripDays}{' '}
                          {tripDays === 1 ? 'day' : 'days'})
                        </dd>
                      </div>
                    </dl>

                    {/* Itemized Fare Summary */}
                    <div className="overflow-hidden rounded-xl border border-[#E2E5EC]">
                      <table className="w-full border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-[#ECEDF2] bg-[#F8F9FB] text-[#5B606B]">
                            <th className="px-4 py-2 text-left font-semibold">Charge description</th>
                            <th className="px-4 py-2 text-right font-semibold">Amount</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#ECEDF2]">
                          <tr>
                            <td className="px-4 py-2.5">
                              Vehicle rental ({formatPeso(dailyRateDerived)} × {tripDays}{' '}
                              {tripDays === 1 ? 'day' : 'days'})
                            </td>
                            <td className="font-mono-num px-4 py-2.5 text-right font-medium tabular-nums">
                              {formatPeso(vehicleRentalSubtotal)}
                            </td>
                          </tr>
                          {receiptRes.withDriver && receiptRes.driverFeeTotal > 0 && (
                            <tr>
                              <td className="px-4 py-2.5">
                                Assigned chauffeur service ({tripDays}{' '}
                                {tripDays === 1 ? 'day' : 'days'})
                              </td>
                              <td className="font-mono-num px-4 py-2.5 text-right font-medium tabular-nums">
                                {formatPeso(receiptRes.driverFeeTotal)}
                              </td>
                            </tr>
                          )}
                          <tr className="bg-[#F8F6FF]">
                            <td className="px-4 py-3 font-bold text-[#1C1F26]">
                              Total reservation amount
                            </td>
                            <td className="font-mono-num px-4 py-3 text-right text-sm font-extrabold text-[#6B47E9] tabular-nums">
                              {formatPeso(receiptRes.total)}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {(receiptRes.status === 'Rejected' || receiptRes.status === 'Cancelled') && (
                      <div className="rounded-xl border border-[#F2C6C2] bg-[#FEF2F2] p-4 text-xs text-[#991B1B]">
                        <p className="font-bold">
                          {receiptRes.status === 'Cancelled'
                            ? 'Reservation Cancellation Reason'
                            : 'Reservation Decline Notice'}
                        </p>
                        <p className="mt-1 leading-relaxed">
                          {receiptRes.rejectionReason ||
                            receiptRes.adminNote ||
                            (receiptRes.status === 'Cancelled'
                              ? 'Cancelled by the renter.'
                              : 'Declined by the car owner.')}
                        </p>
                      </div>
                    )}

                    {receiptPayment ? (
                      <div className="rounded-xl border border-[#E2E5EC] p-4 space-y-2.5">
                        <div className="flex items-center justify-between border-b border-[#ECEDF2] pb-2">
                          <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                            Payment &amp; Refund Ledger
                          </h3>
                          <span className={`font-semibold ${statusTone(receiptPayment.status)}`}>
                            {receiptPayment.status}
                          </span>
                        </div>
                        <dl className="grid grid-cols-2 gap-2.5">
                          <div>
                            <dt className="text-[#5B606B]">Method &amp; sender</dt>
                            <dd className="font-semibold text-[#1C1F26]">
                              {receiptPayment.method}
                              {receiptPayment.accountName
                                ? ` · ${receiptPayment.accountName}`
                                : ''}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[#5B606B]">Reference number</dt>
                            <dd className="font-mono-num font-semibold text-[#1C1F26]">
                              {receiptPayment.ref}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[#5B606B]">Amount submitted</dt>
                            <dd className="font-mono-num font-semibold text-[#1C1F26]">
                              {formatPeso(receiptPayment.amount)}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[#5B606B]">Date submitted</dt>
                            <dd className="font-mono-num text-[#1C1F26]">
                              {receiptPayment.submittedAt}
                            </dd>
                          </div>
                        </dl>

                        {receiptPayment.rejectionReason && (
                          <div className="rounded-lg border border-[#F2C6C2] bg-[#FEF2F2] px-3 py-2 text-[#991B1B]">
                            <strong>Payment rejection reason:</strong>{' '}
                            {receiptPayment.rejectionReason}
                          </div>
                        )}

                        {receiptPayment.refundStatus === 'Refunded' && (
                          <div className="rounded-lg border border-[#D8CEF9] bg-[#F6F3FF] px-3.5 py-2.5 text-[#4C1D95]">
                            <p className="flex items-center gap-1.5 font-bold text-[#5935D6]">
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>Automatic Full Refund Issued</span>
                            </p>
                            <p className="mt-1 tabular-nums">
                              Refunded:{' '}
                              <strong>
                                {formatPeso(
                                  receiptPayment.refundAmount ?? receiptPayment.amount,
                                )}
                              </strong>{' '}
                              · Ref:{' '}
                              <span className="font-mono-num font-semibold">
                                {receiptPayment.refundRef}
                              </span>{' '}
                              · Date:{' '}
                              <span className="font-mono-num">
                                {receiptPayment.refundedAt}
                              </span>
                            </p>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="rounded-xl border border-[#ECEDF2] bg-[#F8F9FB] p-4 text-[#5B606B]">
                        No payment proof has been submitted for this reservation yet.
                      </div>
                    )}

                    {/* Official Receipt Footer */}
                    <div className="border-t border-dashed border-[#D5D8DE] pt-3 text-center text-[11px] text-[#5B606B] space-y-1">
                      <p className="font-semibold text-[#1C1F26]">
                        VeloRent Car Rental Operations · Metro Manila, Philippines
                      </p>
                      <p>
                        Digital transaction receipt · Verified via VeloRent Portal ({receiptCode})
                        {receiptPayment?.webhookVerified && receiptPayment.webhookEventId
                          ? ` · Webhook ${receiptPayment.webhookEventId}`
                          : ''}
                      </p>
                      <p className="text-[10px] text-[#7B8190]">
                        Note: Official BIR-registered Sales Invoice / OR is issued directly by the partner vehicle dealer upon trip settlement. Support: support@velorent.ph
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="no-print flex flex-wrap items-center justify-end gap-2 border-t border-[#ECEDF2] bg-[#F8F9FB] px-6 py-3.5">
                {receiptRes.status === 'Rejected' && (
                  <button
                    type="button"
                    onClick={() => {
                      setReceiptResId(null);
                      onNavigate('/');
                    }}
                    className="mr-auto h-9 rounded-lg bg-[#6B47E9] px-4 text-xs font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
                  >
                    Browse similar vehicles
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#6B47E9] px-4 text-xs font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print / Save PDF receipt</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReceiptResId(null)}
                  className="h-9 rounded-lg border border-[#D5D8DE] bg-white px-4 text-xs font-semibold text-[#1C1F26] cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Renter Cancellation Modal (Preset Options + Custom Text) */}
      {cancelTargetRes && (() => {
        const cancelVeh = vehicles.find((v) => v.id === cancelTargetRes.vehicleId);
        const cancelPay = payments.find((p) => p.resId === cancelTargetRes.id);
        const hasActivePayment =
          cancelPay && cancelPay.status !== 'Refunded' && cancelPay.status !== 'Rejected';

        const handleConfirmCancel = async (e: React.FormEvent) => {
          e.preventDefault();
          if (cancelBusy) return;
          setCancelError('');

          const typed = cancelDetails.trim();
          if (cancelPreset === 'Other' && !typed) {
            setCancelError('Please type your cancellation reason.');
            return;
          }
          const finalReason =
            cancelPreset === 'Other'
              ? typed
              : typed
              ? `${cancelPreset} — ${typed}`
              : cancelPreset;

          if (!finalReason.trim()) {
            setCancelError('Please select or enter a cancellation reason.');
            return;
          }

          setCancelBusy(true);
          try {
            await onCancelReservation(cancelTargetRes.id, finalReason.trim());
            setCancelTargetRes(null);
            setCancelDetails('');
          } catch (err) {
            setCancelError(
              err instanceof Error
                ? err.message
                : 'Unable to submit cancellation request right now.',
            );
          } finally {
            setCancelBusy(false);
          }
        };

        return (
          <div
            role="dialog"
            aria-modal="true"
            onClick={() => !cancelBusy && setCancelTargetRes(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-4 py-6"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#E2E5EC] bg-white shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3 border-b border-[#ECEDF2] px-6 py-4">
                <div>
                  <p className="text-xs font-semibold text-[#B3261E]">Request cancellation</p>
                  <h2 className="font-display mt-0.5 text-lg font-extrabold text-[#1C1F26]">
                    Reservation #{cancelTargetRes.id}
                    {cancelVeh ? ` · ${cancelVeh.brand} ${cancelVeh.model}` : ''}
                  </h2>
                </div>
                <button
                  type="button"
                  disabled={cancelBusy}
                  onClick={() => setCancelTargetRes(null)}
                  aria-label="Close cancellation dialog"
                  className="rounded-lg p-1.5 text-[#5B606B] hover:bg-[#F4F5F7] hover:text-[#1C1F26] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={(e) => void handleConfirmCancel(e)} className="space-y-4 px-6 py-5 text-xs">
                <p className="text-[#4A4F5A] leading-relaxed">
                  Please choose a reason for requesting cancellation of your rental ({cancelTargetRes.start} to{' '}
                  {cancelTargetRes.end}). The car owner will review your request before finalizing.
                </p>

                <div>
                  <p className="mb-2 font-semibold text-[#1C1F26]">Select a reason</p>
                  <div className="flex flex-wrap gap-2">
                    {CANCEL_PRESET_REASONS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setCancelPreset(preset);
                          setCancelError('');
                        }}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                          cancelPreset === preset
                            ? 'border-[#B3261E] bg-[#B3261E] text-white'
                            : 'border-[#D5D8DE] bg-white text-[#1C1F26] hover:bg-[#F8F9FB]'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="renter-cancel-details" className="mb-1.5 block font-semibold text-[#1C1F26]">
                    {cancelPreset === 'Other'
                      ? 'Write your reason (required)'
                      : 'Additional details (optional)'}
                  </label>
                  <textarea
                    id="renter-cancel-details"
                    rows={3}
                    value={cancelDetails}
                    onChange={(e) => setCancelDetails(e.target.value)}
                    placeholder="Type more context or notes for the car owner..."
                    className="w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] p-3 text-xs text-[#1C1F26]"
                  />
                </div>

                {hasActivePayment && (
                  <div className="flex items-start gap-2 rounded-xl border border-[#D8CEF9] bg-[#F6F3FF] p-3 text-[#4C1D95]">
                    <RotateCcw className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6B47E9]" />
                    <span>
                      Once the owner approves your cancellation request, your payment ({formatPeso(cancelPay.amount)}) will automatically be marked as <strong>Refunded</strong>.
                    </span>
                  </div>
                )}

                {cancelError && (
                  <p role="alert" className="font-medium text-[#B3261E]">
                    {cancelError}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#ECEDF2] pt-4">
                  <button
                    type="button"
                    disabled={cancelBusy}
                    onClick={() => setCancelTargetRes(null)}
                    className="h-9 rounded-lg border border-[#D5D8DE] bg-white px-4 font-semibold text-[#1C1F26] cursor-pointer"
                  >
                    Keep booking
                  </button>
                  <button
                    type="submit"
                    disabled={cancelBusy}
                    className="h-9 rounded-lg bg-[#B3261E] px-4 font-semibold text-white hover:bg-[#991B1B] disabled:opacity-60 cursor-pointer"
                  >
                    {cancelBusy ? 'Submitting...' : 'Submit cancellation request'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* Rental Agreement E-Signature & Printable Contract Modal */}
      {agreementResId !== null && user && (() => {
        const agrRes = myReservations.find((r) => r.id === agreementResId);
        if (!agrRes) return null;
        const agrVeh = vehicles.find((v) => v.id === agrRes.vehicleId);
        const existingAgr = agreements.find((a) => a.reservationId === agrRes.id) || null;
        const contractText =
          existingAgr?.agreementText ||
          [
            'VELORENT METRO MANILA — PILOT VEHICLE RENTAL AGREEMENT (TEMPLATE v1.0-PILOT)',
            `Agreement Reference: VR-AGR-${agrRes.id}`,
            '',
            `1. PARTIES: Entered between the Partner Vehicle Owner/Dealer ("Lessor") and Renter "${user.first} ${user.last}" (Email: ${user.email}, LTO License: ${user.license || 'Pending'}, Contact: ${user.phone}) ("Lessee").`,
            `2. VEHICLE: ${agrVeh ? `${agrVeh.year} ${agrVeh.brand} ${agrVeh.model} (${agrVeh.plateNumber})` : `Vehicle #${agrRes.vehicleId}`}, Pickup Hub: ${agrRes.pickupHub}.`,
            `3. RENTAL TERM & RATES: Pickup ${agrRes.start} through Return ${agrRes.end}. Service Option: ${agrRes.withDriver ? 'With Driver' : 'Self-Drive'}. Total Agreed Rental Fee: ${formatPeso(agrRes.total)}.`,
            '4. ELIGIBILITY & HANDOVER: Renter must maintain Verified LTO driver’s license and government ID status prior to key handover. Subleasing or unauthorized drivers are prohibited.',
            '5. CONDITION, FUEL & RETURNS: Vehicle condition and fuel level are recorded at Check-Out and Check-In. Lessee covers traffic fines, tolls, late return fees, and trip-related damage.',
            '6. DATA PRIVACY (RA 10173): Personal and verification records are processed solely for rental verification and booking safety. Support & DPO: support@velorent.ph / dpo@velorent.ph.',
          ].join('\n');

        return (
          <div
            role="dialog"
            aria-modal="true"
            onClick={() => setAgreementResId(null)}
            className="receipt-print-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-4 py-6"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="receipt-print-shell flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#D5D8DE] bg-white shadow-2xl"
            >
              <div className="no-print flex items-center justify-between border-b border-[#ECEDF2] bg-[#F8F9FB] px-5 py-3 text-xs">
                <span className="font-semibold text-[#1C1F26]">
                  Rental Agreement · Reservation #{agrRes.id}
                </span>
                <button
                  type="button"
                  onClick={() => setAgreementResId(null)}
                  className="rounded-lg p-1 text-[#5B606B] hover:bg-[#ECEDF2] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6">
                <div id="velorent-printable-agreement" className="space-y-4 text-xs text-[#1C1F26]">
                  <div className="border-b-2 border-[#6B47E9] pb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-display text-lg font-extrabold">VeloRent Vehicle Rental Agreement</p>
                      <p className="text-[11px] text-[#5B606B]">
                        Agreement VR-AGR-{agrRes.id} · Template {existingAgr?.templateVersion || 'v1.0-pilot'}
                      </p>
                    </div>
                    <span
                      className={`font-semibold ${
                        existingAgr ? 'text-[#1E6B34]' : 'text-[#B45309]'
                      }`}
                    >
                      {existingAgr ? 'Signed & Timestamped' : 'Awaiting Renter E-Signature'}
                    </span>
                  </div>

                  <pre className="whitespace-pre-wrap rounded-xl border border-[#E2E5EC] bg-[#F8F9FB] p-4 font-sans text-xs leading-relaxed text-[#2F3440]">
                    {contractText}
                  </pre>

                  {existingAgr ? (
                    <div className="rounded-xl border border-[#B7DFC2] bg-[#F4FBF6] p-4 space-y-1">
                      <p className="font-bold text-[#1E6B34]">Electronic Signature Captured</p>
                      <p>
                        Signed by: <strong className="font-display">{existingAgr.signatureData}</strong> ({existingAgr.signerName})
                      </p>
                      <p className="font-mono-num text-[11px] text-[#5B606B]">
                        Timestamp: {new Date(existingAgr.signedAt).toLocaleString()}
                      </p>
                    </div>
                  ) : onSignRentalAgreement ? (
                    <div className="no-print rounded-xl border border-[#D8CEF9] bg-[#FAF8FF] p-4 space-y-3">
                      <p className="font-bold text-[#1C1F26]">E-Sign Rental Agreement</p>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-[#5B606B]">
                          Type your full legal name as electronic signature
                        </label>
                        <input
                          type="text"
                          value={sigName}
                          onChange={(e) => setSigName(e.target.value)}
                          placeholder={`${user.first} ${user.last}`}
                          className="h-9 w-full rounded-lg border border-[#D5D8DE] bg-white px-3 text-xs"
                        />
                      </div>
                      <label className="flex items-start gap-2 text-xs text-[#4A4F5A] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sigAccepted}
                          onChange={(e) => setSigAccepted(e.target.checked)}
                          className="mt-0.5 h-4 w-4 accent-[#6B47E9]"
                        />
                        <span>
                          I have read and agree to the Vehicle Rental Agreement terms, fuel/condition policy, and RA 10173 privacy terms.
                        </span>
                      </label>
                      {sigErr && <p className="text-xs text-[#B3261E]">{sigErr}</p>}
                      <button
                        type="button"
                        disabled={sigBusy || !sigAccepted || sigName.trim().length < 2}
                        onClick={async () => {
                          setSigErr('');
                          setSigBusy(true);
                          try {
                            await onSignRentalAgreement({
                              reservationId: agrRes.id,
                              signatureName: sigName.trim(),
                              accepted: true,
                            });
                          } catch (err) {
                            setSigErr(err instanceof Error ? err.message : 'Unable to save e-signature.');
                          } finally {
                            setSigBusy(false);
                          }
                        }}
                        className="h-9 rounded-lg bg-[#6B47E9] px-4 text-xs font-semibold text-white hover:bg-[#5935D6] disabled:opacity-50 cursor-pointer"
                      >
                        {sigBusy ? 'Signing...' : 'Confirm & E-sign Agreement'}
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="no-print flex flex-wrap items-center justify-end gap-2 border-t border-[#ECEDF2] bg-[#F8F9FB] px-6 py-3.5">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1C1F26] px-4 text-xs font-semibold text-white hover:bg-[#2F3440] cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print / Save PDF Contract</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAgreementResId(null)}
                  className="h-9 rounded-lg border border-[#D5D8DE] bg-white px-4 text-xs font-semibold text-[#1C1F26] cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      <Footer onNavigate={onNavigate} />
    </div>
  );
}
