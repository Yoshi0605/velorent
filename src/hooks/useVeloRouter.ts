import { useCallback, useEffect, useMemo, useState } from 'react';

function getBrowserPath(): string {
  if (typeof window === 'undefined') return '/';
  return window.location.pathname + window.location.search;
}

function getTitleForPath(pathname: string): string {
  if (pathname.startsWith('/admin')) {
    return 'Owner Portal – VeloRent';
  }
  if (pathname.startsWith('/vehicle/')) {
    return 'Vehicle Details – VeloRent';
  }
  if (pathname.startsWith('/checkout/')) {
    return 'Review & Pay – VeloRent';
  }
  if (pathname === '/bookings') {
    return 'My Bookings – VeloRent';
  }
  if (pathname === '/profile') {
    return 'My Profile – VeloRent';
  }
  if (pathname === '/login') {
    return 'Log In – VeloRent';
  }
  if (pathname === '/signup') {
    return 'Create Account – VeloRent';
  }
  return 'VeloRent – Verified Vehicle Rentals Across Metro Manila';
}

export function useVeloRouter() {
  const [fullPath, setFullPath] = useState<string>(() => getBrowserPath());
  const [navTick, setNavTick] = useState(0);

  useEffect(() => {
    const onPopState = () => setFullPath(getBrowserPath());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const [pathname, searchStr = ''] = fullPath.split('?');
  const searchParams = useMemo(() => new URLSearchParams(searchStr), [searchStr]);

  useEffect(() => {
    document.title = getTitleForPath(pathname);
  }, [pathname]);

  const navigate = useCallback((nextPath: string) => {
    const normalized = nextPath.startsWith('/') ? nextPath : `/${nextPath}`;
    if (normalized !== getBrowserPath()) {
      window.history.pushState({}, '', normalized);
      setFullPath(normalized);
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    setNavTick((t) => t + 1);
  }, []);

  return {
    fullPath,
    pathname,
    searchParams,
    navTick,
    navigate,
  };
}
