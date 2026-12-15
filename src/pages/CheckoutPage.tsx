import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  FileSignature,
  FileText,
  Landmark,
  ShieldCheck,
  Smartphone,
  UploadCloud,
} from 'lucide-react';
import {
  isAdminRole,
  Payment,
  PaymentMethod,
  RentalAgreement,
  Reservation,
  User,
  Vehicle,
} from '../types';
import {
  ACTIVE_RESERVATION_STATUSES,
  countDays,
  focusFieldById,
  formatPeso,
  validateCardExpiry,
  validatePaymentAccountName,
  validatePaymentAccountNumber,
  validatePaymentReference,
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
  agreements?: RentalAgreement[];
  onNavigate: (path: string) => void;
  onLogout: () => void;
  onSubmitPayment: (payload: {
    resId: number;
    method: PaymentMethod;
    accountName: string;
    accountNumber: string;
    ref: string;
    walletProvider?: 'GCash' | 'Maya';
    bankName?: string;
    cardBrand?: 'Visa' | 'Mastercard' | 'JCB' | 'Amex';
    cardExpiry?: string;
    proofName?: string;
    proofDataUrl?: string;
  }) => Promise<void>;
  onCreateGatewayCheckout?: (
    resId: number,
    channel: 'GCash' | 'Card',
  ) => Promise<{ payment: Payment; checkoutUrl?: string; sandboxMode: boolean }>;
  onSimulateSandboxWebhook?: (
    resId: number,
    outcome: 'paid' | 'failed',
  ) => Promise<{ ok: boolean; eventId: string; status: string }>;
  onSignRentalAgreement?: (payload: {
    reservationId: number;
    signatureName: string;
    accepted: true;
  }) => Promise<RentalAgreement>;
}

const BANK_OPTIONS = [
  'BPI',
  'BDO',
  'Metrobank',
  'UnionBank',
  'Landbank',
  'Security Bank',
  'RCBC',
  'PNB',
  'Chinabank',
  'Other bank',
] as const;

export function CheckoutPage({
  reservationId,
  user,
  vehicles,
  reservations,
  payments,
  agreements = [],
  onNavigate,
  onLogout,
  onSubmitPayment,
  onCreateGatewayCheckout,
  onSimulateSandboxWebhook,
  onSignRentalAgreement,
}: CheckoutPageProps) {
  const reservation = reservations.find((r) => r.id === reservationId);
  const existingPayment = reservation
    ? payments.find((p) => p.resId === reservation.id)
    : undefined;
  const existingAgreement = reservation
    ? agreements.find((a) => a.reservationId === reservation.id)
    : undefined;
  const vehicle = reservation
    ? vehicles.find((v) => v.id === reservation.vehicleId)
    : undefined;

  const initialMethod: PaymentMethod = existingPayment?.method || 'E-wallet';
  const [method, setMethod] = useState<PaymentMethod>(initialMethod);
  const [accountName, setAccountName] = useState(
    existingPayment?.accountName || (user ? `${user.first} ${user.last}`.trim() : ''),
  );

  // Scoped method-specific fields so switching tabs never mixes phone numbers into card digits
  const [walletProvider, setWalletProvider] = useState<'GCash' | 'Maya'>('GCash');
  const [ewalletNumber, setEwalletNumber] = useState(
    existingPayment?.method === 'E-wallet' && existingPayment.accountNumber
      ? existingPayment.accountNumber
      : user?.phone || '',
  );

  const [bankChoice, setBankChoice] = useState<string>('BPI');
  const [customBankName, setCustomBankName] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState(
    existingPayment?.method === 'Bank transfer' && existingPayment.accountNumber
      ? existingPayment.accountNumber
      : '',
  );

  const [cardBrand, setCardBrand] = useState<'Visa' | 'Mastercard' | 'JCB' | 'Amex'>('Visa');
  const [cardLast4, setCardLast4] = useState(
    existingPayment?.method === 'Credit/Debit Card' && existingPayment.accountNumber
      ? existingPayment.accountNumber
      : '',
  );
  const [cardExpiry, setCardExpiry] = useState('');

  const [refCode, setRefCode] = useState(existingPayment?.ref || '');
  const [proofName, setProofName] = useState(existingPayment?.proofName || '');
  const [proofDataUrl, setProofDataUrl] = useState<string | undefined>(
    existingPayment?.proofDataUrl,
  );
  const [agreed, setAgreed] = useState(false);
  const [policyOpen, setPolicyOpen] = useState(false);
  const [policyTab, setPolicyTab] = useState<PolicyTab>('payment');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const [gatewayChannel, setGatewayChannel] = useState<'GCash' | 'Card'>('GCash');
  const [gatewayBusy, setGatewayBusy] = useState(false);
  const [gatewayCheckoutUrl, setGatewayCheckoutUrl] = useState<string | undefined>(undefined);
  const [gatewaySandbox, setGatewaySandbox] = useState(false);
  const [gatewayNotice, setGatewayNotice] = useState('');
  const [gatewayErr, setGatewayErr] = useState('');

  const [sigName, setSigName] = useState(user ? `${user.first} ${user.last}`.trim() : '');
  const [sigAccepted, setSigAccepted] = useState(false);
  const [sigBusy, setSigBusy] = useState(false);
  const [sigErr, setSigErr] = useState('');
  const [showContractText, setShowContractText] = useState(false);

  useEffect(() => {
    if (!user) return;
    const fullName = `${user.first} ${user.last}`.trim();
    setAccountName((prev) => prev || fullName);
    setSigName((prev) => prev || fullName);
    setEwalletNumber((prev) => prev || user.phone || '');
  }, [user]);

  useEffect(() => {
    if (!existingPayment || submitted) return;
    const m = existingPayment.method || 'E-wallet';
    setMethod(m);
    if (existingPayment.accountName) {
      setAccountName((prev) => prev || existingPayment.accountName || '');
    }
    if (existingPayment.accountNumber) {
      if (m === 'E-wallet') {
        setEwalletNumber((prev) => prev || existingPayment.accountNumber || '');
      } else if (m === 'Bank transfer') {
        setBankAccountNumber((prev) => prev || existingPayment.accountNumber || '');
      } else {
        setCardLast4((prev) => prev || existingPayment.accountNumber || '');
      }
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
            <h1 className="font-display text-xl font-bold">Booking not found</h1>
            <p className="mt-2 text-sm text-[#5B606B]">
              Please sign in or open My bookings to view your payment details.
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

  const clearFieldError = (key: string) => {
    setFieldErrors((prev) => (prev[key] ? { ...prev, [key]: '' } : prev));
    if (errorMsg) setErrorMsg('');
  };

  const handleMethodSwitch = (nextMethod: PaymentMethod) => {
    setMethod(nextMethod);
    setFieldErrors({});
    setErrorMsg('');
  };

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
        'File is too large. Please upload a clear image (PNG or JPG) under 250 KB.',
      );
      return;
    }
    setProofName(file.name);
    setProofDataUrl(compressed);
  };

  const activeAccountNumber =
    method === 'E-wallet'
      ? ewalletNumber
      : method === 'Bank transfer'
      ? bankAccountNumber
      : cardLast4;

  const resolvedBankName =
    bankChoice === 'Other bank' ? customBankName.trim() : bankChoice;

  const requiresAgreementFirst = Boolean(onSignRentalAgreement && !existingAgreement);

  const ensureAgreementSignedForPayment = (target: 'gateway' | 'manual'): boolean => {
    if (!requiresAgreementFirst) return true;
    const msg = 'Please e-sign the Rental Agreement in Step 1 before completing payment.';
    setSigErr(msg);
    if (target === 'gateway') {
      setGatewayErr(msg);
    } else {
      setErrorMsg(msg);
    }
    focusFieldById(sigName.trim().length < 2 ? 'checkout-sig-name' : 'checkout-sig-accept');
    return false;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg('');

    if (hasScheduleConflict) {
      setErrorMsg(
        'These dates are no longer available because of another booking or blocked schedule. Please cancel this request and pick new dates.',
      );
      return;
    }

    if (!ensureAgreementSignedForPayment('manual')) {
      return;
    }

    const nextErrors: Record<string, string> = {};
    const nameErr = validatePaymentAccountName(accountName);
    if (nameErr) nextErrors.accountName = nameErr;

    const acctErr = validatePaymentAccountNumber(method, activeAccountNumber);
    if (acctErr) nextErrors.accountNumber = acctErr;

    const refErr = validatePaymentReference(method, refCode);
    if (refErr) nextErrors.ref = refErr;

    if (method === 'Bank transfer' && resolvedBankName.length < 2) {
      nextErrors.bankName = 'Please enter the name of your sending bank.';
    }

    if (method === 'Credit/Debit Card') {
      const expErr = validateCardExpiry(cardExpiry);
      if (expErr) nextErrors.cardExpiry = expErr;
    }

    if (!agreed) {
      nextErrors.agreed = 'Please accept the rental policies and payment terms to continue.';
    }

    setFieldErrors(nextErrors);
    const orderedKeys: Array<{ key: string; id: string }> = [
      { key: 'bankName', id: bankChoice === 'Other bank' ? 'pay-bank-custom' : 'pay-bank' },
      { key: 'accountName', id: 'pay-name' },
      { key: 'accountNumber', id: 'pay-num' },
      { key: 'cardExpiry', id: 'pay-exp' },
      { key: 'ref', id: 'pay-ref' },
      { key: 'agreed', id: 'pay-agree' },
    ];
    const firstInvalid = orderedKeys.find(({ key }) => Boolean(nextErrors[key]));
    if (firstInvalid) {
      setErrorMsg('Please review the highlighted fields before submitting.');
      focusFieldById(firstInvalid.id);
      return;
    }

    setSubmitting(true);
    try {
      await onSubmitPayment({
        resId: reservation.id,
        method,
        accountName: accountName.trim(),
        accountNumber: activeAccountNumber.trim(),
        ref: refCode.trim(),
        walletProvider: method === 'E-wallet' ? walletProvider : undefined,
        bankName: method === 'Bank transfer' ? resolvedBankName : undefined,
        cardBrand: method === 'Credit/Debit Card' ? cardBrand : undefined,
        cardExpiry: method === 'Credit/Debit Card' ? cardExpiry.trim() : undefined,
        proofName: proofName || `${method.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_proof.png`,
        proofDataUrl,
      });
      setSubmitted(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not submit payment details. Please check your entries and try again.',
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

        {/* Booking Stepper */}
        <div className="mt-6 flex flex-wrap items-center gap-3 text-xs font-semibold">
          <span className="text-[#1E6B34]">1. Select dates ✓</span>
          <span aria-hidden="true" className="text-[#9CA3AF]">→</span>
          <span className={existingAgreement ? 'text-[#1E6B34]' : 'text-[#6B47E9]'}>
            2. E-sign agreement {existingAgreement ? '✓' : ''}
          </span>
          <span aria-hidden="true" className="text-[#9CA3AF]">→</span>
          <span
            className={
              submitted || isVerifiedPayment
                ? 'text-[#1E6B34]'
                : existingAgreement || !onSignRentalAgreement
                ? 'text-[#6B47E9]'
                : 'text-[#5B606B]'
            }
          >
            3. Payment {submitted || isVerifiedPayment ? '✓' : ''}
          </span>
          <span aria-hidden="true" className="text-[#9CA3AF]">→</span>
          <span className={isVerifiedPayment ? 'text-[#1E6B34]' : submitted ? 'text-[#6B47E9]' : 'text-[#5B606B]'}>
            4. Owner verification {isVerifiedPayment ? '✓' : ''}
          </span>
          <span aria-hidden="true" className="text-[#9CA3AF]">→</span>
          <span className={isVerifiedPayment ? 'text-[#1E6B34]' : 'text-[#5B606B]'}>
            5. Confirmed
          </span>
        </div>

        <h1 className="font-display mt-3 text-3xl font-extrabold tracking-tight text-[#1C1F26]">
          {requiresAgreementFirst ? 'Sign agreement & complete payment' : 'Complete your payment'}
        </h1>

        {isTerminalReservation && !submitted ? (
          <div className="mt-6 rounded-2xl border border-[#E2E5EC] bg-white p-8">
            <h2 className="font-display text-xl font-bold text-[#1C1F26]">
              {reservation.status === 'Cancel Requested'
                ? `Cancellation request pending for Booking #${reservation.id}`
                : `Booking #${reservation.id} is ${reservation.status.toLowerCase()}`}
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#4A4F5A]">
              {reservation.status === 'Cancel Requested'
                ? 'Payments are paused while the car owner reviews your cancellation request. You can check updates in My bookings.'
                : `Payment can no longer be submitted for a ${reservation.status.toLowerCase()} booking. Check your summary or refund details in My bookings.`}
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
                Browse cars
              </button>
            </div>
          </div>
        ) : isVerifiedPayment && !submitted ? (
          <div className="mt-6 rounded-2xl border border-[#B7DFC2] bg-white p-8">
            <div className="flex items-start gap-4">
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-[#1E6B34]" />
              <div>
                <h2 className="font-display text-xl font-bold text-[#1C1F26]">
                  {existingPayment.webhookVerified
                    ? 'Payment confirmed via webhook'
                    : 'Payment verified'}
                </h2>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#4A4F5A]">
                  Your {existingPayment.method} payment (Ref{' '}
                  <strong className="font-mono-num text-[#1C1F26]">{existingPayment.ref}</strong>) for booking{' '}
                  <strong className="font-mono-num">#{reservation.id}</strong> has already been confirmed by the owner.
                </p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigate(`/bookings?receipt=${reservation.id}`)}
                    className="h-10 rounded-lg bg-[#6B47E9] px-5 text-sm font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
                  >
                    View receipt
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('/')}
                    className="h-10 rounded-lg border border-[#D5D8DE] bg-white px-5 text-sm font-semibold text-[#1C1F26] cursor-pointer"
                  >
                    Browse more cars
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
                  Payment submitted for review
                </h2>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#4A4F5A]">
                  Your reference <strong className="font-mono-num text-[#1C1F26]">{refCode}</strong> ({method}) for booking <strong className="font-mono-num">#{reservation.id}</strong> has been saved. The car owner will check your payment proof and confirm your booking shortly.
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
                    Browse more cars
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[1.4fr_1fr] lg:items-start">
            {/* Left Checkout Column: Step 1 E-Sign -> Step 2 Payment */}
            <div className="space-y-6">
              {onSignRentalAgreement && (
                <section
                  id="checkout-agreement-card"
                  className={`rounded-2xl border bg-white p-6 space-y-4 ${
                    existingAgreement
                      ? 'border-[#B7DFC2]'
                      : sigErr
                      ? 'border-[#B3261E] ring-2 ring-[#B3261E]/15'
                      : 'border-[#D8CEF9]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FileSignature
                        className={`h-4 w-4 shrink-0 ${
                          existingAgreement ? 'text-[#1E6B34]' : 'text-[#6B47E9]'
                        }`}
                      />
                      <h2 className="font-display text-lg font-bold text-[#1C1F26]">
                        Step 1 · Rental Agreement E-Signature
                      </h2>
                    </div>
                    {existingAgreement ? (
                      <span className="rounded-md bg-[#ECFDF3] px-2.5 py-0.5 text-[11px] font-bold text-[#1E6B34]">
                        Signed ✓
                      </span>
                    ) : (
                      <span className="rounded-md bg-[#FFFBEB] px-2.5 py-0.5 text-[11px] font-bold text-[#B45309] border border-[#F3D8A8]">
                        Required before payment
                      </span>
                    )}
                  </div>

                  {existingAgreement ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#B7DFC2] bg-[#F4FBF6] px-4 py-3 text-xs">
                      <div>
                        <p className="font-bold text-[#1E6B34]">
                          Agreement VR-AGR-{reservation.id} signed &amp; timestamped
                        </p>
                        <p className="mt-0.5 text-[#4A4F5A]">
                          Signed by <strong>{existingAgreement.signatureData}</strong> on{' '}
                          {new Date(existingAgreement.signedAt).toLocaleString()}.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowContractText((prev) => !prev)}
                        className="text-xs font-semibold text-[#6B47E9] hover:underline cursor-pointer"
                      >
                        {showContractText ? 'Hide contract' : 'View signed contract'}
                      </button>
                    </div>
                  ) : (
                    <>
                      <p className="text-xs leading-relaxed text-[#4A4F5A]">
                        Review and electronically sign the Metro Manila Pilot Rental Agreement for{' '}
                        <strong className="text-[#1C1F26]">
                          {vehicle.brand} {vehicle.model}
                        </strong>{' '}
                        ({reservation.start} to {reservation.end}, {formatPeso(reservation.total)}) to unlock payment below.
                      </p>

                      <button
                        type="button"
                        onClick={() => setShowContractText((prev) => !prev)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6B47E9] hover:underline cursor-pointer"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        <span>
                          {showContractText
                            ? 'Hide full Rental Agreement text'
                            : 'Read Rental Agreement terms (v1.0-pilot)'}
                        </span>
                      </button>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                        <div>
                          <label
                            htmlFor="checkout-sig-name"
                            className="mb-1 block text-xs font-semibold text-[#5B606B]"
                          >
                            Full legal name (e-signature) *
                          </label>
                          <input
                            id="checkout-sig-name"
                            type="text"
                            placeholder={`${user.first} ${user.last}`}
                            value={sigName}
                            aria-invalid={Boolean(sigErr && sigName.trim().length < 2) || undefined}
                            onChange={(e) => {
                              setSigName(e.target.value);
                              if (sigErr) setSigErr('');
                            }}
                            className={`h-10 w-full rounded-lg border px-3 text-sm ${
                              sigErr && sigName.trim().length < 2
                                ? 'border-[#B3261E] bg-[#FEF2F2]/50'
                                : 'border-[#D5D8DE] bg-[#F4F5F7]'
                            }`}
                          />
                        </div>
                        <button
                          type="button"
                          disabled={sigBusy}
                          onClick={async () => {
                            if (sigName.trim().length < 2) {
                              setSigErr('Please type your full name (at least 2 characters) to sign.');
                              focusFieldById('checkout-sig-name');
                              return;
                            }
                            if (!sigAccepted) {
                              setSigErr('Please tick the agreement acceptance box before signing.');
                              focusFieldById('checkout-sig-accept');
                              return;
                            }
                            setSigErr('');
                            setSigBusy(true);
                            try {
                              await onSignRentalAgreement({
                                reservationId: reservation.id,
                                signatureName: sigName.trim(),
                                accepted: true,
                              });
                              setGatewayErr('');
                              setErrorMsg('');
                            } catch (err) {
                              setSigErr(
                                err instanceof Error ? err.message : 'Unable to save e-signature.',
                              );
                            } finally {
                              setSigBusy(false);
                            }
                          }}
                          className="h-10 rounded-lg bg-[#6B47E9] px-5 text-xs font-semibold text-white hover:bg-[#5935D6] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                        >
                          {sigBusy ? 'Signing...' : 'E-sign & unlock payment'}
                        </button>
                      </div>

                      <label
                        htmlFor="checkout-sig-accept"
                        className="flex items-start gap-2.5 text-xs text-[#4A4F5A] cursor-pointer"
                      >
                        <input
                          id="checkout-sig-accept"
                          type="checkbox"
                          checked={sigAccepted}
                          onChange={(e) => {
                            setSigAccepted(e.target.checked);
                            if (sigErr) setSigErr('');
                          }}
                          className="mt-0.5 h-4 w-4 cursor-pointer accent-[#6B47E9]"
                        />
                        <span>
                          I have read and agree to the v1.0 Pilot Vehicle Rental Agreement terms, fuel &amp; condition inspection rules, and RA 10173 privacy terms.
                        </span>
                      </label>

                      {sigErr && (
                        <p role="alert" className="text-xs font-medium text-[#B3261E]">
                          {sigErr}
                        </p>
                      )}
                    </>
                  )}

                  {showContractText && (
                    <pre className="whitespace-pre-wrap rounded-xl border border-[#E2E5EC] bg-[#F8F9FB] p-4 font-sans text-[11px] leading-relaxed text-[#2F3440]">
                      {existingAgreement?.agreementText ||
                        [
                          'VELORENT METRO MANILA — PILOT VEHICLE RENTAL AGREEMENT (TEMPLATE v1.0-PILOT)',
                          `Agreement Reference: VR-AGR-${reservation.id}`,
                          '',
                          `1. PARTIES: Entered between the Partner Vehicle Owner/Dealer ("Lessor") and Renter "${user.first} ${user.last}" (Email: ${user.email}, LTO License: ${user.license || 'Pending'}, Contact: ${user.phone}) ("Lessee").`,
                          `2. VEHICLE: ${vehicle.year} ${vehicle.brand} ${vehicle.model} (${vehicle.type}, ${vehicle.color}), Plate No. ${vehicle.plateNumber}, Pickup Hub: ${reservation.pickupHub}.`,
                          `3. RENTAL TERM & RATES: Pickup ${reservation.start} through Return ${reservation.end}. Service Option: ${reservation.withDriver ? 'With Driver' : 'Self-Drive'}. Total Agreed Rental Fee: ${formatPeso(reservation.total)}.`,
                          '4. ELIGIBILITY & HANDOVER: Renter must maintain Verified LTO driver’s license and government ID status prior to key handover. Subleasing or unauthorized drivers are prohibited.',
                          '5. CONDITION, FUEL & RETURNS: Vehicle condition and fuel level are recorded at Check-Out and Check-In. Lessee covers traffic fines, tolls, late return fees, and trip-related damage.',
                          '6. DATA PRIVACY (RA 10173): Personal and verification records are processed solely for rental verification and booking safety. Support & DPO: support@velorent.ph / dpo@velorent.ph.',
                        ].join('\n')}
                    </pre>
                  )}
                </section>
              )}

              <form
                onSubmit={handleSubmit}
                noValidate
                className="rounded-2xl border border-[#E2E5EC] bg-white p-6"
              >
                {requiresAgreementFirst && (
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F3D8A8] bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#78350F]">
                    <span>
                      <strong>Step 2 · Payment</strong> unlocks after completing your Rental Agreement e-signature above.
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        focusFieldById(
                          sigName.trim().length < 2 ? 'checkout-sig-name' : 'checkout-sig-accept',
                        )
                      }
                      className="font-semibold text-[#92400E] underline cursor-pointer"
                    >
                      Go to Step 1 ↑
                    </button>
                  </div>
                )}

                {hasScheduleConflict && (
                  <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-[#F2C6C2] bg-[#FEF2F2] p-3.5 text-xs text-[#991B1B]">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B3261E]" />
                    <div>
                      <p className="font-bold">Dates no longer available</p>
                      <p className="mt-0.5 leading-relaxed">
                        These dates ({reservation.start} to {reservation.end}) now overlap with another active booking or blocked schedule. Please cancel this request and choose new dates.
                      </p>
                    </div>
                  </div>
                )}
                {existingPayment && existingPayment.status === 'Pending' && (
                  <div className="mb-4 rounded-xl border border-[#F3D8A8] bg-[#FFFBEB] p-3 text-xs text-[#78350F]">
                    Payment reference <strong className="font-mono-num">{existingPayment.ref}</strong> is still pending{' '}
                    {existingPayment.gatewayProvider && existingPayment.gatewayProvider !== 'manual'
                      ? 'signed webhook confirmation.'
                      : 'owner review. Submitting this form will update your pending payment details.'}
                  </div>
                )}

                {/* Phase 2: Server-Only Gateway Checkout (GCash / Card) */}
                {onCreateGatewayCheckout && (
                  <div className="mb-6 rounded-xl border border-[#D8CEF9] bg-[#FAF8FF] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-[#1C1F26]">
                          Option A · Pay via Gateway (GCash or Card)
                        </p>
                        <p className="text-[11px] text-[#5B606B]">
                          Amount is locked server-side ({formatPeso(reservation.total)}). Booking is confirmed only via verified webhook.
                        </p>
                      </div>
                      <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-[#6B47E9] border border-[#D8CEF9]">
                        Webhook-verified
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {(['GCash', 'Card'] as const).map((ch) => (
                        <button
                          key={ch}
                          type="button"
                          onClick={() => setGatewayChannel(ch)}
                          className={`h-8 rounded-lg border px-3 text-xs font-semibold cursor-pointer ${
                            gatewayChannel === ch
                              ? 'border-[#6B47E9] bg-[#6B47E9] text-white'
                              : 'border-[#D5D8DE] bg-white text-[#1C1F26]'
                          }`}
                        >
                          {ch}
                        </button>
                      ))}
                      <button
                        type="button"
                        disabled={gatewayBusy || hasScheduleConflict}
                        onClick={async () => {
                          if (!ensureAgreementSignedForPayment('gateway')) return;
                          setGatewayErr('');
                          setGatewayNotice('');
                          setGatewayBusy(true);
                          try {
                            const res = await onCreateGatewayCheckout(reservation.id, gatewayChannel);
                            setGatewayCheckoutUrl(res.checkoutUrl);
                            setGatewaySandbox(res.sandboxMode);
                            setGatewayNotice(
                              res.sandboxMode
                                ? `Sandbox ${gatewayChannel} checkout created (${res.payment.gatewayCheckoutId}). Trigger a signed webhook below to confirm.`
                                : `PayMongo ${gatewayChannel} checkout ready (${res.payment.gatewayCheckoutId}). Complete payment to trigger webhook confirmation.`,
                            );
                          } catch (err) {
                            setGatewayErr(
                              err instanceof Error ? err.message : 'Unable to start gateway checkout.',
                            );
                          } finally {
                            setGatewayBusy(false);
                          }
                        }}
                        className="h-8 rounded-lg bg-[#1C1F26] px-3.5 text-xs font-semibold text-white hover:bg-[#2E3340] disabled:opacity-60 cursor-pointer"
                      >
                        {gatewayBusy ? 'Creating checkout...' : `Create ${gatewayChannel} checkout`}
                      </button>
                    </div>

                    {gatewayCheckoutUrl && (
                      <a
                        href={gatewayCheckoutUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-8 items-center rounded-lg bg-[#6B47E9] px-3.5 text-xs font-semibold text-white hover:bg-[#5935D6]"
                      >
                        Proceed to PayMongo Checkout →
                      </a>
                    )}

                    {(gatewaySandbox || existingPayment?.gatewayProvider === 'sandbox') &&
                      existingPayment?.status === 'Pending' &&
                      onSimulateSandboxWebhook && (
                        <div className="flex flex-wrap items-center gap-2 border-t border-[#E5DFFA] pt-2.5">
                          <span className="text-[11px] font-semibold text-[#5935D6]">
                            Gateway Sandbox Simulator:
                          </span>
                          <button
                            type="button"
                            disabled={gatewayBusy}
                            onClick={async () => {
                              if (!ensureAgreementSignedForPayment('gateway')) return;
                              setGatewayErr('');
                              setGatewayBusy(true);
                              try {
                                await onSimulateSandboxWebhook(reservation.id, 'paid');
                                setGatewayNotice(
                                  'Signed payment.paid webhook verified! Payment and reservation are now Confirmed.',
                                );
                              } catch (err) {
                                setGatewayErr(
                                  err instanceof Error ? err.message : 'Webhook simulation failed.',
                                );
                              } finally {
                                setGatewayBusy(false);
                              }
                            }}
                            className="h-7 rounded-md bg-[#1E6B34] px-2.5 text-[11px] font-semibold text-white hover:bg-[#175529] cursor-pointer"
                          >
                            Simulate Paid Webhook
                          </button>
                          <button
                            type="button"
                            disabled={gatewayBusy}
                            onClick={async () => {
                              setGatewayErr('');
                              setGatewayBusy(true);
                              try {
                                await onSimulateSandboxWebhook(reservation.id, 'failed');
                                setGatewayNotice('Signed payment.failed webhook processed.');
                              } catch (err) {
                                setGatewayErr(
                                  err instanceof Error ? err.message : 'Webhook simulation failed.',
                                );
                              } finally {
                                setGatewayBusy(false);
                              }
                            }}
                            className="h-7 rounded-md border border-[#B3261E] bg-white px-2.5 text-[11px] font-semibold text-[#B3261E] hover:bg-[#FEF2F2] cursor-pointer"
                          >
                            Simulate Failed Webhook
                          </button>
                        </div>
                      )}

                  {gatewayNotice && <p className="text-xs font-medium text-[#1E6B34]">{gatewayNotice}</p>}
                  {gatewayErr && <p className="text-xs font-medium text-[#B3261E]">{gatewayErr}</p>}
                </div>
              )}

              <h2 className="font-display text-lg font-bold text-[#1C1F26]">
                {onCreateGatewayCheckout
                  ? 'Option B · Manual transfer & receipt proof'
                  : 'Choose how you want to pay'}
              </h2>
              <p className="mt-1 text-xs text-[#5B606B]">
                Select a payment channel below to see transfer instructions and required details.
              </p>

              {/* Method Switcher */}
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                {(
                  [
                    { value: 'E-wallet', label: 'E-wallet', sub: 'GCash / Maya', Icon: Smartphone },
                    { value: 'Bank transfer', label: 'Bank transfer', sub: 'InstaPay / PESONet', Icon: Landmark },
                    { value: 'Credit/Debit Card', label: 'Card', sub: 'Visa / Mastercard / JCB', Icon: CreditCard },
                  ] as const
                ).map(({ value, label, sub, Icon }) => {
                  const active = method === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => handleMethodSwitch(value)}
                      className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-[#6B47E9] bg-[#F5F2FF] text-[#6B47E9]'
                          : 'border-[#D5D8DE] bg-white text-[#1C1F26] hover:bg-[#F8F9FB]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="min-w-0">
                        <span className="block text-xs font-bold leading-tight">{label}</span>
                        <span className="block text-[10px] font-medium text-[#5B606B] truncate">
                          {sub}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Dedicated Method Instruction Panel / Card */}
              {method === 'E-wallet' && (
                <div className="mt-4 rounded-xl border border-[#D8CEF9] bg-[#FAF8FF] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-[#1C1F26]">
                      Send via GCash or Maya
                    </p>
                    <span className="text-[11px] font-semibold text-[#6B47E9]">
                      Instant confirmation
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs">
                    <div className="rounded-lg border border-[#E2E5EC] bg-white p-3">
                      <p className="text-[11px] font-bold text-[#007DFE]">GCash</p>
                      <p className="font-mono-num mt-0.5 text-sm font-bold text-[#1C1F26]">
                        0917-555-8800
                      </p>
                      <p className="text-[11px] text-[#5B606B]">VeloRent Mobility Hub</p>
                    </div>
                    <div className="rounded-lg border border-[#E2E5EC] bg-white p-3">
                      <p className="text-[11px] font-bold text-[#1E6B34]">Maya</p>
                      <p className="font-mono-num mt-0.5 text-sm font-bold text-[#1C1F26]">
                        0918-555-8800
                      </p>
                      <p className="text-[11px] text-[#5B606B]">VeloRent Mobility Hub</p>
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed text-[#4A4F5A]">
                    Send the exact total (<strong className="text-[#1C1F26]">{formatPeso(reservation.total)}</strong>), then fill in your e-wallet details and reference number below.
                  </p>
                </div>
              )}

              {method === 'Bank transfer' && (
                <div className="mt-4 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-[#1C1F26]">
                      Send via InstaPay or PESONet
                    </p>
                    <span className="text-[11px] font-semibold text-[#475569]">
                      Local bank transfer
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 rounded-lg border border-[#E2E5EC] bg-white p-3 text-xs">
                    <div>
                      <span className="text-[11px] text-[#5B606B]">Bank name</span>
                      <p className="font-bold text-[#1C1F26]">BPI (Bank of the Philippine Islands)</p>
                    </div>
                    <div>
                      <span className="text-[11px] text-[#5B606B]">Account number</span>
                      <p className="font-mono-num font-bold text-[#1C1F26]">4029-1182-04</p>
                    </div>
                    <div>
                      <span className="text-[11px] text-[#5B606B]">Account name</span>
                      <p className="font-semibold text-[#1C1F26]">VeloRent Mobility Services</p>
                    </div>
                    <div>
                      <span className="text-[11px] text-[#5B606B]">Amount to send</span>
                      <p className="font-mono-num font-bold text-[#6B47E9]">
                        {formatPeso(reservation.total)}
                      </p>
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed text-[#4A4F5A]">
                    Transfer the exact amount via InstaPay or PESONet, then enter your sending bank, account number, and trace reference below.
                  </p>
                </div>
              )}

              {method === 'Credit/Debit Card' && (
                <div className="mt-4 rounded-xl border border-[#B7DFC2] bg-[#F4FBF6] p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-[#1C1F26]">
                      Credit or Debit Card Verification
                    </p>
                    <span className="text-[11px] font-semibold text-[#1E6B34]">
                      Visa · Mastercard · JCB · Amex
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#4A4F5A]">
                    Enter your cardholder name, card expiry, and the payment approval code from your bank or payment terminal.
                  </p>
                  <p className="text-[11px] font-semibold text-[#1E6B34]">
                    For your safety, only enter the last 4 digits of your card—never enter your full 16-digit card number or CVV.
                  </p>
                </div>
              )}

              {/* Method-Specific Form Fields */}
              <div className="mt-5 space-y-4">
                {method === 'E-wallet' && (
                  <>
                    <div>
                      <span className="mb-1.5 block text-xs font-semibold text-[#5B606B]">
                        E-wallet app *
                      </span>
                      <div className="grid grid-cols-2 gap-2.5">
                        {(['GCash', 'Maya'] as const).map((provider) => (
                          <button
                            key={provider}
                            type="button"
                            onClick={() => setWalletProvider(provider)}
                            className={`h-9 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                              walletProvider === provider
                                ? 'border-[#6B47E9] bg-[#F5F2FF] text-[#6B47E9]'
                                : 'border-[#D5D8DE] bg-white text-[#4A4F5A] hover:bg-[#F8F9FB]'
                            }`}
                          >
                            {provider}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label htmlFor="pay-name" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                          {walletProvider} account name *
                        </label>
                        <input
                          id="pay-name"
                          type="text"
                          placeholder="e.g. Juan Dela Cruz"
                          value={accountName}
                          aria-invalid={Boolean(fieldErrors.accountName) || undefined}
                          onChange={(e) => {
                            setAccountName(e.target.value);
                            clearFieldError('accountName');
                          }}
                          className={`h-10 w-full rounded-lg border px-3 text-sm ${
                            fieldErrors.accountName
                              ? 'border-[#B3261E] bg-[#FEF2F2]/50'
                              : 'border-[#D5D8DE] bg-[#F4F5F7]'
                          }`}
                        />
                        {fieldErrors.accountName && (
                          <p className="mt-1 text-xs text-[#B3261E]">{fieldErrors.accountName}</p>
                        )}
                      </div>

                      <div>
                        <label htmlFor="pay-num" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                          {walletProvider} mobile number *
                        </label>
                        <input
                          id="pay-num"
                          type="tel"
                          inputMode="tel"
                          placeholder="0917 555 0123"
                          value={ewalletNumber}
                          aria-invalid={Boolean(fieldErrors.accountNumber) || undefined}
                          onChange={(e) => {
                            setEwalletNumber(e.target.value);
                            clearFieldError('accountNumber');
                          }}
                          className={`font-mono-num h-10 w-full rounded-lg border px-3 text-sm ${
                            fieldErrors.accountNumber
                              ? 'border-[#B3261E] bg-[#FEF2F2]/50'
                              : 'border-[#D5D8DE] bg-[#F4F5F7]'
                          }`}
                        />
                        {fieldErrors.accountNumber ? (
                          <p className="mt-1 text-xs text-[#B3261E]">{fieldErrors.accountNumber}</p>
                        ) : (
                          <p className="mt-1 text-[11px] text-[#7B8190]">
                            11-digit PH mobile (09XX) or +63 9XX format
                          </p>
                        )}
                      </div>
                    </div>
                  </>
                )}

                {method === 'Bank transfer' && (
                  <>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label htmlFor="pay-bank" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                          Sending bank *
                        </label>
                        <select
                          id="pay-bank"
                          value={bankChoice}
                          onChange={(e) => {
                            setBankChoice(e.target.value);
                            clearFieldError('bankName');
                          }}
                          className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                        >
                          {BANK_OPTIONS.map((b) => (
                            <option key={b} value={b}>
                              {b}
                            </option>
                          ))}
                        </select>
                        {bankChoice === 'Other bank' && (
                          <input
                            id="pay-bank-custom"
                            type="text"
                            placeholder="Enter bank name"
                            value={customBankName}
                            aria-invalid={Boolean(fieldErrors.bankName) || undefined}
                            onChange={(e) => {
                              setCustomBankName(e.target.value);
                              clearFieldError('bankName');
                            }}
                            className={`mt-2 h-9 w-full rounded-lg border px-3 text-xs ${
                              fieldErrors.bankName
                                ? 'border-[#B3261E] bg-[#FEF2F2]/50'
                                : 'border-[#D5D8DE] bg-white'
                            }`}
                          />
                        )}
                        {fieldErrors.bankName && (
                          <p className="mt-1 text-xs text-[#B3261E]">{fieldErrors.bankName}</p>
                        )}
                      </div>

                      <div>
                        <label htmlFor="pay-name" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                          Account holder name *
                        </label>
                        <input
                          id="pay-name"
                          type="text"
                          placeholder="e.g. Juan Dela Cruz"
                          value={accountName}
                          aria-invalid={Boolean(fieldErrors.accountName) || undefined}
                          onChange={(e) => {
                            setAccountName(e.target.value);
                            clearFieldError('accountName');
                          }}
                          className={`h-10 w-full rounded-lg border px-3 text-sm ${
                            fieldErrors.accountName
                              ? 'border-[#B3261E] bg-[#FEF2F2]/50'
                              : 'border-[#D5D8DE] bg-[#F4F5F7]'
                          }`}
                        />
                        {fieldErrors.accountName && (
                          <p className="mt-1 text-xs text-[#B3261E]">{fieldErrors.accountName}</p>
                        )}
                      </div>
                    </div>

                    <div>
                      <label htmlFor="pay-num" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                        Source bank account number *
                      </label>
                      <input
                        id="pay-num"
                        type="text"
                        inputMode="numeric"
                        placeholder="e.g. 1234-5678-9012"
                        value={bankAccountNumber}
                        aria-invalid={Boolean(fieldErrors.accountNumber) || undefined}
                        onChange={(e) => {
                          setBankAccountNumber(e.target.value);
                          clearFieldError('accountNumber');
                        }}
                        className={`font-mono-num h-10 w-full rounded-lg border px-3 text-sm ${
                          fieldErrors.accountNumber
                            ? 'border-[#B3261E] bg-[#FEF2F2]/50'
                            : 'border-[#D5D8DE] bg-[#F4F5F7]'
                        }`}
                      />
                      {fieldErrors.accountNumber ? (
                        <p className="mt-1 text-xs text-[#B3261E]">{fieldErrors.accountNumber}</p>
                      ) : (
                        <p className="mt-1 text-[11px] text-[#7B8190]">
                          Enter 8 to 20 digits of the bank account used for the transfer.
                        </p>
                      )}
                    </div>
                  </>
                )}

                {method === 'Credit/Debit Card' && (
                  <>
                    <div>
                      <span className="mb-1.5 block text-xs font-semibold text-[#5B606B]">
                        Card network *
                      </span>
                      <div className="grid grid-cols-4 gap-2">
                        {(['Visa', 'Mastercard', 'JCB', 'Amex'] as const).map((brand) => (
                          <button
                            key={brand}
                            type="button"
                            onClick={() => setCardBrand(brand)}
                            className={`h-9 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                              cardBrand === brand
                                ? 'border-[#6B47E9] bg-[#F5F2FF] text-[#6B47E9]'
                                : 'border-[#D5D8DE] bg-white text-[#4A4F5A] hover:bg-[#F8F9FB]'
                            }`}
                          >
                            {brand}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label htmlFor="pay-name" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                        Cardholder name *
                      </label>
                      <input
                        id="pay-name"
                        type="text"
                        placeholder="Name printed on card"
                        value={accountName}
                        aria-invalid={Boolean(fieldErrors.accountName) || undefined}
                        onChange={(e) => {
                          setAccountName(e.target.value);
                          clearFieldError('accountName');
                        }}
                        className={`h-10 w-full rounded-lg border px-3 text-sm ${
                          fieldErrors.accountName
                            ? 'border-[#B3261E] bg-[#FEF2F2]/50'
                            : 'border-[#D5D8DE] bg-[#F4F5F7]'
                        }`}
                      />
                      {fieldErrors.accountName && (
                        <p className="mt-1 text-xs text-[#B3261E]">{fieldErrors.accountName}</p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label htmlFor="pay-num" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                          Last 4 digits of card *
                        </label>
                        <input
                          id="pay-num"
                          type="text"
                          inputMode="numeric"
                          maxLength={4}
                          placeholder="e.g. 4242"
                          value={cardLast4}
                          aria-invalid={Boolean(fieldErrors.accountNumber) || undefined}
                          onChange={(e) => {
                            const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 4);
                            setCardLast4(digitsOnly);
                            clearFieldError('accountNumber');
                          }}
                          className={`font-mono-num h-10 w-full rounded-lg border px-3 text-sm ${
                            fieldErrors.accountNumber
                              ? 'border-[#B3261E] bg-[#FEF2F2]/50'
                              : 'border-[#D5D8DE] bg-[#F4F5F7]'
                          }`}
                        />
                        {fieldErrors.accountNumber ? (
                          <p className="mt-1 text-xs text-[#B3261E]">{fieldErrors.accountNumber}</p>
                        ) : (
                          <p className="mt-1 text-[11px] text-[#7B8190]">
                            4 digits only (never enter full card number)
                          </p>
                        )}
                      </div>

                      <div>
                        <label htmlFor="pay-exp" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                          Card expiry (MM/YY) *
                        </label>
                        <input
                          id="pay-exp"
                          type="text"
                          inputMode="numeric"
                          maxLength={5}
                          placeholder="MM/YY"
                          value={cardExpiry}
                          aria-invalid={Boolean(fieldErrors.cardExpiry) || undefined}
                          onChange={(e) => {
                            let v = e.target.value.replace(/[^\d/]/g, '');
                            if (v.length === 2 && cardExpiry.length === 1 && !v.includes('/')) {
                              v = `${v}/`;
                            }
                            setCardExpiry(v.slice(0, 5));
                            clearFieldError('cardExpiry');
                          }}
                          className={`font-mono-num h-10 w-full rounded-lg border px-3 text-sm ${
                            fieldErrors.cardExpiry
                              ? 'border-[#B3261E] bg-[#FEF2F2]/50'
                              : 'border-[#D5D8DE] bg-[#F4F5F7]'
                          }`}
                        />
                        {fieldErrors.cardExpiry && (
                          <p className="mt-1 text-xs text-[#B3261E]">{fieldErrors.cardExpiry}</p>
                        )}
                      </div>
                    </div>
                  </>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="pay-ref" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                      {method === 'E-wallet'
                        ? `${walletProvider} reference number *`
                        : method === 'Bank transfer'
                        ? 'Transfer reference / trace number *'
                        : 'Authorization / approval code *'}
                    </label>
                    <input
                      id="pay-ref"
                      type="text"
                      placeholder={
                        method === 'E-wallet'
                          ? 'e.g. GC-9920184'
                          : method === 'Bank transfer'
                          ? 'e.g. INSTA-882410'
                          : 'e.g. AUTH-88421'
                      }
                      value={refCode}
                      aria-invalid={Boolean(fieldErrors.ref) || undefined}
                      onChange={(e) => {
                        setRefCode(e.target.value);
                        clearFieldError('ref');
                      }}
                      className={`font-mono-num h-10 w-full rounded-lg border px-3 text-sm ${
                        fieldErrors.ref
                          ? 'border-[#B3261E] bg-[#FEF2F2]/50'
                          : 'border-[#D5D8DE] bg-[#F4F5F7]'
                      }`}
                    />
                    {fieldErrors.ref && (
                      <p className="mt-1 text-xs text-[#B3261E]">{fieldErrors.ref}</p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="pay-amt" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                      Amount to pay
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
                        : 'Upload payment receipt or screenshot (recommended)'}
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

                {/* Rental Policy & Payment Terms summary */}
                <div className="rounded-xl border border-[#E2E5EC] bg-[#F8F9FB] p-4 text-xs text-[#4A4F5A] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-bold text-[#1C1F26]">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#6B47E9]" />
                      Booking &amp; Payment Protection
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
                      Your payment stays <strong>Pending</strong> until the car owner checks your reference number and approves your booking.
                    </li>
                    <li>
                      If a paid booking is declined or a cancellation is approved, a full refund record and reason will appear in My bookings.
                    </li>
                    <li>
                      Please bring a valid, verified LTO driver&apos;s license when picking up the vehicle.
                    </li>
                  </ul>
                </div>

                <div className="flex items-start gap-2.5 text-xs text-[#4A4F5A]">
                  <input
                    id="pay-agree"
                    type="checkbox"
                    checked={agreed}
                    onChange={(e) => {
                      setAgreed(e.target.checked);
                      clearFieldError('agreed');
                    }}
                    className="mt-0.5 h-4 w-4 cursor-pointer accent-[#6B47E9]"
                  />
                  <span className="leading-relaxed">
                    <label htmlFor="pay-agree" className="cursor-pointer">
                      I agree to the{' '}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setPolicyTab('rental');
                        setPolicyOpen(true);
                      }}
                      className="font-semibold text-[#6B47E9] underline-offset-2 hover:underline cursor-pointer"
                    >
                      Rental Policies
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
                      Privacy Notice (RA 10173)
                    </button>
                    .
                  </span>
                </div>
                {fieldErrors.agreed && (
                  <p className="text-xs text-[#B3261E]">{fieldErrors.agreed}</p>
                )}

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
          </div>

            {/* Right Rental Summary Card */}
            <aside className="rounded-2xl border border-[#E2E5EC] bg-white p-6">
              <h2 className="font-display text-lg font-bold text-[#1C1F26]">
                Booking summary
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
                    {reservation.withDriver ? 'Driver service' : 'Self-drive'}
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

              {onSignRentalAgreement && (
                <div className="mt-5 border-t border-[#ECEDF2] pt-4 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#1C1F26]">Rental Agreement</span>
                    {existingAgreement ? (
                      <span className="font-semibold text-[#1E6B34]">Signed ✓</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          focusFieldById(
                            sigName.trim().length < 2 ? 'checkout-sig-name' : 'checkout-sig-accept',
                          )
                        }
                        className="font-semibold text-[#B45309] underline cursor-pointer"
                      >
                        Step 1 pending ↑
                      </button>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-[#5B606B]">
                    {existingAgreement
                      ? `E-signed by ${existingAgreement.signatureData}.`
                      : 'Sign in Step 1 above before submitting payment.'}
                  </p>
                </div>
              )}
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
