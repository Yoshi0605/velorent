/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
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
} from './types';
import {
  DEMO_SIGNIN_PRESETS,
  countDays,
  formatPeso,
  getTodayISO,
  loadDB,
  loadSessionUserId,
  saveSessionUserId,
} from './store/velorentStore';
import {
  loadDBFromIndexedDB,
  saveDBToIndexedDB,
} from './store/indexedDbStorage';
import {
  auth,
  FIREBASE_AUTH_PROVIDERS_URL,
  loginWithEmailPassword,
  registerWithEmailPassword,
  signInWithGooglePopup,
  signOutFirebase,
  syncFirebaseDisplayName,
  updateFirebaseUserPassword,
} from './firebase';
import {
  adminSetUserRoleInFirestore,
  adminUpdateCustomerBanInFirestore,
  adminVerifyLicenseInFirestore,
  checkIsFirebaseAdmin,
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
} from './services/firestoreSync';
import { HomePage } from './pages/HomePage';
import { VehicleDetailsPage } from './pages/VehicleDetailsPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { BookingsPage } from './pages/BookingsPage';
import { ProfilePage } from './pages/ProfilePage';
import { LoginPage } from './pages/LoginPage';
import { SignupPage } from './pages/SignupPage';
import { AdminDashboardPage, AdminTab } from './pages/AdminDashboardPage';
import { VeloBotWidget } from './components/VeloBotWidget';
import { NotificationPopup } from './components/NotificationPopup';
import { NotificationContext } from './context/NotificationContext';
import { RealtimeSyncClient, type SyncEventMeta } from './services/realtimeSync';

const LOCAL_OWNER_EMAILS_KEY = 'velorent_owner_emails_v5';

function loadLocalOwnerEmails(): string[] {
  try {
    const raw = localStorage.getItem(LOCAL_OWNER_EMAILS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.map((s) => String(s).toLowerCase()) : [];
  } catch {
    return [];
  }
}

function rememberLocalOwnerEmail(email: string): void {
  try {
    const clean = email.trim().toLowerCase();
    if (!clean) return;
    const existing = loadLocalOwnerEmails();
    if (!existing.includes(clean)) {
      localStorage.setItem(LOCAL_OWNER_EMAILS_KEY, JSON.stringify([...existing, clean]));
    }
  } catch {
    // ignore storage failure
  }
}

function getBrowserPath(): string {
  return window.location.pathname + window.location.search;
}

export default function App() {
  const [db, setDb] = useState<VeloRentDB>(() => loadDB());
  const [sessionUserId, setSessionUserId] = useState<number | null>(() =>
    loadSessionUserId(),
  );
  const [fullPath, setFullPath] = useState<string>(() => getBrowserPath());
  const [navTick, setNavTick] = useState(0);
  const [liveNotice, setLiveNotice] = useState<SyncEventMeta | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [authSyncTip, setAuthSyncTip] = useState<{
    message: string;
    showProvidersLink?: boolean;
  } | null>(null);

  // Firebase Auth + Real-Time Firestore state
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [isFirebaseAdmin, setIsFirebaseAdmin] = useState(false);
  const [cloudUser, setCloudUser] = useState<User | null>(null);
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

  const teardownPrivateListeners = () => {
    if (privateUnsubRef.current) {
      privateUnsubRef.current();
      privateUnsubRef.current = null;
    }
    activeListenerUidRef.current = null;
  };

  const persistLocalSnapshot = (snapshot: VeloRentDB) => {
    void saveDBToIndexedDB(snapshot).then((ok) => {
      if (!ok) {
        setStorageWarning(
          'Browser storage limit reached—large data stays active in memory but may need cleanup.',
        );
      }
    });
  };

  useEffect(() => {
    const onPop = () => setFullPath(getBrowserPath());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Hydrate larger IndexedDB snapshot on startup (replaces 5MB localStorage bottleneck)
  useEffect(() => {
    let active = true;
    void loadDBFromIndexedDB().then((idbSnapshot) => {
      if (!active || !idbSnapshot) return;
      setDb((prev) => {
        const merged: VeloRentDB = {
          vehicles: idbSnapshot.vehicles.length > 0 ? idbSnapshot.vehicles : prev.vehicles,
          users: idbSnapshot.users.length >= prev.users.length ? idbSnapshot.users : prev.users,
          reservations:
            idbSnapshot.reservations.length > 0 ? idbSnapshot.reservations : prev.reservations,
          payments: idbSnapshot.payments.length > 0 ? idbSnapshot.payments : prev.payments,
          feedbacks: idbSnapshot.feedbacks.length > 0 ? idbSnapshot.feedbacks : prev.feedbacks,
          notifications:
            idbSnapshot.notifications && idbSnapshot.notifications.length > 0
              ? idbSnapshot.notifications
              : prev.notifications || [],
        };
        dbRef.current = merged;
        return merged;
      });
    });
    return () => {
      active = false;
    };
  }, []);

  // Firebase Auth listener (supports Google & Email/Password sign-ins)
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
        const emailLower = (nextUser.email || '').toLowerCase();
        const isRememberedLocalOwner =
          !adminFlag &&
          (loadLocalOwnerEmails().includes(emailLower) ||
            emailLower === 'owner.demo@velorent.ph');
        const resolvedProfile: User = isRememberedLocalOwner
          ? { ...profile, role: 'admin' }
          : profile;
        if (isRememberedLocalOwner) {
          setLocalOwnerSessionUid(nextUser.uid);
        }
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
  }, []);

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
    });
    return () => unsubPublic();
  }, []);

  // Real-Time Private Firestore listeners (authenticated customers & admins)
  useEffect(() => {
    teardownPrivateListeners();
    if (!authReady || !fbUser || auth.currentUser?.uid !== fbUser.uid) return;
    activeListenerUidRef.current = fbUser.uid;
    const unsubPrivate = subscribePrivateData(fbUser, isFirebaseAdmin, {
      onUsers: (cloudUsers) => {
        setDb((prev) => {
          const cloudUids = new Set(cloudUsers.map((cu) => cu.uid).filter(Boolean));
          const localOnly = prev.users.filter((u) => !u.uid || !cloudUids.has(u.uid));
          const hydratedCloud = cloudUsers.map((cu) => {
            const prevMatch = prev.users.find(
              (pu) => (cu.uid && pu.uid === cu.uid) || pu.email.toLowerCase() === cu.email.toLowerCase(),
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
        if (own) setCloudUser(own);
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
      onSyncLabel: (summary) => {
        setLiveNotice({
          type: 'cloud:sync',
          summary,
          at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        });
      },
    });
    const unsubNotifs = subscribeNotifications(
      fbUser,
      isFirebaseAdmin,
      (notifs) => {
        setCloudNotifications(notifs);
      },
    );
    const cleanup = () => {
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
  }, [authReady, fbUser, isFirebaseAdmin]);

  // Same-browser tab & local dev fallback sync
  useEffect(() => {
    const client = new RealtimeSyncClient(
      () => dbRef.current,
      (remoteDb, event) => {
        if (fbUser) return; // Firestore onSnapshot leads when cloud-connected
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
  }, [fbUser]);

  const navigate = (nextPath: string) => {
    if (nextPath !== fullPath) {
      window.history.pushState({}, '', nextPath);
      setFullPath(nextPath);
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    setNavTick((t) => t + 1);
  };

  const updateDB = (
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
  };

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
    const source = fbUser ? cloudNotifications : db.notifications || [];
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
  }, [currentUser, fbUser, cloudNotifications, db.notifications]);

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

  const pushNotification = (input: {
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

    if (
      fbUser &&
      (input.recipientRole === 'admin' || isFirebaseAdmin)
    ) {
      void createNotificationInFirestore(notif).catch(() => {
        // Non-fatal fallback to local cache if offline
      });
    }

    updateDB((prev) => ({
      ...prev,
      notifications: [notif, ...(prev.notifications || [])].slice(0, 80),
    }));
  };

  const handleMarkNotificationRead = (notifId: string) => {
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
  };

  const handleMarkAllNotificationsRead = () => {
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
  };

  // Combine user reservations with public PII-free availability slots so date conflict checks stay live across all devices
  const calendarReservations: Reservation[] = useMemo(() => {
    const knownIds = new Set(db.reservations.map((r) => r.id));
    const publicStubs: Reservation[] = availabilitySlots
      .filter((s) => !knownIds.has(s.id))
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
    return [...db.reservations, ...publicStubs];
  }, [db.reservations, availabilitySlots]);

  const handleGoogleLogin = async (): Promise<User | null> => {
    setAuthSyncTip(null);
    setLocalOwnerSessionUid(null);
    teardownPrivateListeners();
    setFbUser(null);
    setIsFirebaseAdmin(false);
    setCloudUser(null);
    setCloudNotifications([]);
    const loggedFb = await signInWithGooglePopup();
    const adminFlag = await checkIsFirebaseAdmin(loggedFb);
    const profile = await ensureCloudUserProfile(loggedFb, adminFlag);
    setFbUser(loggedFb);
    setIsFirebaseAdmin(adminFlag);
    setCloudUser(profile);
    return profile;
  };

  const handleLogin = async (
    email: string,
    password: string,
  ): Promise<User | null> => {
    setAuthSyncTip(null);
    setLocalOwnerSessionUid(null);
    teardownPrivateListeners();
    setFbUser(null);
    setIsFirebaseAdmin(false);
    setCloudUser(null);
    setCloudNotifications([]);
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

    try {
      const fb = await loginWithEmailPassword(cleanEmail, password);
      const adminFlag = await checkIsFirebaseAdmin(fb);
      const profile = await ensureCloudUserProfile(
        fb,
        adminFlag,
        seedProfile
          ? {
              first: seedProfile.first,
              last: seedProfile.last,
              phone: seedProfile.phone,
              license: seedProfile.license,
              licenseExpiry: seedProfile.licenseExpiry,
              licenseStatus: seedProfile.licenseStatus,
            }
          : undefined,
      );
      setFbUser(fb);
      setIsFirebaseAdmin(adminFlag);
      const rememberedOwner = loadLocalOwnerEmails().includes(
        cleanEmail.toLowerCase(),
      );
      const isLocalDemoOwner =
        !adminFlag &&
        (seedProfile?.role === 'admin' ||
          rememberedOwner ||
          cleanEmail.toLowerCase() === 'owner.demo@velorent.ph');
      const resolvedProfile: User = {
        ...profile,
        password,
        role:
          profile.role === 'admin' || isLocalDemoOwner
            ? 'admin'
            : profile.role,
      };
      setCloudUser(resolvedProfile);
      if (isLocalDemoOwner) {
        rememberLocalOwnerEmail(cleanEmail);
        setLocalOwnerSessionUid(fb.uid);
        setAuthSyncTip({
          message:
            'Signed in via Firebase Auth as local owner preview. For multi-device cloud fleet & booking edits, sign in with jhonrouvickatienza@gmail.com via Google or ask the primary owner to promote this account under Customers.',
        });
      }
      return resolvedProfile;
    } catch (err) {
      const code =
        typeof err === 'object' && err && 'code' in err
          ? String((err as { code?: string }).code)
          : '';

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
          const adminFlag = await checkIsFirebaseAdmin(fb);
          const profile = await ensureCloudUserProfile(
            fb,
            adminFlag,
            pendingSeedRef.current,
          );
          pendingSeedRef.current = null;
          setFbUser(fb);
          setIsFirebaseAdmin(adminFlag);
          const isLocalDemoOwner = !adminFlag && seedProfile.role === 'admin';
          const resolvedProfile: User = {
            ...profile,
            password,
            role:
              profile.role === 'admin' || isLocalDemoOwner
                ? 'admin'
                : profile.role,
          };
          setCloudUser(resolvedProfile);
          if (isLocalDemoOwner) {
            setLocalOwnerSessionUid(fb.uid);
            setAuthSyncTip({
              message:
                'Signed in via Firebase Auth as local owner preview. For multi-device cloud fleet & booking edits, sign in with jhonrouvickatienza@gmail.com via Google or ask the primary owner to promote this account under Customers.',
            });
          }
          return resolvedProfile;
        } catch (regErr) {
          pendingSeedRef.current = null;
          if (auth.currentUser) {
            void signOutFirebase();
          }
          const regCode =
            typeof regErr === 'object' && regErr && 'code' in regErr
              ? String((regErr as { code?: string }).code)
              : '';
          if (regCode === 'auth/operation-not-allowed') {
            setAuthSyncTip({
              message:
                'Email/Password sign-in is disabled in Firebase Console. Signed in with local storage for now—enable Email/Password in Firebase to sync across separate Vercel devices.',
              showProvidersLink: true,
            });
          } else {
            setAuthSyncTip({
              message:
                'Cloud email sign-in could not complete, so this demo session is running locally. Enable Email/Password in Firebase Auth or use Google Sign-In for cross-device sync.',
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
  };

  const handleSignup = async (payload: {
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
    setLocalOwnerSessionUid(null);
    teardownPrivateListeners();
    setFbUser(null);
    setIsFirebaseAdmin(false);
    setCloudUser(null);
    setCloudNotifications([]);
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
      const adminFlag = await checkIsFirebaseAdmin(fb);
      const profile = await ensureCloudUserProfile(fb, adminFlag, seed);
      pendingSeedRef.current = null;

      const resolvedUser: User = {
        ...profile,
        password: payload.password,
        role: desiredRole === 'admin' ? 'admin' : profile.role,
      };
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
      if (desiredRole === 'admin' && !adminFlag) {
        setAuthSyncTip({
          message:
            `Signed up as owner "${resolvedUser.first} ${resolvedUser.last}". Ask the primary owner (jhonrouvickatienza@gmail.com) to click Promote to Owner/Admin under Customers for cloud fleet writes.`,
        });
      }
      return resolvedUser;
    } catch (err) {
      pendingSeedRef.current = null;
      const code =
        typeof err === 'object' && err && 'code' in err
          ? String((err as { code?: string }).code)
          : '';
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
  };

  const handleLogout = () => {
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
    const canSyncCloud = Boolean(fbUser && vehicle.ownerUid);
    const newId = canSyncCloud
      ? generateCloudId()
      : Math.max(0, ...db.reservations.map((r) => r.id)) + 1;

    const newRes: Reservation = {
      id: newId,
      userId: currentUser!.id,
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

    if (canSyncCloud) {
      void createReservationInFirestore({
        ...newRes,
      }).catch((err) => {
        setStorageWarning(
          err instanceof Error ? err.message : 'Failed to save reservation to cloud.',
        );
      });
    }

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
    pushNotification({
      recipientRole: 'admin',
      title: `New booking request #${newRes.id}`,
      message: `${currentUser!.first} ${currentUser!.last} requested ${vehicle.brand} ${vehicle.model} (${newRes.start} to ${newRes.end}).`,
      kind: 'booking',
      link: `/admin?tab=reservations&id=${newRes.id}`,
    });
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
    const res = dbRef.current.reservations.find((r) => r.id === payload.resId);
    if (!res || !currentUser) return;

    const existing = dbRef.current.payments.find((p) => p.resId === payload.resId);
    const submittedAt = getTodayISO();
    const canSyncCloudPay = Boolean(fbUser && res.ownerUid);
    const resolvedPayId = existing
      ? existing.id
      : canSyncCloudPay
      ? generateCloudId()
      : Math.max(0, ...dbRef.current.payments.map((p) => p.id)) + 1;

    if (canSyncCloudPay) {
      void submitPaymentInFirestore({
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
      }).catch((err) => {
        setStorageWarning(
          err instanceof Error ? err.message : 'Failed to sync payment proof.',
        );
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
    if (fbUser && isFirebaseAdmin) {
      void deleteVehicleFromFirestore(vehicleId).catch((err) => {
        setStorageWarning(
          err instanceof Error ? err.message : 'Failed to delete vehicle from cloud.',
        );
      });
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

    // One-time decision & valid progression enforcement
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
        payments: shouldRefundPay && attachedPay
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

  const handleUpdateUserRole = (
    userId: number,
    role: 'admin' | 'customer',
  ) => {
    const target = dbRef.current.users.find((u) => u.id === userId);
    if (!target) return;
    if (fbUser && isFirebaseAdmin && target.uid) {
      void adminSetUserRoleInFirestore(target.uid, target.email, role).catch(
        (err) => {
          setStorageWarning(
            err instanceof Error ? err.message : 'Failed to update user role in cloud.',
          );
        },
      );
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
          onGoogleLogin={handleGoogleLogin}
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
          onGoogleLogin={handleGoogleLogin}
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
          authSyncTip={authSyncTip}
          onDismissAuthSyncTip={() => setAuthSyncTip(null)}
          onConnectGoogleCloud={handleGoogleLogin}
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
    [visibleNotifications],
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
