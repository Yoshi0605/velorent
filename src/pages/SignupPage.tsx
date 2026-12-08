import { useState } from 'react';
import { UploadCloud } from 'lucide-react';
import { User } from '../types';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { PasswordInput } from '../components/PasswordInput';
import { PolicyModal, PolicyTab } from '../components/PolicyModal';
import { ThemedDatePicker } from '../components/ThemedDatePicker';
import { compressImageFile } from '../utils/compressImage';

interface SignupPageProps {
  user: User | null;
  users: User[];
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
    password: string;
    role?: 'customer' | 'admin';
  }) => Promise<User>;
  onGoogleLogin?: () => Promise<User | null>;
}

export function SignupPage({
  user,
  users,
  onNavigate,
  onLogout,
  onSignup,
  onGoogleLogin,
}: SignupPageProps) {
  const [accountRole, setAccountRole] = useState<'customer' | 'admin'>('customer');
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [license, setLicense] = useState('');
  const [licenseExpiry, setLicenseExpiry] = useState('');
  const [licenseFileName, setLicenseFileName] = useState('');
  const [licenseDataUrl, setLicenseDataUrl] = useState<string | undefined>(undefined);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [agree, setAgree] = useState(false);
  const [policyOpen, setPolicyOpen] = useState(false);
  const [policyTab, setPolicyTab] = useState<PolicyTab>('rental');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [signupBusy, setSignupBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleErr, setGoogleErr] = useState('');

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

  const fillDemoSignup = (targetRole: 'customer' | 'admin') => {
    const suffix = String(Date.now()).slice(-4);
    const licNum = String(Math.floor(100000 + Math.random() * 899999));
    setAccountRole(targetRole);
    setErrors({});
    if (targetRole === 'customer') {
      setFirst('Gabriel');
      setLast('Mendoza');
      setEmail(`gabriel.mendoza.${suffix}@velorent.ph`);
      setPhone('0917 842 1904');
      setLicense(`N03-24-${licNum}`);
      setLicenseExpiry('2029-11-20');
    } else {
      setFirst('Sofia');
      setLast('Navarro');
      setEmail(`sofia.navarro.${suffix}@velorent.ph`);
      setPhone('0917 842 1905');
      setLicense(`OWNER-ADMIN-${suffix}`);
      setLicenseExpiry('');
    }
    setPw('VeloRent123!');
    setPw2('VeloRent123!');
    setAgree(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const em = email.trim();
    const lic = license.trim().toUpperCase();
    const nextErr: Record<string, string> = {
      first: first.trim() ? '' : 'First name is required.',
      last: last.trim() ? '' : 'Last name is required.',
      email: /^\S+@\S+\.\S+$/.test(em)
        ? users.some((u) => u.email.toLowerCase() === em.toLowerCase())
          ? 'Email already registered.'
          : ''
        : 'Enter a valid email address.',
      phone: /^[0-9+ -]{7,}$/.test(phone.trim()) ? '' : 'Enter a valid contact number.',
      license:
        accountRole === 'admin'
          ? ''
          : /^[A-Z0-9-]{6,20}$/.test(lic)
          ? ''
          : "Enter a valid LTO driver's license number (e.g. N01-23-000123).",
      pw: pw.length >= 8 ? '' : 'Password must be at least 8 characters.',
      pw2: pw2 === pw && pw2 ? '' : 'Passwords do not match.',
      agree: agree ? '' : 'You must agree to the rental policies.',
    };

    setErrors(nextErr);
    if (Object.values(nextErr).some(Boolean)) return;

    setSignupBusy(true);
    try {
      const created = await onSignup({
        first: first.trim(),
        last: last.trim(),
        email: em,
        phone: phone.trim(),
        license: accountRole === 'admin' ? lic || 'OWNER-ADMIN' : lic,
        licenseExpiry: licenseExpiry || undefined,
        licenseFileName: licenseFileName || undefined,
        licenseDataUrl,
        password: pw,
        role: accountRole,
      });
      onNavigate(created.role === 'admin' ? '/admin' : '/');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to create account.';
      setErrors((prev) => ({ ...prev, email: msg }));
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
            {accountRole === 'admin' ? 'Fleet owner registration' : 'Customer registration'}
          </p>
          <h1 className="font-display mt-1 text-2xl font-extrabold">Create a VeloRent account</h1>
          <p className="mt-1 text-sm text-[#5B606B]">
            {accountRole === 'admin'
              ? 'Register an owner/admin profile to list vehicles and manage reservations with your own name.'
              : "Sign up with your LTO driver's license details to reserve vehicles across Metro Manila."}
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
              Fleet Owner / Admin
            </button>
          </div>

          <div className="mt-3 rounded-xl border border-[#E2E5EC] bg-[#F8F9FB] p-3 text-xs text-[#4A4F5A]">
            <p className="font-semibold text-[#1C1F26]">Demo quick-fill for Sign Up</p>
            <p className="mt-0.5 text-[11px] text-[#5B606B]">
              Generates a valid unique test entry you can register immediately (password:{' '}
              <span className="font-mono-num font-semibold text-[#1C1F26]">VeloRent123!</span>):
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => fillDemoSignup('customer')}
                className="rounded-lg border border-[#D5D8DE] bg-white px-3 py-1.5 font-medium text-[#1C1F26] hover:border-[#6B47E9] cursor-pointer"
              >
                Fill valid Customer
              </button>
              <button
                type="button"
                onClick={() => fillDemoSignup('admin')}
                className="rounded-lg border border-[#D5D8DE] bg-white px-3 py-1.5 font-medium text-[#1C1F26] hover:border-[#6B47E9] cursor-pointer"
              >
                Fill valid Owner / Admin
              </button>
            </div>
          </div>

          {onGoogleLogin && (
            <div className="mt-5">
              <button
                type="button"
                disabled={googleBusy || signupBusy}
                onClick={async () => {
                  setGoogleErr('');
                  setGoogleBusy(true);
                  try {
                    const logged = await onGoogleLogin();
                    if (logged) {
                      if (logged.role === 'admin') {
                        onNavigate('/admin');
                      } else if (!logged.phone || !logged.license) {
                        onNavigate('/profile?setup=1');
                      } else {
                        onNavigate('/');
                      }
                    }
                  } catch (err) {
                    const msg = err instanceof Error ? err.message : '';
                    if (!msg.includes('popup-closed-by-user')) {
                      setGoogleErr('Unable to complete Google sign-in. Please allow popups and try again.');
                    }
                  } finally {
                    setGoogleBusy(false);
                  }
                }}
                className="flex h-10 w-full items-center justify-center gap-2.5 rounded-lg border border-[#D5D8DE] bg-white px-4 text-sm font-semibold text-[#1C1F26] transition-colors hover:border-[#6B47E9] hover:bg-[#F8F7FF] disabled:opacity-60 cursor-pointer"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                <span>
                  {googleBusy
                    ? 'Connecting Google account...'
                    : 'Sign up with Google (Completes onboarding)'}
                </span>
              </button>
              {googleErr && (
                <p className="mt-1.5 text-xs text-[#B3261E]">{googleErr}</p>
              )}
              <div className="my-5 flex items-center gap-3 text-[11px] font-medium text-[#7B8190]">
                <span className="h-px flex-1 bg-[#E2E5EC]" />
                <span>or register with email &amp; password</span>
                <span className="h-px flex-1 bg-[#E2E5EC]" />
              </div>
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
                  onChange={(e) => setFirst(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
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
                  onChange={(e) => setLast(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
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
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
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
                  onChange={(e) => setPhone(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                />
                {errors.phone && <p className="mt-1 text-xs text-[#B3261E]">{errors.phone}</p>}
              </div>
            </div>

            {accountRole === 'customer' && (
              <div className="rounded-xl border border-[#E2E5EC] bg-[#F8F9FB] p-4 space-y-3">
                <p className="text-xs font-bold text-[#1C1F26]">Driver&apos;s license verification</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="s-lic" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                      LTO License number
                    </label>
                    <input
                      id="s-lic"
                      placeholder="N01-23-000123"
                      value={license}
                      onChange={(e) => setLicense(e.target.value)}
                      className="font-mono-num h-10 w-full rounded-lg border border-[#D5D8DE] bg-white px-3 text-sm"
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
                      : "Upload scanned copy or photo of driver's license (optional)"}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleLicenseUpload}
                    className="sr-only"
                  />
                  <span className="font-semibold text-[#6B47E9]">Choose file</span>
                </label>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="s-pw" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                  Password (min 8 chars)
                </label>
                <PasswordInput
                  id="s-pw"
                  value={pw}
                  autoComplete="new-password"
                  onChange={setPw}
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
                  onChange={setPw2}
                />
                {errors.pw2 && <p className="mt-1 text-xs text-[#B3261E]">{errors.pw2}</p>}
              </div>
            </div>

            <div className="flex items-start gap-2.5 pt-1 text-xs text-[#4A4F5A]">
              <input
                id="s-agree"
                type="checkbox"
                checked={agree}
                onChange={(e) => setAgree(e.target.checked)}
                className="mt-0.5 h-4 w-4 cursor-pointer accent-[#6B47E9]"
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
