import { useState } from 'react';
import { User } from '../types';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { PasswordInput } from '../components/PasswordInput';

interface LoginPageProps {
  user: User | null;
  onNavigate: (path: string) => void;
  onLogout: () => void;
  onLogin: (email: string, password: string) => User | null;
}

export function LoginPage({ user, onNavigate, onLogout, onLogin }: LoginPageProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [emailErr, setEmailErr] = useState('');
  const [pwErr, setPwErr] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const em = email.trim();
    setEmailErr(em ? '' : 'Email is required.');
    setPwErr(password ? '' : 'Password is required.');
    if (!em || !password) return;

    const logged = onLogin(em, password);
    if (!logged) {
      setPwErr('Incorrect email or password.');
      return;
    }

    onNavigate(logged.role === 'admin' ? '/admin' : '/');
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
            Access your vehicle reservations, payment proofs, or owner fleet dashboard.
          </p>

          <div className="mt-4 rounded-xl border border-[#E2E5EC] bg-[#F8F9FB] p-3.5 text-xs text-[#4A4F5A]">
            <p className="font-semibold text-[#1C1F26]">Demo quick-fill accounts</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => fillDemo('demo@velorent.ph', 'demo1234')}
                className="rounded-lg border border-[#D5D8DE] bg-white px-3 py-1.5 font-medium text-[#1C1F26] hover:border-[#6B47E9] cursor-pointer"
              >
                Customer: demo@velorent.ph
              </button>
              <button
                type="button"
                onClick={() => fillDemo('admin@velorent.ph', 'admin1234')}
                className="rounded-lg border border-[#D5D8DE] bg-white px-3 py-1.5 font-medium text-[#1C1F26] hover:border-[#6B47E9] cursor-pointer"
              >
                Owner/Admin: admin@velorent.ph
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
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
              className="h-10 w-full rounded-lg bg-[#6B47E9] px-5 text-sm font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
            >
              Log in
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
