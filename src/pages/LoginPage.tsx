import { useState } from 'react';
import { User } from '../types';
import { DEMO_SIGNIN_PRESETS } from '../store/velorentStore';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { PasswordInput } from '../components/PasswordInput';

interface LoginPageProps {
  user: User | null;
  onNavigate: (path: string) => void;
  onLogout: () => void;
  onLogin: (email: string, password: string) => Promise<User | null>;
  onGoogleLogin?: () => Promise<User | null>;
}

export function LoginPage({
  user,
  onNavigate,
  onLogout,
  onLogin,
  onGoogleLogin,
}: LoginPageProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [emailErr, setEmailErr] = useState('');
  const [pwErr, setPwErr] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleErr, setGoogleErr] = useState('');

  const routeAfterAuth = (logged: User) => {
    if (logged.role === 'admin') {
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
      const logged = await onLogin(em, password);
      if (!logged) {
        setPwErr('Incorrect email or password.');
        return;
      }
      routeAfterAuth(logged);
    } catch {
      setPwErr('Unable to sign in right now. Please try again.');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleGoogleClick = async () => {
    if (!onGoogleLogin) return;
    setGoogleErr('');
    setGoogleBusy(true);
    try {
      const logged = await onGoogleLogin();
      if (logged) {
        routeAfterAuth(logged);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setGoogleErr('Unable to complete Google sign-in. Please allow popups and try again.');
      }
    } finally {
      setGoogleBusy(false);
    }
  };

  const fillDemo = (demoEmail: string, demoPw: string) => {
    setEmail(demoEmail);
    setPassword(demoPw);
    setEmailErr('');
    setPwErr('');
  };

  return (
    <div className="min-h-screen bg-[#F3F4F6] text-[#1C1F26]">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Navbar user={user} currentPath="/login" onNavigate={onNavigate} onLogout={onLogout} />

        <div className="mx-auto mt-10 max-w-md rounded-2xl border border-[#E2E5EC] bg-white p-6 sm:p-8">
          <p className="text-xs font-semibold text-[#6B47E9]">Welcome back</p>
          <h1 className="font-display mt-1 text-2xl font-extrabold">Log in to VeloRent</h1>
          <p className="mt-1 text-sm text-[#5B606B]">
            Access your vehicle reservations, payment proofs, or owner fleet dashboard across devices.
          </p>

          {onGoogleLogin && (
            <div className="mt-5">
              <button
                type="button"
                disabled={googleBusy || loginBusy}
                onClick={() => {
                  void handleGoogleClick();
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
                    ? 'Connecting with Google...'
                    : 'Continue with Google'}
                </span>
              </button>
              {googleErr && (
                <p className="mt-1.5 text-xs text-[#B3261E]">{googleErr}</p>
              )}

              <div className="my-5 flex items-center gap-3 text-[11px] font-medium text-[#7B8190]">
                <span className="h-px flex-1 bg-[#E2E5EC]" />
                <span>or log in with email &amp; password</span>
                <span className="h-px flex-1 bg-[#E2E5EC]" />
              </div>
            </div>
          )}

          <div className="rounded-xl border border-[#E2E5EC] bg-[#F8F9FB] p-3.5 text-xs text-[#4A4F5A]">
            <p className="font-semibold text-[#1C1F26]">Demo quick-fill for Sign In</p>
            <p className="mt-0.5 text-[11px] text-[#5B606B]">
              Valid test accounts ready for Sign In (auto-registers cleanly on first use):
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {DEMO_SIGNIN_PRESETS.map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => fillDemo(preset.email, preset.password)}
                  className="rounded-lg border border-[#D5D8DE] bg-white px-3 py-1.5 text-left font-medium text-[#1C1F26] hover:border-[#6B47E9] cursor-pointer"
                >
                  <span className="block font-semibold">
                    {preset.label}: {preset.email}
                  </span>
                  <span className="font-mono-num block text-[10px] text-[#5B606B]">
                    Password: {preset.password}
                  </span>
                </button>
              ))}
            </div>
          </div>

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
                <span>Remember me</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={loginBusy}
              className="h-10 w-full rounded-lg bg-[#6B47E9] px-5 text-sm font-semibold text-white hover:bg-[#5935D6] disabled:opacity-60 cursor-pointer"
            >
              {loginBusy ? 'Signing in...' : 'Log in'}
            </button>
          </form>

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
