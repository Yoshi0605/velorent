import { useState } from 'react';
import { UploadCloud } from 'lucide-react';
import { isAdminRole, User } from '../types';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { PasswordInput } from '../components/PasswordInput';
import { PolicyModal, PolicyTab } from '../components/PolicyModal';
import { ThemedDatePicker } from '../components/ThemedDatePicker';
import { compressImageFile } from '../utils/compressImage';
import {
  focusFieldById,
  validateEmailWithDomainCheck,
  validatePhoneNumber,
} from '../utils/rentalHelpers';

interface SignupPageProps {
  user: User | null;
  hasAdmin: boolean;
  requiresInviteForAdminSignup: boolean;
  onNavigate: (path: string) => void;
  onLogout: () => void;
  onSignup: (payload: {
    first: string;
    last: string;
    email: string;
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
    password: string;
    role?: 'customer' | 'admin';
    inviteCode?: string;
  }) => Promise<User>;
}

const GOV_ID_TYPES = [
  'PhilSys National ID',
  'Philippine Passport',
  'UMID Card',
  'Postal ID',
  'SSS / GSIS eCard',
  'PRC ID',
] as const;

export function SignupPage({
  user,
  hasAdmin,
  requiresInviteForAdminSignup,
  onNavigate,
  onLogout,
  onSignup,
}: SignupPageProps) {
  const [accountRole, setAccountRole] = useState<'customer' | 'admin'>('customer');
  const [inviteCode, setInviteCode] = useState('');
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [license, setLicense] = useState('');
  const [licenseExpiry, setLicenseExpiry] = useState('');
  const [licenseFileName, setLicenseFileName] = useState('');
  const [licenseDataUrl, setLicenseDataUrl] = useState<string | undefined>(undefined);
  const [govIdType, setGovIdType] = useState<string>('PhilSys National ID');
  const [govIdNumber, setGovIdNumber] = useState('');
  const [govIdFileName, setGovIdFileName] = useState('');
  const [govIdDataUrl, setGovIdDataUrl] = useState<string | undefined>(undefined);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [agree, setAgree] = useState(false);
  const [policyOpen, setPolicyOpen] = useState(false);
  const [policyTab, setPolicyTab] = useState<PolicyTab>('rental');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [signupBusy, setSignupBusy] = useState(false);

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

  const clearErr = (key: string) => {
    setErrors((prev) => (prev[key] ? { ...prev, [key]: '' } : prev));
  };

  const SIGNUP_FIELD_MAP: Array<{ key: string; id: string; label: string }> = [
    { key: 'inviteCode', id: 's-invite', label: 'Owner invite code' },
    { key: 'first', id: 's-first', label: 'First name' },
    { key: 'last', id: 's-last', label: 'Last name' },
    { key: 'email', id: 's-email', label: 'Email' },
    { key: 'phone', id: 's-phone', label: 'Contact number' },
    { key: 'license', id: 's-lic', label: 'LTO License number' },
    { key: 'pw', id: 's-pw', label: 'Password' },
    { key: 'pw2', id: 's-pw2', label: 'Confirm password' },
    { key: 'agree', id: 's-agree', label: 'Policy agreement' },
  ];

  const activeErrorEntries = SIGNUP_FIELD_MAP.filter(({ key }) => Boolean(errors[key]));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const em = email.trim();
    const lic = license.trim().toUpperCase();
    const nextErr: Record<string, string> = {
      inviteCode:
        accountRole === 'admin' && requiresInviteForAdminSignup && !inviteCode.trim()
          ? 'Owner invite code is required for Car Owner / Admin signup.'
          : '',
      first: first.trim() ? '' : 'First name is required.',
      last: last.trim() ? '' : 'Last name is required.',
      email: validateEmailWithDomainCheck(em) || '',
      phone: validatePhoneNumber(phone) || '',
      license: /^[A-Z0-9-]{6,20}$/.test(lic)
        ? ''
        : "Enter a valid LTO driver's license number (e.g. N01-23-000123).",
      pw: pw.length >= 8 ? '' : 'Password must be at least 8 characters.',
      pw2: pw2 === pw && pw2 ? '' : 'Passwords do not match.',
      agree: agree ? '' : 'You must agree to the rental policies and RA 10173 privacy notice.',
    };

    setErrors(nextErr);
    const firstInvalid = SIGNUP_FIELD_MAP.find(({ key }) => Boolean(nextErr[key]));
    if (firstInvalid) {
      focusFieldById(firstInvalid.id);
      return;
    }

    setSignupBusy(true);
    try {
      const created = await onSignup({
        first: first.trim(),
        last: last.trim(),
        email: em,
        phone: phone.trim(),
        license: lic,
        licenseExpiry: licenseExpiry || undefined,
        licenseFileName: licenseFileName || undefined,
        licenseDataUrl,
        govIdType: govIdNumber.trim() || govIdDataUrl ? govIdType : undefined,
        govIdNumber: govIdNumber.trim().toUpperCase() || undefined,
        govIdFileName: govIdFileName || undefined,
        govIdDataUrl,
        privacyConsentAccepted: agree,
        password: pw,
        role: accountRole,
        inviteCode: inviteCode.trim() || undefined,
      });
      onNavigate(isAdminRole(created.role) ? '/admin' : '/');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to create account.';
      if (/invite/i.test(msg)) {
        setErrors((prev) => ({ ...prev, inviteCode: msg }));
        focusFieldById('s-invite');
      } else if (/license/i.test(msg)) {
        setErrors((prev) => ({ ...prev, license: msg }));
        focusFieldById('s-lic');
      } else if (/contact|phone|digit|\+63/i.test(msg)) {
        setErrors((prev) => ({ ...prev, phone: msg }));
        focusFieldById('s-phone');
      } else if (/password/i.test(msg)) {
        setErrors((prev) => ({ ...prev, pw: msg }));
        focusFieldById('s-pw');
      } else if (/first\s*name/i.test(msg)) {
        setErrors((prev) => ({ ...prev, first: msg }));
        focusFieldById('s-first');
      } else if (/last\s*name/i.test(msg)) {
        setErrors((prev) => ({ ...prev, last: msg }));
        focusFieldById('s-last');
      } else {
        setErrors((prev) => ({ ...prev, email: msg }));
        focusFieldById('s-email');
      }
    } finally {
      setSignupBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F3F4F6] text-[#1C1F26]">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Navbar user={user} currentPath="/signup" onNavigate={onNavigate} onLogout={onLogout} />

        <div className="mx-auto mt-10 max-w-lg rounded-2xl border border-[#E2E5EC] bg-white p-6 sm:p-8">
          <p className="text-xs font-semibold text-[#6B47E9]">
            {accountRole === 'admin' ? 'Car owner registration' : 'Customer registration'}
          </p>
          <h1 className="font-display mt-1 text-2xl font-extrabold">Create a VeloRent account</h1>
          <p className="mt-1 text-sm text-[#5B606B]">
            {accountRole === 'admin'
              ? 'Create a car owner account to list your cars and manage bookings from any device.'
              : "Sign up with your LTO driver's license details to book cars across Metro Manila."}
          </p>

          <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl border border-[#E2E5EC] bg-[#F8F9FB] p-1">
            <button
              type="button"
              onClick={() => setAccountRole('customer')}
              className={`h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                accountRole === 'customer'
                  ? 'bg-[#6B47E9] text-white'
                  : 'text-[#4A4F5A] hover:text-[#1C1F26]'
              }`}
            >
              Customer (Renter)
            </button>
            <button
              type="button"
              onClick={() => setAccountRole('admin')}
              className={`h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                accountRole === 'admin'
                  ? 'bg-[#6B47E9] text-white'
                  : 'text-[#4A4F5A] hover:text-[#1C1F26]'
              }`}
            >
              Car Owner / Admin
            </button>
          </div>

          {accountRole === 'admin' && (
            <div className="mt-3 rounded-xl border border-[#D8CEF9] bg-[#F8F7FF] p-3 text-xs text-[#4A4F5A] space-y-2">
              {requiresInviteForAdminSignup ? (
                <>
                  <label htmlFor="s-invite" className="block font-semibold text-[#1C1F26]">
                    Owner Invite Code Required
                  </label>
                  <p className="text-[11px] text-[#5B606B]">
                    Enter your owner invite code below, or register as a Customer. Each owner manages their own vehicle listings, reservations, and payments.
                  </p>
                  <input
                    id="s-invite"
                    type="password"
                    placeholder="Enter owner invite code"
                    value={inviteCode}
                    aria-invalid={Boolean(errors.inviteCode) || undefined}
                    onChange={(e) => {
                      setInviteCode(e.target.value);
                      clearErr('inviteCode');
                    }}
                    className={`h-9 w-full rounded-lg border bg-white px-3 text-xs ${
                      errors.inviteCode
                        ? 'border-[#B3261E] bg-[#FEF2F2]/50 focus:outline-none focus:ring-2 focus:ring-[#B3261E]/20'
                        : 'border-[#D5D8DE]'
                    }`}
                  />
                  {errors.inviteCode && (
                    <p className="text-xs text-[#B3261E]">{errors.inviteCode}</p>
                  )}
                </>
              ) : (
                <>
                  <p className="font-semibold text-[#1C1F26]">Car Owner / Admin Account</p>
                  <p className="text-[11px] text-[#5B606B]">
                    Your listed cars appear on Browse Vehicles while only your account receives bookings and payments for them. Owner actions stay restricted until the Super Admin approves your LTO driver&apos;s license.
                  </p>
                </>
              )}
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} noValidate className="mt-5 space-y-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="s-first" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                  First name
                </label>
                <input
                  id="s-first"
                  value={first}
                  aria-invalid={Boolean(errors.first) || undefined}
                  onChange={(e) => {
                    setFirst(e.target.value);
                    clearErr('first');
                  }}
                  className={`h-10 w-full rounded-lg border px-3 text-sm ${
                    errors.first
                      ? 'border-[#B3261E] bg-[#FEF2F2]/50 focus:outline-none focus:ring-2 focus:ring-[#B3261E]/20'
                      : 'border-[#D5D8DE] bg-[#F4F5F7]'
                  }`}
                />
                {errors.first && <p className="mt-1 text-xs text-[#B3261E]">{errors.first}</p>}
              </div>
              <div>
                <label htmlFor="s-last" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                  Last name
                </label>
                <input
                  id="s-last"
                  value={last}
                  aria-invalid={Boolean(errors.last) || undefined}
                  onChange={(e) => {
                    setLast(e.target.value);
                    clearErr('last');
                  }}
                  className={`h-10 w-full rounded-lg border px-3 text-sm ${
                    errors.last
                      ? 'border-[#B3261E] bg-[#FEF2F2]/50 focus:outline-none focus:ring-2 focus:ring-[#B3261E]/20'
                      : 'border-[#D5D8DE] bg-[#F4F5F7]'
                  }`}
                />
                {errors.last && <p className="mt-1 text-xs text-[#B3261E]">{errors.last}</p>}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="s-email" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                  Email
                </label>
                <input
                  id="s-email"
                  type="email"
                  value={email}
                  aria-invalid={Boolean(errors.email) || undefined}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    clearErr('email');
                  }}
                  className={`h-10 w-full rounded-lg border px-3 text-sm ${
                    errors.email
                      ? 'border-[#B3261E] bg-[#FEF2F2]/50 focus:outline-none focus:ring-2 focus:ring-[#B3261E]/20'
                      : 'border-[#D5D8DE] bg-[#F4F5F7]'
                  }`}
                />
                {errors.email && <p className="mt-1 text-xs text-[#B3261E]">{errors.email}</p>}
              </div>

              <div>
                <label htmlFor="s-phone" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                  Contact number
                </label>
                <input
                  id="s-phone"
                  type="tel"
                  placeholder="0917 555 0123"
                  value={phone}
                  aria-invalid={Boolean(errors.phone) || undefined}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    clearErr('phone');
                  }}
                  className={`h-10 w-full rounded-lg border px-3 text-sm ${
                    errors.phone
                      ? 'border-[#B3261E] bg-[#FEF2F2]/50 focus:outline-none focus:ring-2 focus:ring-[#B3261E]/20'
                      : 'border-[#D5D8DE] bg-[#F4F5F7]'
                  }`}
                />
                {errors.phone && <p className="mt-1 text-xs text-[#B3261E]">{errors.phone}</p>}
              </div>
            </div>

            <div className="rounded-xl border border-[#E2E5EC] bg-[#F8F9FB] p-4 space-y-3">
              <p className="text-xs font-bold text-[#1C1F26]">
                {accountRole === 'admin'
                  ? "Owner LTO driver's license verification"
                  : "Driver's license verification"}
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="s-lic" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                    LTO License number
                  </label>
                  <input
                    id="s-lic"
                    placeholder="N01-23-000123"
                    value={license}
                    aria-invalid={Boolean(errors.license) || undefined}
                    onChange={(e) => {
                      setLicense(e.target.value);
                      clearErr('license');
                    }}
                    className={`font-mono-num h-10 w-full rounded-lg border bg-white px-3 text-sm ${
                      errors.license
                        ? 'border-[#B3261E] bg-[#FEF2F2]/50 focus:outline-none focus:ring-2 focus:ring-[#B3261E]/20'
                        : 'border-[#D5D8DE]'
                    }`}
                  />
                  {errors.license && <p className="mt-1 text-xs text-[#B3261E]">{errors.license}</p>}
                </div>
                <div>
                  <label htmlFor="s-lic-exp" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                    Expiration date
                  </label>
                  <ThemedDatePicker
                    id="s-lic-exp"
                    surface="white"
                    value={licenseExpiry}
                    yearRange={[new Date().getFullYear(), new Date().getFullYear() + 15]}
                    placeholder="Select expiry"
                    onChange={setLicenseExpiry}
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-dashed border-[#C5C9D6] bg-white px-3.5 py-2.5 text-xs">
                <span className="inline-flex items-center gap-2 font-medium text-[#4A4F5A]">
                  <UploadCloud className="h-4 w-4 text-[#6B47E9]" />
                  {licenseFileName
                    ? `Uploaded: ${licenseFileName}`
                    : "Upload driver's license photo (encrypted at rest)"}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleLicenseUpload}
                  className="sr-only"
                />
                <span className="font-semibold text-[#6B47E9]">Choose file</span>
              </label>

              <div className="border-t border-[#E2E5EC] pt-3 space-y-2.5">
                <p className="text-[11px] font-bold text-[#1C1F26]">
                  Secondary Government ID (required before vehicle handover)
                </p>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label htmlFor="s-gov-type" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                      ID type
                    </label>
                    <select
                      id="s-gov-type"
                      value={govIdType}
                      onChange={(e) => setGovIdType(e.target.value)}
                      className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-white px-2.5 text-xs"
                    >
                      {GOV_ID_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="s-gov-num" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                      ID number (optional now)
                    </label>
                    <input
                      id="s-gov-num"
                      placeholder="e.g. P1234567A"
                      value={govIdNumber}
                      onChange={(e) => setGovIdNumber(e.target.value)}
                      className="font-mono-num h-10 w-full rounded-lg border border-[#D5D8DE] bg-white px-3 text-xs"
                    />
                  </div>
                </div>
                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-dashed border-[#C5C9D6] bg-white px-3.5 py-2 text-xs">
                  <span className="inline-flex items-center gap-2 font-medium text-[#4A4F5A]">
                    <UploadCloud className="h-4 w-4 text-[#6B47E9]" />
                    {govIdFileName
                      ? `ID attached: ${govIdFileName}`
                      : 'Upload photo of valid government ID'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleGovIdUpload}
                    className="sr-only"
                  />
                  <span className="font-semibold text-[#6B47E9]">Choose file</span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="s-pw" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                  Password (min 8 chars)
                </label>
                <PasswordInput
                  id="s-pw"
                  value={pw}
                  autoComplete="new-password"
                  invalid={Boolean(errors.pw)}
                  onChange={(val) => {
                    setPw(val);
                    clearErr('pw');
                  }}
                />
                {errors.pw && <p className="mt-1 text-xs text-[#B3261E]">{errors.pw}</p>}
              </div>

              <div>
                <label htmlFor="s-pw2" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                  Confirm password
                </label>
                <PasswordInput
                  id="s-pw2"
                  value={pw2}
                  autoComplete="new-password"
                  invalid={Boolean(errors.pw2)}
                  onChange={(val) => {
                    setPw2(val);
                    clearErr('pw2');
                  }}
                />
                {errors.pw2 && <p className="mt-1 text-xs text-[#B3261E]">{errors.pw2}</p>}
              </div>
            </div>

            <div className="flex items-start gap-2.5 pt-1 text-xs text-[#4A4F5A]">
              <input
                id="s-agree"
                type="checkbox"
                checked={agree}
                aria-invalid={Boolean(errors.agree) || undefined}
                onChange={(e) => {
                  setAgree(e.target.checked);
                  clearErr('agree');
                }}
                className={`mt-0.5 h-4 w-4 cursor-pointer accent-[#6B47E9] ${
                  errors.agree ? 'ring-2 ring-[#B3261E]/60 rounded' : ''
                }`}
              />
              <span className="leading-relaxed">
                <label htmlFor="s-agree" className="cursor-pointer">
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
                  VeloRent Rental Policies
                </button>{' '}
                and{' '}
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
            {errors.agree && <p className="text-xs text-[#B3261E]">{errors.agree}</p>}

            {activeErrorEntries.length > 0 && (
              <div
                role="alert"
                className="rounded-xl border border-[#F2C6C2] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]"
              >
                <p className="font-semibold">Please complete or fix:</p>
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                  {activeErrorEntries.map(({ key, id, label }) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => focusFieldById(id)}
                      className="font-semibold underline underline-offset-2 hover:text-[#6B47E9] cursor-pointer"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={signupBusy}
              className="h-10 w-full rounded-lg bg-[#6B47E9] px-5 text-sm font-semibold text-white hover:bg-[#5935D6] disabled:opacity-60 cursor-pointer"
            >
              {signupBusy
                ? 'Creating account...'
                : accountRole === 'admin'
                ? 'Create Owner / Admin account'
                : 'Create account'}
            </button>
          </form>

          <p className="mt-5 text-center text-sm text-[#5B606B]">
            Already have an account?{' '}
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="font-semibold text-[#6B47E9] hover:underline cursor-pointer"
            >
              Log in
            </button>
          </p>
        </div>
      </div>
      <Footer onNavigate={onNavigate} />

      <PolicyModal
        open={policyOpen}
        activeTab={policyTab}
        onTabChange={setPolicyTab}
        onClose={() => setPolicyOpen(false)}
        onAccept={() => {
          setAgree(true);
          setErrors((prev) => ({ ...prev, agree: '' }));
        }}
      />
    </div>
  );
}
