import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PILOT_TENANT_ID,
  type AppNotification,
  type BootstrapResponse,
  type FuelLevel,
  type LicenseVerificationStatus,
  type PaymentMethod,
  type PaymentStatus,
  type Reservation,
  type ReservationStatus,
  type User,
  type Vehicle,
} from '../types';
import {
  clearLegacyClientStorage,
  createEmptyDB,
} from '../utils/rentalHelpers';
import {
  ApiRequestError,
  apiAdminUpdateCustomer,
  apiChangePassword,
  apiConfirmPasswordReset,
  apiCreateGatewayCheckout,
  apiCreateReservation,
  apiDeleteCustomer,
  apiDeleteFeedback,
  apiDeleteOwnAccount,
  apiDeletePayment,
  apiDeleteReservation,
  apiDeleteVehicle,
  apiFetchBootstrap,
  apiFetchPrivateDocument,
  apiLogin,
  apiLogout,
  apiMarkNotificationRead,
  apiRequestEmailVerification,
  apiRequestPasswordReset,
  apiResetRecords,
  apiSaveVehicle,
  apiSignRentalAgreement,
  apiSignup,
  apiSimulateSandboxWebhook,
  apiSubmitFeedback,
  apiSubmitPayment,
  apiSubmitVehicleInspection,
  apiSuperAdminEditFeedback,
  apiSuperAdminEditPayment,
  apiSuperAdminEditReservation,
  apiToggleVehicleAvailability,
  apiUpdatePaymentStatus,
  apiUpdateProfile,
  apiUpdateReservationStatus,
  apiVerifyEmailCode,
} from '../services/apiClient';

function createInitialState(): BootstrapResponse {
  return {
    ...createEmptyDB(),
    user: null,
    hasAdmin: false,
    requiresInviteForAdminSignup: false,
    availabilitySlots: [],
    agreements: [],
    inspections: [],
    documentAccessLogs: [],
    pilotTenantId: PILOT_TENANT_ID,
  };
}

export function useVeloRentController(onNavigateHome: () => void) {
  const [state, setState] = useState<BootstrapResponse>(createInitialState);
  const [appReady, setAppReady] = useState(false);
  const [popupNotification, setPopupNotification] = useState<AppNotification | null>(null);
  const [liveNotice, setLiveNotice] = useState<{
    type: string;
    summary: string;
    at: string;
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const baselineCapturedRef = useRef(false);
  const lastUserIdRef = useRef<number | null>(null);

  const syncBootstrap = useCallback(async (): Promise<BootstrapResponse | null> => {
    try {
      const next = await apiFetchBootstrap();
      setState(next);

      const nextUserId = next.user?.id ?? null;
      if (nextUserId !== lastUserIdRef.current) {
        lastUserIdRef.current = nextUserId;
        baselineCapturedRef.current = false;
        seenNotifIdsRef.current = new Set();
        if (!nextUserId) {
          setPopupNotification(null);
        }
      }

      if (next.user) {
        if (!baselineCapturedRef.current) {
          baselineCapturedRef.current = true;
          next.notifications.forEach((n) => seenNotifIdsRef.current.add(n.id));
          const latestUnread = next.notifications.find((n) => !n.read) ?? null;
          if (latestUnread) {
            setPopupNotification(latestUnread);
          }
        } else {
          const newlyArrived = next.notifications.find(
            (n) => !n.read && !seenNotifIdsRef.current.has(n.id),
          );
          next.notifications.forEach((n) => seenNotifIdsRef.current.add(n.id));
          if (newlyArrived) {
            setPopupNotification(newlyArrived);
          }
        }
      }

      return next;
    } catch {
      return null;
    } finally {
      setAppReady(true);
    }
  }, []);

  useEffect(() => {
    clearLegacyClientStorage();
    void syncBootstrap();

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void syncBootstrap();
      }
    }, 60000);

    const onFocus = () => {
      void syncBootstrap();
    };
    window.addEventListener('focus', onFocus);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocus);
    };
  }, [syncBootstrap]);

  const calendarReservations = useMemo<Reservation[]>(() => {
    const byId = new Map<number, Reservation>();
    state.availabilitySlots.forEach((slot) => {
      byId.set(slot.id, {
        id: slot.id,
        userId: 0,
        vehicleId: slot.vehicleId,
        start: slot.start,
        end: slot.end,
        pickupHub: '',
        withDriver: false,
        driverFeeTotal: 0,
        status: slot.status,
        total: 0,
        note: '',
        createdAt: '',
      });
    });
    state.reservations.forEach((r) => {
      byId.set(r.id, r);
    });
    return Array.from(byId.values());
  }, [state.availabilitySlots, state.reservations]);

  const visibleNotifications = useMemo(() => {
    if (!state.user) return [];
    return state.notifications
      .slice()
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }, [state.notifications, state.user]);

  const reportError = useCallback((err: unknown, fallback: string) => {
    const msg = err instanceof Error && err.message ? err.message : fallback;
    setActionError(msg);
  }, []);

  const handleLogin = useCallback(
    async (email: string, password: string, rememberMe = true): Promise<User> => {
      setActionError(null);
      const result = await apiLogin(email, password, rememberMe);
      await syncBootstrap();
      return result.user;
    },
    [syncBootstrap],
  );

  const handleSignup = useCallback(
    async (payload: {
      first: string;
      last: string;
      email: string;
      phone: string;
      license: string;
      licenseExpiry?: string;
      licenseFileName?: string;
      licenseDataUrl?: string;
      govIdType?: string;
      govIdNumber?: string;
      govIdFileName?: string;
      govIdDataUrl?: string;
      privacyConsentAccepted?: boolean;
      password: string;
      role?: 'customer' | 'admin';
      inviteCode?: string;
    }): Promise<User> => {
      setActionError(null);
      const result = await apiSignup(payload);
      await syncBootstrap();
      return result.user;
    },
    [syncBootstrap],
  );

  const handleLogout = useCallback(async () => {
    setActionError(null);
    await apiLogout();
    setPopupNotification(null);
    setLiveNotice(null);
    await syncBootstrap();
    onNavigateHome();
  }, [onNavigateHome, syncBootstrap]);

  const handleMarkNotificationRead = useCallback(
    async (notifId: string) => {
      setState((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) =>
          n.id === notifId ? { ...n, read: true } : n,
        ),
      }));
      try {
        await apiMarkNotificationRead({ id: notifId });
      } catch {
        // non-fatal
      }
    },
    [],
  );

  const handleMarkAllNotificationsRead = useCallback(async () => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, read: true })),
    }));
    try {
      await apiMarkNotificationRead({ markAll: true });
    } catch {
      // non-fatal
    }
  }, []);

  const handleCreateReservation = useCallback(
    async (payload: {
      vehicleId: number;
      start: string;
      end: string;
      pickupHub: string;
      withDriver: boolean;
      note: string;
    }): Promise<Reservation> => {
      setActionError(null);
      const { reservation } = await apiCreateReservation(payload);
      await syncBootstrap();
      return reservation;
    },
    [syncBootstrap],
  );

  const handleSubmitPayment = useCallback(
    async (payload: {
      resId: number;
      method: PaymentMethod;
      accountName: string;
      accountNumber: string;
      ref: string;
      walletProvider?: 'GCash' | 'Maya';
      bankName?: string;
      cardBrand?: 'Visa' | 'Mastercard' | 'JCB' | 'Amex';
      cardExpiry?: string;
      proofName?: string;
      proofDataUrl?: string;
    }) => {
      setActionError(null);
      await apiSubmitPayment(payload);
      await syncBootstrap();
    },
    [syncBootstrap],
  );

  const handleCancelReservation = useCallback(
    async (resId: number, reason: string) => {
      setActionError(null);
      try {
        await apiUpdateReservationStatus({
          id: resId,
          status: 'Cancel Requested',
          cancellationReason: reason,
          rejectionReason: reason,
        });
        await syncBootstrap();
      } catch (err) {
        reportError(err, 'Unable to submit cancellation request.');
        throw err;
      }
    },
    [reportError, syncBootstrap],
  );

  const handleSubmitFeedback = useCallback(
    async (payload: {
      reservationId: number;
      vehicleId: number;
      rating: number;
      driverRating?: number;
      comment: string;
      withDriver: boolean;
    }) => {
      setActionError(null);
      try {
        await apiSubmitFeedback({
          reservationId: payload.reservationId,
          rating: payload.rating,
          driverRating: payload.driverRating,
          comment: payload.comment,
        });
        await syncBootstrap();
      } catch (err) {
        reportError(err, 'Unable to submit review.');
      }
    },
    [reportError, syncBootstrap],
  );

  const handleUpdateProfile = useCallback(
    async (updates: {
      first: string;
      last: string;
      phone: string;
      license: string;
      licenseExpiry?: string;
      licenseFileName?: string;
      licenseDataUrl?: string;
      govIdType?: string;
      govIdNumber?: string;
      govIdFileName?: string;
      govIdDataUrl?: string;
      privacyConsentAccepted?: boolean;
      licenseStatus?: LicenseVerificationStatus;
      dob?: string;
      address?: string;
    }) => {
      setActionError(null);
      try {
        await apiUpdateProfile(updates);
        await syncBootstrap();
      } catch (err) {
        reportError(err, 'Unable to update profile.');
        throw err;
      }
    },
    [reportError, syncBootstrap],
  );

  const handleChangePassword = useCallback(
    async (currentPw: string, newPw: string): Promise<boolean> => {
      setActionError(null);
      try {
        await apiChangePassword(currentPw, newPw);
        return true;
      } catch (err) {
        if (err instanceof ApiRequestError && err.status === 401) {
          return false;
        }
        reportError(err, 'Unable to change password.');
        throw err;
      }
    },
    [reportError],
  );

  const handleSaveVehicle = useCallback(
    async (v: Omit<Vehicle, 'id'> & { id?: number }) => {
      setActionError(null);
      try {
        const { vehicle } = await apiSaveVehicle(v);
        setLiveNotice({
          type: 'vehicle',
          summary: `${vehicle.brand} ${vehicle.model} saved and synced.`,
          at: new Date().toLocaleTimeString(),
        });
        await syncBootstrap();
      } catch (err) {
        reportError(err, 'Unable to save vehicle listing.');
        throw err;
      }
    },
    [reportError, syncBootstrap],
  );

  const handleToggleVehicleAvailability = useCallback(
    async (vehicleId: number) => {
      setActionError(null);
      try {
        await apiToggleVehicleAvailability(vehicleId);
        await syncBootstrap();
      } catch (err) {
        reportError(err, 'Unable to toggle vehicle availability.');
      }
    },
    [reportError, syncBootstrap],
  );

  const handleUpdateReservationStatus = useCallback(
    async (
      resId: number,
      status: ReservationStatus,
      adminNote?: string,
      rejectionReason?: string,
    ) => {
      setActionError(null);
      try {
        await apiUpdateReservationStatus({
          id: resId,
          status,
          adminNote,
          rejectionReason,
        });
        await syncBootstrap();
      } catch (err) {
        reportError(err, 'Unable to update reservation status.');
      }
    },
    [reportError, syncBootstrap],
  );

  const handleUpdatePaymentStatus = useCallback(
    async (
      paymentId: number,
      status: PaymentStatus,
      rejectionReason?: string,
    ) => {
      if (status !== 'Verified' && status !== 'Rejected') return;
      setActionError(null);
      try {
        await apiUpdatePaymentStatus({
          id: paymentId,
          status,
          rejectionReason,
        });
        await syncBootstrap();
      } catch (err) {
        reportError(err, 'Unable to update payment status.');
      }
    },
    [reportError, syncBootstrap],
  );

  const handleUpdateCustomerBan = useCallback(
    async (
      userId: number,
      banned: boolean,
      banReason?: string,
      banRemarks?: string,
    ) => {
      setActionError(null);
      try {
        await apiAdminUpdateCustomer({
          action: 'ban',
          userId,
          banned,
          banReason,
          banRemarks,
        });
        await syncBootstrap();
      } catch (err) {
        reportError(err, 'Unable to update customer access.');
      }
    },
    [reportError, syncBootstrap],
  );

  const handleUpdateUserRole = useCallback(
    async (userId: number, role: 'admin' | 'customer') => {
      setActionError(null);
      try {
        await apiAdminUpdateCustomer({ action: 'role', userId, role });
        await syncBootstrap();
      } catch (err) {
        reportError(err, 'Unable to update user role.');
      }
    },
    [reportError, syncBootstrap],
  );

  const handleVerifyCustomerLicense = useCallback(
    async (
      userId: number,
      status: Exclude<LicenseVerificationStatus, 'Not uploaded'>,
      verificationNotes?: string,
    ) => {
      setActionError(null);
      try {
        await apiAdminUpdateCustomer({
          action: 'verify_license',
          userId,
          status,
          verificationNotes,
        });
        await syncBootstrap();
      } catch (err) {
        reportError(err, 'Unable to update verification status.');
      }
    },
    [reportError, syncBootstrap],
  );

  const handleDeleteVehicle = useCallback(
    async (vehicleId: number) => {
      setActionError(null);
      try {
        await apiDeleteVehicle(vehicleId);
        await syncBootstrap();
      } catch (err) {
        reportError(err, 'Unable to delete vehicle listing.');
        throw err;
      }
    },
    [reportError, syncBootstrap],
  );

  const handleSuperAdminEditReservation = useCallback(
    async (payload: {
      id: number;
      vehicleId?: number;
      start: string;
      end: string;
      pickupHub: string;
      withDriver: boolean;
      status: ReservationStatus;
      total?: number;
      note?: string;
      adminNote?: string | null;
      rejectionReason?: string | null;
    }) => {
      setActionError(null);
      try {
        await apiSuperAdminEditReservation(payload);
        await syncBootstrap();
      } catch (err) {
        reportError(err, 'Unable to update reservation record.');
        throw err;
      }
    },
    [reportError, syncBootstrap],
  );

  const handleDeleteReservation = useCallback(
    async (resId: number) => {
      setActionError(null);
      try {
        await apiDeleteReservation(resId);
        await syncBootstrap();
      } catch (err) {
        reportError(err, 'Unable to delete reservation.');
        throw err;
      }
    },
    [reportError, syncBootstrap],
  );

  const handleSuperAdminEditPayment = useCallback(
    async (payload: {
      id: number;
      method: PaymentMethod;
      accountName: string;
      accountNumber: string;
      ref: string;
      amount: number;
      status: PaymentStatus;
      rejectionReason?: string | null;
      refundStatus: 'None' | 'Processing' | 'Refunded';
      refundAmount?: number | null;
      refundRef?: string | null;
    }) => {
      setActionError(null);
      try {
        await apiSuperAdminEditPayment(payload);
        await syncBootstrap();
      } catch (err) {
        reportError(err, 'Unable to update payment record.');
        throw err;
      }
    },
    [reportError, syncBootstrap],
  );

  const handleDeletePayment = useCallback(
    async (paymentId: number) => {
      setActionError(null);
      try {
        await apiDeletePayment(paymentId);
        await syncBootstrap();
      } catch (err) {
        reportError(err, 'Unable to delete payment record.');
        throw err;
      }
    },
    [reportError, syncBootstrap],
  );

  const handleSuperAdminEditUser = useCallback(
    async (payload: {
      userId: number;
      first: string;
      last: string;
      email: string;
      phone: string;
      license: string;
      licenseExpiry?: string | null;
      licenseStatus: LicenseVerificationStatus;
      dob?: string | null;
      address?: string | null;
      role: 'admin' | 'customer';
      banned: boolean;
      banReason?: string | null;
      banRemarks?: string | null;
    }) => {
      setActionError(null);
      try {
        await apiAdminUpdateCustomer({ action: 'edit', ...payload });
        await syncBootstrap();
      } catch (err) {
        reportError(err, 'Unable to update user account.');
        throw err;
      }
    },
    [reportError, syncBootstrap],
  );

  const handleDeleteUser = useCallback(
    async (userId: number) => {
      setActionError(null);
      try {
        await apiDeleteCustomer(userId);
        await syncBootstrap();
      } catch (err) {
        reportError(err, 'Unable to delete user account.');
        throw err;
      }
    },
    [reportError, syncBootstrap],
  );

  const handleSuperAdminEditFeedback = useCallback(
    async (payload: {
      id: number;
      rating: number;
      driverRating?: number | null;
      comment: string;
    }) => {
      setActionError(null);
      try {
        await apiSuperAdminEditFeedback(payload);
        await syncBootstrap();
      } catch (err) {
        reportError(err, 'Unable to update review.');
        throw err;
      }
    },
    [reportError, syncBootstrap],
  );

  const handleDeleteFeedback = useCallback(
    async (feedbackId: number) => {
      setActionError(null);
      try {
        await apiDeleteFeedback(feedbackId);
        await syncBootstrap();
      } catch (err) {
        reportError(err, 'Unable to delete review.');
        throw err;
      }
    },
    [reportError, syncBootstrap],
  );

  const handleResetBookingsAndCalendar = useCallback(async () => {
    setActionError(null);
    const result = await apiResetRecords('bookings');
    await syncBootstrap();
    return result;
  }, [syncBootstrap]);

  const handleRequestEmailVerification = useCallback(async () => {
    setActionError(null);
    return apiRequestEmailVerification();
  }, []);

  const handleVerifyEmailCode = useCallback(
    async (code: string) => {
      setActionError(null);
      const res = await apiVerifyEmailCode(code);
      await syncBootstrap();
      return res.user;
    },
    [syncBootstrap],
  );

  const handleRequestPasswordReset = useCallback(async (email: string) => {
    setActionError(null);
    return apiRequestPasswordReset(email);
  }, []);

  const handleConfirmPasswordReset = useCallback(
    async (payload: { email: string; code: string; newPassword: string }) => {
      setActionError(null);
      return apiConfirmPasswordReset(payload);
    },
    [],
  );

  const handleDeleteOwnAccount = useCallback(
    async (confirmEmail: string) => {
      setActionError(null);
      await apiDeleteOwnAccount(confirmEmail);
      setPopupNotification(null);
      setLiveNotice(null);
      await syncBootstrap();
      onNavigateHome();
    },
    [onNavigateHome, syncBootstrap],
  );

  const handleFetchPrivateDocument = useCallback(
    async (userId: number, docType: 'license' | 'gov_id') => {
      setActionError(null);
      const result = await apiFetchPrivateDocument(userId, docType);
      await syncBootstrap();
      return result;
    },
    [syncBootstrap],
  );

  const handleCreateGatewayCheckout = useCallback(
    async (resId: number, channel: 'GCash' | 'Card') => {
      setActionError(null);
      const result = await apiCreateGatewayCheckout({ resId, channel });
      await syncBootstrap();
      return result;
    },
    [syncBootstrap],
  );

  const handleSimulateSandboxWebhook = useCallback(
    async (resId: number, outcome: 'paid' | 'failed') => {
      setActionError(null);
      const result = await apiSimulateSandboxWebhook(resId, outcome);
      await syncBootstrap();
      return result;
    },
    [syncBootstrap],
  );

  const handleSignRentalAgreement = useCallback(
    async (payload: { reservationId: number; signatureName: string; accepted: true }) => {
      setActionError(null);
      const res = await apiSignRentalAgreement(payload);
      await syncBootstrap();
      return res.agreement;
    },
    [syncBootstrap],
  );

  const handleSubmitVehicleInspection = useCallback(
    async (payload: {
      reservationId: number;
      phase: 'checkout' | 'checkin';
      fuelLevel: FuelLevel;
      mileageKm: number;
      damageNotes: string;
      photos: string[];
      lateFeePhp?: number;
      damageChargePhp?: number;
      chargeNotes?: string;
    }) => {
      setActionError(null);
      const res = await apiSubmitVehicleInspection(payload);
      await syncBootstrap();
      return res;
    },
    [syncBootstrap],
  );

  return {
    appReady,
    db: state,
    currentUser: state.user,
    hasAdmin: state.hasAdmin,
    requiresInviteForAdminSignup: state.requiresInviteForAdminSignup,
    availabilitySlots: state.availabilitySlots,
    agreements: state.agreements,
    inspections: state.inspections,
    documentAccessLogs: state.documentAccessLogs,
    pilotTenantId: state.pilotTenantId,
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
  };
}
