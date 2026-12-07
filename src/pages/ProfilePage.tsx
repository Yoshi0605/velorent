import { useState } from 'react';
import { CheckCircle2, ShieldCheck, UploadCloud } from 'lucide-react';
import { User } from '../types';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { PasswordInput } from '../components/PasswordInput';
import { ThemedDatePicker } from '../components/ThemedDatePicker';

interface ProfilePageProps {
  user: User | null;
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
  }) => void;
  onChangePassword: (currentPw: string, newPw: string) => boolean;
}

export function ProfilePage({
  user,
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
  const [saved, setSaved] = useState(false);

  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confPw, setConfPw] = useState('');
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);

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

  const handleLicenseUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLicenseFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLicenseDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!first.trim() || !last.trim() || !phone.trim() || !license.trim()) return;

    const licenseChanged =
      license.trim().toUpperCase() !== user.license ||
      licenseFileName !== (user.licenseFileName || '');

    onUpdateProfile({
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
  };

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (newPw.length < 8) {
      setPwMsg({ ok: false, text: 'New password must be at least 8 characters.' });
      return;
    }
    if (newPw !== confPw) {
      setPwMsg({ ok: false, text: 'New passwords do not match.' });
      return;
    }
    const ok = onChangePassword(curPw, newPw);
    if (!ok) {
      setPwMsg({ ok: false, text: 'Current password is incorrect.' });
      return;
    }
    setCurPw('');
    setNewPw('');
    setConfPw('');
    setPwMsg({ ok: true, text: 'Password updated successfully.' });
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
                        Upload a clear front image of your LTO license for faster handoff.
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

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  {saved && (
                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1E6B34]">
                      <CheckCircle2 className="h-4 w-4" />
                      Changes saved.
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
      <Footer onNavigate={onNavigate} />
    </div>
  );
}
