import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { User as FirebaseUser } from 'firebase/auth';
import {
  ADMIN_EMAIL,
  auth,
  firestore,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import {
  AppNotification,
  AvailabilitySlot,
  Feedback,
  NotificationKind,
  Payment,
  PaymentStatus,
  Reservation,
  ReservationStatus,
  User,
  Vehicle,
} from '../types';
import { getTodayISO } from '../store/velorentStore';

export function generateCloudId(): number {
  const timePart = (Date.now() % 899999) + 100000;
  const randPart = Math.floor(Math.random() * 900) + 100;
  return timePart * 1000 + randPart;
}

function reportSnapshotError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  onError?: (err: Error) => void,
): void {
  try {
    handleFirestoreError(error, operationType, path);
  } catch (wrapped) {
    onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
  }
}

export async function checkIsFirebaseAdmin(fbUser: FirebaseUser | null): Promise<boolean> {
  if (!fbUser) return false;
  if (
    fbUser.emailVerified &&
    fbUser.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  ) {
    try {
      const adminRef = doc(firestore, 'admins', fbUser.uid);
      const snap = await getDoc(adminRef);
      if (!snap.exists()) {
        await setDoc(adminRef, {
          uid: fbUser.uid,
          email: fbUser.email,
          serverCreatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Bootstrapped admin email still holds admin permissions via rules
    }
    return true;
  }

  try {
    const snap = await getDoc(doc(firestore, 'admins', fbUser.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export interface CloudProfileSeed {
  first?: string;
  last?: string;
  phone?: string;
  license?: string;
  licenseExpiry?: string;
  licenseFileName?: string;
  licenseDataUrl?: string;
  licenseStatus?: 'Verified' | 'Pending' | 'Not uploaded';
}

const inFlightProfileEnsures = new Map<string, Promise<User>>();

export async function ensureCloudUserProfile(
  fbUser: FirebaseUser,
  isAdminUser: boolean,
  seed?: CloudProfileSeed,
): Promise<User> {
  const existingTask = inFlightProfileEnsures.get(fbUser.uid);
  if (existingTask) {
    return existingTask;
  }

  const task = (async (): Promise<User> => {
    const userRef = doc(firestore, 'users', fbUser.uid);
    try {
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        const d = snap.data();
        if (isAdminUser && d.role !== 'admin') {
          try {
            await updateDoc(userRef, {
              role: 'admin',
              verified: true,
              updatedAt: serverTimestamp(),
            });
          } catch {
            // Ignore non-critical role backfill
          }
        }
        return {
          id: Number(d.numericId) || generateCloudId(),
          uid: fbUser.uid,
          first: String(seed?.first || d.first || 'VeloRent'),
          last: String(seed?.last || d.last || 'Member'),
          email: String(d.email || fbUser.email || ''),
          password: '',
          phone: String(seed?.phone ?? d.phone ?? ''),
          license: String(seed?.license ?? d.license ?? ''),
          licenseExpiry: (seed?.licenseExpiry ?? d.licenseExpiry)
            ? String(seed?.licenseExpiry ?? d.licenseExpiry)
            : undefined,
          licenseFileName: (seed?.licenseFileName ?? d.licenseFileName)
            ? String(seed?.licenseFileName ?? d.licenseFileName)
            : undefined,
          licenseDataUrl: (seed?.licenseDataUrl ?? d.licenseDataUrl)
            ? String(seed?.licenseDataUrl ?? d.licenseDataUrl)
            : undefined,
          licenseStatus:
            seed?.licenseStatus ||
            (d.licenseStatus as User['licenseStatus']) ||
            'Not uploaded',
          dob: d.dob ? String(d.dob) : undefined,
          address: d.address ? String(d.address) : undefined,
          role: isAdminUser ? 'admin' : ((d.role as User['role']) || 'customer'),
          banned: Boolean(d.banned),
          banReason: d.banReason ? String(d.banReason) : undefined,
          banRemarks: d.banRemarks ? String(d.banRemarks) : undefined,
          verified: isAdminUser ? true : Boolean(d.verified),
          registeredAt: String(d.registeredAt || getTodayISO()),
        };
      }

      const parts = (fbUser.displayName || '').trim().split(/\s+/).filter(Boolean);
      const first =
        (
          seed?.first ||
          parts[0] ||
          fbUser.email?.split('@')[0] ||
          'VeloRent'
        )
          .trim()
          .slice(0, 80) || 'VeloRent';
      const last =
        (seed?.last || parts.slice(1).join(' ') || 'Member').trim().slice(0, 80) ||
        'Member';
      const numericId = generateCloudId();
      const registeredAt = getTodayISO();

      const requestedStatus = seed?.licenseStatus;
      const safeNonAdminLicenseStatus: User['licenseStatus'] =
        requestedStatus === 'Pending' || requestedStatus === 'Not uploaded'
          ? requestedStatus
          : seed?.license || seed?.licenseFileName
          ? 'Pending'
          : 'Not uploaded';

      const profilePayload: Record<string, unknown> = {
        uid: fbUser.uid,
        numericId,
        first,
        last,
        email: (fbUser.email || `${fbUser.uid}@velorent.ph`).slice(0, 200),
        phone: (seed?.phone || '').slice(0, 40),
        license: (seed?.license || (isAdminUser ? 'OWNER-ADMIN' : '')).slice(0, 40),
        licenseStatus: isAdminUser ? 'Verified' : safeNonAdminLicenseStatus,
        role: isAdminUser ? ('admin' as const) : ('customer' as const),
        banned: false,
        verified: isAdminUser,
        registeredAt,
        serverCreatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (seed?.licenseExpiry) {
        profilePayload.licenseExpiry = seed.licenseExpiry.slice(0, 20);
      }
      if (seed?.licenseFileName) {
        profilePayload.licenseFileName = seed.licenseFileName.slice(0, 180);
      }
      if (seed?.licenseDataUrl) {
        profilePayload.licenseDataUrl = seed.licenseDataUrl.slice(0, 350000);
      }

      await setDoc(userRef, profilePayload);

      return {
        id: numericId,
        uid: fbUser.uid,
        first,
        last,
        email: String(profilePayload.email),
        password: '',
        phone: String(profilePayload.phone),
        license: String(profilePayload.license),
        licenseExpiry: seed?.licenseExpiry,
        licenseFileName: seed?.licenseFileName,
        licenseDataUrl: seed?.licenseDataUrl,
        licenseStatus: profilePayload.licenseStatus as User['licenseStatus'],
        role: profilePayload.role as User['role'],
        banned: false,
        verified: Boolean(profilePayload.verified),
        registeredAt,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${fbUser.uid}`);
    } finally {
      inFlightProfileEnsures.delete(fbUser.uid);
    }
  })();

  inFlightProfileEnsures.set(fbUser.uid, task);
  return task;
}

export function subscribePublicData(handlers: {
  onVehicles: (vehicles: Vehicle[]) => void;
  onAvailability: (slots: AvailabilitySlot[]) => void;
  onFeedbacks: (feedbacks: Feedback[]) => void;
  onSyncLabel?: (summary: string) => void;
  onError?: (error: Error) => void;
}): () => void {
  let initVehicles = true;
  let initFeedbacks = true;

  const unsubVehicles = onSnapshot(
    query(collection(firestore, 'vehicles'), limit(50)),
    (snap) => {
      const list: Vehicle[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: Number(data.id),
          ownerUid: data.ownerUid ? String(data.ownerUid) : undefined,
          brand: String(data.brand || ''),
          model: String(data.model || ''),
          year: Number(data.year || 2025),
          type: data.type || 'Sedan',
          color: String(data.color || ''),
          plateNumber: String(data.plateNumber || ''),
          seats: Number(data.seats || 5),
          trans: data.trans || 'Automatic',
          fuel: data.fuel || 'Gasoline',
          rate: Number(data.rate || 0),
          rating: Number(data.rating || 5),
          available: data.available || 'Available',
          hub: String(data.hub || ''),
          description: String(data.description || ''),
          withDriverAvailable: Boolean(data.withDriverAvailable),
          driverRate: Number(data.driverRate || 0),
          blocked: Array.isArray(data.blocked) ? data.blocked.map(String) : [],
          imageUrl: data.imageUrl ? String(data.imageUrl) : undefined,
          gallery: data.gallery || undefined,
        };
      });
      list.sort((a, b) => a.id - b.id);
      handlers.onVehicles(list);
      if (!initVehicles) {
        handlers.onSyncLabel?.('Fleet catalog updated live');
      }
      initVehicles = false;
    },
    (error) => reportSnapshotError(error, OperationType.LIST, 'vehicles', handlers.onError),
  );

  const unsubAvail = onSnapshot(
    query(collection(firestore, 'availability'), limit(100)),
    (snap) => {
      const slots: AvailabilitySlot[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: Number(data.id),
          vehicleId: Number(data.vehicleId),
          start: String(data.start || ''),
          end: String(data.end || ''),
          status: data.status || 'Pending',
          ownerUid: data.ownerUid ? String(data.ownerUid) : undefined,
        };
      });
      handlers.onAvailability(slots);
    },
    (error) => reportSnapshotError(error, OperationType.LIST, 'availability', handlers.onError),
  );

  const unsubFeedbacks = onSnapshot(
    query(collection(firestore, 'feedbacks'), limit(100)),
    (snap) => {
      const list: Feedback[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: Number(data.id),
          reservationId: Number(data.reservationId),
          vehicleId: Number(data.vehicleId),
          userId: Number(data.userId),
          ownerUid: data.ownerUid ? String(data.ownerUid) : undefined,
          userName: String(data.userName || 'Renter'),
          rating: Number(data.rating || 5),
          driverRating: data.driverRating !== undefined ? Number(data.driverRating) : undefined,
          comment: String(data.comment || ''),
          date: String(data.date || ''),
          withDriver: Boolean(data.withDriver),
        };
      });
      handlers.onFeedbacks(list);
      if (!initFeedbacks) {
        handlers.onSyncLabel?.('Customer review synced');
      }
      initFeedbacks = false;
    },
    (error) => reportSnapshotError(error, OperationType.LIST, 'feedbacks', handlers.onError),
  );

  return () => {
    unsubVehicles();
    unsubAvail();
    unsubFeedbacks();
  };
}

function mapUserDoc(docUid: string, d: Record<string, unknown>): User {
  return {
    id: Number(d.numericId) || 1,
    uid: docUid,
    first: String(d.first || ''),
    last: String(d.last || ''),
    email: String(d.email || ''),
    password: '',
    phone: String(d.phone || ''),
    license: String(d.license || ''),
    licenseExpiry: d.licenseExpiry ? String(d.licenseExpiry) : undefined,
    licenseFileName: d.licenseFileName ? String(d.licenseFileName) : undefined,
    licenseDataUrl: d.licenseDataUrl ? String(d.licenseDataUrl) : undefined,
    licenseStatus: (d.licenseStatus as User['licenseStatus']) || 'Not uploaded',
    dob: d.dob ? String(d.dob) : undefined,
    address: d.address ? String(d.address) : undefined,
    role: (d.role as User['role']) || 'customer',
    banned: Boolean(d.banned),
    banReason: d.banReason ? String(d.banReason) : undefined,
    banRemarks: d.banRemarks ? String(d.banRemarks) : undefined,
    verified: Boolean(d.verified),
    registeredAt: d.registeredAt ? String(d.registeredAt) : undefined,
  };
}

function mapReservationDoc(d: Record<string, unknown>): Reservation {
  return {
    id: Number(d.id),
    userId: Number(d.userId),
    ownerUid: d.ownerUid ? String(d.ownerUid) : undefined,
    vehicleId: Number(d.vehicleId),
    start: String(d.start || ''),
    end: String(d.end || ''),
    pickupHub: String(d.pickupHub || ''),
    withDriver: Boolean(d.withDriver),
    driverFeeTotal: Number(d.driverFeeTotal || 0),
    status: (d.status as ReservationStatus) || 'Pending',
    total: Number(d.total || 0),
    note: String(d.note || ''),
    adminNote: d.adminNote ? String(d.adminNote) : undefined,
    rejectionReason: d.rejectionReason ? String(d.rejectionReason) : undefined,
    createdAt: String(d.createdAt || ''),
  };
}

function mapPaymentDoc(d: Record<string, unknown>): Payment {
  return {
    id: Number(d.id),
    resId: Number(d.resId),
    userId: Number(d.userId),
    ownerUid: d.ownerUid ? String(d.ownerUid) : undefined,
    method: (d.method as Payment['method']) || 'E-wallet',
    accountName: d.accountName ? String(d.accountName) : undefined,
    accountNumber: d.accountNumber ? String(d.accountNumber) : undefined,
    ref: String(d.ref || ''),
    amount: Number(d.amount || 0),
    status: (d.status as PaymentStatus) || 'Pending',
    proofName: d.proofName ? String(d.proofName) : undefined,
    proofDataUrl: d.proofDataUrl ? String(d.proofDataUrl) : undefined,
    rejectionReason: d.rejectionReason ? String(d.rejectionReason) : undefined,
    refundStatus: (d.refundStatus as Payment['refundStatus']) || undefined,
    refundAmount: d.refundAmount !== undefined ? Number(d.refundAmount) : undefined,
    refundRef: d.refundRef ? String(d.refundRef) : undefined,
    refundedAt: d.refundedAt ? String(d.refundedAt) : undefined,
    submittedAt: String(d.submittedAt || ''),
  };
}

function mapNotificationDoc(docId: string, d: Record<string, unknown>): AppNotification {
  return {
    id: String(d.id || docId),
    recipientUid: d.recipientUid ? String(d.recipientUid) : undefined,
    recipientUserId: d.recipientUserId !== undefined ? Number(d.recipientUserId) : undefined,
    recipientRole: (d.recipientRole as AppNotification['recipientRole']) || 'customer',
    senderUid: d.senderUid ? String(d.senderUid) : undefined,
    title: String(d.title || 'VeloRent Update'),
    message: String(d.message || ''),
    reason: d.reason ? String(d.reason) : undefined,
    refundAmount: d.refundAmount !== undefined ? Number(d.refundAmount) : undefined,
    kind: (d.kind as NotificationKind) || 'info',
    link: String(d.link || '/bookings'),
    read: Boolean(d.read),
    createdAt: String(d.createdAt || ''),
  };
}

export function subscribePrivateData(
  fbUser: FirebaseUser,
  isAdminUser: boolean,
  handlers: {
    onUsers: (users: User[]) => void;
    onReservations: (reservations: Reservation[]) => void;
    onPayments: (payments: Payment[]) => void;
    onReady?: () => void;
    onSyncLabel?: (summary: string) => void;
    onError?: (error: Error) => void;
  },
): () => void {
  let initUsers = true;
  let initRes = true;
  let initPay = true;
  let notifiedReady = false;

  const checkReady = () => {
    if (!notifiedReady && !initUsers && !initRes && !initPay) {
      notifiedReady = true;
      handlers.onReady?.();
    }
  };

  const unsubUsers = isAdminUser
    ? onSnapshot(
        query(collection(firestore, 'users'), limit(100)),
        (snap) => {
          const list = snap.docs.map((d) => mapUserDoc(d.id, d.data()));
          handlers.onUsers(list);
          initUsers = false;
          checkReady();
        },
        (error) => {
          initUsers = false;
          checkReady();
          if (auth.currentUser?.uid !== fbUser.uid) return;
          reportSnapshotError(error, OperationType.LIST, 'users', handlers.onError);
        },
      )
    : onSnapshot(
        doc(firestore, 'users', fbUser.uid),
        (snap) => {
          if (snap.exists()) {
            handlers.onUsers([mapUserDoc(snap.id, snap.data())]);
          }
          initUsers = false;
          checkReady();
        },
        (error) => {
          initUsers = false;
          checkReady();
          if (auth.currentUser?.uid !== fbUser.uid) return;
          reportSnapshotError(error, OperationType.GET, `users/${fbUser.uid}`, handlers.onError);
        },
      );

  const resQuery = isAdminUser
    ? query(collection(firestore, 'reservations'), limit(100))
    : query(
        collection(firestore, 'reservations'),
        where('ownerUid', '==', fbUser.uid),
        limit(50),
      );

  const unsubRes = onSnapshot(
    resQuery,
    (snap) => {
      const list = snap.docs.map((d) => mapReservationDoc(d.data()));
      handlers.onReservations(list);
      if (!initRes) {
        handlers.onSyncLabel?.('Reservations updated live');
      }
      initRes = false;
      checkReady();
    },
    (error) => {
      initRes = false;
      checkReady();
      if (auth.currentUser?.uid !== fbUser.uid) return;
      reportSnapshotError(error, OperationType.LIST, 'reservations', handlers.onError);
    },
  );

  const payQuery = isAdminUser
    ? query(collection(firestore, 'payments'), limit(100))
    : query(
        collection(firestore, 'payments'),
        where('ownerUid', '==', fbUser.uid),
        limit(50),
      );

  const unsubPay = onSnapshot(
    payQuery,
    (snap) => {
      const list = snap.docs.map((d) => mapPaymentDoc(d.data()));
      handlers.onPayments(list);
      if (!initPay) {
        handlers.onSyncLabel?.('Payments updated live');
      }
      initPay = false;
      checkReady();
    },
    (error) => {
      initPay = false;
      checkReady();
      if (auth.currentUser?.uid !== fbUser.uid) return;
      reportSnapshotError(error, OperationType.LIST, 'payments', handlers.onError);
    },
  );

  return () => {
    unsubUsers();
    unsubRes();
    unsubPay();
  };
}

function buildCleanGallery(gal?: Vehicle['gallery']) {
  if (!gal) return undefined;
  const clean: Record<string, string> = {};
  if (gal.side) clean.side = gal.side.slice(0, 350000);
  if (gal.rear) clean.rear = gal.rear.slice(0, 350000);
  if (gal.interior) clean.interior = gal.interior.slice(0, 350000);
  return Object.keys(clean).length > 0 ? clean : undefined;
}

const VALID_VEHICLE_TYPES = ['Sedan', 'SUV', 'MPV', 'Van', 'Hatchback'] as const;
const VALID_TRANS_TYPES = ['Automatic', 'Manual'] as const;
const VALID_FUEL_TYPES = ['Gasoline', 'Diesel', 'Electric', 'Hybrid'] as const;

export async function saveVehicleToFirestore(
  vehicleData: Omit<Vehicle, 'id'> & { id?: number },
): Promise<Vehicle> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in with an owner account to sync vehicles across devices.');

  const rawId = Number(vehicleData.id);
  const id =
    Number.isFinite(rawId) && rawId >= 1 && rawId <= 999999999
      ? Math.round(rawId)
      : generateCloudId();
  const docId = String(id);
  const ref = doc(firestore, 'vehicles', docId);
  const cleanGallery = buildCleanGallery(vehicleData.gallery);
  const cleanImageUrl = vehicleData.imageUrl
    ? vehicleData.imageUrl.slice(0, 350000)
    : undefined;

  const resolvedType = VALID_VEHICLE_TYPES.includes(vehicleData.type)
    ? vehicleData.type
    : 'Sedan';
  const resolvedTrans = VALID_TRANS_TYPES.includes(vehicleData.trans)
    ? vehicleData.trans
    : 'Automatic';
  const resolvedFuel = VALID_FUEL_TYPES.includes(vehicleData.fuel)
    ? vehicleData.fuel
    : 'Gasoline';

  const baseFields = {
    id,
    brand: vehicleData.brand.trim().slice(0, 80) || 'Vehicle',
    model: vehicleData.model.trim().slice(0, 80) || 'Model',
    year: Math.min(2035, Math.max(1980, Math.round(Number(vehicleData.year) || 2025))),
    type: resolvedType,
    color: (vehicleData.color || 'Silver').trim().slice(0, 50),
    plateNumber: (vehicleData.plateNumber || 'TBA-000').trim().slice(0, 30),
    seats: Math.min(30, Math.max(1, Math.round(Number(vehicleData.seats) || 5))),
    trans: resolvedTrans,
    fuel: resolvedFuel,
    rate: Math.min(500000, Math.max(0, Math.round(Number(vehicleData.rate) || 1500))),
    rating: Math.min(5, Math.max(0, Number(vehicleData.rating) || 4.8)),
    available:
      vehicleData.available === 'Unavailable'
        ? ('Unavailable' as const)
        : ('Available' as const),
    hub: (vehicleData.hub || '').slice(0, 120),
    description: (vehicleData.description || '').slice(0, 1200),
    withDriverAvailable: Boolean(vehicleData.withDriverAvailable),
    driverRate: Math.min(
      100000,
      Math.max(0, Math.round(Number(vehicleData.driverRate) || 0)),
    ),
    blocked: (vehicleData.blocked || [])
      .map((d) => String(d).slice(0, 20))
      .slice(0, 365),
  };

  let opType: OperationType = OperationType.CREATE;
  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      opType = OperationType.UPDATE;
      await updateDoc(ref, {
        ...baseFields,
        imageUrl: cleanImageUrl ? cleanImageUrl : deleteField(),
        gallery: cleanGallery ? cleanGallery : deleteField(),
        updatedAt: serverTimestamp(),
      });
    } else {
      opType = OperationType.CREATE;
      await setDoc(ref, {
        ...baseFields,
        ownerUid: uid,
        ...(cleanImageUrl ? { imageUrl: cleanImageUrl } : {}),
        ...(cleanGallery ? { gallery: cleanGallery } : {}),
        serverCreatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return {
      ...baseFields,
      ownerUid: vehicleData.ownerUid || uid,
      imageUrl: cleanImageUrl,
      gallery: cleanGallery as Vehicle['gallery'],
    };
  } catch (error) {
    handleFirestoreError(error, opType, `vehicles/${docId}`);
  }
}

export async function toggleVehicleAvailabilityInFirestore(
  vehicle: Vehicle,
): Promise<void> {
  const nextAvail = vehicle.available === 'Available' ? 'Unavailable' : 'Available';
  const docId = String(vehicle.id);
  const ref = doc(firestore, 'vehicles', docId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await saveVehicleToFirestore({ ...vehicle, available: nextAvail });
      return;
    }
    await updateDoc(ref, {
      available: nextAvail,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `vehicles/${docId}`);
  }
}

export async function deleteVehicleFromFirestore(vehicleId: number): Promise<void> {
  const docId = String(vehicleId);
  try {
    await deleteDoc(doc(firestore, 'vehicles', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `vehicles/${docId}`);
  }
}

export async function cleanupOrphanedAvailabilitySlots(slotIds: number[]): Promise<void> {
  if (slotIds.length === 0) return;
  const uniqueIds = Array.from(new Set(slotIds)).filter(
    (id) => Number.isFinite(id) && id >= 1,
  );
  if (uniqueIds.length === 0) return;

  try {
    for (let i = 0; i < uniqueIds.length; i += 100) {
      const batch = writeBatch(firestore);
      uniqueIds.slice(i, i + 100).forEach((id) => {
        batch.delete(doc(firestore, 'availability', String(id)));
      });
      await batch.commit();
    }
  } catch {
    // Best-effort cleanup for cloud admins
  }
}

export async function createReservationInFirestore(
  payload: Omit<Reservation, 'id' | 'ownerUid'> & { id?: number },
): Promise<Reservation> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in to create a cloud reservation.');

  const rawId = Number(payload.id);
  const id =
    Number.isFinite(rawId) && rawId >= 1 && rawId <= 999999999
      ? Math.round(rawId)
      : generateCloudId();
  const resDocId = String(id);
  const batch = writeBatch(firestore);

  const resDocRef = doc(firestore, 'reservations', resDocId);
  const availDocRef = doc(firestore, 'availability', resDocId);

  batch.set(resDocRef, {
    id,
    userId: payload.userId,
    ownerUid: uid,
    vehicleId: payload.vehicleId,
    vehicleDocId: String(payload.vehicleId),
    start: payload.start.slice(0, 10),
    end: payload.end.slice(0, 10),
    pickupHub: payload.pickupHub.slice(0, 120),
    withDriver: Boolean(payload.withDriver),
    driverFeeTotal: Number(payload.driverFeeTotal) || 0,
    status: 'Pending',
    total: Number(payload.total) || 0,
    note: (payload.note || '').slice(0, 800),
    createdAt: payload.createdAt.slice(0, 20),
    serverCreatedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(availDocRef, {
    id,
    vehicleId: payload.vehicleId,
    vehicleDocId: String(payload.vehicleId),
    ownerUid: uid,
    start: payload.start.slice(0, 10),
    end: payload.end.slice(0, 10),
    status: 'Pending',
    serverCreatedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return {
      ...payload,
      id,
      ownerUid: uid,
      status: 'Pending',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `reservations/${resDocId}`);
  }
}

export async function updateReservationStatusInFirestore(
  resId: number,
  status: ReservationStatus,
  adminNote?: string,
  rejectionReason?: string,
): Promise<void> {
  const resDocId = String(resId);
  const batch = writeBatch(firestore);
  const resRef = doc(firestore, 'reservations', resDocId);
  const availRef = doc(firestore, 'availability', resDocId);

  const resPatch: Record<string, unknown> = {
    status,
    updatedAt: serverTimestamp(),
  };
  if (adminNote !== undefined) {
    resPatch.adminNote = adminNote.slice(0, 800);
  }
  if (rejectionReason !== undefined && rejectionReason.trim()) {
    resPatch.rejectionReason = rejectionReason.trim().slice(0, 500);
  }

  batch.update(resRef, resPatch);
  batch.update(availRef, {
    status,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `reservations/${resDocId}`);
  }
}

export async function submitPaymentInFirestore(payload: {
  id?: number;
  existingPayment?: Payment;
  resId: number;
  userId: number;
  amount: number;
  method: Payment['method'];
  accountName: string;
  accountNumber: string;
  ref: string;
  proofName?: string;
  proofDataUrl?: string;
  submittedAt: string;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in to submit cloud payment proof.');

  const rawPayId = Number(payload.existingPayment?.id ?? payload.id);
  const payId =
    Number.isFinite(rawPayId) && rawPayId >= 1 && rawPayId <= 999999999
      ? Math.round(rawPayId)
      : generateCloudId();
  const docId = String(payId);
  const payRef = doc(firestore, 'payments', docId);

  let opType: OperationType = payload.existingPayment
    ? OperationType.UPDATE
    : OperationType.CREATE;
  const createPayload = {
    id: payId,
    resId: payload.resId,
    reservationDocId: String(payload.resId),
    userId: payload.userId,
    ownerUid: uid,
    method: payload.method,
    accountName: payload.accountName.slice(0, 120),
    accountNumber: payload.accountNumber.slice(0, 60),
    ref: payload.ref.slice(0, 120),
    amount: Number(payload.amount) || 0,
    status: 'Pending' as const,
    ...(payload.proofName ? { proofName: payload.proofName.slice(0, 180) } : {}),
    ...(payload.proofDataUrl
      ? { proofDataUrl: payload.proofDataUrl.slice(0, 350000) }
      : {}),
    submittedAt: payload.submittedAt.slice(0, 20),
    serverCreatedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    if (payload.existingPayment) {
      try {
        opType = OperationType.UPDATE;
        await updateDoc(payRef, {
          method: payload.method,
          accountName: payload.accountName.slice(0, 120),
          accountNumber: payload.accountNumber.slice(0, 60),
          ref: payload.ref.slice(0, 120),
          ...(payload.proofName ? { proofName: payload.proofName.slice(0, 180) } : {}),
          ...(payload.proofDataUrl
            ? { proofDataUrl: payload.proofDataUrl.slice(0, 350000) }
            : {}),
          status: 'Pending',
          submittedAt: payload.submittedAt.slice(0, 20),
          updatedAt: serverTimestamp(),
        });
      } catch (updateErr) {
        const errCode =
          typeof updateErr === 'object' && updateErr && 'code' in updateErr
            ? String((updateErr as { code?: string }).code || '')
            : '';
        if (errCode === 'not-found') {
          opType = OperationType.CREATE;
          await setDoc(payRef, createPayload);
        } else {
          throw updateErr;
        }
      }
    } else {
      opType = OperationType.CREATE;
      await setDoc(payRef, createPayload);
    }
  } catch (error) {
    handleFirestoreError(error, opType, `payments/${docId}`);
  }
}

export async function updatePaymentStatusInFirestore(
  paymentId: number,
  status: PaymentStatus,
  details?: {
    rejectionReason?: string;
    refundStatus?: 'None' | 'Processing' | 'Refunded';
    refundAmount?: number;
    refundRef?: string;
    refundedAt?: string;
  },
): Promise<void> {
  const docId = String(paymentId);
  const patch: Record<string, unknown> = {
    status,
    updatedAt: serverTimestamp(),
  };
  if (details?.rejectionReason !== undefined && details.rejectionReason.trim()) {
    patch.rejectionReason = details.rejectionReason.trim().slice(0, 500);
  }
  if (details?.refundStatus !== undefined) {
    patch.refundStatus = details.refundStatus;
  }
  if (details?.refundAmount !== undefined) {
    patch.refundAmount = Number(details.refundAmount) || 0;
  }
  if (details?.refundRef !== undefined && details.refundRef.trim()) {
    patch.refundRef = details.refundRef.trim().slice(0, 80);
  }
  if (details?.refundedAt !== undefined && details.refundedAt.trim()) {
    patch.refundedAt = details.refundedAt.trim().slice(0, 20);
  }
  try {
    await updateDoc(doc(firestore, 'payments', docId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `payments/${docId}`);
  }
}

export async function submitFeedbackInFirestore(payload: {
  id?: number;
  reservationId: number;
  vehicleId: number;
  userId: number;
  userName: string;
  rating: number;
  driverRating?: number;
  comment: string;
  date: string;
  withDriver: boolean;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in to publish a review.');

  const rawFbId = Number(payload.id);
  const fbId =
    Number.isFinite(rawFbId) && rawFbId >= 1 && rawFbId <= 999999999
      ? Math.round(rawFbId)
      : generateCloudId();
  const docId = String(fbId);
  try {
    await setDoc(doc(firestore, 'feedbacks', docId), {
      id: fbId,
      reservationId: payload.reservationId,
      reservationDocId: String(payload.reservationId),
      vehicleId: payload.vehicleId,
      vehicleDocId: String(payload.vehicleId),
      userId: payload.userId,
      ownerUid: uid,
      userName: payload.userName.slice(0, 120),
      rating: payload.rating,
      ...(payload.driverRating !== undefined
        ? { driverRating: payload.driverRating }
        : {}),
      comment: payload.comment.slice(0, 1000),
      date: payload.date.slice(0, 20),
      withDriver: Boolean(payload.withDriver),
      serverCreatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `feedbacks/${docId}`);
  }
}

export async function updateUserProfileInFirestore(
  uid: string,
  updates: {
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
  },
): Promise<void> {
  try {
    const patch: Record<string, unknown> = {
      first: updates.first.trim().slice(0, 80) || 'VeloRent',
      last: updates.last.trim().slice(0, 80) || 'Member',
      phone: updates.phone.slice(0, 40),
      license: updates.license.slice(0, 40),
      updatedAt: serverTimestamp(),
    };
    if (updates.licenseExpiry !== undefined) {
      patch.licenseExpiry = updates.licenseExpiry
        ? updates.licenseExpiry.slice(0, 20)
        : deleteField();
    }
    if (updates.licenseFileName !== undefined) {
      patch.licenseFileName = updates.licenseFileName
        ? updates.licenseFileName.slice(0, 180)
        : deleteField();
    }
    if (updates.licenseDataUrl !== undefined) {
      patch.licenseDataUrl = updates.licenseDataUrl
        ? updates.licenseDataUrl.slice(0, 350000)
        : deleteField();
    }
    if (updates.licenseStatus !== undefined) {
      patch.licenseStatus = updates.licenseStatus;
    }
    if (updates.dob !== undefined) {
      patch.dob = updates.dob ? updates.dob.slice(0, 20) : deleteField();
    }
    if (updates.address !== undefined) {
      patch.address = updates.address ? updates.address.slice(0, 300) : deleteField();
    }

    await updateDoc(doc(firestore, 'users', uid), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function adminUpdateCustomerBanInFirestore(
  targetUid: string,
  banned: boolean,
  banReason?: string,
  banRemarks?: string,
): Promise<void> {
  try {
    await updateDoc(doc(firestore, 'users', targetUid), {
      banned,
      banReason: banReason ? banReason.slice(0, 120) : deleteField(),
      banRemarks: banRemarks ? banRemarks.slice(0, 500) : deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function adminVerifyLicenseInFirestore(
  targetUid: string,
  status: 'Verified' | 'Pending',
): Promise<void> {
  try {
    await updateDoc(doc(firestore, 'users', targetUid), {
      licenseStatus: status,
      verified: status === 'Verified',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export function subscribeNotifications(
  fbUser: FirebaseUser,
  isAdminUser: boolean,
  onNotifications: (notifications: AppNotification[]) => void,
  onError?: (error: Error) => void,
): () => void {
  const notifQuery = isAdminUser
    ? query(
        collection(firestore, 'notifications'),
        where('recipientRole', '==', 'admin'),
        limit(50),
      )
    : query(
        collection(firestore, 'notifications'),
        where('recipientRole', '==', 'customer'),
        where('recipientUid', '==', fbUser.uid),
        limit(50),
      );

  return onSnapshot(
    notifQuery,
    (snap) => {
      const list = snap.docs
        .map((d) => mapNotificationDoc(d.id, d.data()))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onNotifications(list);
    },
    (error) => {
      if (auth.currentUser?.uid !== fbUser.uid) return;
      reportSnapshotError(error, OperationType.LIST, 'notifications', onError);
    },
  );
}

export async function createNotificationInFirestore(
  notif: AppNotification,
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const payload: Record<string, unknown> = {
    id: notif.id.slice(0, 128),
    recipientRole: notif.recipientRole,
    senderUid: uid,
    title: notif.title.slice(0, 140),
    message: notif.message.slice(0, 600),
    kind: notif.kind,
    link: notif.link.slice(0, 160),
    read: Boolean(notif.read),
    createdAt: notif.createdAt.slice(0, 40),
    serverCreatedAt: serverTimestamp(),
  };
  if (notif.recipientUid) {
    payload.recipientUid = notif.recipientUid.slice(0, 128);
  }
  if (notif.recipientUserId !== undefined) {
    payload.recipientUserId = Number(notif.recipientUserId) || 0;
  }
  if (notif.reason && notif.reason.trim()) {
    payload.reason = notif.reason.trim().slice(0, 500);
  }
  if (notif.refundAmount !== undefined && notif.refundAmount > 0) {
    payload.refundAmount = Number(notif.refundAmount);
  }

  try {
    await setDoc(doc(firestore, 'notifications', notif.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `notifications/${notif.id}`);
  }
}

export async function markNotificationReadInFirestore(
  notifId: string,
): Promise<void> {
  try {
    await updateDoc(doc(firestore, 'notifications', notifId), {
      read: true,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notifId}`);
  }
}

export async function adminSetUserRoleInFirestore(
  targetUid: string,
  targetEmail: string,
  role: 'admin' | 'customer',
): Promise<void> {
  try {
    const batch = writeBatch(firestore);
    batch.update(doc(firestore, 'users', targetUid), {
      role,
      verified: role === 'admin' ? true : false,
      updatedAt: serverTimestamp(),
    });
    const adminRef = doc(firestore, 'admins', targetUid);
    if (role === 'admin') {
      batch.set(adminRef, {
        uid: targetUid,
        email: targetEmail,
        serverCreatedAt: serverTimestamp(),
      });
    } else {
      batch.delete(adminRef);
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function markAllNotificationsReadInFirestore(
  notifIds: string[],
): Promise<void> {
  if (notifIds.length === 0) return;
  const batch = writeBatch(firestore);
  notifIds.slice(0, 200).forEach((id) => {
    batch.update(doc(firestore, 'notifications', id), { read: true });
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'notifications/batch-read');
  }
}
