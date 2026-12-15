import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Info,
  MailCheck,
  ShieldCheck,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  isAdminRole,
  isSuperAdminRole,
  LicenseVerificationStatus,
  User,
} from '../types';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { PasswordInput } from '../components/PasswordInput';
import { PolicyModal, PolicyTab } from '../components/PolicyModal';
import { ThemedDatePicker } from '../components/ThemedDatePicker';
import { compressImageFile } from '../utils/compressImage';
import {
  focusFieldById,
  validatePasswordChange,
  validatePhoneNumber,
} from '../utils/rentalHelpers';

const GOV_ID_TYPES = [
  'PhilSys National ID',
  'Philippine Passport',
  'UMID Card',
  'Postal ID',
  'SSS / GSIS eCard',
  'PRC ID',
] as const;

interface ProfilePageProps {
  user: User | null;
  setupMode?: boolean;
  onNavigate: (path: string) => void;
  onLogout: () => void;
  onUpdateProfile: (updates: {
    first: string;
    last: string;
    phone: string;
    license: string;
    licenseExpiry?: string;
    licenseFileName?: string;
    licenseDataUrl?: string;
    govIdType?: string;
    govIdNumber?: string;
    govIdFileName?: string;
    govIdDataUrl?: string;
    privacyConsentAccepted?: boolean;
    licenseStatus?: LicenseVerificationStatus;
    dob?: string;
    address?: string;
  }) => Promise<void> | void;
  onChangePassword: (currentPw: string, newPw: string) => Promise<boolean>;
  onRequestEmailVerification?: () => Promise<{ sent: boolean; sandboxCode?: string }>;
  onVerifyEmailCode?: (code: string) => Promise<User>;
  onFetchPrivateDocument?: (
    userId: number,
    docType: 'license' | 'gov_id',
  ) => Promise<{ dataUrl: string; fileName: string; expiresAt: string; signedUrl: string }>;
  onDeleteOwnAccount?: (confirmEmail: string) => Promise<void>;
}

export function ProfilePage({
  user,
  setupMode = false,
  onNavigate,
  onLogout,
  onUpdateProfile,
  onChangePassword,
  onRequestEmailVerification,
  onVerifyEmailCode,
  onFetchPrivateDocument,
  onDeleteOwnAccount,
}: ProfilePageProps) {
  const [first, setFirst] = useState(user?.first || '');
  const [last, setLast] = useState(user?.last || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [license, setLicense] = useState(user?.license || '');
  const [licenseExpiry, setLicenseExpiry] = useState(user?.licenseExpiry || '');
  const [licenseFileName, setLicenseFileName] = useState(user?.licenseFileName || '');
  const [licenseDataUrl, setLicenseDataUrl] = useState<string | undefined>(undefined);
  const [govIdType, setGovIdType] = useState(user?.govIdType || 'PhilSys National ID');
  const [govIdNumber, setGovIdNumber] = useState(user?.govIdNumber || '');
  const [govIdFileName, setGovIdFileName] = useState(user?.govIdFileName || '');
  const [govIdDataUrl, setGovIdDataUrl] = useState<string | undefined>(undefined);
  const [dob, setDob] = useState(user?.dob || '');
  const [address, setAddress] = useState(user?.address || '');
  const [consentAgreed, setConsentAgreed] = useState(
    Boolean(user?.privacyConsentAt || (user?.phone && user?.license)),
  );
  const [policyOpen, setPolicyOpen] = useState(false);
  const [policyTab, setPolicyTab] = useState<PolicyTab>('rental');
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);

  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confPw, setConfPw] = useState('');
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pwFieldErr, setPwFieldErr] = useState<'cur' | 'new' | 'conf' | ''>('');

  const [emailVerifyCode, setEmailVerifyCode] = useState('');
  const [emailVerifyHint, setEmailVerifyHint] = useState('');
  const [emailVerifyErr, setEmailVerifyErr] = useState('');
  const [emailVerifyBusy, setEmailVerifyBusy] = useState(false);

  const [signedDocPreview, setSignedDocPreview] = useState<{
    title: string;
    dataUrl: string;
    fileName: string;
    expiresAt: string;
  } | null>(null);
  const [docLoading, setDocLoading] = useState<'license' | 'gov_id' | null>(null);
  const [docErr, setDocErr] = useState('');

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmEmail, setDeleteConfirmEmail] = useState('');
  const [deleteErr, setDeleteErr] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    setFirst(user.first || '');
    setLast(user.last || '');
    setPhone(user.phone || '');
    setLicense(user.license || '');
    setLicenseExpiry(user.licenseExpiry || '');
    setLicenseFileName(user.licenseFileName || '');
    setGovIdType(user.govIdType || 'PhilSys National ID');
    setGovIdNumber(user.govIdNumber || '');
    setGovIdFileName(user.govIdFileName || '');
    setDob(user.dob || '');
    setAddress(user.address || '');
    if (user.privacyConsentAt || (user.phone && user.license)) {
      setConsentAgreed(true);
    }
  }, [
    user?.id,
    user?.first,
    user?.last,
    user?.phone,
    user?.license,
    user?.licenseExpiry,
    user?.licenseFileName,
    user?.govIdType,
    user?.govIdNumber,
    user?.govIdFileName,
    user?.privacyConsentAt,
    user?.dob,
    user?.address,
  ]);

  if (!user) {
    return (
      <div className="min-h-screen bg-[#F3F4F6] text-[#1C1F26]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <Navbar user={null} currentPath="/profile" onNavigate={onNavigate} onLogout={onLogout} />
          <div className="mx-auto mt-12 max-w-md rounded-2xl border border-[#E2E5EC] bg-white p-8 text-center">
            <h1 className="font-display text-xl font-bold">Profile access requires login</h1>
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="mt-5 h-10 rounded-lg bg-[#6B47E9] px-5 text-sm font-semibold text-white cursor-pointer"
            >
              Log in
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleLicenseUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLicenseFileName(file.name);
    const compressed = await compressImageFile(file, {
      maxDimension: 1080,
      quality: 0.78,
    });
    setLicenseDataUrl(compressed);
  };

  const handleGovIdUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setGovIdFileName(file.name);
    const compressed = await compressImageFile(file, {
      maxDimension: 1080,
      quality: 0.78,
    });
    setGovIdDataUrl(compressed);
  };

  const handleViewSignedDoc = async (docType: 'license' | 'gov_id') => {
    if (!onFetchPrivateDocument) return;
    setDocErr('');
    setDocLoading(docType);
    try {
      const res = await onFetchPrivateDocument(user.id, docType);
      setSignedDocPreview({
        title: docType === 'license' ? "LTO Driver's License (Private Vault)" : 'Government ID (Private Vault)',
        dataUrl: res.dataUrl,
        fileName: res.fileName,
        expiresAt: res.expiresAt,
      });
    } catch (err) {
      setDocErr(err instanceof Error ? err.message : 'Unable to fetch signed document link.');
    } finally {
      setDocLoading(null);
    }
  };

  const handleSendEmailCode = async () => {
    if (!onRequestEmailVerification) return;
    setEmailVerifyErr('');
    setEmailVerifyHint('');
    setEmailVerifyBusy(true);
    try {
      const res = await onRequestEmailVerification();
      setEmailVerifyHint(
        res.sandboxCode
          ? `Verification code sent (sandbox test code: ${res.sandboxCode}).`
          : 'Verification code sent to your email address.',
      );
    } catch (err) {
      setEmailVerifyErr(err instanceof Error ? err.message : 'Unable to send verification code.');
    } finally {
      setEmailVerifyBusy(false);
    }
  };

  const handleConfirmEmailCode = async () => {
    if (!onVerifyEmailCode) return;
    setEmailVerifyErr('');
    setEmailVerifyBusy(true);
    try {
      await onVerifyEmailCode(emailVerifyCode);
      setEmailVerifyCode('');
      setEmailVerifyHint('Email address verified!');
    } catch (err) {
      setEmailVerifyErr(err instanceof Error ? err.message : 'Invalid verification code.');
    } finally {
      setEmailVerifyBusy(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onDeleteOwnAccount) return;
    setDeleteErr('');
    setDeleteBusy(true);
    try {
      await onDeleteOwnAccount(deleteConfirmEmail.trim());
    } catch (err) {
      setDeleteErr(err instanceof Error ? err.message : 'Unable to delete account.');
      setDeleteBusy(false);
    }
  };

  const needsOnboarding =
    user.role === 'customer' && (setupMode || !user.phone || !user.license || !user.privacyConsentAt);

  const clearFieldErr = (key: string) => {
    setFieldErrors((prev) => (prev[key] ? { ...prev, [key]: '' } : prev));
    if (formError) setFormError('');
  };

  const PROFILE_FIELDS: Array<{ key: string; id: string }> = [
    { key: 'first', id: 'p-first' },
    { key: 'last', id: 'p-last' },
    { key: 'phone', id: 'p-phone' },
    { key: 'license', id: 'p-lic' },
    { key: 'consent', id: 'prof-agree' },
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const lic = license.trim().toUpperCase();
    const nextErr: Record<string, string> = {
      first: first.trim() ? '' : 'First name is required.',
      last: last.trim() ? '' : 'Last name is required.',
      phone: validatePhoneNumber(phone) || '',
      license: /^[A-Z0-9-]{6,20}$/.test(lic)
        ? ''
        : "Enter a valid LTO driver's license number (e.g. N01-23-000123).",
      consent: consentAgreed
        ? ''
        : 'Please review and accept the VeloRent Rental Policies and Data Privacy Notice (RA 10173).',
    };

    setFieldErrors(nextErr);
    const firstInvalid = PROFILE_FIELDS.find(({ key }) => Boolean(nextErr[key]));
    if (firstInvalid) {
      setFormError(nextErr[firstInvalid.key]);
      focusFieldById(firstInvalid.id);
      return;
    }

    const licenseChanged =
      lic !== user.license ||
      licenseFileName !== (user.licenseFileName || '') ||
      Boolean(licenseDataUrl) ||
      Boolean(govIdDataUrl) ||
      govIdNumber.trim().toUpperCase() !== (user.govIdNumber || '');

    try {
      await onUpdateProfile({
        first: first.trim(),
        last: last.trim(),
        phone: phone.trim(),
        license: lic,
        licenseExpiry: licenseExpiry || undefined,
        licenseFileName: licenseFileName || undefined,
        licenseDataUrl,
        govIdType: govIdType || undefined,
        govIdNumber: govIdNumber.trim().toUpperCase() || undefined,
        govIdFileName: govIdFileName || undefined,
        govIdDataUrl,
        privacyConsentAccepted: consentAgreed,
        licenseStatus: licenseChanged
          ? licenseFileName || licenseDataUrl || user.hasLicenseDoc
            ? 'Pending'
            : 'Not uploaded'
          : user.licenseStatus || (licenseFileName ? 'Pending' : 'Not uploaded'),
        dob,
        address: address.trim(),
      });
      setLicenseDataUrl(undefined);
      setGovIdDataUrl(undefined);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save profile changes.';
      setFormError(msg);
      if (/license/i.test(msg)) {
        setFieldErrors((prev) => ({ ...prev, license: msg }));
        focusFieldById('p-lic');
      } else if (/contact|phone|digit|\+63/i.test(msg)) {
        setFieldErrors((prev) => ({ ...prev, phone: msg }));
        focusFieldById('p-phone');
      }
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwFieldErr('');
    const pwErr = validatePasswordChange(curPw, newPw, confPw);
    if (pwErr) {
      setPwMsg({ ok: false, text: pwErr });
      if (/current/i.test(pwErr)) {
        setPwFieldErr('cur');
        focusFieldById('p-cur-pw');
      } else if (/match/i.test(pwErr)) {
        setPwFieldErr('conf');
        focusFieldById('p-conf-pw');
      } else {
        setPwFieldErr('new');
        focusFieldById('p-new-pw');
      }
      return;
    }
    try {
      const ok = await onChangePassword(curPw, newPw);
      if (!ok) {
        setPwMsg({ ok: false, text: 'Current password is incorrect.' });
        setPwFieldErr('cur');
        focusFieldById('p-cur-pw');
        return;
      }
      setCurPw('');
      setNewPw('');
      setConfPw('');
      setPwFieldErr('');
      setPwMsg({ ok: true, text: 'Password updated and synced.' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to change password.';
      setPwMsg({ ok: false, text: msg });
      if (/current|incorrect/i.test(msg)) {
        setPwFieldErr('cur');
        focusFieldById('p-cur-pw');
      } else {
        setPwFieldErr('new');
        focusFieldById('p-new-pw');
      }
    }
  };

  const initials = `${user.first[0] || ''}${user.last[0] || ''}`.toUpperCase();
  const licenseStatus = user.licenseStatus || (user.licenseFileName ? 'Pending' : 'Not uploaded');

  return (
    <div className="min-h-screen bg-[#F3F4F6] text-[#1C1F26]">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Navbar user={user} currentPath="/profile" onNavigate={onNavigate} onLogout={onLogout} />

        <h1 className="font-display mt-8 text-3xl font-extrabold tracking-tight text-[#1C1F26]">
          My profile
        </h1>

        {needsOnboarding && (
          <div className="mt-4 flex items-start gap-3 rounded-2xl border border-[#D8CEF9] bg-[#FAF8FF] p-4 text-xs text-[#1C1F26]">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#6B47E9]" />
            <div className="space-y-1">
              <p className="font-bold text-[#5935D6]">
                Complete your renter verification &amp; RA 10173 privacy consent
              </p>
              <p className="text-[#4A4F5A]">
                Please ensure your contact number, LTO driver&apos;s license, one secondary government ID, and privacy consent are saved. Pickup handover is unlocked once staff verifies your IDs.
              </p>
            </div>
          </div>
        )}

        {(licenseStatus === 'Rejected' || licenseStatus === 'Resubmission Requested') && (
          <div className="mt-4 flex items-start gap-3 rounded-2xl border border-[#F2C6C2] bg-[#FEF2F2] p-4 text-xs text-[#991B1B]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="space-y-1">
              <p className="font-bold">Verification update: {licenseStatus}</p>
              <p>
                {user.verificationNotes ||
                  'Please upload clear front photos of your LTO driver’s license and valid government ID and save changes to resubmit for review.'}
              </p>
            </div>
          </div>
        )}

        {user.role === 'admin' && licenseStatus !== 'Verified' && (
          <div className="mt-4 flex items-start gap-3 rounded-2xl border border-[#F3D8A8] bg-[#FFFBEB] p-4 text-xs text-[#78350F]">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
            <div className="space-y-1">
              <p className="font-bold text-[#92400E]">
                Owner Portal access is limited until LTO approval
              </p>
              <p>
                Update your LTO driver&apos;s license number and upload clear photos below so the Super Admin can approve your owner account.
              </p>
            </div>
          </div>
        )}

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[260px_1fr] lg:items-start">
          {/* Left Profile Summary Card */}
          <aside className="flex flex-col items-center rounded-2xl border border-[#E2E5EC] bg-white p-6 text-center">
            <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[#6B47E9]/12 font-display text-2xl font-extrabold text-[#6B47E9]">
              {initials}
            </div>
            <h2 className="font-display mt-4 text-lg font-bold text-[#1C1F26]">
              {user.first} {user.last}
            </h2>
            <p className="mt-0.5 text-xs text-[#5B606B]">{user.email}</p>
            <p
              className={`mt-2 inline-flex items-center gap-1 text-xs font-semibold ${
                licenseStatus === 'Verified'
                  ? 'text-[#1E6B34]'
                  : licenseStatus === 'Rejected' || licenseStatus === 'Resubmission Requested'
                  ? 'text-[#B3261E]'
                  : licenseStatus === 'Pending'
                  ? 'text-[#B45309]'
                  : 'text-[#5B606B]'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Verification: {licenseStatus}
            </p>
            <p
              className={`mt-1 inline-flex items-center gap-1 text-[11px] font-semibold ${
                user.emailVerified ? 'text-[#1E6B34]' : 'text-[#5B606B]'
              }`}
            >
              <MailCheck className="h-3.5 w-3.5" />
              Email: {user.emailVerified ? 'Verified' : 'Unverified'}
            </p>

            <div className="mt-6 flex w-full flex-col gap-2 border-t border-[#ECEDF2] pt-5 text-sm font-medium">
              {isAdminRole(user.role) && (
                <button
                  type="button"
                  onClick={() => onNavigate('/admin')}
                  className="h-9 rounded-lg bg-[#6B47E9] px-4 text-xs font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
                >
                  {isSuperAdminRole(user.role) ? 'Open Super Admin portal' : 'Open Owner portal'}
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('/bookings')}
                className="h-9 rounded-lg border border-[#D5D8DE] bg-white px-4 text-xs font-semibold text-[#1C1F26] hover:bg-[#F8F9FB] cursor-pointer"
              >
                My bookings
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="h-9 rounded-lg px-4 text-xs font-semibold text-[#B3261E] hover:bg-[#FEF2F2] cursor-pointer"
              >
                Log out
              </button>
            </div>
          </aside>

          {/* Right Profile Cards */}
          <div className="space-y-6">
            {/* Email Verification Card */}
            {!user.emailVerified && onRequestEmailVerification && onVerifyEmailCode && (
              <div className="rounded-2xl border border-[#D8CEF9] bg-[#FAF8FF] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-sm font-bold text-[#1C1F26]">
                      Verify your email address
                    </h2>
                    <p className="mt-0.5 text-xs text-[#5B606B]">
                      Confirm ownership of {user.email} to secure booking notifications and password recovery.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={emailVerifyBusy}
                    onClick={() => void handleSendEmailCode()}
                    className="h-9 rounded-lg bg-[#6B47E9] px-3.5 text-xs font-semibold text-white hover:bg-[#5935D6] disabled:opacity-60 cursor-pointer"
                  >
                    Send verification code
                  </button>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    placeholder="Enter 6-digit code"
                    value={emailVerifyCode}
                    onChange={(e) => setEmailVerifyCode(e.target.value)}
                    className="font-mono-num h-9 w-44 rounded-lg border border-[#D5D8DE] bg-white px-3 text-xs"
                  />
                  <button
                    type="button"
                    disabled={emailVerifyBusy || !emailVerifyCode.trim()}
                    onClick={() => void handleConfirmEmailCode()}
                    className="h-9 rounded-lg border border-[#1C1F26] bg-white px-3.5 text-xs font-semibold text-[#1C1F26] hover:bg-[#1C1F26] hover:text-white disabled:opacity-60 cursor-pointer"
                  >
                    Verify email
                  </button>
                </div>
                {emailVerifyHint && (
                  <p className="mt-2 text-xs font-medium text-[#5935D6]">{emailVerifyHint}</p>
                )}
                {emailVerifyErr && (
                  <p className="mt-2 text-xs font-medium text-[#B3261E]">{emailVerifyErr}</p>
                )}
              </div>
            )}

            <form
              onSubmit={handleSubmit}
              noValidate
              className="rounded-2xl border border-[#E2E5EC] bg-white p-6"
            >
              <h2 className="font-display text-lg font-bold text-[#1C1F26]">
                Personal information &amp; identity verification
              </h2>

              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="p-first" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                    First name
                  </label>
                  <input
                    id="p-first"
                    required
                    value={first}
                    aria-invalid={Boolean(fieldErrors.first) || undefined}
                    onChange={(e) => {
                      setFirst(e.target.value);
                      clearFieldErr('first');
                    }}
                    className={`h-10 w-full rounded-lg border px-3 text-sm ${
                      fieldErrors.first
                        ? 'border-[#B3261E] bg-[#FEF2F2]/50 focus:outline-none focus:ring-2 focus:ring-[#B3261E]/20'
                        : 'border-[#D5D8DE] bg-[#F4F5F7]'
                    }`}
                  />
                  {fieldErrors.first && (
                    <p className="mt-1 text-xs text-[#B3261E]">{fieldErrors.first}</p>
                  )}
                </div>
                <div>
                  <label htmlFor="p-last" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                    Last name
                  </label>
                  <input
                    id="p-last"
                    required
                    value={last}
                    aria-invalid={Boolean(fieldErrors.last) || undefined}
                    onChange={(e) => {
                      setLast(e.target.value);
                      clearFieldErr('last');
                    }}
                    className={`h-10 w-full rounded-lg border px-3 text-sm ${
                      fieldErrors.last
                        ? 'border-[#B3261E] bg-[#FEF2F2]/50 focus:outline-none focus:ring-2 focus:ring-[#B3261E]/20'
                        : 'border-[#D5D8DE] bg-[#F4F5F7]'
                    }`}
                  />
                  {fieldErrors.last && (
                    <p className="mt-1 text-xs text-[#B3261E]">{fieldErrors.last}</p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#5B606B]">
                    Email
                  </label>
                  <input
                    disabled
                    value={user.email}
                    className="h-10 w-full cursor-not-allowed rounded-lg border border-[#E2E5EC] bg-[#ECEDF2] px-3 text-sm text-[#5B606B]"
                  />
                </div>
                <div>
                  <label htmlFor="p-phone" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                    Contact number
                  </label>
                  <input
                    id="p-phone"
                    required
                    placeholder="0917 555 0123"
                    value={phone}
                    aria-invalid={Boolean(fieldErrors.phone) || undefined}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      clearFieldErr('phone');
                    }}
                    className={`h-10 w-full rounded-lg border px-3 text-sm ${
                      fieldErrors.phone
                        ? 'border-[#B3261E] bg-[#FEF2F2]/50 focus:outline-none focus:ring-2 focus:ring-[#B3261E]/20'
                        : 'border-[#D5D8DE] bg-[#F4F5F7]'
                    }`}
                  />
                  {fieldErrors.phone && (
                    <p className="mt-1 text-xs text-[#B3261E]">{fieldErrors.phone}</p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#5B606B]">
                    Date of birth
                  </label>
                  <ThemedDatePicker
                    value={dob}
                    max={new Date().toISOString().slice(0, 10)}
                    yearRange={[1940, new Date().getFullYear()]}
                    placeholder="Select birth date"
                    onChange={setDob}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#5B606B]">
                    Address
                  </label>
                  <input
                    type="text"
                    placeholder="Metro Manila residential address"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                  />
                </div>
              </div>

              {/* Driver's License + Secondary Government ID (Encrypted Private Vault) */}
              <div className="mt-6 rounded-xl border border-[#E2E5EC] bg-[#F8F9FB] p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                      1. LTO Driver&apos;s license (Private Encrypted Vault)
                    </h3>
                    <p className="text-[11px] text-[#5B606B]">
                      Stored encrypted on the server and never cached in browser storage.
                    </p>
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      licenseStatus === 'Verified'
                        ? 'text-[#1E6B34]'
                        : licenseStatus === 'Rejected' || licenseStatus === 'Resubmission Requested'
                        ? 'text-[#B3261E]'
                        : licenseStatus === 'Pending'
                        ? 'text-[#B45309]'
                        : 'text-[#5B606B]'
                    }`}
                  >
                    Status: {licenseStatus}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="p-lic" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                      Driver&apos;s license number
                    </label>
                    <input
                      id="p-lic"
                      required
                      placeholder="N01-23-000123"
                      value={license}
                      aria-invalid={Boolean(fieldErrors.license) || undefined}
                      onChange={(e) => {
                        setLicense(e.target.value);
                        clearFieldErr('license');
                      }}
                      className={`font-mono-num h-10 w-full rounded-lg border px-3 text-sm ${
                        fieldErrors.license
                          ? 'border-[#B3261E] bg-[#FEF2F2]/50 focus:outline-none focus:ring-2 focus:ring-[#B3261E]/20'
                          : 'border-[#D5D8DE] bg-white'
                      }`}
                    />
                    {fieldErrors.license && (
                      <p className="mt-1 text-xs text-[#B3261E]">{fieldErrors.license}</p>
                    )}
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#5B606B]">
                      Expiration date
                    </label>
                    <ThemedDatePicker
                      surface="white"
                      value={licenseExpiry}
                      yearRange={[new Date().getFullYear() - 2, new Date().getFullYear() + 15]}
                      placeholder="Select expiry"
                      onChange={setLicenseExpiry}
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-dashed border-[#C5C9D6] bg-white p-3.5">
                  <div className="text-xs">
                    <p className="font-semibold text-[#1C1F26]">
                      {licenseDataUrl
                        ? `Ready to encrypt & upload: ${licenseFileName}`
                        : licenseFileName || 'No LTO license image uploaded yet'}
                    </p>
                    <p className="text-[#5B606B]">
                      {user.hasLicenseDoc
                        ? 'Encrypted file on file. View temporarily via signed link.'
                        : 'Upload a clear front photo of your LTO driver’s license.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {user.hasLicenseDoc && onFetchPrivateDocument && (
                      <button
                        type="button"
                        disabled={docLoading === 'license'}
                        onClick={() => void handleViewSignedDoc('license')}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#D5D8DE] bg-white px-3 text-xs font-semibold text-[#1C1F26] hover:border-[#6B47E9] cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5 text-[#6B47E9]" />
                        <span>{docLoading === 'license' ? 'Signing...' : 'View (Signed Link)'}</span>
                      </button>
                    )}
                    <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-xs font-semibold text-[#1C1F26] hover:border-[#6B47E9]">
                      <UploadCloud className="h-3.5 w-3.5 text-[#6B47E9]" />
                      <span>{licenseFileName || user.hasLicenseDoc ? 'Replace scan' : 'Upload scan'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleLicenseUpload}
                        className="sr-only"
                      />
                    </label>
                  </div>
                </div>

                {/* Secondary Government ID */}
                <div className="border-t border-[#E2E5EC] pt-4 space-y-3">
                  <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                    2. Secondary Government ID (Required for Pickup)
                  </h3>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#5B606B]">
                        Government ID type
                      </label>
                      <select
                        value={govIdType}
                        onChange={(e) => setGovIdType(e.target.value)}
                        className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-white px-3 text-sm"
                      >
                        {GOV_ID_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#5B606B]">
                        Government ID number
                      </label>
                      <input
                        placeholder="e.g. P1234567A"
                        value={govIdNumber}
                        onChange={(e) => setGovIdNumber(e.target.value)}
                        className="font-mono-num h-10 w-full rounded-lg border border-[#D5D8DE] bg-white px-3 text-sm"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-dashed border-[#C5C9D6] bg-white p-3.5">
                    <div className="text-xs">
                      <p className="font-semibold text-[#1C1F26]">
                        {govIdDataUrl
                          ? `Ready to encrypt & upload: ${govIdFileName}`
                          : govIdFileName || 'No secondary government ID uploaded yet'}
                      </p>
                      <p className="text-[#5B606B]">
                        {user.hasGovIdDoc
                          ? 'Encrypted government ID on file. View via expiring signed URL.'
                          : 'Upload PhilSys ID, Passport, UMID, or Postal ID photo.'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {user.hasGovIdDoc && onFetchPrivateDocument && (
                        <button
                          type="button"
                          disabled={docLoading === 'gov_id'}
                          onClick={() => void handleViewSignedDoc('gov_id')}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#D5D8DE] bg-white px-3 text-xs font-semibold text-[#1C1F26] hover:border-[#6B47E9] cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5 text-[#6B47E9]" />
                          <span>{docLoading === 'gov_id' ? 'Signing...' : 'View (Signed Link)'}</span>
                        </button>
                      )}
                      <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-xs font-semibold text-[#1C1F26] hover:border-[#6B47E9]">
                        <UploadCloud className="h-3.5 w-3.5 text-[#6B47E9]" />
                        <span>{govIdFileName || user.hasGovIdDoc ? 'Replace ID' : 'Upload ID'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleGovIdUpload}
                          className="sr-only"
                        />
                      </label>
                    </div>
                  </div>
                </div>
                {docErr && <p className="text-xs font-medium text-[#B3261E]">{docErr}</p>}
              </div>

              <div className="mt-4 flex items-start gap-2.5 text-xs text-[#4A4F5A]">
                <input
                  id="prof-agree"
                  type="checkbox"
                  checked={consentAgreed}
                  aria-invalid={Boolean(fieldErrors.consent) || undefined}
                  onChange={(e) => {
                    setConsentAgreed(e.target.checked);
                    clearFieldErr('consent');
                  }}
                  className={`mt-0.5 h-4 w-4 cursor-pointer accent-[#6B47E9] ${
                    fieldErrors.consent ? 'ring-2 ring-[#B3261E]/60 rounded' : ''
                  }`}
                />
                <span className="leading-relaxed">
                  <label htmlFor="prof-agree" className="cursor-pointer">
                    I agree to the{' '}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setPolicyTab('rental');
                      setPolicyOpen(true);
                    }}
                    className="font-semibold text-[#6B47E9] hover:underline cursor-pointer"
                  >
                    VeloRent Rental Policies
                  </button>{' '}
                  and{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setPolicyTab('privacy');
                      setPolicyOpen(true);
                    }}
                    className="font-semibold text-[#6B47E9] hover:underline cursor-pointer"
                  >
                    Data Privacy Notice (RA 10173)
                  </button>
                  {user.privacyConsentAt && (
                    <span className="ml-1.5 text-[11px] text-[#7B8190]">
                      (Consented {new Date(user.privacyConsentAt).toLocaleDateString()})
                    </span>
                  )}
                  .
                </span>
              </div>

              {formError && (
                <p role="alert" className="mt-3 text-xs font-medium text-[#B3261E]">
                  {formError}
                </p>
              )}

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  {saved && (
                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1E6B34]">
                      <CheckCircle2 className="h-4 w-4" />
                      Changes saved &amp; synced.
                    </span>
                  )}
                </div>
                <button
                  type="submit"
                  className="h-10 rounded-lg bg-[#6B47E9] px-5 text-sm font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
                >
                  Save changes
                </button>
              </div>
            </form>

            {/* Change Password Card */}
            <form
              onSubmit={handlePasswordSubmit}
              noValidate
              className="rounded-2xl border border-[#E2E5EC] bg-white p-6"
            >
              <h2 className="font-display text-lg font-bold text-[#1C1F26]">
                Change password
              </h2>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="p-cur-pw" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                    Current
                  </label>
                  <PasswordInput
                    id="p-cur-pw"
                    value={curPw}
                    autoComplete="current-password"
                    invalid={pwFieldErr === 'cur'}
                    onChange={(val) => {
                      setCurPw(val);
                      if (pwFieldErr === 'cur') setPwFieldErr('');
                      if (pwMsg && !pwMsg.ok) setPwMsg(null);
                    }}
                  />
                </div>
                <div>
                  <label htmlFor="p-new-pw" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                    New
                  </label>
                  <PasswordInput
                    id="p-new-pw"
                    value={newPw}
                    autoComplete="new-password"
                    invalid={pwFieldErr === 'new'}
                    onChange={(val) => {
                      setNewPw(val);
                      if (pwFieldErr === 'new') setPwFieldErr('');
                      if (pwMsg && !pwMsg.ok) setPwMsg(null);
                    }}
                  />
                </div>
                <div>
                  <label htmlFor="p-conf-pw" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                    Confirm new
                  </label>
                  <PasswordInput
                    id="p-conf-pw"
                    value={confPw}
                    autoComplete="new-password"
                    invalid={pwFieldErr === 'conf'}
                    onChange={(val) => {
                      setConfPw(val);
                      if (pwFieldErr === 'conf') setPwFieldErr('');
                      if (pwMsg && !pwMsg.ok) setPwMsg(null);
                    }}
                  />
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  {pwMsg && (
                    <span
                      className={`text-xs font-semibold ${
                        pwMsg.ok ? 'text-[#1E6B34]' : 'text-[#B3261E]'
                      }`}
                    >
                      {pwMsg.text}
                    </span>
                  )}
                </div>
                <button
                  type="submit"
                  className="h-10 rounded-lg border border-[#1C1F26] bg-white px-4 text-sm font-semibold text-[#1C1F26] hover:bg-[#1C1F26] hover:text-white cursor-pointer"
                >
                  Update password
                </button>
              </div>
            </form>

            {/* RA 10173 Delete-on-Request Card */}
            {user.role !== 'super_admin' && onDeleteOwnAccount && (
              <div className="rounded-2xl border border-[#F2C6C2] bg-white p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="max-w-lg">
                    <h2 className="font-display text-base font-bold text-[#991B1B]">
                      Data Privacy Rights &amp; Delete-on-Request (RA 10173)
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-[#5B606B]">
                      You may permanently erase your account, encrypted LTO license, and secondary ID records once you have no pending or ongoing bookings. For assistance, contact <span className="font-semibold text-[#1C1F26]">dpo@velorent.ph</span>.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteOpen(true);
                      setDeleteConfirmEmail('');
                      setDeleteErr('');
                    }}
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-[#B3261E] bg-white px-3.5 text-xs font-semibold text-[#B3261E] hover:bg-[#FEF2F2] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete account &amp; IDs</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Ephemeral Signed Document Modal */}
      {signedDocPreview && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setSignedDocPreview(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4 py-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#E2E5EC] bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-[#ECEDF2] px-5 py-3.5">
              <div>
                <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                  {signedDocPreview.title}
                </h3>
                <p className="text-[11px] text-[#5B606B]">
                  {signedDocPreview.fileName} · Signed link expires{' '}
                  {new Date(signedDocPreview.expiresAt).toLocaleTimeString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSignedDocPreview(null)}
                className="rounded-lg p-1 text-[#5B606B] hover:bg-[#F4F5F7] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="bg-[#F8F9FB] p-4 flex justify-center">
              <img
                src={signedDocPreview.dataUrl}
                alt={signedDocPreview.title}
                className="max-h-[60vh] rounded-lg border border-[#E2E5EC] object-contain"
              />
            </div>
          </div>
        </div>
      )}

      {/* Delete Account Modal */}
      {deleteOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setDeleteOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4 py-6"
        >
          <form
            onSubmit={(e) => void handleDeleteAccount(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-[#E2E5EC] bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-display text-lg font-bold text-[#991B1B]">
                Confirm permanent account deletion
              </h3>
              <button
                type="button"
                onClick={() => setDeleteOpen(false)}
                className="rounded-lg p-1 text-[#5B606B] hover:bg-[#F4F5F7] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs leading-relaxed text-[#4A4F5A]">
              This permanently removes your profile, encrypted ID documents, and booking history in accordance with RA 10173. Type <span className="font-mono-num font-semibold text-[#1C1F26]">{user.email}</span> to confirm.
            </p>
            <input
              type="email"
              required
              placeholder={user.email}
              value={deleteConfirmEmail}
              onChange={(e) => setDeleteConfirmEmail(e.target.value)}
              className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
            />
            {deleteErr && <p className="text-xs font-medium text-[#B3261E]">{deleteErr}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteOpen(false)}
                className="h-9 rounded-lg border border-[#D5D8DE] bg-white px-4 text-xs font-semibold text-[#4A4F5A] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={deleteBusy}
                className="h-9 rounded-lg bg-[#B3261E] px-4 text-xs font-semibold text-white hover:bg-[#8E1C16] disabled:opacity-60 cursor-pointer"
              >
                {deleteBusy ? 'Deleting...' : 'Permanently delete'}
              </button>
            </div>
          </form>
        </div>
      )}

      <PolicyModal
        open={policyOpen}
        activeTab={policyTab}
        onTabChange={setPolicyTab}
        onClose={() => setPolicyOpen(false)}
        onAccept={() => setConsentAgreed(true)}
      />

      <Footer onNavigate={onNavigate} />
    </div>
  );
}
