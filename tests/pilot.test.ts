import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const TEST_DB_PATH = `/tmp/velorent-pilot-test-${process.pid}-${Date.now()}.sqlite`;
process.env.VELORENT_SQLITE_PATH = TEST_DB_PATH;
process.env.DOCUMENT_ENCRYPTION_KEY = 'pilot-test-aes-256-encryption-key-material';
process.env.DOCUMENT_SIGNING_SECRET = 'pilot-test-hmac-signing-secret';
process.env.PAYMONGO_WEBHOOK_SECRET = 'pilot-test-webhook-hmac-secret';
delete process.env.TIDB_HOST;
delete process.env.TIDB_URL;
delete process.env.DATABASE_URL;
delete process.env.PAYMONGO_SECRET_KEY;

const service = await import('../server/velorentService.ts');
const vault = await import('../server/docVault.ts');
const dbModule = await import('../server/db.ts');
const rentalHelpers = await import('../src/utils/rentalHelpers.ts');

const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function futureDateISO(daysAhead: number): string {
  const dt = new Date(Date.now() + daysAhead * 86_400_000);
  return dt.toISOString().slice(0, 10);
}

after(() => {
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      fs.unlinkSync(`${TEST_DB_PATH}${suffix}`);
    } catch {
      // ignore missing WAL/SHM files
    }
  }
});

test('Pilot MVP end-to-end rules: pricing, overlap, RBAC, webhooks, vault, inspections & deletion', async () => {
  // 1. Provision Super Admin, Car Owner (admin), Renter A, and Renter B
  const superSignup = await service.signupUser({
    first: 'Super',
    last: 'Admin',
    email: service.SUPER_ADMIN_EMAIL,
    phone: '09171110001',
    license: 'SUPER-ADMIN',
    password: 'Password123!',
    role: 'admin',
    privacyConsentAccepted: true,
  });
  const superAdmin = superSignup.user;
  assert.equal(superAdmin.role, 'super_admin');
  assert.equal(superAdmin.tenantId, service.PILOT_TENANT_ID);

  const ownerSignup = await service.signupUser({
    first: 'Dealer',
    last: 'Owner',
    email: 'dealer.pilot@gmail.com',
    phone: '09171110002',
    license: 'N01-23-900001',
    licenseFileName: 'owner-lic.png',
    licenseDataUrl: TINY_PNG_DATA_URL,
    password: 'Password123!',
    role: 'admin',
    privacyConsentAccepted: true,
  });
  let owner = ownerSignup.user;
  assert.equal(owner.role, 'admin');
  owner = await service.adminUpdateCustomer(superAdmin, {
    action: 'verify_license',
    userId: owner.id,
    status: 'Verified',
    verificationNotes: 'Dealer LTO verified',
  });
  assert.equal(owner.licenseStatus, 'Verified');

  const renterASignup = await service.signupUser({
    first: 'Juan',
    last: 'Dela Cruz',
    email: 'juan.pilot@gmail.com',
    phone: '09171110003',
    license: 'N02-24-123456',
    licenseExpiry: futureDateISO(365),
    licenseFileName: 'juan-lto.png',
    licenseDataUrl: TINY_PNG_DATA_URL,
    govIdType: 'Philippine Passport',
    govIdNumber: 'P1234567A',
    govIdFileName: 'juan-passport.png',
    govIdDataUrl: TINY_PNG_DATA_URL,
    password: 'Password123!',
    role: 'customer',
    privacyConsentAccepted: true,
  });
  let renterA = renterASignup.user;
  assert.equal(renterA.role, 'customer');
  assert.equal(renterA.licenseStatus, 'Pending');
  assert.equal(renterA.hasLicenseDoc, true);
  assert.equal(renterA.hasGovIdDoc, true);
  assert.equal(renterA.licenseDataUrl, undefined, 'Raw license image must never be returned in DTO');

  const renterBSignup = await service.signupUser({
    first: 'Maria',
    last: 'Santos',
    email: 'maria.pilot@gmail.com',
    phone: '09171110004',
    license: 'N03-24-654321',
    licenseFileName: 'maria-lto.png',
    licenseDataUrl: TINY_PNG_DATA_URL,
    password: 'Password123!',
    role: 'customer',
    privacyConsentAccepted: true,
  });
  const renterB = renterBSignup.user;

  // 2. Owner creates a vehicle
  const vehicle = await service.saveVehicle(owner, {
    brand: 'Toyota',
    model: 'Vios',
    year: 2025,
    type: 'Sedan',
    color: 'Silver',
    plateNumber: 'PLT-2025',
    seats: 5,
    trans: 'Automatic',
    fuel: 'Gasoline',
    rate: 2200,
    rating: 5,
    available: 'Available',
    hub: 'Makati CBD Hub',
    description: 'Pilot fleet unit',
    withDriverAvailable: true,
    driverRate: 800,
    blocked: [],
  });
  assert.equal(vehicle.tenantId, service.PILOT_TENANT_ID);

  // 3. Server-only pricing + availability check
  const start = futureDateISO(10);
  const end = futureDateISO(12); // 3 days inclusive -> 3 * (2200 + 800) = 9000
  const avail = await service.checkVehicleAvailability({
    vehicleId: vehicle.id,
    start,
    end,
    withDriver: true,
  });
  assert.equal(avail.available, true);
  assert.equal(avail.days, 3);
  assert.equal(avail.total, 9000);

  // Client attempts to spoof `total: 1` — server must ignore it and compute 9000
  const booking = await service.createReservation(renterA, {
    vehicleId: vehicle.id,
    start,
    end,
    pickupHub: 'Makati CBD Hub',
    withDriver: true,
    note: 'Pilot pickup',
    total: 1,
  } as unknown);
  assert.equal(booking.total, 9000);
  assert.equal(booking.driverFeeTotal, 2400);
  assert.equal(booking.status, 'Pending');

  // 4. Overlap & concurrent double-booking rejection
  await assert.rejects(
    () =>
      service.createReservation(renterB, {
        vehicleId: vehicle.id,
        start: futureDateISO(11),
        end: futureDateISO(13),
        pickupHub: 'Makati CBD Hub',
        withDriver: false,
        note: 'Overlap attempt',
      }),
    (err: unknown) => {
      assert.equal((err as { status?: number }).status, 409);
      return true;
    },
  );

  // Concurrent double-booking on fresh future dates: only 1 succeeds
  const raceResults = await Promise.allSettled([
    service.createReservation(renterA, {
      vehicleId: vehicle.id,
      start: futureDateISO(30),
      end: futureDateISO(31),
      pickupHub: 'Makati CBD Hub',
      withDriver: false,
      note: 'Race 1',
    }),
    service.createReservation(renterB, {
      vehicleId: vehicle.id,
      start: futureDateISO(30),
      end: futureDateISO(31),
      pickupHub: 'Makati CBD Hub',
      withDriver: false,
      note: 'Race 2',
    }),
  ]);
  const fulfilled = raceResults.filter((r) => r.status === 'fulfilled');
  const rejected = raceResults.filter((r) => r.status === 'rejected');
  assert.equal(fulfilled.length, 1, 'Exactly one concurrent booking should succeed');
  assert.equal(rejected.length, 1, 'Second concurrent booking must fail with conflict');

  // 5. Permission checks (RBAC & document isolation)
  await assert.rejects(
    () => service.issueSignedDocumentUrl(renterB, renterA.id, 'license'),
    (err: unknown) => {
      assert.equal((err as { status?: number }).status, 403);
      return true;
    },
  );
  await assert.rejects(
    () =>
      service.adminUpdateCustomer(renterA, {
        action: 'verify_license',
        userId: renterA.id,
        status: 'Verified',
      }),
    (err: unknown) => {
      assert.equal((err as { status?: number }).status, 403);
      return true;
    },
  );

  const renterABootstrap = await service.getBootstrapState(renterA);
  assert.ok(
    renterABootstrap.reservations.every((r) => r.userId === renterA.id),
    'Renter bootstrap only returns their own reservations',
  );
  assert.ok(
    renterABootstrap.users.every((u) => !u.licenseDataUrl && !u.govIdDataUrl),
    'Raw ID images must never leak in bootstrap state',
  );

  // 6. Email verification flow
  const verReq = await service.requestEmailVerification(renterA);
  assert.equal(verReq.sent, true);
  assert.ok(verReq.sandboxCode);
  renterA = await service.verifyEmailCode(renterA, verReq.sandboxCode!);
  assert.equal(renterA.emailVerified, true);

  // 7. Payment Gateway checkout & signed webhook verification (Phase 2)
  const checkout = await service.createGatewayCheckout(renterA, {
    resId: booking.id,
    channel: 'GCash',
  });
  assert.equal(checkout.sandboxMode, true);
  assert.equal(checkout.payment.status, 'Pending');

  // Unsigned / tampered webhook rejected (401)
  const webhookPayload = JSON.stringify({
    eventId: `evt_test_${booking.id}_1`,
    eventType: 'checkout_session.payment.paid',
    provider: 'sandbox',
    resId: booking.id,
    checkoutId: checkout.payment.gatewayCheckoutId,
  });
  await assert.rejects(
    () => service.processSignedPaymentWebhook(webhookPayload, 'sha256=deadbeef'),
    (err: unknown) => {
      assert.equal((err as { status?: number }).status, 401);
      return true;
    },
  );

  // Valid signed webhook marks booking Approved & payment Verified
  const validSig = `sha256=${vault.signWebhookPayload(webhookPayload, vault.getPaymentWebhookSecret())}`;
  const whOk = await service.processSignedPaymentWebhook(webhookPayload, validSig);
  assert.equal(whOk.status, 'confirmed');

  // Replay of same eventId is idempotent
  const whReplay = await service.processSignedPaymentWebhook(webhookPayload, validSig);
  assert.equal(whReplay.status, 'duplicate_ignored');

  // 8. Verification + Agreement + Inspection Handover Gates (Phases 3 & 4)
  // Blocked because renterA is still Pending ID verification
  await assert.rejects(
    () =>
      service.submitVehicleInspection(owner, {
        reservationId: booking.id,
        phase: 'checkout',
        fuelLevel: 'Full',
        mileageKm: 12000,
        damageNotes: 'Clean',
        photos: [TINY_PNG_DATA_URL],
      }),
    (err: unknown) => {
      assert.equal((err as { status?: number }).status, 409);
      return true;
    },
  );

  // Super Admin approves renterA verification -> still blocked until agreement is e-signed
  renterA = await service.adminUpdateCustomer(superAdmin, {
    action: 'verify_license',
    userId: renterA.id,
    status: 'Verified',
    verificationNotes: 'LTO & Passport matched',
  });
  assert.equal(renterA.licenseStatus, 'Verified');

  const renterAPostVerifyBoot = await service.getBootstrapState(renterA);
  assert.ok(
    renterAPostVerifyBoot.notifications.some(
      (n) => n.kind === 'license' && n.title === 'Driver verification approved',
    ),
    'Verified renter must receive their verification approval notification',
  );
  const superAdminBootAfterVerify = await service.getBootstrapState(superAdmin);
  assert.ok(
    !superAdminBootAfterVerify.notifications.some(
      (n) => n.recipientUserId !== superAdmin.id && n.recipientUserId !== null,
    ),
    'Super Admin must not receive personal notifications addressed to other users',
  );

  await assert.rejects(
    () =>
      service.submitVehicleInspection(owner, {
        reservationId: booking.id,
        phase: 'checkout',
        fuelLevel: 'Full',
        mileageKm: 12000,
        damageNotes: 'Clean',
        photos: [TINY_PNG_DATA_URL],
      }),
    (err: unknown) => {
      assert.equal((err as { status?: number }).status, 409);
      return true;
    },
  );

  // Renter e-signs Rental Agreement
  const agreement = await service.signRentalAgreement(renterA, {
    reservationId: booking.id,
    signatureName: 'Juan Dela Cruz',
    accepted: true,
  });
  assert.equal(agreement.templateVersion, 'v1.0-pilot');
  assert.ok(agreement.agreementText.includes('PLT-2025'));

  // Now Check-Out succeeds -> transitions booking to Ongoing
  const checkoutRes = await service.submitVehicleInspection(owner, {
    reservationId: booking.id,
    phase: 'checkout',
    fuelLevel: 'Full',
    mileageKm: 12000,
    damageNotes: 'No exterior scratches',
    photos: [TINY_PNG_DATA_URL],
  });
  assert.equal(checkoutRes.reservation.status, 'Ongoing');

  // Check-In completes trip with optional manual fees
  const checkinRes = await service.submitVehicleInspection(owner, {
    reservationId: booking.id,
    phase: 'checkin',
    fuelLevel: '3/4',
    mileageKm: 12240,
    damageNotes: 'Returned clean, 1/4 fuel difference',
    photos: [TINY_PNG_DATA_URL],
    lateFeePhp: 0,
    damageChargePhp: 500,
    chargeNotes: 'Fuel replenishment',
  });
  assert.equal(checkinRes.reservation.status, 'Completed');
  assert.equal(checkinRes.inspection.damageChargePhp, 500);

  // 9. Private Encrypted Document Signed URL + Audit Log
  const signedDoc = await service.issueSignedDocumentUrl(superAdmin, renterA.id, 'gov_id');
  const token = new URL(`http://localhost${signedDoc.url}`).searchParams.get('token')!;
  assert.ok(token);
  const viewedDoc = await service.accessDocumentBySignedToken(superAdmin, token);
  assert.equal(viewedDoc.dataUrl, TINY_PNG_DATA_URL);

  const adminBoot = await service.getBootstrapState(superAdmin);
  assert.ok(
    adminBoot.documentAccessLogs.some(
      (l) => l.targetUserId === renterA.id && l.docType === 'gov_id' && l.action === 'viewed_document',
    ),
    'Document access audit log must record viewed_document event',
  );

  // 10. Password Reset validation check & RA 10173 Delete-on-request
  const resetReq = await service.requestPasswordReset(renterA.email);
  assert.equal(resetReq.ok, true);
  await assert.rejects(
    () =>
      service.confirmPasswordReset({
        email: renterA.email,
        code: 'WRONG123',
        newPassword: 'NewPassword99!',
      }),
    (err: unknown) => {
      assert.equal((err as { status?: number }).status, 400);
      return true;
    },
  );

  // Cancel the extra race booking owned by renterA if any so renterA has 0 active bookings, then delete account
  for (const r of renterABootstrap.reservations) {
    // Check live status in bootstrap
    void r;
  }
  const latestRenterABoot = await service.getBootstrapState(renterA);
  for (const r of latestRenterABoot.reservations) {
    if (['Pending', 'Unconfirmed', 'Approved', 'Ongoing', 'Cancel Requested'].includes(r.status)) {
      await service.updateReservationStatus(owner, {
        id: r.id,
        status: 'Cancelled',
        rejectionReason: 'Test cleanup before deletion',
      });
    }
  }

  await service.deleteOwnAccount(renterA, renterA.email);
  const postDeleteAdminBoot = await service.getBootstrapState(superAdmin);
  assert.equal(
    postDeleteAdminBoot.users.some((u) => u.id === renterA.id),
    false,
    'Deleted renter account should no longer exist',
  );
  assert.ok(
    postDeleteAdminBoot.documentAccessLogs.some(
      (l) => l.targetUserId === renterA.id && l.action === 'deleted_by_user_request',
    ),
    'Account deletion must leave an audit trail entry',
  );
});

test('Netlify Function bridge routes /api/* endpoints, parses queries, preserves rawBody, and sets cookies', async () => {
  const netlifyApi = await import('../netlify/functions/api.ts');

  const bootRes = await netlifyApi.handler({
    httpMethod: 'GET',
    path: '/.netlify/functions/api',
    rawUrl: 'https://velorent.netlify.app/api/bootstrap',
    headers: {},
  });
  assert.equal(bootRes.statusCode, 200);
  const bootJson = JSON.parse(bootRes.body) as { pilotTenantId?: string; vehicles?: unknown[] };
  assert.equal(bootJson.pilotTenantId, 'pilot-metro-manila');
  assert.ok(Array.isArray(bootJson.vehicles));

  const loginRes = await netlifyApi.handler({
    httpMethod: 'POST',
    path: '/api/auth',
    rawUrl: 'https://velorent.netlify.app/api/auth',
    headers: { 'content-type': 'application/json', 'x-forwarded-proto': 'https' },
    body: JSON.stringify({
      action: 'login',
      email: 'dealer.pilot@gmail.com',
      password: 'Password123!',
    }),
  });
  assert.equal(loginRes.statusCode, 200);
  const setCookies = loginRes.multiValueHeaders?.['set-cookie'] ?? [];
  assert.ok(
    setCookies.some((c) => c.startsWith('velorent_session=')),
    'Login via Netlify Function should emit Set-Cookie in multiValueHeaders',
  );

  const availRes = await netlifyApi.handler({
    httpMethod: 'GET',
    path: '/.netlify/functions/api',
    rawUrl: `https://velorent.netlify.app/api/availability?vehicleId=1&start=${futureDateISO(40)}&end=${futureDateISO(41)}`,
    headers: {},
  });
  assert.equal(availRes.statusCode, 200);

  const botRes = await netlifyApi.handler({
    httpMethod: 'POST',
    path: '/api/velobot',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: 'Rental policies' }),
  });
  assert.equal(botRes.statusCode, 200);
  const botJson = JSON.parse(botRes.body) as { reply?: string };
  assert.ok(botJson.reply && botJson.reply.length > 0);

  const badWebhookRes = await netlifyApi.handler({
    httpMethod: 'POST',
    path: '/api/webhooks/payment',
    headers: { 'content-type': 'application/json', 'x-velorent-signature': 't=1,v1=bad' },
    body: JSON.stringify({ eventId: 'evt_bad', gatewayCheckoutId: 'cs_x', status: 'paid' }),
  });
  assert.equal(badWebhookRes.statusCode, 401);

  const notFoundRes = await netlifyApi.handler({
    httpMethod: 'GET',
    path: '/api/nonexistent-route',
    headers: {},
  });
  assert.equal(notFoundRes.statusCode, 404);
});

test('Task 1 hardening: migrations, bcrypt hashing, DB overlap trigger, pricing source of truth, rate limit & role middleware', async () => {
  const netlifyApi = await import('../netlify/functions/api.ts');
  const db = await dbModule.getDb();

  // 1. Tracked schema migrations exist
  const migrations = await dbModule.getAppliedMigrations();
  const versions = migrations.map((m) => m.version);
  assert.ok(versions.includes('001_initial_schema'));
  assert.ok(versions.includes('002_tenant_and_additive_columns'));
  assert.ok(versions.includes('003_booking_overlap_guard'));
  assert.ok(versions.includes('004_tenant_indexes'));

  // 2. Passwords hashed with bcrypt ($2a$/$2b$)
  const dealerRow = await db.queryOne<{ password_hash: string; tenant_id: string }>(
    'SELECT password_hash, tenant_id FROM users WHERE LOWER(email) = ?',
    ['dealer.pilot@gmail.com'],
  );
  assert.ok(dealerRow?.password_hash.startsWith('$2'), 'Password hash must use bcrypt');
  assert.equal(dealerRow?.tenant_id, service.PILOT_TENANT_ID);

  // 3. Single pricing source of truth (rentalHelpers.calculateRentalPrice)
  const expected = rentalHelpers.calculateRentalPrice({
    start: futureDateISO(60),
    end: futureDateISO(62),
    rate: 2200,
    driverRate: 800,
    withDriverAvailable: true,
    withDriver: true,
  });
  assert.equal(expected.days, 3);
  assert.equal(expected.total, 9000);

  // 4. Create a fresh renter to test route role middleware and DB overlap guard
  const renterSignup = await service.signupUser({
    first: 'Hardening',
    last: 'Renter',
    email: 'hardening.renter@gmail.com',
    phone: '09175550199',
    license: 'N09-24-777888',
    licenseFileName: 'lic.png',
    licenseDataUrl: TINY_PNG_DATA_URL,
    password: 'Password123!',
    role: 'customer',
    privacyConsentAccepted: true,
  });
  assert.equal(renterSignup.user.pilotRole, 'renter');

  // Renter must receive 403 on staff/super_admin API routes
  const staffRoutes = [
    { method: 'POST', path: '/api/vehicles', body: { brand: 'Honda' } },
    { method: 'PATCH', path: '/api/customers', body: { action: 'verify_license', userId: 1, status: 'Verified' } },
    { method: 'POST', path: '/api/admin-reset', body: { scope: 'bookings' } },
    { method: 'POST', path: '/api/inspections', body: { reservationId: 1 } },
  ];
  for (const r of staffRoutes) {
    const resp = await netlifyApi.handler({
      httpMethod: r.method,
      path: r.path,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${renterSignup.token}`,
      },
      body: JSON.stringify(r.body),
    });
    assert.equal(resp.statusCode, 403, `Renter must get 403 on ${r.method} ${r.path}`);
  }

  // 5. DB-level overlap guard blocks conflicting active booking even at raw SQL layer
  const vehRow = await db.queryOne<{ id: number }>(
    'SELECT id FROM vehicles WHERE tenant_id = ? LIMIT 1',
    [service.PILOT_TENANT_ID],
  );
  assert.ok(vehRow?.id);
  await service.createReservation(renterSignup.user, {
    vehicleId: vehRow!.id,
    start: futureDateISO(70),
    end: futureDateISO(72),
    pickupHub: 'Makati CBD Hub',
    withDriver: false,
    note: 'DB trigger test',
  });

  await assert.rejects(
    () =>
      db.execute(
        `INSERT INTO reservations (tenant_id, user_id, vehicle_id, start_date, end_date, pickup_hub, with_driver, driver_fee_total, status, total, note, created_at)
         VALUES (?, ?, ?, ?, ?, 'Makati CBD Hub', 0, 0, 'Pending', 1000, 'raw conflict', ?)`,
        [
          service.PILOT_TENANT_ID,
          renterSignup.user.id,
          vehRow!.id,
          futureDateISO(71),
          futureDateISO(73),
          futureDateISO(0),
        ],
      ),
    (err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err || '');
      return msg.includes('VEHICLE_DATE_CONFLICT') || (err as { code?: string })?.code === '23P01';
    },
  );

  // 6. Login rate limiting returns 429 after 5 failed attempts
  for (let i = 0; i < 5; i += 1) {
    const failRes = await netlifyApi.handler({
      httpMethod: 'POST',
      path: '/api/auth',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.55' },
      body: JSON.stringify({
        action: 'login',
        email: 'hardening.renter@gmail.com',
        password: 'WrongPassword!',
      }),
    });
    assert.equal(failRes.statusCode, 401);
  }
  const throttledRes = await netlifyApi.handler({
    httpMethod: 'POST',
    path: '/api/auth',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.55' },
    body: JSON.stringify({
      action: 'login',
      email: 'hardening.renter@gmail.com',
      password: 'Password123!',
    }),
  });
  assert.equal(throttledRes.statusCode, 429, '6th attempt from blocked IP/email bucket must return 429');
});

