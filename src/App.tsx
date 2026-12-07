/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import {
  PaymentMethod,
  PaymentStatus,
  Reservation,
  ReservationStatus,
  User,
  Vehicle,
  VeloRentDB,
} from './types';
import {
  countDays,
  getTodayISO,
  loadDB,
  loadSessionUserId,
  saveDB,
  saveSessionUserId,
} from './store/velorentStore';
import { HomePage } from './pages/HomePage';
import { VehicleDetailsPage } from './pages/VehicleDetailsPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { BookingsPage } from './pages/BookingsPage';
import { ProfilePage } from './pages/ProfilePage';
import { LoginPage } from './pages/LoginPage';
import { SignupPage } from './pages/SignupPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { VeloBotWidget } from './components/VeloBotWidget';
import { RealtimeSyncClient, type SyncEventMeta } from './services/realtimeSync';

function getBrowserPath(): string {
  return window.location.pathname + window.location.search;
}

export default function App() {
  const [db, setDb] = useState<VeloRentDB>(() => loadDB());
  const [sessionUserId, setSessionUserId] = useState<number | null>(() =>
    loadSessionUserId(),
  );
  const [fullPath, setFullPath] = useState<string>(() => getBrowserPath());
  const [liveNotice, setLiveNotice] = useState<SyncEventMeta | null>(null);
  const dbRef = useRef<VeloRentDB>(db);
  dbRef.current = db;
  const syncClientRef = useRef<RealtimeSyncClient | null>(null);

  useEffect(() => {
    const onPop = () => setFullPath(getBrowserPath());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    const client = new RealtimeSyncClient(
      () => dbRef.current,
      (remoteDb, event) => {
        saveDB(remoteDb);
        setDb(remoteDb);
        if (event && event.summary) {
          setLiveNotice(event);
        }
      },
    );
    syncClientRef.current = client;
    const stop = client.start();
    return () => {
      syncClientRef.current = null;
      stop();
    };
  }, []);

  const navigate = (nextPath: string) => {
    if (nextPath !== fullPath) {
      window.history.pushState({}, '', nextPath);
      setFullPath(nextPath);
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const updateDB = (
    updater: (prev: VeloRentDB) => VeloRentDB,
    event?: Omit<SyncEventMeta, 'at'>,
  ) => {
    setDb((prev) => {
      const next = updater(prev);
      saveDB(next);
      syncClientRef.current?.publish(
        next,
        event ? { ...event, at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) } : undefined,
      );
      return next;
    });
  };

  const currentUser: User | null =
    db.users.find((u) => u.id === sessionUserId) || null;

  const handleLogin = (email: string, password: string): User | null => {
    const matched = db.users.find(
      (u) =>
        u.email.toLowerCase() === email.toLowerCase() && u.password === password,
    );
    if (!matched) return null;
    saveSessionUserId(matched.id);
    setSessionUserId(matched.id);
    return matched;
  };

  const handleSignup = (payload: {
    first: string;
    last: string;
    email: string;
    phone: string;
    license: string;
    licenseExpiry?: string;
    licenseFileName?: string;
    licenseDataUrl?: string;
    password: string;
  }): User => {
    const newId = Math.max(0, ...db.users.map((u) => u.id)) + 1;
    const newUser: User = {
      id: newId,
      first: payload.first,
      last: payload.last,
      email: payload.email,
      password: payload.password,
      phone: payload.phone,
      license: payload.license,
      licenseExpiry: payload.licenseExpiry,
      licenseFileName: payload.licenseFileName,
      licenseDataUrl: payload.licenseDataUrl,
      licenseStatus: payload.licenseFileName ? 'Pending' : 'Not uploaded',
      role: 'customer',
      banned: false,
      verified: false,
      registeredAt: getTodayISO(),
    };
    updateDB(
      (prev) => ({
        ...prev,
        users: [...prev.users, newUser],
      }),
      {
        type: 'user:signup',
        summary: `New customer registered: ${newUser.first} ${newUser.last}`,
      },
    );
    saveSessionUserId(newUser.id);
    setSessionUserId(newUser.id);
    return newUser;
  };

  const handleLogout = () => {
    saveSessionUserId(null);
    setSessionUserId(null);
    navigate('/');
  };

  const handleCreateReservation = (payload: {
    vehicleId: number;
    start: string;
    end: string;
    pickupHub: string;
    withDriver: boolean;
    note: string;
  }): Reservation => {
    const vehicle = db.vehicles.find((v) => v.id === payload.vehicleId)!;
    const days = countDays(payload.start, payload.end);
    const driverFeeTotal =
      payload.withDriver && vehicle.withDriverAvailable
        ? days * vehicle.driverRate
        : 0;
    const total = days * vehicle.rate + driverFeeTotal;
    const newRes: Reservation = {
      id: Math.max(0, ...db.reservations.map((r) => r.id)) + 1,
      userId: currentUser!.id,
      vehicleId: payload.vehicleId,
      start: payload.start,
      end: payload.end,
      pickupHub: payload.pickupHub,
      withDriver: payload.withDriver,
      driverFeeTotal,
      status: 'Pending',
      total,
      note: payload.note,
      createdAt: getTodayISO(),
    };
    updateDB(
      (prev) => ({
        ...prev,
        reservations: [...prev.reservations, newRes],
      }),
      {
        type: 'reservation:created',
        summary: `New reservation #${newRes.id} for ${vehicle.brand} ${vehicle.model}`,
      },
    );
    return newRes;
  };

  const handleSubmitPayment = (payload: {
    resId: number;
    method: PaymentMethod;
    accountName: string;
    accountNumber: string;
    ref: string;
    proofName?: string;
    proofDataUrl?: string;
  }) => {
    const res = db.reservations.find((r) => r.id === payload.resId);
    if (!res || !currentUser) return;
    updateDB(
      (prev) => {
        const existing = prev.payments.find((p) => p.resId === payload.resId);
        if (existing) {
          return {
            ...prev,
            payments: prev.payments.map((p) =>
              p.id === existing.id
                ? {
                    ...p,
                    method: payload.method,
                    accountName: payload.accountName,
                    accountNumber: payload.accountNumber,
                    ref: payload.ref,
                    proofName: payload.proofName,
                    proofDataUrl: payload.proofDataUrl,
                    status: 'Pending',
                    submittedAt: getTodayISO(),
                  }
                : p,
            ),
          };
        }
        const nextId = Math.max(0, ...prev.payments.map((p) => p.id)) + 1;
        return {
          ...prev,
          payments: [
            ...prev.payments,
            {
              id: nextId,
              resId: payload.resId,
              userId: currentUser.id,
              method: payload.method,
              accountName: payload.accountName,
              accountNumber: payload.accountNumber,
              ref: payload.ref,
              amount: res.total,
              status: 'Pending',
              proofName: payload.proofName,
              proofDataUrl: payload.proofDataUrl,
              submittedAt: getTodayISO(),
            },
          ],
        };
      },
      {
        type: 'payment:submitted',
        summary: `Payment proof submitted for reservation #${payload.resId}`,
      },
    );
  };

  const handleCancelReservation = (resId: number) => {
    updateDB(
      (prev) => ({
        ...prev,
        reservations: prev.reservations.map((r) =>
          r.id === resId ? { ...r, status: 'Cancelled' } : r,
        ),
      }),
      {
        type: 'reservation:cancelled',
        summary: `Reservation #${resId} cancelled by customer`,
      },
    );
  };

  const handleSubmitFeedback = (payload: {
    reservationId: number;
    vehicleId: number;
    rating: number;
    driverRating?: number;
    comment: string;
    withDriver: boolean;
  }) => {
    if (!currentUser) return;
    updateDB(
      (prev) => {
        const nextId = Math.max(0, ...prev.feedbacks.map((f) => f.id)) + 1;
        const nextFeedbacks = [
          ...prev.feedbacks,
          {
            id: nextId,
            reservationId: payload.reservationId,
            vehicleId: payload.vehicleId,
            userId: currentUser.id,
            userName: `${currentUser.first} ${currentUser.last}`,
            rating: payload.rating,
            driverRating: payload.driverRating,
            comment: payload.comment,
            date: getTodayISO(),
            withDriver: payload.withDriver,
          },
        ];
        const vehicleRatings = nextFeedbacks.filter(
          (f) => f.vehicleId === payload.vehicleId,
        );
        const avg =
          vehicleRatings.reduce((sum, f) => sum + f.rating, 0) /
          vehicleRatings.length;
        return {
          ...prev,
          feedbacks: nextFeedbacks,
          vehicles: prev.vehicles.map((v) =>
            v.id === payload.vehicleId
              ? { ...v, rating: Number(avg.toFixed(1)) }
              : v,
          ),
        };
      },
      {
        type: 'feedback:created',
        summary: `New ${payload.rating}-star review for reservation #${payload.reservationId}`,
      },
    );
  };

  const handleUpdateProfile = (updates: {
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
  }) => {
    if (!currentUser) return;
    updateDB(
      (prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.id === currentUser.id ? { ...u, ...updates } : u,
        ),
      }),
      {
        type: 'user:updated',
        summary: `${updates.first} ${updates.last} updated profile / driver's license details`,
      },
    );
  };

  const handleChangePassword = (currentPw: string, newPw: string): boolean => {
    if (!currentUser || currentUser.password !== currentPw) return false;
    updateDB((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === currentUser.id ? { ...u, password: newPw } : u,
      ),
    }));
    return true;
  };

  const handleSaveVehicle = (
    vehicleData: Omit<Vehicle, 'id'> & { id?: number },
  ) => {
    updateDB(
      (prev) => {
        if (vehicleData.id) {
          return {
            ...prev,
            vehicles: prev.vehicles.map((v) =>
              v.id === vehicleData.id ? { ...v, ...vehicleData, id: v.id } : v,
            ),
          };
        }
        const nextId = Math.max(0, ...prev.vehicles.map((v) => v.id)) + 1;
        return {
          ...prev,
          vehicles: [...prev.vehicles, { ...vehicleData, id: nextId }],
        };
      },
      {
        type: vehicleData.id ? 'vehicle:updated' : 'vehicle:created',
        summary: `${vehicleData.id ? 'Updated' : 'Listed'} ${vehicleData.brand} ${vehicleData.model}`,
      },
    );
  };

  const handleDeleteVehicle = (vehicleId: number) => {
    updateDB(
      (prev) => ({
        ...prev,
        vehicles: prev.vehicles.filter((v) => v.id !== vehicleId),
      }),
      {
        type: 'vehicle:deleted',
        summary: `Vehicle #${vehicleId} removed from fleet`,
      },
    );
  };

  const handleToggleVehicleAvailability = (vehicleId: number) => {
    updateDB(
      (prev) => ({
        ...prev,
        vehicles: prev.vehicles.map((v) =>
          v.id === vehicleId
            ? {
                ...v,
                available: v.available === 'Available' ? 'Unavailable' : 'Available',
              }
            : v,
        ),
      }),
      {
        type: 'vehicle:toggled',
        summary: `Updated vehicle #${vehicleId} availability`,
      },
    );
  };

  const handleUpdateReservationStatus = (
    resId: number,
    status: ReservationStatus,
    adminNote?: string,
  ) => {
    updateDB(
      (prev) => ({
        ...prev,
        reservations: prev.reservations.map((r) =>
          r.id === resId
            ? { ...r, status, adminNote: adminNote ?? r.adminNote }
            : r,
        ),
      }),
      {
        type: 'reservation:updated',
        summary: `Reservation #${resId} marked ${status}`,
      },
    );
  };

  const handleUpdatePaymentStatus = (
    paymentId: number,
    status: PaymentStatus,
  ) => {
    updateDB(
      (prev) => ({
        ...prev,
        payments: prev.payments.map((p) =>
          p.id === paymentId ? { ...p, status } : p,
        ),
      }),
      {
        type: 'payment:updated',
        summary: `Payment #${paymentId} marked ${status}`,
      },
    );
  };

  const handleUpdateCustomerBan = (
    userId: number,
    banned: boolean,
    banReason?: string,
    banRemarks?: string,
  ) => {
    updateDB(
      (prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.id === userId ? { ...u, banned, banReason, banRemarks } : u,
        ),
      }),
      {
        type: 'customer:updated',
        summary: `Customer #${userId} ${banned ? 'banned' : 'restored'}`,
      },
    );
  };

  const handleVerifyCustomerLicense = (
    userId: number,
    status: 'Verified' | 'Pending',
  ) => {
    updateDB(
      (prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.id === userId
            ? { ...u, licenseStatus: status, verified: status === 'Verified' }
            : u,
        ),
      }),
      {
        type: 'customer:license',
        summary: `Customer #${userId} driver's license marked ${status}`,
      },
    );
  };

  // Route matching
  const [pathname, searchStr = ''] = fullPath.split('?');
  const searchParams = new URLSearchParams(searchStr);

  const renderPage = () => {
    if (pathname.startsWith('/vehicle/')) {
      const id = Number(pathname.replace('/vehicle/', ''));
      return (
        <VehicleDetailsPage
          vehicleId={id}
          initialStart={searchParams.get('start') || ''}
          initialEnd={searchParams.get('end') || ''}
          initialDriver={searchParams.get('driver') === '1'}
          vehicles={db.vehicles}
          reservations={db.reservations}
          feedbacks={db.feedbacks}
          user={currentUser}
          onNavigate={navigate}
          onLogout={handleLogout}
          onCreateReservation={handleCreateReservation}
        />
      );
    }

    if (pathname.startsWith('/checkout/')) {
      const resId = Number(pathname.replace('/checkout/', ''));
      return (
        <CheckoutPage
          reservationId={resId}
          user={currentUser}
          vehicles={db.vehicles}
          reservations={db.reservations}
          onNavigate={navigate}
          onLogout={handleLogout}
          onSubmitPayment={handleSubmitPayment}
        />
      );
    }

    if (pathname === '/bookings') {
      return (
        <BookingsPage
          user={currentUser}
          vehicles={db.vehicles}
          reservations={db.reservations}
          payments={db.payments}
          feedbacks={db.feedbacks}
          onNavigate={navigate}
          onLogout={handleLogout}
          onCancelReservation={handleCancelReservation}
          onSubmitFeedback={handleSubmitFeedback}
        />
      );
    }

    if (pathname === '/profile') {
      return (
        <ProfilePage
          user={currentUser}
          onNavigate={navigate}
          onLogout={handleLogout}
          onUpdateProfile={handleUpdateProfile}
          onChangePassword={handleChangePassword}
        />
      );
    }

    if (pathname === '/login') {
      return (
        <LoginPage
          user={currentUser}
          onNavigate={navigate}
          onLogout={handleLogout}
          onLogin={handleLogin}
        />
      );
    }

    if (pathname === '/signup') {
      return (
        <SignupPage
          user={currentUser}
          users={db.users}
          onNavigate={navigate}
          onLogout={handleLogout}
          onSignup={handleSignup}
        />
      );
    }

    if (pathname.startsWith('/admin')) {
      return (
        <AdminDashboardPage
          user={currentUser}
          vehicles={db.vehicles}
          users={db.users}
          reservations={db.reservations}
          payments={db.payments}
          liveNotice={liveNotice}
          onDismissNotice={() => setLiveNotice(null)}
          onNavigate={navigate}
          onLogout={handleLogout}
          onSaveVehicle={handleSaveVehicle}
          onDeleteVehicle={handleDeleteVehicle}
          onToggleVehicleAvailability={handleToggleVehicleAvailability}
          onUpdateReservationStatus={handleUpdateReservationStatus}
          onUpdatePaymentStatus={handleUpdatePaymentStatus}
          onUpdateCustomerBan={handleUpdateCustomerBan}
          onVerifyCustomerLicense={handleVerifyCustomerLicense}
        />
      );
    }

    return (
      <HomePage
        vehicles={db.vehicles}
        reservations={db.reservations}
        user={currentUser}
        onNavigate={navigate}
        onLogout={handleLogout}
      />
    );
  };

  const showVeloBot = !pathname.startsWith('/admin');

  return (
    <MotionConfig reducedMotion="user">
      {renderPage()}
      {showVeloBot && (
        <VeloBotWidget
          currentPage={pathname}
          user={currentUser}
          vehicles={db.vehicles}
          reservations={db.reservations}
          payments={db.payments}
        />
      )}
    </MotionConfig>
  );
}
