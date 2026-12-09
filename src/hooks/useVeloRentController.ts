import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import {
  AppNotification,
  AvailabilitySlot,
  NotificationKind,
  PaymentMethod,
  PaymentStatus,
  Reservation,
  ReservationStatus,
  User,
  Vehicle,
  VeloRentDB,
} from '../types';
import {
  DEMO_SIGNIN_PRESETS,
  countDays,
  formatPeso,
  getTodayISO,
  loadDB,
  loadSessionUserId,
  saveSessionUserId,
} from '../store/velorentStore';
import {
  loadDBFromIndexedDB,
  saveDBToIndexedDB,
} from '../store/indexedDbStorage';
import {
  ADMIN_EMAIL,
  auth,
  loginWithEmailPassword,
  registerWithEmailPassword,
  reloadFirebaseUser,
  sendFirebasePasswordReset,
  sendFirebaseVerificationEmail,
  signOutFirebase,
  syncFirebaseDisplayName,
  updateFirebaseUserPassword,
} from '../firebase';
import {
  adminSetUserRoleInFirestore,
  adminUpdateCustomerBanInFirestore,
  adminVerifyLicenseInFirestore,
  checkIsFirebaseAdmin,
  cleanupOrphanedAvailabilitySlots,
  CloudProfileSeed,
  createNotificationInFirestore,
  createReservationInFirestore,
  deleteVehicleFromFirestore,
  ensureCloudUserProfile,
  generateCloudId,
  markAllNotificationsReadInFirestore,
  markNotificationReadInFirestore,
  saveVehicleToFirestore,
  submitFeedbackInFirestore,
  submitPaymentInFirestore,
  subscribeNotifications,
  subscribePrivateData,
  subscribePublicData,
  toggleVehicleAvailabilityInFirestore,
  updatePaymentStatusInFirestore,
  updateReservationStatusInFirestore,
  updateUserProfileInFirestore,
} from '../services/firestoreSync';
import {
  isRememberedLocalOwnerEmail,
  rememberLocalOwnerEmail,
} from '../services/localOwnerRegistry';
import { RealtimeSyncClient, type SyncEventMeta } from '../services/realtimeSync';
import { extractFirebaseErrorCode } from '../utils/authErrorMessages';

function mergeByNumericId<T extends { id: number }>(primary: T[], secondary: T[]): T[] {
  const seen = new Set(primary.map((item) => item.id));
  const extra = secondary.filter((item) => !seen.has(item.id));
  return extra.length > 0 ? [...primary, ...extra] : primary;
}

function mergeByStringId<T extends { id: string }>(primary: T[], secondary: T[]): T[] {
  const seen = new Set(primary.map((item) => item.id));
  const extra = secondary.filter((item) => !seen.has(item.id));
  return extra.length > 0 ? [...primary, ...extra] : primary;
}

function mergeUsersSafely(primary: User[], secondary: User[]): User[] {
  const seenIds = new Set(primary.map((u) => u.id));
  const seenUids = new Set(primary.map((u) => u.uid).filter(Boolean));
  const seenEmails = new Set(primary.map((u) => u.email.toLowerCase()));
  const extra = secondary.filter((u) => {
    if (seenIds.has(u.id)) return false;
    if (u.uid && seenUids.has(u.uid)) return false;
    if (seenEmails.has(u.email.toLowerCase())) return false;
    return true;
  });
  return extra.length > 0 ? [...primary, ...extra] : primary;
}

function formatSyncErrorWarning(err: Error): string {
  try {
    const parsed = JSON.parse(err.message) as {
      error?: string;
      path?: string;
    };
    if (parsed && parsed.error) {
      return `Cloud sync notice${parsed.path ? ` (${parsed.path})` : ''}: ${parsed.error}`;
    }
  } catch {
    // Plain error message
  }
  return err.message || 'Cloud synchronization encountered a temporary issue.';
}

export function useVeloRentController(onNavigateHome: () => void) {
  const [db, setDb] = useState<VeloRentDB>(() => loadDB());
  const [sessionUserId, setSessionUserId] = useState<number | null>(() =>
    loadSessionUserId(),
  );
  const [idbReady, setIdbReady] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [liveNotice, setLiveNotice] = useState<SyncEventMeta | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [authSyncTip, setAuthSyncTip] = useState<{
    message: string;
    showProvidersLink?: boolean;
  } | null>(null);

  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [isFirebaseAdmin, setIsFirebaseAdmin] = useState(false);
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [privateCloudReady, setPrivateCloudReady] = useState(true);
  const [publicAvailReady, setPublicAvailReady] = useState(false);
  const [availabilitySlots, setAvailabilitySlots] = useState<AvailabilitySlot[]>([]);
  const [cloudNotifications, setCloudNotifications] = useState<AppNotification[]>([]);
  const [popupNotification, setPopupNotification] = useState<AppNotification | null>(null);
  const [localOwnerSessionUid, setLocalOwnerSessionUid] = useState<string | null>(null);

  const dbRef = useRef<VeloRentDB>(db);
  dbRef.current = db;
  const syncClientRef = useRef<RealtimeSyncClient | null>(null);
  const privateUnsubRef = useRef<(() => void) | null>(null);
  const activeListenerUidRef = useRef<string | null>(null);
  const shownPopupIdsRef = useRef<Set<string>>(new Set());
  const notifBootstrappedRef = useRef<boolean>(false);
  const pendingSeedRef = useRef<
    (CloudProfileSeed & { email: string; desiredRole?: 'customer' | 'admin' }) | null
  >(null);

  const teardownPrivateListeners = useCallback(() => {
    if (privateUnsubRef.current) {
      privateUnsubRef.current();
      privateUnsubRef.current = null;
    }
    activeListenerUidRef.current = null;
  }, []);

  const persistLocalSnapshot = useCallback((snapshot: VeloRentDB) => {
    void saveDBToIndexedDB(snapshot).then((ok) => {
      if (!ok) {
        setStorageWarning(
          'Browser storage limit reached—large data stays active in memory but may need cleanup.',
        );
      }
    });
  }, []);

  // Hydrate larger IndexedDB snapshot on startup without overwriting live cloud entries
  useEffect(() => {
    let active = true;
    void loadDBFromIndexedDB()
      .then((idbSnapshot) => {
        if (!active || !idbSnapshot) return;
        setDb((prev) => {
          const merged: VeloRentDB = {
            vehicles: mergeByNumericId(prev.vehicles, idbSnapshot.vehicles),
            users: mergeUsersSafely(prev.users, idbSnapshot.users),
            reservations: mergeByNumericId(prev.reservations, idbSnapshot.reservations),
            payments: mergeByNumericId(prev.payments, idbSnapshot.payments),
            feedbacks: mergeByNumericId(prev.feedbacks, idbSnapshot.feedbacks),
            notifications: mergeByStringId(
              prev.notifications || [],
              idbSnapshot.notifications || [],
            ),
          };
          dbRef.current = merged;
          return merged;
        });
      })
      .finally(() => {
        if (active) setIdbReady(true);
      });

    return () => {
      active = false;
    };
  }, []);

  // Firebase Auth listener (Email/Password sign-ins)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      if (!nextUser) {
        teardownPrivateListeners();
        setFbUser(null);
        setIsFirebaseAdmin(false);
        setCloudUser(null);
        setCloudNotifications([]);
        setLocalOwnerSessionUid(null);
        setAuthReady(true);
        return;
      }

      if (activeListenerUidRef.current && activeListenerUidRef.current !== nextUser.uid) {
        teardownPrivateListeners();
        setFbUser(null);
        setIsFirebaseAdmin(false);
        setCloudUser(null);
        setCloudNotifications([]);
      }

      try {
        const adminFlag = await checkIsFirebaseAdmin(nextUser);
        const seedMatch =
          pendingSeedRef.current &&
          pendingSeedRef.current.email.toLowerCase() ===
            (nextUser.email || '').toLowerCase()
            ? pendingSeedRef.current
            : undefined;
        const profile = await ensureCloudUserProfile(nextUser, adminFlag, seedMatch);
        if (auth.currentUser?.uid !== nextUser.uid) return;

        const isRememberedLocalOwner =
          !adminFlag && isRememberedLocalOwnerEmail(nextUser.email);
        const resolvedProfile: User = isRememberedLocalOwner
          ? { ...profile, role: 'admin' }
          : profile;

        if (isRememberedLocalOwner) {
          setLocalOwnerSessionUid(nextUser.uid);
        } else {
          setLocalOwnerSessionUid(null);
        }

        setPrivateCloudReady(false);
        setFbUser(nextUser);
        setIsFirebaseAdmin(adminFlag);
        setCloudUser(resolvedProfile);
        setDb((prev) => {
          const withoutDup = prev.users.filter(
            (u) => u.uid !== resolvedProfile.uid && u.id !== resolvedProfile.id,
          );
          const next = { ...prev, users: [...withoutDup, resolvedProfile] };
          dbRef.current = next;
          persistLocalSnapshot(next);
          return next;
        });
      } catch (err) {
        console.error('Firebase auth sync setup error:', err);
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, [persistLocalSnapshot, teardownPrivateListeners]);

  // Real-Time Public Firestore listeners (works across all devices & Vercel without login)
  useEffect(() => {
    const unsubPublic = subscribePublicData({
      onVehicles: (cloudVehicles) => {
        setDb((prev) => {
          const cloudIds = new Set(cloudVehicles.map((v) => v.id));
          const localOnly = prev.vehicles.filter(
            (v) => !v.ownerUid && !cloudIds.has(v.id),
          );
          const next = { ...prev, vehicles: [...cloudVehicles, ...localOnly] };
          dbRef.current = next;
          persistLocalSnapshot(next);
          return next;
        });
      },
      onAvailability: (slots) => {
        setAvailabilitySlots(slots);
        setPublicAvailReady(true);
      },
      onFeedbacks: (cloudFeedbacks) => {
        setDb((prev) => {
          const next = { ...prev, feedbacks: cloudFeedbacks };
          dbRef.current = next;
          persistLocalSnapshot(next);
          return next;
        });
      },
      onSyncLabel: (summary) => {
        setLiveNotice({
          type: 'cloud:sync',
          summary,
          at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        });
      },
      onError: (err) => {
        setStorageWarning(formatSyncErrorWarning(err));
      },
    });
    return () => unsubPublic();
  }, [persistLocalSnapshot]);

  // Real-Time Private Firestore listeners (authenticated customers & admins)
  useEffect(() => {
    teardownPrivateListeners();
    if (!authReady) return;
    if (!fbUser || auth.currentUser?.uid !== fbUser.uid) {
      setPrivateCloudReady(true);
      return;
    }
    setPrivateCloudReady(false);
    const readyTimeout = window.setTimeout(() => {
      setPrivateCloudReady(true);
    }, 3500);

    activeListenerUidRef.current = fbUser.uid;
    const unsubPrivate = subscribePrivateData(fbUser, isFirebaseAdmin, {
      onUsers: (cloudUsers) => {
        setDb((prev) => {
          const cloudUids = new Set(cloudUsers.map((cu) => cu.uid).filter(Boolean));
          const localOnly = prev.users.filter((u) => !u.uid || !cloudUids.has(u.uid));
          const hydratedCloud = cloudUsers.map((cu) => {
            const prevMatch = prev.users.find(
              (pu) =>
                (Boolean(cu.uid) && pu.uid === cu.uid) ||
                pu.email.toLowerCase() === cu.email.toLowerCase(),
            );
            return prevMatch?.password ? { ...cu, password: prevMatch.password } : cu;
          });
          const merged = [...localOnly, ...hydratedCloud];
          const next = { ...prev, users: merged };
          dbRef.current = next;
          persistLocalSnapshot(next);
          return next;
        });
        const own = cloudUsers.find((u) => u.uid === fbUser.uid);
        if (own) {
          setCloudUser((prev) =>
            prev && !isFirebaseAdmin && isRememberedLocalOwnerEmail(own.email)
              ? { ...own, role: 'admin' }
              : own,
          );
        }
      },
      onReservations: (cloudReservations) => {
        setDb((prev) => {
          const cloudIds = new Set(cloudReservations.map((r) => r.id));
          const localOnly = prev.reservations.filter(
            (r) => !r.ownerUid && !cloudIds.has(r.id),
          );
          const next = {
            ...prev,
            reservations: [...cloudReservations, ...localOnly],
          };
          dbRef.current = next;
          persistLocalSnapshot(next);
          return next;
        });
      },
      onPayments: (cloudPayments) => {
        setDb((prev) => {
          const cloudIds = new Set(cloudPayments.map((p) => p.id));
          const localOnly = prev.payments.filter(
            (p) => !p.ownerUid && !cloudIds.has(p.id),
          );
          const next = { ...prev, payments: [...cloudPayments, ...localOnly] };
          dbRef.current = next;
          persistLocalSnapshot(next);
          return next;
        });
      },
      onReady: () => {
        window.clearTimeout(readyTimeout);
        setPrivateCloudReady(true);
      },
      onSyncLabel: (summary) => {
        setLiveNotice({
          type: 'cloud:sync',
          summary,
          at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        });
      },
      onError: (err) => {
        setStorageWarning(formatSyncErrorWarning(err));
      },
    });

    const unsubNotifs = subscribeNotifications(
      fbUser,
      isFirebaseAdmin,
      (notifs) => {
        setCloudNotifications(notifs);
      },
      (err) => {
        setStorageWarning(formatSyncErrorWarning(err));
      },
    );

    const cleanup = () => {
      window.clearTimeout(readyTimeout);
      unsubPrivate();
      unsubNotifs();
    };
    privateUnsubRef.current = cleanup;
    return () => {
      cleanup();
      if (privateUnsubRef.current === cleanup) {
        privateUnsubRef.current = null;
      }
      if (activeListenerUidRef.current === fbUser.uid) {
        activeListenerUidRef.current = null;
      }
    };
  }, [authReady, fbUser, isFirebaseAdmin, persistLocalSnapshot, teardownPrivateListeners]);

  // Clean up orphaned Firestore availability mirror slots when Cloud Admin has authoritative data
  useEffect(() => {
    if (!fbUser || !isFirebaseAdmin || !privateCloudReady || !publicAvailReady) return;
    if (availabilitySlots.length === 0) return;

    const realResIds = new Set(db.reservations.map((r) => r.id));
    const existingVehIds = new Set(db.vehicles.map((v) => v.id));
    const orphanIds = availabilitySlots
      .filter((s) => !realResIds.has(s.id) || !existingVehIds.has(s.vehicleId))
      .map((s) => s.id);

    if (orphanIds.length === 0) return;
    const orphanSet = new Set(orphanIds);
    setAvailabilitySlots((prev) => prev.filter((s) => !orphanSet.has(s.id)));
    void cleanupOrphanedAvailabilitySlots(orphanIds);
  }, [
    fbUser,
    isFirebaseAdmin,
    privateCloudReady,
    publicAvailReady,
    availabilitySlots,
    db.reservations,
    db.vehicles,
  ]);

  // Same-browser tab & local dev fallback sync
  useEffect(() => {
    const client = new RealtimeSyncClient(
      () => dbRef.current,
      (remoteDb, event) => {
        if (fbUser) return;
        dbRef.current = remoteDb;
        persistLocalSnapshot(remoteDb);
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
  }, [fbUser, persistLocalSnapshot]);

  const updateDB = useCallback(
    (
      updater: (prev: VeloRentDB) => VeloRentDB,
      event?: Omit<SyncEventMeta, 'at'>,
    ) => {
      const next = updater(dbRef.current);
      dbRef.current = next;
      setDb(next);
      persistLocalSnapshot(next);

      try {
        syncClientRef.current?.publish(
          next,
          event
            ? {
                ...event,
                at: new Date().toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                }),
              }
            : undefined,
        );
      } catch {
        // Ignore BroadcastChannel / WebSocket fallback error
      }
    },
    [persistLocalSnapshot],
  );

  const baseUser: User | null = fbUser
    ? db.users.find((u) => u.uid === fbUser.uid) || cloudUser
    : db.users.find((u) => u.id === sessionUserId) || null;

  const currentUser: User | null =
    baseUser &&
    fbUser &&
    !isFirebaseAdmin &&
    localOwnerSessionUid === fbUser.uid
      ? { ...baseUser, role: 'admin' }
      : baseUser;

  const visibleNotifications: AppNotification[] = useMemo(() => {
    if (!currentUser) return [];
    const localList = db.notifications || [];
    let source: AppNotification[];

    if (!fbUser) {
      source = localList;
    } else if (isFirebaseAdmin) {
      const localFallback = localList.filter((n) => !n.senderUid);
      source = mergeByStringId(cloudNotifications, localFallback);
    } else {
      source = mergeByStringId(cloudNotifications, localList);
    }

    return source
      .filter((n) => {
        if (currentUser.role === 'admin') {
          return n.recipientRole === 'admin';
        }
        return (
          n.recipientRole === 'customer' &&
          (n.recipientUid
            ? n.recipientUid === currentUser.uid
            : n.recipientUserId === currentUser.id)
        );
      })
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [currentUser, fbUser, isFirebaseAdmin, cloudNotifications, db.notifications]);

  // Reset popup tracking when active account changes
  useEffect(() => {
    shownPopupIdsRef.current = new Set();
    notifBootstrappedRef.current = false;
    setPopupNotification(null);
  }, [currentUser?.id, currentUser?.uid]);

  // Surface new unread notifications as a real-time pop-up alert
  useEffect(() => {
    if (!currentUser || visibleNotifications.length === 0) return;
    if (!notifBootstrappedRef.current) {
      notifBootstrappedRef.current = true;
      const unreadStatusAlert = visibleNotifications.find((n) => !n.read);
      visibleNotifications.forEach((n) => shownPopupIdsRef.current.add(n.id));
      if (unreadStatusAlert) {
        setPopupNotification(unreadStatusAlert);
      }
      return;
    }

    const newestUnseen = visibleNotifications.find(
      (n) => !n.read && !shownPopupIdsRef.current.has(n.id),
    );
    visibleNotifications.forEach((n) => shownPopupIdsRef.current.add(n.id));
    if (newestUnseen) {
      setPopupNotification(newestUnseen);
    }
  }, [currentUser, visibleNotifications]);

  const pushNotification = useCallback(
    (input: {
      recipientRole: 'customer' | 'admin';
      recipientUid?: string;
      recipientUserId?: number;
      title: string;
      message: string;
      reason?: string;
      refundAmount?: number;
      kind: NotificationKind;
      link: string;
    }) => {
      const notif: AppNotification = {
        id: `ntf_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
        recipientRole: input.recipientRole,
        recipientUid: input.recipientUid,
        recipientUserId: input.recipientUserId,
        senderUid: fbUser?.uid,
        title: input.title,
        message: input.message,
        reason: input.reason?.trim() ? input.reason.trim() : undefined,
        refundAmount:
          input.refundAmount !== undefined && input.refundAmount > 0
            ? input.refundAmount
            : undefined,
        kind: input.kind,
        link: input.link,
        read: false,
        createdAt: new Date().toISOString(),
      };

      if (fbUser && (input.recipientRole === 'admin' || isFirebaseAdmin)) {
        void createNotificationInFirestore(notif).catch((err) => {
          console.warn('Notification cloud sync warning:', err);
        });
      }

      updateDB((prev) => ({
        ...prev,
        notifications: [notif, ...(prev.notifications || [])].slice(0, 80),
      }));
    },
    [fbUser, isFirebaseAdmin, updateDB],
  );

  const handleMarkNotificationRead = useCallback(
    (notifId: string) => {
      if (fbUser) {
        void markNotificationReadInFirestore(notifId).catch(() => undefined);
      }
      setCloudNotifications((prev) =>
        prev.map((n) => (n.id === notifId ? { ...n, read: true } : n)),
      );
      updateDB((prev) => ({
        ...prev,
        notifications: (prev.notifications || []).map((n) =>
          n.id === notifId ? { ...n, read: true } : n,
        ),
      }));
    },
    [fbUser, updateDB],
  );

  const handleMarkAllNotificationsRead = useCallback(() => {
    const unreadIds = visibleNotifications.filter((n) => !n.read).map((n) => n.id);
    if (unreadIds.length === 0) return;
    if (fbUser) {
      void markAllNotificationsReadInFirestore(unreadIds).catch(() => undefined);
    }
    const idSet = new Set(unreadIds);
    setCloudNotifications((prev) =>
      prev.map((n) => (idSet.has(n.id) ? { ...n, read: true } : n)),
    );
    updateDB((prev) => ({
      ...prev,
      notifications: (prev.notifications || []).map((n) =>
        idSet.has(n.id) ? { ...n, read: true } : n,
      ),
    }));
  }, [fbUser, updateDB, visibleNotifications]);

  // Combine user reservations with public PII-free availability slots
  const calendarReservations: Reservation[] = useMemo(() => {
    const validVehicleIds = new Set(db.vehicles.map((v) => v.id));
    const validReservations = db.reservations.filter((r) =>
      validVehicleIds.has(r.vehicleId),
    );

    if (fbUser && isFirebaseAdmin && privateCloudReady) {
      return validReservations;
    }

    const knownIds = new Set(validReservations.map((r) => r.id));
    const publicStubs: Reservation[] = availabilitySlots
      .filter(
        (s) =>
          !knownIds.has(s.id) &&
          validVehicleIds.has(s.vehicleId) &&
          !(fbUser && s.ownerUid === fbUser.uid),
      )
      .map((s) => ({
        id: s.id,
        userId: 0,
        ownerUid: s.ownerUid,
        vehicleId: s.vehicleId,
        start: s.start,
        end: s.end,
        pickupHub: '',
        withDriver: false,
        driverFeeTotal: 0,
        status: s.status,
        total: 0,
        note: '',
        createdAt: '',
      }));
    return [...validReservations, ...publicStubs];
  }, [db.reservations, db.vehicles, availabilitySlots, fbUser, isFirebaseAdmin, privateCloudReady]);

  const handleSendVerificationEmail = useCallback(async (): Promise<void> => {
    await sendFirebaseVerificationEmail();
  }, []);

  const handleRefreshCloudVerification = useCallback(async (): Promise<{
    verified: boolean;
    message: string;
  }> => {
    const refreshed = await reloadFirebaseUser();
    if (!refreshed) {
      return { verified: false, message: 'No active Firebase session found.' };
    }
    const adminFlag = await checkIsFirebaseAdmin(refreshed);
    const isRememberedOwner =
      !adminFlag && isRememberedLocalOwnerEmail(refreshed.email);
    const profile = await ensureCloudUserProfile(refreshed, adminFlag);
    const resolved: User = isRememberedOwner
      ? { ...profile, role: 'admin' }
      : profile;

    setFbUser(refreshed);
    setIsFirebaseAdmin(adminFlag);
    setCloudUser(resolved);
    setDb((prev) => {
      const withoutDup = prev.users.filter(
        (u) => u.uid !== resolved.uid && u.id !== resolved.id,
      );
      const next = { ...prev, users: [...withoutDup, resolved] };
      dbRef.current = next;
      persistLocalSnapshot(next);
      return next;
    });

    if (adminFlag) {
      setAuthSyncTip({
        message:
          'Owner email verified! Cloud Admin sync is now active across all Vercel devices.',
      });
      return {
        verified: true,
        message: 'Verified! Full cross-device Vercel sync is now active.',
      };
    }

    return {
      verified: false,
      message: refreshed.emailVerified
        ? 'Email is verified, waiting for primary owner promotion under Customers.'
        : 'Email not verified yet. Open the verification link sent to your inbox, then click Refresh again.',
    };
  }, [persistLocalSnapshot]);

  const handleSendPasswordReset = useCallback(async (email: string): Promise<void> => {
    await sendFirebasePasswordReset(email);
  }, []);

  const handleLogin = useCallback(
    async (email: string, password: string): Promise<User | null> => {
      setAuthSyncTip(null);
      const cleanEmail = email.trim();
      const matchedLocal = dbRef.current.users.find(
        (u) =>
          u.email.toLowerCase() === cleanEmail.toLowerCase() &&
          u.password === password,
      );
      const demoPreset = DEMO_SIGNIN_PRESETS.find(
        (p) =>
          p.email.toLowerCase() === cleanEmail.toLowerCase() &&
          p.password === password,
      );
      const seedProfile = matchedLocal
        ? {
            first: matchedLocal.first,
            last: matchedLocal.last,
            phone: matchedLocal.phone,
            license: matchedLocal.license,
            licenseExpiry: matchedLocal.licenseExpiry,
            licenseStatus: matchedLocal.licenseStatus,
            role: matchedLocal.role,
            email: matchedLocal.email,
          }
        : demoPreset
        ? {
            first: demoPreset.first,
            last: demoPreset.last,
            phone: demoPreset.phone,
            license: demoPreset.license,
            licenseExpiry: demoPreset.licenseExpiry,
            licenseStatus: 'Pending' as const,
            role: demoPreset.role,
            email: demoPreset.email,
          }
        : null;

      const ensureLocalFallbackUser = (): User | null => {
        teardownPrivateListeners();
        setFbUser(null);
        setIsFirebaseAdmin(false);
        setCloudUser(null);
        setCloudNotifications([]);
        setLocalOwnerSessionUid(null);
        if (matchedLocal) {
          saveSessionUserId(matchedLocal.id);
          setSessionUserId(matchedLocal.id);
          return matchedLocal;
        }
        if (!demoPreset) return null;
        const newId = Math.max(0, ...dbRef.current.users.map((u) => u.id)) + 1;
        const createdLocal: User = {
          id: newId,
          first: demoPreset.first,
          last: demoPreset.last,
          email: demoPreset.email,
          password: demoPreset.password,
          phone: demoPreset.phone,
          license: demoPreset.license,
          licenseExpiry: demoPreset.licenseExpiry,
          licenseStatus: 'Verified',
          role: demoPreset.role,
          banned: false,
          verified: true,
          registeredAt: getTodayISO(),
        };
        updateDB((prev) => ({
          ...prev,
          users: [...prev.users, createdLocal],
        }));
        saveSessionUserId(createdLocal.id);
        setSessionUserId(createdLocal.id);
        return createdLocal;
      };

      const finalizeFirebaseSession = async (
        fb: FirebaseUser,
        fallbackSeed?: typeof seedProfile,
      ): Promise<User> => {
        teardownPrivateListeners();
        setLocalOwnerSessionUid(null);
        setCloudNotifications([]);
        const adminFlag = await checkIsFirebaseAdmin(fb);
        const profile = await ensureCloudUserProfile(
          fb,
          adminFlag,
          fallbackSeed
            ? {
                first: fallbackSeed.first,
                last: fallbackSeed.last,
                phone: fallbackSeed.phone,
                license: fallbackSeed.license,
                licenseExpiry: fallbackSeed.licenseExpiry,
                licenseStatus: fallbackSeed.licenseStatus,
              }
            : undefined,
        );
        setPrivateCloudReady(false);
        setFbUser(fb);
        setIsFirebaseAdmin(adminFlag);
        const isLocalDemoOwner =
          !adminFlag &&
          (fallbackSeed?.role === 'admin' || isRememberedLocalOwnerEmail(cleanEmail));
        const resolvedProfile: User = {
          ...profile,
          password,
          role: profile.role === 'admin' || isLocalDemoOwner ? 'admin' : profile.role,
        };
        setCloudUser(resolvedProfile);
        if (isLocalDemoOwner) {
          rememberLocalOwnerEmail(cleanEmail);
          setLocalOwnerSessionUid(fb.uid);
          const isPrimaryOwnerPendingVerify =
            cleanEmail.toLowerCase() === ADMIN_EMAIL.toLowerCase() && !fb.emailVerified;
          setAuthSyncTip({
            message: isPrimaryOwnerPendingVerify
              ? `Signed in with ${ADMIN_EMAIL}. Verify your email link below and refresh status to activate full cross-device Vercel Cloud Admin sync.`
              : `Signed in via Firebase Auth as local owner preview. For multi-device cloud fleet & booking edits, sign in with verified ${ADMIN_EMAIL} or ask the primary owner to promote this account under Customers.`,
          });
        }
        return resolvedProfile;
      };

      try {
        const fb = await loginWithEmailPassword(cleanEmail, password);
        return await finalizeFirebaseSession(fb, seedProfile);
      } catch (err) {
        const code = extractFirebaseErrorCode(err);

        if (
          seedProfile &&
          (code === 'auth/user-not-found' ||
            code === 'auth/invalid-credential' ||
            code === 'auth/invalid-login-credentials' ||
            code === 'auth/wrong-password')
        ) {
          try {
            pendingSeedRef.current = {
              email: seedProfile.email,
              first: seedProfile.first,
              last: seedProfile.last,
              phone: seedProfile.phone,
              license: seedProfile.license,
              licenseExpiry: seedProfile.licenseExpiry,
              licenseStatus: seedProfile.licenseStatus,
              desiredRole: seedProfile.role,
            };
            const fb = await registerWithEmailPassword(
              seedProfile.email,
              password,
              `${seedProfile.first} ${seedProfile.last}`,
            );
            const resolved = await finalizeFirebaseSession(fb, seedProfile);
            pendingSeedRef.current = null;
            return resolved;
          } catch (regErr) {
            pendingSeedRef.current = null;
            if (auth.currentUser) {
              void signOutFirebase();
            }
            const regCode = extractFirebaseErrorCode(regErr);
            if (regCode === 'auth/operation-not-allowed') {
              setAuthSyncTip({
                message:
                  'Email/Password sign-in is disabled in Firebase Console. Enable Email/Password in Firebase Authentication Providers to sync across all Vercel devices.',
                showProvidersLink: true,
              });
            } else {
              setAuthSyncTip({
                message:
                  'Cloud email sign-in could not complete, so this demo session is running locally. Enable Email/Password in Firebase Console for cross-device Vercel sync.',
                showProvidersLink: true,
              });
            }
            return ensureLocalFallbackUser();
          }
        }

        if (seedProfile) {
          if (code === 'auth/operation-not-allowed') {
            setAuthSyncTip({
              message:
                'Email/Password sign-in is disabled in Firebase Console. Signed in locally—enable Email/Password in Firebase for multi-device Vercel sync.',
              showProvidersLink: true,
            });
          } else {
            setAuthSyncTip({
              message:
                'Cloud email sign-in is unavailable right now, so this account signed in locally.',
            });
          }
          return ensureLocalFallbackUser();
        }

        return null;
      }
    },
    [teardownPrivateListeners, updateDB],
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
      password: string;
      role?: 'customer' | 'admin';
    }): Promise<User> => {
      setAuthSyncTip(null);
      const desiredRole: 'customer' | 'admin' = payload.role || 'customer';
      const seed: CloudProfileSeed & {
        email: string;
        desiredRole: 'customer' | 'admin';
      } = {
        email: payload.email.trim(),
        first: payload.first,
        last: payload.last,
        phone: payload.phone,
        license: payload.license,
        licenseExpiry: payload.licenseExpiry,
        licenseFileName: payload.licenseFileName,
        licenseDataUrl: payload.licenseDataUrl,
        licenseStatus:
          payload.licenseFileName || payload.license.trim() || desiredRole === 'admin'
            ? 'Pending'
            : 'Not uploaded',
        desiredRole,
      };

      try {
        pendingSeedRef.current = seed;
        const fb = await registerWithEmailPassword(
          payload.email.trim(),
          payload.password,
          `${payload.first} ${payload.last}`,
        );
        teardownPrivateListeners();
        setLocalOwnerSessionUid(null);
        setCloudNotifications([]);

        const adminFlag = await checkIsFirebaseAdmin(fb);
        const profile = await ensureCloudUserProfile(fb, adminFlag, seed);
        pendingSeedRef.current = null;

        const resolvedUser: User = {
          ...profile,
          password: payload.password,
          role: desiredRole === 'admin' ? 'admin' : profile.role,
        };
        setPrivateCloudReady(false);
        setFbUser(fb);
        setIsFirebaseAdmin(adminFlag);
        setCloudUser(resolvedUser);
        if (desiredRole === 'admin') {
          rememberLocalOwnerEmail(payload.email);
        }
        if (desiredRole === 'admin' && !adminFlag) {
          setLocalOwnerSessionUid(fb.uid);
        }

        updateDB(
          (prev) => ({
            ...prev,
            users: [
              ...prev.users.filter((u) => u.uid !== fb.uid && u.id !== profile.id),
              resolvedUser,
            ],
          }),
          {
            type: 'user:signup',
            summary: `New ${desiredRole === 'admin' ? 'owner' : 'customer'} registered: ${resolvedUser.first} ${resolvedUser.last}`,
          },
        );
        if (
          payload.email.trim().toLowerCase() === ADMIN_EMAIL.toLowerCase() &&
          !fb.emailVerified
        ) {
          rememberLocalOwnerEmail(payload.email);
          setLocalOwnerSessionUid(fb.uid);
          void sendFirebaseVerificationEmail().catch(() => undefined);
          setAuthSyncTip({
            message: `Account created for ${ADMIN_EMAIL}. A verification link has been sent to your email—confirm it and click Refresh verification status in the Owner Portal to unlock full cross-device Vercel sync.`,
          });
        } else if (desiredRole === 'admin' && !adminFlag) {
          setAuthSyncTip({
            message: `Signed up as owner "${resolvedUser.first} ${resolvedUser.last}". Ask the primary owner (${ADMIN_EMAIL}) to click Promote to Owner/Admin under Customers for cloud fleet writes.`,
          });
        }
        return resolvedUser;
      } catch (err) {
        pendingSeedRef.current = null;
        const code = extractFirebaseErrorCode(err);
        if (code === 'auth/email-already-in-use') {
          throw new Error('This email is already registered. Please log in instead.');
        }

        if (code === 'auth/operation-not-allowed') {
          setAuthSyncTip({
            message:
              'Email/Password sign-in is disabled in Firebase Console. Account saved locally—enable Email/Password in Firebase for multi-device Vercel sync.',
            showProvidersLink: true,
          });
        }

        teardownPrivateListeners();
        setFbUser(null);
        setIsFirebaseAdmin(false);
        setCloudUser(null);
        setCloudNotifications([]);
        setLocalOwnerSessionUid(null);

        const newId = Math.max(0, ...dbRef.current.users.map((u) => u.id)) + 1;
        const newUser: User = {
          id: newId,
          first: payload.first,
          last: payload.last,
          email: payload.email.trim(),
          password: payload.password,
          phone: payload.phone,
          license: payload.license,
          licenseExpiry: payload.licenseExpiry,
          licenseFileName: payload.licenseFileName,
          licenseDataUrl: payload.licenseDataUrl,
          licenseStatus:
            desiredRole === 'admin'
              ? 'Verified'
              : payload.licenseFileName
              ? 'Pending'
              : 'Not uploaded',
          role: desiredRole,
          banned: false,
          verified: desiredRole === 'admin',
          registeredAt: getTodayISO(),
        };
        if (desiredRole === 'admin') {
          rememberLocalOwnerEmail(payload.email);
        }
        updateDB(
          (prev) => ({
            ...prev,
            users: [...prev.users, newUser],
          }),
          {
            type: 'user:signup',
            summary: `New ${desiredRole === 'admin' ? 'owner' : 'customer'} registered: ${newUser.first} ${newUser.last}`,
          },
        );
        saveSessionUserId(newUser.id);
        setSessionUserId(newUser.id);
        return newUser;
      }
    },
    [teardownPrivateListeners, updateDB],
  );

  const handleLogout = useCallback(() => {
    setAuthSyncTip(null);
    setLocalOwnerSessionUid(null);
    teardownPrivateListeners();
    setFbUser(null);
    setIsFirebaseAdmin(false);
    setCloudUser(null);
    setCloudNotifications([]);
    if (auth.currentUser) {
      void signOutFirebase();
    }
    saveSessionUserId(null);
    setSessionUserId(null);
    onNavigateHome();
  }, [onNavigateHome, teardownPrivateListeners]);

  const handleCreateReservation = async (payload: {
    vehicleId: number;
    start: string;
    end: string;
    pickupHub: string;
    withDriver: boolean;
    note: string;
  }): Promise<Reservation> => {
    if (!currentUser) {
      throw new Error('Please log in to create a reservation.');
    }
    const vehicle = dbRef.current.vehicles.find((v) => v.id === payload.vehicleId);
    if (!vehicle) {
      throw new Error('This vehicle could not be found.');
    }

    const days = countDays(payload.start, payload.end);
    const driverFeeTotal =
      payload.withDriver && vehicle.withDriverAvailable
        ? days * vehicle.driverRate
        : 0;
    const total = days * vehicle.rate + driverFeeTotal;
    const canSyncCloud = Boolean(fbUser && vehicle.ownerUid);
    const newId = canSyncCloud
      ? generateCloudId()
      : Math.max(0, ...dbRef.current.reservations.map((r) => r.id)) + 1;

    const draftRes: Reservation = {
      id: newId,
      userId: currentUser.id,
      ownerUid: canSyncCloud ? fbUser?.uid : undefined,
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

    const newRes = canSyncCloud
      ? await createReservationInFirestore({ ...draftRes })
      : draftRes;

    updateDB(
      (prev) => ({
        ...prev,
        reservations: [
          ...prev.reservations.filter((r) => r.id !== newRes.id),
          newRes,
        ],
      }),
      {
        type: 'reservation:created',
        summary: `New reservation #${newRes.id} for ${vehicle.brand} ${vehicle.model}`,
      },
    );
    pushNotification({
      recipientRole: 'admin',
      title: `New booking request #${newRes.id}`,
      message: `${currentUser.first} ${currentUser.last} requested ${vehicle.brand} ${vehicle.model} (${newRes.start} to ${newRes.end}).`,
      kind: 'booking',
      link: `/admin?tab=reservations&id=${newRes.id}`,
    });
    return newRes;
  };

  const handleSubmitPayment = async (payload: {
    resId: number;
    method: PaymentMethod;
    accountName: string;
    accountNumber: string;
    ref: string;
    proofName?: string;
    proofDataUrl?: string;
  }): Promise<void> => {
    const res = dbRef.current.reservations.find((r) => r.id === payload.resId);
    if (!res || !currentUser) {
      throw new Error('Reservation could not be found for your active session.');
    }
    if (['Rejected', 'Cancelled', 'Completed'].includes(res.status)) {
      throw new Error(`Payments cannot be submitted for a ${res.status.toLowerCase()} reservation.`);
    }

    const existing = dbRef.current.payments.find((p) => p.resId === payload.resId);
    if (existing?.status === 'Verified') {
      throw new Error('Payment for this reservation has already been verified.');
    }

    if (fbUser && res.ownerUid && res.ownerUid !== fbUser.uid && !isFirebaseAdmin) {
      throw new Error(
        'This reservation belongs to a different account. Sign in with the customer account that created it to submit payment.',
      );
    }

    const submittedAt = getTodayISO();
    const canSyncCloudPay = Boolean(fbUser && res.ownerUid);
    const resolvedPayId = existing
      ? existing.id
      : canSyncCloudPay
      ? generateCloudId()
      : Math.max(0, ...dbRef.current.payments.map((p) => p.id)) + 1;

    if (canSyncCloudPay) {
      await submitPaymentInFirestore({
        id: resolvedPayId,
        existingPayment: existing,
        resId: payload.resId,
        userId: currentUser.id,
        amount: res.total,
        method: payload.method,
        accountName: payload.accountName,
        accountNumber: payload.accountNumber,
        ref: payload.ref,
        proofName: payload.proofName,
        proofDataUrl: payload.proofDataUrl,
        submittedAt,
      });
    }

    updateDB(
      (prev) => {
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
                    submittedAt,
                  }
                : p,
            ),
          };
        }
        return {
          ...prev,
          payments: [
            ...prev.payments,
            {
              id: resolvedPayId,
              resId: payload.resId,
              userId: currentUser.id,
              ownerUid: fbUser?.uid,
              method: payload.method,
              accountName: payload.accountName,
              accountNumber: payload.accountNumber,
              ref: payload.ref,
              amount: res.total,
              status: 'Pending',
              proofName: payload.proofName,
              proofDataUrl: payload.proofDataUrl,
              submittedAt,
            },
          ],
        };
      },
      {
        type: 'payment:submitted',
        summary: `Payment proof submitted for reservation #${payload.resId}`,
      },
    );
    pushNotification({
      recipientRole: 'admin',
      title: `Payment proof submitted (#${payload.resId})`,
      message: `${currentUser.first} ${currentUser.last} submitted ${payload.method} ref ${payload.ref} (${formatPeso(res.total)}).`,
      kind: 'payment',
      link: `/admin?tab=payments&id=${resolvedPayId}`,
    });
  };

  const handleCancelReservation = (resId: number) => {
    const targetRes = dbRef.current.reservations.find((r) => r.id === resId);
    if (!targetRes || ['Completed', 'Rejected', 'Cancelled'].includes(targetRes.status)) {
      return;
    }

    if (fbUser && targetRes.ownerUid) {
      void updateReservationStatusInFirestore(resId, 'Cancelled').catch((err) => {
        setStorageWarning(
          err instanceof Error ? err.message : 'Failed to cancel reservation in cloud.',
        );
      });
    }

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

    if (currentUser) {
      pushNotification({
        recipientRole: 'admin',
        title: `Reservation #${resId} cancelled`,
        message: `${currentUser.first} ${currentUser.last} cancelled reservation #${resId}.`,
        kind: 'info',
        link: `/admin?tab=reservations&id=${resId}`,
      });
    }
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
    const today = getTodayISO();
    const userName = `${currentUser.first} ${currentUser.last}`;
    const targetResForFb = dbRef.current.reservations.find(
      (r) => r.id === payload.reservationId,
    );
    const canSyncCloudFb = Boolean(fbUser && targetResForFb?.ownerUid);
    const resolvedFbId = canSyncCloudFb
      ? generateCloudId()
      : Math.max(0, ...dbRef.current.feedbacks.map((f) => f.id)) + 1;

    if (canSyncCloudFb) {
      void submitFeedbackInFirestore({
        id: resolvedFbId,
        reservationId: payload.reservationId,
        vehicleId: payload.vehicleId,
        userId: currentUser.id,
        userName,
        rating: payload.rating,
        driverRating: payload.driverRating,
        comment: payload.comment,
        date: today,
        withDriver: payload.withDriver,
      }).catch((err) => {
        setStorageWarning(
          err instanceof Error ? err.message : 'Failed to submit review to cloud.',
        );
      });
    }

    updateDB(
      (prev) => {
        const nextFeedbacks = [
          ...prev.feedbacks,
          {
            id: resolvedFbId,
            reservationId: payload.reservationId,
            vehicleId: payload.vehicleId,
            userId: currentUser.id,
            ownerUid: fbUser?.uid,
            userName,
            rating: payload.rating,
            driverRating: payload.driverRating,
            comment: payload.comment,
            date: today,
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
    if (fbUser) {
      void updateUserProfileInFirestore(fbUser.uid, updates).catch((err) => {
        setStorageWarning(
          err instanceof Error ? err.message : 'Failed to sync profile updates.',
        );
      });
      void syncFirebaseDisplayName(`${updates.first} ${updates.last}`).catch(
        () => undefined,
      );
    }

    setCloudUser((prev) => (prev ? { ...prev, ...updates } : prev));
    updateDB(
      (prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.id === currentUser.id ? { ...u, ...updates } : u,
        ),
      }),
      {
        type: 'user:updated',
        summary: `${updates.first} ${updates.last} updated account credentials`,
      },
    );
    if (
      currentUser.role === 'customer' &&
      updates.licenseStatus === 'Pending' &&
      updates.licenseFileName
    ) {
      pushNotification({
        recipientRole: 'admin',
        title: `License uploaded for verification`,
        message: `${updates.first} ${updates.last} uploaded driver's license (${updates.license}).`,
        kind: 'license',
        link: `/admin?tab=customers&id=${currentUser.id}`,
      });
    }
  };

  const handleChangePassword = async (
    currentPw: string,
    newPw: string,
  ): Promise<boolean> => {
    if (!currentUser) return false;
    if (currentUser.password && currentUser.password !== currentPw) {
      return false;
    }

    if (
      fbUser &&
      fbUser.providerData.some((p) => p.providerId === 'password')
    ) {
      try {
        await updateFirebaseUserPassword(newPw);
      } catch {
        return false;
      }
    }

    updateDB(
      (prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.id === currentUser.id ? { ...u, password: newPw } : u,
        ),
      }),
      {
        type: 'user:password',
        summary: `${currentUser.first} ${currentUser.last} updated password`,
      },
    );
    return true;
  };

  const handleSaveVehicle = (
    vehicleData: Omit<Vehicle, 'id'> & { id?: number },
  ) => {
    const resolvedId =
      vehicleData.id ||
      (fbUser && isFirebaseAdmin
        ? generateCloudId()
        : Math.max(0, ...dbRef.current.vehicles.map((v) => v.id)) + 1);

    if (fbUser && isFirebaseAdmin) {
      void saveVehicleToFirestore({ ...vehicleData, id: resolvedId }).catch(
        (err) => {
          setStorageWarning(
            err instanceof Error ? err.message : 'Failed to save vehicle to cloud.',
          );
        },
      );
    }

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
        return {
          ...prev,
          vehicles: [...prev.vehicles, { ...vehicleData, id: resolvedId }],
        };
      },
      {
        type: vehicleData.id ? 'vehicle:updated' : 'vehicle:created',
        summary: `${vehicleData.id ? 'Updated' : 'Listed'} ${vehicleData.brand} ${vehicleData.model}`,
      },
    );
  };

  const handleDeleteVehicle = (vehicleId: number) => {
    const slotIdsForVehicle = availabilitySlots
      .filter((s) => s.vehicleId === vehicleId)
      .map((s) => s.id);
    if (slotIdsForVehicle.length > 0) {
      setAvailabilitySlots((prev) => prev.filter((s) => s.vehicleId !== vehicleId));
    }

    if (fbUser && isFirebaseAdmin) {
      void deleteVehicleFromFirestore(vehicleId).catch((err) => {
        setStorageWarning(
          err instanceof Error ? err.message : 'Failed to delete vehicle from cloud.',
        );
      });
      if (slotIdsForVehicle.length > 0) {
        void cleanupOrphanedAvailabilitySlots(slotIdsForVehicle);
      }
    }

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
    const target = dbRef.current.vehicles.find((v) => v.id === vehicleId);
    if (fbUser && isFirebaseAdmin && target) {
      void toggleVehicleAvailabilityInFirestore(target).catch((err) => {
        setStorageWarning(
          err instanceof Error ? err.message : 'Failed to update availability in cloud.',
        );
      });
    }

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
    rejectionReason?: string,
  ) => {
    const targetRes = dbRef.current.reservations.find((r) => r.id === resId);
    if (!targetRes) return;

    if (['Rejected', 'Completed', 'Cancelled'].includes(targetRes.status)) {
      return;
    }
    if (
      (status === 'Approved' || status === 'Rejected') &&
      targetRes.status !== 'Pending' &&
      targetRes.status !== 'Unconfirmed'
    ) {
      return;
    }
    if (status === 'Ongoing' && targetRes.status !== 'Approved') {
      return;
    }
    if (
      status === 'Completed' &&
      targetRes.status !== 'Approved' &&
      targetRes.status !== 'Ongoing'
    ) {
      return;
    }

    const cust = dbRef.current.users.find(
      (u) =>
        u.id === targetRes.userId ||
        (Boolean(targetRes.ownerUid) && u.uid === targetRes.ownerUid),
    );
    const veh = dbRef.current.vehicles.find((v) => v.id === targetRes.vehicleId);
    const vehName = veh ? `${veh.brand} ${veh.model}` : `Vehicle #${targetRes.vehicleId}`;
    const cleanReason =
      status === 'Rejected'
        ? (rejectionReason || adminNote || 'Reservation declined by owner').trim()
        : undefined;

    const attachedPay = dbRef.current.payments.find((p) => p.resId === resId);
    const shouldRefundPay =
      status === 'Rejected' && attachedPay && attachedPay.status !== 'Refunded';
    const refundRef = shouldRefundPay
      ? `RFND-${attachedPay.id}-${String(Date.now()).slice(-4)}`
      : undefined;
    const refundedAt = shouldRefundPay ? getTodayISO() : undefined;

    if (fbUser && isFirebaseAdmin) {
      void updateReservationStatusInFirestore(
        resId,
        status,
        adminNote,
        cleanReason,
      ).catch((err) => {
        setStorageWarning(
          err instanceof Error
            ? err.message
            : 'Failed to update reservation status in cloud.',
        );
      });

      if (shouldRefundPay && attachedPay) {
        void updatePaymentStatusInFirestore(attachedPay.id, 'Refunded', {
          rejectionReason: cleanReason,
          refundStatus: 'Refunded',
          refundAmount: attachedPay.amount,
          refundRef,
          refundedAt,
        }).catch((err) => {
          setStorageWarning(
            err instanceof Error ? err.message : 'Failed to record automatic refund.',
          );
        });
      }
    }

    updateDB(
      (prev) => ({
        ...prev,
        reservations: prev.reservations.map((r) =>
          r.id === resId
            ? {
                ...r,
                status,
                adminNote: adminNote ?? r.adminNote,
                rejectionReason: cleanReason ?? r.rejectionReason,
              }
            : r,
        ),
        payments:
          shouldRefundPay && attachedPay
            ? prev.payments.map((p) =>
                p.id === attachedPay.id
                  ? {
                      ...p,
                      status: 'Refunded',
                      rejectionReason: cleanReason,
                      refundStatus: 'Refunded',
                      refundAmount: attachedPay.amount,
                      refundRef,
                      refundedAt,
                    }
                  : p,
              )
            : prev.payments,
      }),
      {
        type: 'reservation:updated',
        summary: `Reservation #${resId} marked ${status}`,
      },
    );

    if (cust || targetRes.ownerUid) {
      if (status === 'Rejected') {
        pushNotification({
          recipientRole: 'customer',
          recipientUid: targetRes.ownerUid || cust?.uid,
          recipientUserId: cust?.id ?? targetRes.userId,
          title: shouldRefundPay
            ? `Reservation #${resId} rejected & refunded`
            : `Reservation #${resId} rejected`,
          message: shouldRefundPay
            ? `Your booking for ${vehName} was declined. A full refund of ${formatPeso(attachedPay!.amount)} (${refundRef}) has been issued.`
            : `Your booking request for ${vehName} (${targetRes.start} to ${targetRes.end}) was declined.`,
          reason: cleanReason,
          refundAmount: shouldRefundPay ? attachedPay!.amount : undefined,
          kind: shouldRefundPay ? 'refunded' : 'rejected',
          link: `/bookings?receipt=${resId}`,
        });
      } else {
        pushNotification({
          recipientRole: 'customer',
          recipientUid: targetRes.ownerUid || cust?.uid,
          recipientUserId: cust?.id ?? targetRes.userId,
          title: `Reservation #${resId} ${status.toLowerCase()}`,
          message:
            status === 'Approved'
              ? `Great news! Your ${vehName} booking (${targetRes.start} to ${targetRes.end}) is approved for pickup at ${targetRes.pickupHub}.`
              : status === 'Ongoing'
              ? `Your trip with ${vehName} is now marked Ongoing. Drive safely!`
              : `Your rental for ${vehName} is completed. You can now view your receipt and rate your trip.`,
          kind: status === 'Approved' ? 'approved' : 'info',
          link: `/bookings?receipt=${resId}`,
        });
      }
    }
  };

  const handleUpdatePaymentStatus = (
    paymentId: number,
    status: PaymentStatus,
    rejectionReason?: string,
  ) => {
    const targetPay = dbRef.current.payments.find((p) => p.id === paymentId);
    if (!targetPay || targetPay.status !== 'Pending') return;
    if (status !== 'Verified' && status !== 'Rejected') return;

    const cust = dbRef.current.users.find(
      (u) =>
        u.id === targetPay.userId ||
        (Boolean(targetPay.ownerUid) && u.uid === targetPay.ownerUid),
    );
    const cleanReason =
      status === 'Rejected'
        ? (rejectionReason || 'Payment proof could not be verified').trim()
        : undefined;
    const isRejected = status === 'Rejected';
    const refundRef = isRejected
      ? `RFND-${targetPay.id}-${String(Date.now()).slice(-4)}`
      : undefined;
    const refundedAt = isRejected ? getTodayISO() : undefined;

    if (fbUser && isFirebaseAdmin) {
      void updatePaymentStatusInFirestore(
        paymentId,
        status,
        isRejected
          ? {
              rejectionReason: cleanReason,
              refundStatus: 'Refunded',
              refundAmount: targetPay.amount,
              refundRef,
              refundedAt,
            }
          : undefined,
      ).catch((err) => {
        setStorageWarning(
          err instanceof Error ? err.message : 'Failed to update payment status.',
        );
      });
    }

    updateDB(
      (prev) => ({
        ...prev,
        payments: prev.payments.map((p) =>
          p.id === paymentId
            ? isRejected
              ? {
                  ...p,
                  status,
                  rejectionReason: cleanReason,
                  refundStatus: 'Refunded',
                  refundAmount: targetPay.amount,
                  refundRef,
                  refundedAt,
                }
              : { ...p, status }
            : p,
        ),
      }),
      {
        type: 'payment:updated',
        summary: isRejected
          ? `Payment #${paymentId} rejected & refunded`
          : `Payment #${paymentId} verified`,
      },
    );

    if (cust || targetPay.ownerUid) {
      pushNotification({
        recipientRole: 'customer',
        recipientUid: targetPay.ownerUid || cust?.uid,
        recipientUserId: cust?.id ?? targetPay.userId,
        title: isRejected
          ? `Payment #${paymentId} rejected & refunded`
          : `Payment #${paymentId} verified`,
        message: isRejected
          ? `Your ${targetPay.method} payment for reservation #${targetPay.resId} was rejected and refunded (${refundRef}). You can resubmit corrected proof if your reservation is active.`
          : `Your ${targetPay.method} payment of ${formatPeso(targetPay.amount)} (Ref ${targetPay.ref}) for reservation #${targetPay.resId} is verified.`,
        reason: cleanReason,
        refundAmount: isRejected ? targetPay.amount : undefined,
        kind: isRejected ? 'refunded' : 'payment',
        link: `/bookings?receipt=${targetPay.resId}`,
      });
    }
  };

  const handleUpdateCustomerBan = (
    userId: number,
    banned: boolean,
    banReason?: string,
    banRemarks?: string,
  ) => {
    const target = dbRef.current.users.find((u) => u.id === userId);
    if (fbUser && isFirebaseAdmin && target?.uid) {
      void adminUpdateCustomerBanInFirestore(
        target.uid,
        banned,
        banReason,
        banRemarks,
      ).catch((err) => {
        setStorageWarning(
          err instanceof Error ? err.message : 'Failed to update customer restriction.',
        );
      });
    }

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

  const handleUpdateUserRole = (userId: number, role: 'admin' | 'customer') => {
    const target = dbRef.current.users.find((u) => u.id === userId);
    if (!target) return;
    if (fbUser && isFirebaseAdmin && target.uid) {
      void adminSetUserRoleInFirestore(target.uid, target.email, role).catch((err) => {
        setStorageWarning(
          err instanceof Error ? err.message : 'Failed to update user role in cloud.',
        );
      });
    }

    updateDB(
      (prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.id === userId
            ? { ...u, role, verified: role === 'admin' ? true : u.verified }
            : u,
        ),
      }),
      {
        type: 'customer:role',
        summary: `${target.first} ${target.last} set as ${role === 'admin' ? 'Owner / Admin' : 'Customer'}`,
      },
    );
  };

  const handleVerifyCustomerLicense = (
    userId: number,
    status: 'Verified' | 'Pending',
  ) => {
    const target = dbRef.current.users.find((u) => u.id === userId);
    if (fbUser && isFirebaseAdmin && target?.uid) {
      void adminVerifyLicenseInFirestore(target.uid, status).catch((err) => {
        setStorageWarning(
          err instanceof Error ? err.message : 'Failed to verify license in cloud.',
        );
      });
    }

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

    if (target) {
      pushNotification({
        recipientRole: 'customer',
        recipientUid: target.uid,
        recipientUserId: target.id,
        title:
          status === 'Verified'
            ? "Driver's license verified"
            : "Driver's license review pending",
        message:
          status === 'Verified'
            ? 'Your LTO driver’s license credentials have been verified by VeloRent Admin.'
            : 'Your LTO driver’s license status was set back to Pending review.',
        kind: 'license',
        link: '/profile',
      });
    }
  };

  const needsOwnerEmailVerification = Boolean(
    fbUser &&
      !isFirebaseAdmin &&
      fbUser.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase() &&
      !fbUser.emailVerified,
  );

  return {
    appReady: idbReady && authReady && privateCloudReady,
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
  };
}
