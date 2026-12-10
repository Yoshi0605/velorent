import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { isAdminRole, isSuperAdminRole, User } from '../types';
import { NotificationBell } from './NotificationBell';

interface NavbarProps {
  user: User | null;
  currentPath: string;
  onNavigate: (path: string) => void;
  onLogout: () => void;
  variant?: 'hero' | 'page';
}

export function Navbar({
  user,
  currentPath,
  onNavigate,
  onLogout,
  variant = 'page',
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLink = (path: string) => {
    setMobileOpen(false);
    if (path === '/#how-it-works') {
      if (currentPath !== '/') {
        onNavigate('/');
        setTimeout(() => {
          document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' });
        }, 80);
      } else {
        document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' });
      }
      return;
    }
    onNavigate(path);
  };

  const isHome = currentPath === '/';
  const isBookings = currentPath === '/bookings';
  const isProfile = currentPath === '/profile';
  const isAdmin = currentPath.startsWith('/admin');

  const navLinkClass = (active: boolean) =>
    `text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 ${
      active
        ? 'text-[#6B47E9] underline decoration-2 underline-offset-4'
        : 'text-[#4A4F5A] hover:text-[#1C1F26]'
    }`;

  return (
    <div className={variant === 'hero' ? 'pt-4' : 'pt-4 pb-2'}>
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-8 rounded-2xl border border-black/5 bg-[#EAECEE] px-5 py-3 shadow-sm">
        {/* Zone 1: Brand wordmark */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            handleLink('/');
          }}
          className="font-display text-xl font-extrabold tracking-tight text-[#1C1F26] whitespace-nowrap shrink-0"
        >
          <span className="text-[#6B47E9]">Velo</span>Rent
        </a>

        {/* Zone 2: Primary text navigation links */}
        <nav className="hidden md:flex items-center gap-6" aria-label="Primary navigation">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              handleLink('/');
            }}
            className={navLinkClass(isHome)}
          >
            Browse vehicles
          </a>
          <a
            href="/#how-it-works"
            onClick={(e) => {
              e.preventDefault();
              handleLink('/#how-it-works');
            }}
            className={navLinkClass(false)}
          >
            How it works
          </a>
          <a
            href="/bookings"
            onClick={(e) => {
              e.preventDefault();
              handleLink('/bookings');
            }}
            className={navLinkClass(isBookings)}
          >
            My bookings
          </a>
          {user && user.role === 'customer' && (
            <a
              href="/profile"
              onClick={(e) => {
                e.preventDefault();
                handleLink('/profile');
              }}
              className={navLinkClass(isProfile)}
            >
              Profile
            </a>
          )}
          <a
            href="/admin"
            onClick={(e) => {
              e.preventDefault();
              handleLink('/admin');
            }}
            className={navLinkClass(isAdmin)}
          >
            {isSuperAdminRole(user?.role) ? 'Super Admin' : 'Owner portal'}
          </a>
        </nav>

        {/* Zone 3: Primary action zone */}
        <div className="hidden md:flex items-center gap-3 shrink-0">
          {user ? (
            <>
              <NotificationBell onNavigate={handleLink} />
              <button
                type="button"
                onClick={() => handleLink(isAdminRole(user.role) ? '/admin' : '/profile')}
                className="text-sm font-medium text-[#1C1F26] hover:text-[#6B47E9] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {user.first} {user.last}
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="h-9 rounded-lg bg-[#1C1F26] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#2F3441] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Log out
              </button>
            </>
          ) : (
            <>
              <a
                href="/login"
                onClick={(e) => {
                  e.preventDefault();
                  handleLink('/login');
                }}
                className="inline-flex h-9 items-center rounded-lg border border-[#D2D5DC] bg-white px-4 text-sm font-semibold text-[#1C1F26] transition-colors hover:bg-[#F7F8FA] whitespace-nowrap shrink-0"
              >
                Log in
              </a>
              <a
                href="/signup"
                onClick={(e) => {
                  e.preventDefault();
                  handleLink('/signup');
                }}
                className="inline-flex h-9 items-center rounded-lg bg-[#1C1F26] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#2F3441] whitespace-nowrap shrink-0"
              >
                Sign up
              </a>
            </>
          )}
        </div>

        {/* Mobile menu & notification trigger */}
        <div className="flex items-center gap-2 md:hidden">
          {user && <NotificationBell onNavigate={handleLink} />}
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label="Toggle navigation menu"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[#1C1F26] hover:bg-black/5"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </header>

      {/* Mobile navigation drawer */}
      {mobileOpen && (
        <div className="mx-auto mt-2 max-w-6xl rounded-xl border border-[#D5D8DE] bg-white p-4 shadow-md md:hidden">
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => handleLink('/')}
              className="rounded-lg px-3 py-2.5 text-left text-sm font-medium text-[#1C1F26] hover:bg-[#F4F5F7]"
            >
              Browse vehicles
            </button>
            <button
              type="button"
              onClick={() => handleLink('/#how-it-works')}
              className="rounded-lg px-3 py-2.5 text-left text-sm font-medium text-[#1C1F26] hover:bg-[#F4F5F7]"
            >
              How it works
            </button>
            <button
              type="button"
              onClick={() => handleLink('/bookings')}
              className="rounded-lg px-3 py-2.5 text-left text-sm font-medium text-[#1C1F26] hover:bg-[#F4F5F7]"
            >
              My bookings
            </button>
            {user && user.role === 'customer' && (
              <button
                type="button"
                onClick={() => handleLink('/profile')}
                className="rounded-lg px-3 py-2.5 text-left text-sm font-medium text-[#1C1F26] hover:bg-[#F4F5F7]"
              >
                Profile
              </button>
            )}
            <button
              type="button"
              onClick={() => handleLink('/admin')}
              className="rounded-lg px-3 py-2.5 text-left text-sm font-medium text-[#1C1F26] hover:bg-[#F4F5F7]"
            >
              {isSuperAdminRole(user?.role) ? 'Super Admin' : 'Owner portal'}
            </button>
            <div className="mt-2 flex items-center gap-2 border-t border-[#E5E7EB] pt-3">
              {user ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onLogout();
                  }}
                  className="h-10 w-full rounded-lg bg-[#1C1F26] px-4 text-sm font-semibold text-white"
                >
                  Log out ({user.first})
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => handleLink('/login')}
                    className="h-10 flex-1 rounded-lg border border-[#D2D5DC] bg-white px-4 text-sm font-semibold text-[#1C1F26]"
                  >
                    Log in
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLink('/signup')}
                    className="h-10 flex-1 rounded-lg bg-[#1C1F26] px-4 text-sm font-semibold text-white"
                  >
                    Sign up
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
