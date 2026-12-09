/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo } from 'react';
import { MotionConfig } from 'motion/react';
import { FIREBASE_AUTH_PROVIDERS_URL } from './firebase';
import { HomePage } from './pages/HomePage';
import { VehicleDetailsPage } from './pages/VehicleDetailsPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { BookingsPage } from './pages/BookingsPage';
import { ProfilePage } from './pages/ProfilePage';
import { LoginPage } from './pages/LoginPage';
import { SignupPage } from './pages/SignupPage';
import { AdminDashboardPage, AdminTab } from './pages/AdminDashboardPage';
import { Navbar } from './components/Navbar';
import { VeloBotWidget } from './components/VeloBotWidget';
import { NotificationPopup } from './components/NotificationPopup';
import { NotificationContext } from './context/NotificationContext';
import { useVeloRouter } from './hooks/useVeloRouter';
import { useVeloRentController } from './hooks/useVeloRentController';

function HydratingRouteShell({
  currentPath,
  onNavigate,
  onLogout,
  label = 'Restoring your VeloRent session...',
}: {
  currentPath: string;
  onNavigate: (path: string) => void;
  onLogout: () => void;
  label?: string;
}) {
  return (
    <div className="min-h-screen bg-[#F3F4F6] text-[#1C1F26]">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Navbar user={null} currentPath={currentPath} onNavigate={onNavigate} onLogout={onLogout} />
        <div className="mx-auto mt-12 max-w-md rounded-2xl border border-[#E2E5EC] bg-white p-8 text-center">
          <div
            aria-hidden="true"
            className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-[#E2E5EC] border-t-[#6B47E9]"
          />
          <p className="mt-4 text-sm font-medium text-[#5B606B]">{label}</p>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const { pathname, searchParams, navTick, navigate } = useVeloRouter();
  const controller = useVeloRentController(() => navigate('/'));

  const {
    appReady,
    db,
    currentUser,
    fbUser,
    isFirebaseAdmin,
    needsOwnerEmailVerification,
    calendarReservations,
    visibleNotifications,
    popupNotification,
    setPopupNotification,
    liveNotice,
    setLiveNotice,
    storageWarning,
    setStorageWarning,
    authSyncTip,
    setAuthSyncTip,
    handleLogin,
    handleSignup,
    handleLogout,
    handleSendVerificationEmail,
    handleRefreshCloudVerification,
    handleSendPasswordReset,
    handleMarkNotificationRead,
    handleMarkAllNotificationsRead,
    handleCreateReservation,
    handleSubmitPayment,
    handleCancelReservation,
    handleSubmitFeedback,
    handleUpdateProfile,
    handleChangePassword,
    handleSaveVehicle,
    handleDeleteVehicle,
    handleToggleVehicleAvailability,
    handleUpdateReservationStatus,
    handleUpdatePaymentStatus,
    handleUpdateCustomerBan,
    handleUpdateUserRole,
    handleVerifyCustomerLicense,
  } = controller;

  const isBootingProtectedRoute =
    !appReady &&
    (pathname.startsWith('/checkout/') ||
      pathname === '/bookings' ||
      pathname === '/profile' ||
      pathname.startsWith('/admin'));

  const renderPage = () => {
    if (isBootingProtectedRoute) {
      return (
        <HydratingRouteShell
          currentPath={pathname}
          onNavigate={navigate}
          onLogout={handleLogout}
        />
      );
    }

    if (pathname.startsWith('/vehicle/')) {
      const id = Number(pathname.replace('/vehicle/', ''));
      const foundVehicle = db.vehicles.some((v) => v.id === id);
      if (!appReady && !foundVehicle) {
        return (
          <HydratingRouteShell
            currentPath="/"
            onNavigate={navigate}
            onLogout={handleLogout}
            label="Loading vehicle details..."
          />
        );
      }
      return (
        <VehicleDetailsPage
          vehicleId={id}
          initialStart={searchParams.get('start') || ''}
          initialEnd={searchParams.get('end') || ''}
          initialDriver={searchParams.get('driver') === '1'}
          vehicles={db.vehicles}
          reservations={calendarReservations}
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
          payments={db.payments}
          onNavigate={navigate}
          onLogout={handleLogout}
          onSubmitPayment={handleSubmitPayment}
        />
      );
    }

    if (pathname === '/bookings') {
      const receiptParam = searchParams.get('receipt');
      return (
        <BookingsPage
          user={currentUser}
          vehicles={db.vehicles}
          reservations={db.reservations}
          payments={db.payments}
          feedbacks={db.feedbacks}
          initialReceiptResId={receiptParam ? Number(receiptParam) : null}
          deepLinkTick={navTick}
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
          setupMode={searchParams.get('setup') === '1'}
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
          onSendPasswordReset={handleSendPasswordReset}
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
      const adminTabParam = searchParams.get('tab') as AdminTab | null;
      const adminIdParam = searchParams.get('id');
      return (
        <AdminDashboardPage
          user={currentUser}
          vehicles={db.vehicles}
          users={db.users}
          reservations={db.reservations}
          payments={db.payments}
          initialTab={adminTabParam || undefined}
          initialRecordId={adminIdParam ? Number(adminIdParam) : null}
          deepLinkTick={navTick}
          liveNotice={liveNotice}
          onDismissNotice={() => setLiveNotice(null)}
          isCloudConnected={Boolean(fbUser && isFirebaseAdmin)}
          needsOwnerEmailVerification={needsOwnerEmailVerification}
          isFirebaseSignedIn={Boolean(fbUser)}
          authSyncTip={authSyncTip}
          onDismissAuthSyncTip={() => setAuthSyncTip(null)}
          onSendVerificationEmail={handleSendVerificationEmail}
          onRefreshVerification={handleRefreshCloudVerification}
          onNavigate={navigate}
          onLogout={handleLogout}
          onSaveVehicle={handleSaveVehicle}
          onDeleteVehicle={handleDeleteVehicle}
          onToggleVehicleAvailability={handleToggleVehicleAvailability}
          onUpdateReservationStatus={handleUpdateReservationStatus}
          onUpdatePaymentStatus={handleUpdatePaymentStatus}
          onUpdateCustomerBan={handleUpdateCustomerBan}
          onVerifyCustomerLicense={handleVerifyCustomerLicense}
          onUpdateProfile={handleUpdateProfile}
          onChangePassword={handleChangePassword}
          onUpdateUserRole={handleUpdateUserRole}
        />
      );
    }

    return (
      <HomePage
        vehicles={db.vehicles}
        reservations={calendarReservations}
        feedbacks={db.feedbacks}
        user={currentUser}
        onNavigate={navigate}
        onLogout={handleLogout}
      />
    );
  };

  const showVeloBot = !pathname.startsWith('/admin');

  const notificationContextValue = useMemo(
    () => ({
      notifications: visibleNotifications,
      unreadCount: visibleNotifications.filter((n) => !n.read).length,
      markAsRead: handleMarkNotificationRead,
      markAllAsRead: handleMarkAllNotificationsRead,
    }),
    [visibleNotifications, handleMarkNotificationRead, handleMarkAllNotificationsRead],
  );

  return (
    <MotionConfig reducedMotion="user">
      <NotificationContext.Provider value={notificationContextValue}>
        {storageWarning && (
          <div
            role="alert"
            className="no-print fixed bottom-4 left-4 z-[90] flex max-w-md items-center gap-3 rounded-xl border border-[#F2C6C2] bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B] shadow-lg"
          >
            <span className="flex-1">{storageWarning}</span>
            <button
              type="button"
              onClick={() => setStorageWarning(null)}
              className="font-semibold underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}
        {!pathname.startsWith('/admin') && authSyncTip && (
          <div
            role="status"
            className="no-print fixed bottom-4 left-4 z-[89] flex max-w-md items-start gap-3 rounded-xl border border-[#D8CEF9] bg-white px-4 py-3 text-xs text-[#1C1F26] shadow-lg"
          >
            <span className="flex-1 leading-relaxed">
              {authSyncTip.message}{' '}
              {authSyncTip.showProvidersLink && (
                <a
                  href={FIREBASE_AUTH_PROVIDERS_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-[#6B47E9] underline"
                >
                  Enable Email/Password in Firebase
                </a>
              )}
            </span>
            <button
              type="button"
              onClick={() => setAuthSyncTip(null)}
              className="font-semibold text-[#5B606B] hover:text-[#1C1F26] cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}
        {currentUser && (
          <NotificationPopup
            notification={popupNotification}
            onDismiss={() => setPopupNotification(null)}
            onOpen={(notif) => {
              handleMarkNotificationRead(notif.id);
              setPopupNotification(null);
              navigate(notif.link);
            }}
          />
        )}
        {renderPage()}
        {showVeloBot && (
          <VeloBotWidget
            currentPage={pathname}
            user={currentUser}
            vehicles={db.vehicles}
            reservations={calendarReservations}
            payments={db.payments}
          />
        )}
      </NotificationContext.Provider>
    </MotionConfig>
  );
}
