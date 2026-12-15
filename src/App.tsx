/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo } from 'react';
import { MotionConfig } from 'motion/react';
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
  label = 'Loading VeloRent...',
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
    hasAdmin,
    requiresInviteForAdminSignup,
    agreements,
    inspections,
    documentAccessLogs,
    calendarReservations,
    visibleNotifications,
    popupNotification,
    setPopupNotification,
    liveNotice,
    setLiveNotice,
    actionError,
    setActionError,
    handleLogin,
    handleSignup,
    handleLogout,
    handleMarkNotificationRead,
    handleMarkAllNotificationsRead,
    handleCreateReservation,
    handleSubmitPayment,
    handleCancelReservation,
    handleSubmitFeedback,
    handleUpdateProfile,
    handleChangePassword,
    handleSaveVehicle,
    handleToggleVehicleAvailability,
    handleDeleteVehicle,
    handleUpdateReservationStatus,
    handleSuperAdminEditReservation,
    handleDeleteReservation,
    handleUpdatePaymentStatus,
    handleSuperAdminEditPayment,
    handleDeletePayment,
    handleUpdateCustomerBan,
    handleUpdateUserRole,
    handleVerifyCustomerLicense,
    handleSuperAdminEditUser,
    handleDeleteUser,
    handleSuperAdminEditFeedback,
    handleDeleteFeedback,
    handleResetBookingsAndCalendar,
    handleRequestEmailVerification,
    handleVerifyEmailCode,
    handleRequestPasswordReset,
    handleConfirmPasswordReset,
    handleDeleteOwnAccount,
    handleFetchPrivateDocument,
    handleCreateGatewayCheckout,
    handleSimulateSandboxWebhook,
    handleSignRentalAgreement,
    handleSubmitVehicleInspection,
  } = controller;

  const isBootingProtectedRoute =
    !appReady &&
    (pathname.startsWith('/checkout/') ||
      pathname === '/bookings' ||
      pathname === '/profile' ||
      pathname.startsWith('/admin'));

  useEffect(() => {
    let title = 'VeloRent – Verified Vehicle Rentals Across Metro Manila';
    if (pathname.startsWith('/vehicle/')) {
      const id = Number(pathname.replace('/vehicle/', ''));
      const found = db.vehicles.find((v) => v.id === id);
      title = found
        ? `${found.brand} ${found.model} (${found.year}) – VeloRent`
        : 'Vehicle Details – VeloRent';
    } else if (pathname.startsWith('/checkout/')) {
      title = 'Checkout – VeloRent';
    } else if (pathname === '/bookings') {
      title = 'My Bookings – VeloRent';
    } else if (pathname === '/profile') {
      title = 'Driver Verification & Profile – VeloRent';
    } else if (pathname === '/login') {
      title = 'Log In – VeloRent';
    } else if (pathname === '/signup') {
      title = 'Create Account – VeloRent';
    } else if (pathname.startsWith('/admin')) {
      title = 'Dealer & Staff Portal – VeloRent';
    }
    document.title = title;
  }, [pathname, db.vehicles]);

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
          reservations={calendarReservations}
          payments={db.payments}
          agreements={agreements}
          onNavigate={navigate}
          onLogout={handleLogout}
          onSubmitPayment={handleSubmitPayment}
          onCreateGatewayCheckout={handleCreateGatewayCheckout}
          onSimulateSandboxWebhook={handleSimulateSandboxWebhook}
          onSignRentalAgreement={handleSignRentalAgreement}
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
          agreements={agreements}
          inspections={inspections}
          initialReceiptResId={receiptParam ? Number(receiptParam) : null}
          deepLinkTick={navTick}
          onNavigate={navigate}
          onLogout={handleLogout}
          onCancelReservation={handleCancelReservation}
          onSubmitFeedback={handleSubmitFeedback}
          onSignRentalAgreement={handleSignRentalAgreement}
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
          onRequestEmailVerification={handleRequestEmailVerification}
          onVerifyEmailCode={handleVerifyEmailCode}
          onDeleteOwnAccount={handleDeleteOwnAccount}
          onFetchPrivateDocument={handleFetchPrivateDocument}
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
          onRequestPasswordReset={handleRequestPasswordReset}
          onConfirmPasswordReset={handleConfirmPasswordReset}
        />
      );
    }

    if (pathname === '/signup') {
      return (
        <SignupPage
          user={currentUser}
          hasAdmin={hasAdmin}
          requiresInviteForAdminSignup={requiresInviteForAdminSignup}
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
          feedbacks={db.feedbacks}
          agreements={agreements}
          inspections={inspections}
          documentAccessLogs={documentAccessLogs}
          initialTab={adminTabParam || undefined}
          initialRecordId={adminIdParam ? Number(adminIdParam) : null}
          deepLinkTick={navTick}
          liveNotice={liveNotice}
          onDismissNotice={() => setLiveNotice(null)}
          onNavigate={navigate}
          onLogout={handleLogout}
          onSaveVehicle={handleSaveVehicle}
          onToggleVehicleAvailability={handleToggleVehicleAvailability}
          onDeleteVehicle={handleDeleteVehicle}
          onUpdateReservationStatus={handleUpdateReservationStatus}
          onEditReservation={handleSuperAdminEditReservation}
          onDeleteReservation={handleDeleteReservation}
          onUpdatePaymentStatus={handleUpdatePaymentStatus}
          onEditPayment={handleSuperAdminEditPayment}
          onDeletePayment={handleDeletePayment}
          onUpdateCustomerBan={handleUpdateCustomerBan}
          onVerifyCustomerLicense={handleVerifyCustomerLicense}
          onFetchPrivateDocument={handleFetchPrivateDocument}
          onSubmitVehicleInspection={handleSubmitVehicleInspection}
          onEditUser={handleSuperAdminEditUser}
          onDeleteUser={handleDeleteUser}
          onEditFeedback={handleSuperAdminEditFeedback}
          onDeleteFeedback={handleDeleteFeedback}
          onUpdateProfile={handleUpdateProfile}
          onChangePassword={handleChangePassword}
          onUpdateUserRole={handleUpdateUserRole}
          feedbacksCount={db.feedbacks.length}
          notificationsCount={visibleNotifications.length}
          onResetBookingsAndCalendar={handleResetBookingsAndCalendar}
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
        {actionError && (
          <div
            role="alert"
            className="no-print fixed top-4 left-1/2 z-[90] flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center gap-3 rounded-xl border border-[#F2C6C2] bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B] shadow-lg"
          >
            <span className="flex-1">{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="font-semibold underline cursor-pointer"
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
              void handleMarkNotificationRead(notif.id);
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
