import { useState } from 'react';
import { isAdminRole, User } from '../types';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { PasswordInput } from '../components/PasswordInput';

interface LoginPageProps {
  user: User | null;
  onNavigate: (path: string) => void;
  onLogout: () => void;
  onLogin: (email: string, password: string, rememberMe?: boolean) => Promise<User>;
  onRequestPasswordReset?: (email: string) => Promise<{ ok: boolean; message: string }>;
  onConfirmPasswordReset?: (payload: {
    email: string;
    code: string;
    newPassword: string;
  }) => Promise<{ ok: boolean }>;
}

export function LoginPage({
  user,
  onNavigate,
  onLogout,
  onLogin,
  onRequestPasswordReset,
  onConfirmPasswordReset,
}: LoginPageProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [emailErr, setEmailErr] = useState('');
  const [pwErr, setPwErr] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);

  const [resetOpen, setResetOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetNewPw, setResetNewPw] = useState('');
  const [resetSentMsg, setResetSentMsg] = useState('');
  const [resetErr, setResetErr] = useState('');
  const [resetSuccess, setResetSuccess] = useState('');
  const [resetBusy, setResetBusy] = useState(false);

  const routeAfterAuth = (logged: User) => {
    if (isAdminRole(logged.role)) {
      onNavigate('/admin');
      return;
    }
    if (!logged.phone || !logged.license) {
      onNavigate('/profile?setup=1');
      return;
    }
    onNavigate('/');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const em = email.trim();
    setEmailErr(em ? '' : 'Email is required.');
    setPwErr(password ? '' : 'Password is required.');
    if (!em || !password) return;

    setLoginBusy(true);
    try {
      const logged = await onLogin(em, password, rememberMe);
      routeAfterAuth(logged);
    } catch (err) {
      setPwErr(
        err instanceof Error && err.message
          ? err.message
          : 'Incorrect email or password.',
      );
    } finally {
      setLoginBusy(false);
    }
  };

  const handleSendResetCode = async () => {
    if (!onRequestPasswordReset) return;
    const targetEmail = (resetEmail || email).trim();
    if (!targetEmail) {
      setResetErr('Enter your registered email address first.');
      return;
    }
    setResetErr('');
    setResetSuccess('');
    setResetBusy(true);
    try {
      const res = await onRequestPasswordReset(targetEmail);
      setResetEmail(targetEmail);
      setResetSentMsg(res.message);
    } catch (err) {
      setResetErr(err instanceof Error ? err.message : 'Unable to send reset code.');
    } finally {
      setResetBusy(false);
    }
  };

  const handleApplyReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onConfirmPasswordReset) return;
    setResetErr('');
    setResetSuccess('');
    if (!resetEmail.trim() || !resetCode.trim() || resetNewPw.length < 8) {
      setResetErr('Enter your email, reset code, and a new password (min 8 chars).');
      return;
    }
    setResetBusy(true);
    try {
      await onConfirmPasswordReset({
        email: resetEmail.trim(),
        code: resetCode.trim(),
        newPassword: resetNewPw,
      });
      setResetSuccess('Password reset successful. You can now sign in with your new password.');
      setEmail(resetEmail.trim());
      setResetCode('');
      setResetNewPw('');
    } catch (err) {
      setResetErr(err instanceof Error ? err.message : 'Unable to verify reset code.');
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F3F4F6] text-[#1C1F26]">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Navbar user={user} currentPath="/login" onNavigate={onNavigate} onLogout={onLogout} />

        <div className="mx-auto mt-10 max-w-md rounded-2xl border border-[#E2E5EC] bg-white p-6 sm:p-8">
          <p className="text-xs font-semibold text-[#6B47E9]">Welcome back</p>
          <h1 className="font-display mt-1 text-2xl font-extrabold">Log in to VeloRent</h1>
          <p className="mt-1 text-sm text-[#5B606B]">
            Sign in with your registered email and password, or create a new account first.
          </p>

          <form onSubmit={(e) => void handleSubmit(e)} noValidate className="mt-5 space-y-4">
            <div>
              <label htmlFor="lem" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                Email
              </label>
              <input
                id="lem"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setEmailErr('');
                }}
                className="h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] px-3 text-sm"
              />
              {emailErr && <p className="mt-1 text-xs text-[#B3261E]">{emailErr}</p>}
            </div>

            <div>
              <label htmlFor="lpw" className="mb-1 block text-xs font-semibold text-[#5B606B]">
                Password
              </label>
              <PasswordInput
                id="lpw"
                value={password}
                autoComplete="current-password"
                onChange={(val) => {
                  setPassword(val);
                  setPwErr('');
                }}
              />
              {pwErr && <p className="mt-1 text-xs text-[#B3261E]">{pwErr}</p>}
            </div>

            <div className="flex items-center justify-between text-xs text-[#4A4F5A]">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 accent-[#6B47E9]"
                />
                <span>Keep me signed in</span>
              </label>
              {onRequestPasswordReset ? (
                <button
                  type="button"
                  onClick={() => {
                    setResetOpen((prev) => !prev);
                    setResetEmail((prev) => prev || email.trim());
                    setResetErr('');
                    setResetSuccess('');
                  }}
                  className="text-xs font-semibold text-[#6B47E9] hover:underline cursor-pointer"
                >
                  {resetOpen ? 'Hide reset' : 'Forgot password?'}
                </button>
              ) : (
                <span className="text-[11px] text-[#7B8190]">Synced across devices</span>
              )}
            </div>

            <button
              type="submit"
              disabled={loginBusy}
              className="h-10 w-full rounded-lg bg-[#6B47E9] px-5 text-sm font-semibold text-white hover:bg-[#5935D6] disabled:opacity-60 cursor-pointer"
            >
              {loginBusy ? 'Signing in...' : 'Log in'}
            </button>
          </form>

          {resetOpen && onRequestPasswordReset && onConfirmPasswordReset && (
            <form
              onSubmit={(e) => void handleApplyReset(e)}
              className="mt-5 rounded-xl border border-[#E2E5EC] bg-[#F8F9FB] p-4 space-y-3"
            >
              <p className="text-xs font-bold text-[#1C1F26]">Reset account password</p>
              <div className="flex gap-2">
                <input
                  type="email"
                  placeholder="Account email"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  className="h-9 flex-1 rounded-lg border border-[#D5D8DE] bg-white px-3 text-xs"
                />
                <button
                  type="button"
                  disabled={resetBusy}
                  onClick={() => void handleSendResetCode()}
                  className="h-9 rounded-lg border border-[#6B47E9] bg-white px-3 text-xs font-semibold text-[#6B47E9] hover:bg-[#F5F2FF] disabled:opacity-60 cursor-pointer"
                >
                  Send code
                </button>
              </div>
              {resetSentMsg && (
                <p className="text-[11px] text-[#4A4F5A]">
                  {resetSentMsg} (Check server logs in local/staging mode.)
                </p>
              )}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  placeholder="Reset code"
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value)}
                  className="font-mono-num h-9 rounded-lg border border-[#D5D8DE] bg-white px-3 text-xs"
                />
                <input
                  type="password"
                  placeholder="New password (min 8)"
                  value={resetNewPw}
                  onChange={(e) => setResetNewPw(e.target.value)}
                  className="h-9 rounded-lg border border-[#D5D8DE] bg-white px-3 text-xs"
                />
              </div>
              {resetErr && <p className="text-xs text-[#B3261E]">{resetErr}</p>}
              {resetSuccess && <p className="text-xs font-semibold text-[#1E6B34]">{resetSuccess}</p>}
              <button
                type="submit"
                disabled={resetBusy}
                className="h-9 w-full rounded-lg bg-[#1C1F26] px-4 text-xs font-semibold text-white hover:bg-[#2B303B] disabled:opacity-60 cursor-pointer"
              >
                {resetBusy ? 'Updating...' : 'Apply new password'}
              </button>
            </form>
          )}

          <p className="mt-5 text-center text-sm text-[#5B606B]">
            No account yet?{' '}
            <button
              type="button"
              onClick={() => onNavigate('/signup')}
              className="font-semibold text-[#6B47E9] hover:underline cursor-pointer"
            >
              Sign up
            </button>
          </p>
        </div>
      </div>
      <Footer onNavigate={onNavigate} />
    </div>
  );
}
