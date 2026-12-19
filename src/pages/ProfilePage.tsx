import { useEffect, useState } from 'react';
import { CheckCircle2, Info, ShieldCheck, UploadCloud } from 'lucide-react';
import { isAdminRole, isSuperAdminRole, User } from '../types';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { PasswordInput } from '../components/PasswordInput';
import { PolicyModal, PolicyTab } from '../components/PolicyModal';
import { ThemedDatePicker } from '../components/ThemedDatePicker';
import { compressImageFile } from '../utils/compressImage';
import {
  validatePasswordChange,
  validatePhoneNumber,
} from '../utils/rentalHelpers';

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
    licenseStatus?: 'Verified' | 'Pending' | 'Not uploaded';
    dob?: string;
    address?: string;
  }) => Promise<void> | void;
  onChangePassword: (currentPw: string, newPw: string) => Promise<boolean>;
}

export function ProfilePage({
  user,
  setupMode = false,
  onNavigate,
  onLogout,
  onUpdateProfile,
  onChangePassword,
}: ProfilePageProps) {
  const [first, setFirst] = useState(user?.first || '');
  const [last, setLast] = useState(user?.last || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [license, setLicense] = useState(user?.license || '');
  const [licenseExpiry, setLicenseExpiry] = useState(user?.licenseExpiry || '');
  const [licenseFileName, setLicenseFileName] = useState(user?.licenseFileName || '');
  const [licenseDataUrl, setLicenseDataUrl] = useState<string | undefined>(
    user?.licenseDataUrl,
  );
  const [dob, setDob] = useState(user?.dob || '');
  const [address, setAddress] = useState(user?.address || '');
  const [consentAgreed, setConsentAgreed] = useState(Boolean(user?.phone && user?.license));
  const [policyOpen, setPolicyOpen] = useState(false);
  const [policyTab, setPolicyTab] = useState<PolicyTab>('rental');
  const [formError, setFormError] = useState('');
  const [saved, setSaved] = useState(false);

  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confPw, setConfPw] = useState('');
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!user) return;
    setFirst(user.first || '');
    setLast(user.last || '');
    setPhone(user.phone || '');
    setLicense(user.license || '');
    setLicenseExpiry(user.licenseExpiry || '');
    setLicenseFileName(user.licenseFileName || '');
    setLicenseDataUrl(user.licenseDataUrl);
    setDob(user.dob || '');
    setAddress(user.address || '');
    if (user.phone && user.license) {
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
    user?.licenseDataUrl,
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

  const needsOnboarding =
    user.role === 'customer' && (setupMode || !user.phone || !user.license);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!first.trim() || !last.trim() || !phone.trim() || !license.trim()) {
      setFormError("Please complete your name, contact number, and LTO driver's license number.");
      return;
    }
    const phoneErr = validatePhoneNumber(phone);
    if (phoneErr) {
      setFormError(phoneErr);
      return;
    }
    if (needsOnboarding && !consentAgreed) {
      setFormError('Please review and accept the VeloRent Rental Policies and Data Privacy Notice.');
      return;
    }

    const licenseChanged =
      license.trim().toUpperCase() !== user.license ||
      licenseFileName !== (user.licenseFileName || '');

    try {
      await onUpdateProfile({
        first: first.trim(),
        last: last.trim(),
        phone: phone.trim(),
        license: license.trim().toUpperCase(),
        licenseExpiry: licenseExpiry || undefined,
        licenseFileName: licenseFileName || undefined,
        licenseDataUrl,
        licenseStatus: licenseChanged
          ? licenseFileName
            ? 'Pending'
            : 'Not uploaded'
          : user.licenseStatus || (licenseFileName ? 'Pending' : 'Not uploaded'),
        dob,
        address: address.trim(),
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save profile changes.');
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const pwErr = validatePasswordChange(curPw, newPw, confPw);
    if (pwErr) {
      setPwMsg({ ok: false, text: pwErr });
      return;
    }
    try {
      const ok = await onChangePassword(curPw, newPw);
      if (!ok) {
        setPwMsg({ ok: false, text: 'Current password is incorrect.' });
        return;
      }
      setCurPw('');
      setNewPw('');
      setConfPw('');
      setPwMsg({ ok: true, text: 'Password updated and synced.' });
    } catch (err) {
      setPwMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to change password.',
      });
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
                Complete your renter registration (1 quick step)
              </p>
              <p className="text-[#4A4F5A]">
                Please add your contact number, LTO driver&apos;s license number, and accept the Rental Policies &amp; Data Privacy Notice before reserving a vehicle.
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
                Update your LTO driver&apos;s license number and upload a clear photo below so the Super Admin can approve your owner account to add cars and manage reservations.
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
                  : licenseStatus === 'Pending'
                  ? 'text-[#B45309]'
                  : 'text-[#5B606B]'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              License: {licenseStatus}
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

          {/* Right Profile, Driver's License & Password Cards */}
          <div className="space-y-6">
            <form
              onSubmit={handleSubmit}
              className="rounded-2xl border border-[#E2E5EC] bg-white p-6"
            >
              <h2 className="font-display text-lg font-bold text-[#1C1F26]">
                Personal information &amp; driver&apos;s license
              </h2>

              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#5B606B]">
                    First name
                  </label>
                  <input
                    required
                    value={first}
                    onChange={(e) => setFirst(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#5B606B]">
                    Last name
                  </label>
                  <input
                    required
                    value={last}
                    onChange={(e) => setLast(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                  />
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
                  <label className="mb-1 block text-xs font-semibold text-[#5B606B]">
                    Contact number
                  </label>
                  <input
                    required
                    placeholder="0917 555 0123"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
                  />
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

              {/* Dedicated Driver's License Section */}
              <div className="mt-6 rounded-xl border border-[#E2E5EC] bg-[#F8F9FB] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                    LTO Driver&apos;s license verification
                  </h3>
                  <span
                    className={`text-xs font-semibold ${
                      licenseStatus === 'Verified'
                        ? 'text-[#1E6B34]'
                        : licenseStatus === 'Pending'
                        ? 'text-[#B45309]'
                        : 'text-[#5B606B]'
                    }`}
                  >
                    Status: {licenseStatus}
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#5B606B]">
                      Driver&apos;s license number
                    </label>
                    <input
                      required
                      placeholder="N01-23-000123"
                      value={license}
                      onChange={(e) => setLicense(e.target.value)}
                      className="font-mono-num h-10 w-full rounded-lg border border-[#D5D8DE] bg-white px-3 text-sm"
                    />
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

                <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-dashed border-[#C5C9D6] bg-white p-3.5">
                  <div className="flex items-center gap-3">
                    {licenseDataUrl && (
                      <img
                        src={licenseDataUrl}
                        alt="Uploaded driver's license preview"
                        className="h-12 w-16 rounded border border-[#E2E5EC] object-cover"
                      />
                    )}
                    <div className="text-xs">
                      <p className="font-semibold text-[#1C1F26]">
                        {licenseFileName || "No license scan uploaded yet"}
                      </p>
                      <p className="text-[#5B606B]">
                        Upload a clear front photo of your LTO license for faster verification.
                      </p>
                    </div>
                  </div>
                  <label className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-xs font-semibold text-[#1C1F26] hover:border-[#6B47E9]">
                    <UploadCloud className="h-3.5 w-3.5 text-[#6B47E9]" />
                    <span>{licenseFileName ? 'Replace image' : 'Upload scan'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleLicenseUpload}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              {needsOnboarding && (
                <div className="mt-4 flex items-start gap-2.5 text-xs text-[#4A4F5A]">
                  <input
                    id="prof-agree"
                    type="checkbox"
                    checked={consentAgreed}
                    onChange={(e) => setConsentAgreed(e.target.checked)}
                    className="mt-0.5 h-4 w-4 cursor-pointer accent-[#6B47E9]"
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
                    .
                  </span>
                </div>
              )}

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
                    onChange={setCurPw}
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
                    onChange={setNewPw}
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
                    onChange={setConfPw}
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
          </div>
        </div>
      </div>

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
