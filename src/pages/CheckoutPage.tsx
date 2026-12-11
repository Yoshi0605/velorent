import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FileText,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import { isAdminRole, Payment, PaymentMethod, Reservation, User, Vehicle } from '../types';
import {
  ACTIVE_RESERVATION_STATUSES,
  countDays,
  formatPeso,
} from '../utils/rentalHelpers';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { VehicleMedia } from '../components/VehicleMedia';
import { PolicyModal, PolicyTab } from '../components/PolicyModal';
import { compressImageFile } from '../utils/compressImage';

interface CheckoutPageProps {
  reservationId: number;
  user: User | null;
  vehicles: Vehicle[];
  reservations: Reservation[];
  payments: Payment[];
  onNavigate: (path: string) => void;
  onLogout: () => void;
  onSubmitPayment: (payload: {
    resId: number;
    method: PaymentMethod;
    accountName: string;
    accountNumber: string;
    ref: string;
    proofName?: string;
    proofDataUrl?: string;
  }) => Promise<void>;
}

const METHOD_INSTRUCTIONS: Record<PaymentMethod, string> = {
  'E-wallet':
    'Send your total rental amount via GCash (0917-555-8800 · VeloRent Hub) or Maya (0918-555-8800), then enter your reference number and upload your receipt screenshot below.',
  'Bank transfer':
    'Transfer via InstaPay/PESONet to BPI Account 4029-1182-04 (VeloRent Mobility Services) and attach your confirmation slip below.',
  'Credit/Debit Card':
    'Enter the cardholder name, last 4 digits of the card, and your external payment authorization reference below for owner record logging.',
};

export function CheckoutPage({
  reservationId,
  user,
  vehicles,
  reservations,
  payments,
  onNavigate,
  onLogout,
  onSubmitPayment,
}: CheckoutPageProps) {
  const reservation = reservations.find((r) => r.id === reservationId);
  const existingPayment = reservation
    ? payments.find((p) => p.resId === reservation.id)
    : undefined;
  const vehicle = reservation
    ? vehicles.find((v) => v.id === reservation.vehicleId)
    : undefined;

  const [method, setMethod] = useState<PaymentMethod>(
    existingPayment?.method || 'E-wallet',
  );
  const [accountName, setAccountName] = useState(
    existingPayment?.accountName || (user ? `${user.first} ${user.last}` : ''),
  );
  const [accountNumber, setAccountNumber] = useState(
    existingPayment?.accountNumber || user?.phone || '',
  );
  const [refCode, setRefCode] = useState(existingPayment?.ref || '');
  const [proofName, setProofName] = useState(existingPayment?.proofName || '');
  const [proofDataUrl, setProofDataUrl] = useState<string | undefined>(
    existingPayment?.proofDataUrl,
  );
  const [agreed, setAgreed] = useState(false);
  const [policyOpen, setPolicyOpen] = useState(false);
  const [policyTab, setPolicyTab] = useState<PolicyTab>('payment');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!user) return;
    setAccountName((prev) => prev || `${user.first} ${user.last}`.trim());
    setAccountNumber((prev) => prev || user.phone || '');
  }, [user]);

  useEffect(() => {
    if (!existingPayment || submitted) return;
    setMethod(existingPayment.method || 'E-wallet');
    if (existingPayment.accountName) {
      setAccountName((prev) => prev || existingPayment.accountName || '');
    }
    if (existingPayment.accountNumber) {
      setAccountNumber((prev) => prev || existingPayment.accountNumber || '');
    }
    if (existingPayment.ref) {
      setRefCode((prev) => prev || existingPayment.ref || '');
    }
    if (existingPayment.proofName) {
      setProofName((prev) => prev || existingPayment.proofName || '');
    }
    if (existingPayment.proofDataUrl) {
      setProofDataUrl((prev) => prev || existingPayment.proofDataUrl);
    }
  }, [existingPayment, submitted]);

  const isAuthorizedReservation =
    Boolean(user && reservation) &&
    (reservation!.userId === user!.id || isAdminRole(user!.role));

  if (!user || !reservation || !vehicle || !isAuthorizedReservation) {
    return (
      <div className="min-h-screen bg-[#F3F4F6] text-[#1C1F26]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <Navbar user={user} currentPath="/bookings" onNavigate={onNavigate} onLogout={onLogout} />
          <div className="mx-auto mt-12 max-w-md rounded-2xl border border-[#E2E5EC] bg-white p-8 text-center">
            <h1 className="font-display text-xl font-bold">Reservation not found</h1>
            <p className="mt-2 text-sm text-[#5B606B]">
              Log in or return to your bookings list to review your payment details.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('/bookings')}
              className="mt-5 h-10 rounded-lg bg-[#6B47E9] px-5 text-sm font-semibold text-white cursor-pointer"
            >
              Go to My bookings
            </button>
          </div>
        </div>
      </div>
    );
  }

  const days = countDays(reservation.start, reservation.end);
  const baseSubtotal = days * vehicle.rate;

  const hasOverlappingOtherReservation = reservations.some(
    (r) =>
      r.id !== reservation.id &&
      r.vehicleId === reservation.vehicleId &&
      (ACTIVE_RESERVATION_STATUSES as readonly string[]).includes(r.status) &&
      reservation.start <= r.end &&
      r.start <= reservation.end,
  );
  const hasBlockedDatesConflict = vehicle.blocked.some(
    (d) => d >= reservation.start && d <= reservation.end,
  );
  const hasScheduleConflict =
    vehicle.available !== 'Available' ||
    hasOverlappingOtherReservation ||
    hasBlockedDatesConflict;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg('');
    const compressed = await compressImageFile(file, {
      maxDimension: 1080,
      quality: 0.78,
    });
    if (compressed.length > 340000) {
      setErrorMsg(
        'Selected attachment is too large for cloud sync. Please upload a screenshot image (PNG/JPG) under 250 KB.',
      );
      return;
    }
    setProofName(file.name);
    setProofDataUrl(compressed);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg('');

    if (hasScheduleConflict) {
      setErrorMsg(
        'Selected reservation dates now overlap with another active booking or owner-blocked schedule. Payments cannot proceed.',
      );
      return;
    }
    if (!accountName.trim()) {
      setErrorMsg('Please enter the sender / account name.');
      return;
    }
    if (!accountNumber.trim()) {
      setErrorMsg('Please enter your mobile or account number.');
      return;
    }
    if (!refCode.trim()) {
      setErrorMsg('Please enter your payment reference number.');
      return;
    }
    if (!agreed) {
      setErrorMsg('Please accept the rental policies and payment terms.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmitPayment({
        resId: reservation.id,
        method,
        accountName: accountName.trim(),
        accountNumber: accountNumber.trim(),
        ref: refCode.trim(),
        proofName: proofName || `${method.toLowerCase().replace(/\s+/g, '_')}_proof.png`,
        proofDataUrl,
      });
      setSubmitted(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not submit payment proof. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const isTerminalReservation = ['Rejected', 'Cancelled', 'Completed', 'Cancel Requested'].includes(
    reservation.status,
  );
  const isVerifiedPayment = existingPayment?.status === 'Verified';

  return (
    <div className="min-h-screen bg-[#F3F4F6] text-[#1C1F26]">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Navbar user={user} currentPath="/bookings" onNavigate={onNavigate} onLogout={onLogout} />

        {/* Wireframe Page 5 Stepper */}
        <div className="mt-6 flex flex-wrap items-center gap-3 text-xs font-semibold">
          <span className="text-[#1E6B34]">1. Select dates ✓</span>
          <span aria-hidden="true" className="text-[#9CA3AF]">→</span>
          <span className={submitted || isVerifiedPayment ? 'text-[#1E6B34]' : 'text-[#6B47E9]'}>
            2. Review and pay {submitted || isVerifiedPayment ? '✓' : ''}
          </span>
          <span aria-hidden="true" className="text-[#9CA3AF]">→</span>
          <span className={isVerifiedPayment ? 'text-[#1E6B34]' : submitted ? 'text-[#6B47E9]' : 'text-[#5B606B]'}>
            3. Owner verification {isVerifiedPayment ? '✓' : ''}
          </span>
          <span aria-hidden="true" className="text-[#9CA3AF]">→</span>
          <span className={isVerifiedPayment ? 'text-[#1E6B34]' : 'text-[#5B606B]'}>
            4. Confirmed
          </span>
        </div>

        <h1 className="font-display mt-3 text-3xl font-extrabold tracking-tight text-[#1C1F26]">
          Review and pay
        </h1>

        {isTerminalReservation && !submitted ? (
          <div className="mt-6 rounded-2xl border border-[#E2E5EC] bg-white p-8">
            <h2 className="font-display text-xl font-bold text-[#1C1F26]">
              {reservation.status === 'Cancel Requested'
                ? `Cancellation request pending for Reservation #${reservation.id}`
                : `Reservation #${reservation.id} is ${reservation.status.toLowerCase()}`}
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#4A4F5A]">
              {reservation.status === 'Cancel Requested'
                ? 'Payments cannot be submitted while your cancellation request is awaiting approval from the car owner. Check updates in My bookings.'
                : `Payments can no longer be submitted for a ${reservation.status.toLowerCase()} reservation. Review your booking summary or refund record in My bookings.`}
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => onNavigate(`/bookings?receipt=${reservation.id}`)}
                className="h-10 rounded-lg bg-[#6B47E9] px-5 text-sm font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
              >
                View booking receipt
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
        ) : isVerifiedPayment && !submitted ? (
          <div className="mt-6 rounded-2xl border border-[#B7DFC2] bg-white p-8">
            <div className="flex items-start gap-4">
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-[#1E6B34]" />
              <div>
                <h2 className="font-display text-xl font-bold text-[#1C1F26]">
                  Payment already verified
                </h2>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#4A4F5A]">
                  Your {existingPayment.method} payment (Ref{' '}
                  <strong className="font-mono-num text-[#1C1F26]">{existingPayment.ref}</strong>) for booking{' '}
                  <strong className="font-mono-num">#{reservation.id}</strong> has already been verified.
                </p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigate(`/bookings?receipt=${reservation.id}`)}
                    className="h-10 rounded-lg bg-[#6B47E9] px-5 text-sm font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
                  >
                    Open verified receipt
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('/')}
                    className="h-10 rounded-lg border border-[#D5D8DE] bg-white px-5 text-sm font-semibold text-[#1C1F26] cursor-pointer"
                  >
                    Browse more vehicles
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : submitted ? (
          <div className="mt-6 rounded-2xl border border-[#B7DFC2] bg-white p-8">
            <div className="flex items-start gap-4">
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-[#1E6B34]" />
              <div>
                <h2 className="font-display text-xl font-bold text-[#1C1F26]">
                  Payment proof submitted for verification
                </h2>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#4A4F5A]">
                  Your reference <strong className="font-mono-num text-[#1C1F26]">{refCode}</strong> ({method}) for booking <strong className="font-mono-num">#{reservation.id}</strong> has been logged. The car owner will review your proof and update your reservation status.
                </p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigate(`/bookings?receipt=${reservation.id}`)}
                    className="h-10 rounded-lg bg-[#6B47E9] px-5 text-sm font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
                  >
                    Track in My bookings
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('/')}
                    className="h-10 rounded-lg border border-[#D5D8DE] bg-white px-5 text-sm font-semibold text-[#1C1F26] cursor-pointer"
                  >
                    Browse more vehicles
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[1.4fr_1fr] lg:items-start">
            {/* Left Payment Form matching Wireframe Page 5 */}
            <form
              onSubmit={handleSubmit}
              noValidate
              className="rounded-2xl border border-[#E2E5EC] bg-white p-6"
            >
              {hasScheduleConflict && (
                <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-[#F2C6C2] bg-[#FEF2F2] p-3.5 text-xs text-[#991B1B]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B3261E]" />
                  <div>
                    <p className="font-bold">Schedule conflict detected</p>
                    <p className="mt-0.5 leading-relaxed">
                      These reservation dates ({reservation.start} to {reservation.end}) overlap
                      with another active reservation or unavailable dates for this vehicle.
                      Payment cannot be submitted—please cancel this request and pick new dates.
                    </p>
                  </div>
                </div>
              )}
              {existingPayment && existingPayment.status === 'Pending' && (
                <div className="mb-4 rounded-xl border border-[#F3D8A8] bg-[#FFFBEB] p-3 text-xs text-[#78350F]">
                  Payment proof <strong className="font-mono-num">{existingPayment.ref}</strong> is currently Pending review. Submitting below replaces your pending payment details.
                </div>
              )}
              <h2 className="font-display text-lg font-bold text-[#1C1F26]">
                Payment method
              </h2>
              <p className="mt-1 text-xs text-[#5B606B]">Choose one</p>

              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                {(['E-wallet', 'Bank transfer', 'Credit/Debit Card'] as PaymentMethod[]).map(
                  (opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setMethod(opt)}
                      className={`flex h-11 items-center justify-center rounded-xl border px-3 text-sm font-semibold transition-colors cursor-pointer ${
                        method === opt
                          ? 'border-[#6B47E9] bg-[#F5F2FF] text-[#6B47E9]'
                          : 'border-[#D5D8DE] bg-white text-[#1C1F26] hover:bg-[#F8F9FB]'
                      }`}
                    >
                      {opt === 'Credit/Debit Card' ? 'Card' : opt}
                    </button>
                  ),
                )}
              </div>

              <div className="mt-4 rounded-xl border border-dashed border-[#C7BDF8] bg-[#FAF8FF] p-4 text-xs leading-relaxed text-[#4A4F5A]">
                {METHOD_INSTRUCTIONS[method]}
              </div>

              <div className="mt-5 space-y-4">
                <div>
                  <label htmlFor="pay-name" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                    Account name
                  </label>
                  <input
                    id="pay-name"
                    type="text"
                    value={accountName}
                    onChange={(e) => setAccountName(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="pay-num" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                    Account / mobile number
                  </label>
                  <input
                    id="pay-num"
                    type="text"
                    placeholder="e.g. 0917 555 0101 or last 4 digits"
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="pay-ref" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                      Reference number
                    </label>
                    <input
                      id="pay-ref"
                      type="text"
                      placeholder="e.g. GC-9920184"
                      value={refCode}
                      onChange={(e) => setRefCode(e.target.value)}
                      className="font-mono-num h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="pay-amt" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                      Amount paid
                    </label>
                    <input
                      id="pay-amt"
                      disabled
                      value={formatPeso(reservation.total)}
                      className="font-mono-num h-10 w-full rounded-lg border border-[#E2E5EC] bg-[#ECEDF2] px-3 text-sm font-semibold text-[#1C1F26]"
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-dashed border-[#C5C9D6] bg-[#F8F9FB] p-4">
                  <label className="flex cursor-pointer flex-col items-center gap-2 text-center">
                    <UploadCloud className="h-5 w-5 text-[#6B47E9]" />
                    <span className="text-xs font-semibold text-[#1C1F26]">
                      {proofName
                        ? `Attached: ${proofName}`
                        : 'Upload proof of payment (image or PDF screenshot)'}
                    </span>
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      onChange={handleFileChange}
                      className="sr-only"
                    />
                    <span className="rounded-lg border border-[#D5D8DE] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C1F26]">
                      Choose file
                    </span>
                  </label>
                </div>

                {/* Rental Policy & Payment Terms summary inside Payment tab */}
                <div className="rounded-xl border border-[#E2E5EC] bg-[#F8F9FB] p-4 text-xs text-[#4A4F5A] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-bold text-[#1C1F26]">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#6B47E9]" />
                      Rental Policy &amp; Payment Terms
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setPolicyTab('payment');
                        setPolicyOpen(true);
                      }}
                      className="inline-flex items-center gap-1 font-semibold text-[#6B47E9] hover:underline cursor-pointer"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Read full terms
                    </button>
                  </div>
                  <ul className="list-disc pl-4 space-y-1 text-[11px] text-[#5B606B]">
                    <li>
                      Submitted payments stay <strong>Pending</strong> until verified by the car owner against your reference number.
                    </li>
                    <li>
                      If your reservation or payment is rejected, a clear reason and <strong>automatic full refund record</strong> will appear in My bookings.
                    </li>
                    <li>
                      Vehicles require a verified LTO license on file before key handoff at the pickup hub.
                    </li>
                  </ul>
                </div>

                <div className="flex items-start gap-2.5 text-xs text-[#4A4F5A]">
                  <input
                    id="pay-agree"
                    type="checkbox"
                    checked={agreed}
                    onChange={(e) => setAgreed(e.target.checked)}
                    className="mt-0.5 h-4 w-4 cursor-pointer accent-[#6B47E9]"
                  />
                  <span className="leading-relaxed">
                    <label htmlFor="pay-agree" className="cursor-pointer">
                      I accept the{' '}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setPolicyTab('rental');
                        setPolicyOpen(true);
                      }}
                      className="font-semibold text-[#6B47E9] underline-offset-2 hover:underline cursor-pointer"
                    >
                      VeloRent Rental Policies
                    </button>
                    ,{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setPolicyTab('payment');
                        setPolicyOpen(true);
                      }}
                      className="font-semibold text-[#6B47E9] underline-offset-2 hover:underline cursor-pointer"
                    >
                      Payment &amp; Refund Terms
                    </button>
                    , and{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setPolicyTab('privacy');
                        setPolicyOpen(true);
                      }}
                      className="font-semibold text-[#6B47E9] underline-offset-2 hover:underline cursor-pointer"
                    >
                      Data Privacy Notice (RA 10173)
                    </button>
                    .
                  </span>
                </div>

                {errorMsg && (
                  <p role="alert" className="text-xs font-medium text-[#B3261E]">
                    {errorMsg}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => onNavigate(`/vehicle/${vehicle.id}`)}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#D5D8DE] bg-white px-4 text-sm font-semibold text-[#1C1F26] cursor-pointer"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || hasScheduleConflict}
                    className="h-10 rounded-lg bg-[#6B47E9] px-6 text-sm font-semibold text-white hover:bg-[#5935D6] disabled:opacity-60 cursor-pointer"
                  >
                    {submitting ? 'Submitting payment...' : 'Submit payment'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('/bookings')}
                    className="ml-auto text-xs font-semibold text-[#5B606B] hover:text-[#1C1F26] cursor-pointer"
                  >
                    Pay later in My bookings
                  </button>
                </div>
              </div>
            </form>

            {/* Right Rental Summary Card */}
            <aside className="rounded-2xl border border-[#E2E5EC] bg-white p-6">
              <h2 className="font-display text-lg font-bold text-[#1C1F26]">
                Rental summary
              </h2>
              <div className="mt-4 overflow-hidden rounded-xl border border-[#ECEDF2]">
                <VehicleMedia
                  src={vehicle.imageUrl}
                  alt={`${vehicle.brand} ${vehicle.model}`}
                  brand={vehicle.brand}
                  model={vehicle.model}
                  type={vehicle.type}
                  className="h-40 w-full"
                />
              </div>

              <h3 className="font-display mt-4 text-base font-bold text-[#1C1F26]">
                {vehicle.brand} {vehicle.model} ({vehicle.year})
              </h3>
              <p className="mt-1 text-xs text-[#5B606B]">
                Pickup hub: {reservation.pickupHub}
              </p>

              <dl className="mt-4 space-y-2.5 border-t border-[#ECEDF2] pt-4 text-sm">
                <div className="flex justify-between">
                  <dt className="text-[#5B606B]">Pick-up</dt>
                  <dd className="font-mono-num font-medium">{reservation.start}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#5B606B]">Return</dt>
                  <dd className="font-mono-num font-medium">{reservation.end}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#5B606B]">
                    {formatPeso(vehicle.rate)} × {days} {days === 1 ? 'day' : 'days'}
                  </dt>
                  <dd className="font-medium tabular-nums">{formatPeso(baseSubtotal)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#5B606B]">
                    {reservation.withDriver ? 'Chauffeur service' : 'Self-drive'}
                  </dt>
                  <dd className="font-medium tabular-nums">
                    {formatPeso(reservation.driverFeeTotal)}
                  </dd>
                </div>
                <div className="flex justify-between border-t border-[#ECEDF2] pt-3 text-base font-bold text-[#1C1F26]">
                  <dt>Total</dt>
                  <dd className="tabular-nums">{formatPeso(reservation.total)}</dd>
                </div>
              </dl>
            </aside>
          </div>
        )}
      </div>

      <PolicyModal
        open={policyOpen}
        activeTab={policyTab}
        onTabChange={setPolicyTab}
        onClose={() => setPolicyOpen(false)}
        onAccept={() => setAgreed(true)}
        showPaymentTerms
      />

      <Footer onNavigate={onNavigate} />
    </div>
  );
}
