# VeloRent Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Identity & Role Integrity**: Every user document in `/users/{userUid}` must bind `uid == request.auth.uid`. Non-admin account creation is strictly forced to `role == 'customer'`, `banned == false`, `verified == false`, and `licenseStatus in ['Pending', 'Not uploaded']`. Users cannot self-verify or escalate to `'admin'`.
2. **PII Isolation**: Customer profiles (`email`, `phone`, `address`, `license`, `licenseDataUrl`), reservations (`note`, `pickupHub`, `total`), and payment proofs (`accountName`, `accountNumber`, `proofDataUrl`) are readable ONLY by the document owner (`request.auth.uid == ownerUid`) or an authenticated verified admin (`isAdmin()`).
3. **Public Storefront Catalog without PII Leak**: Visitors across devices can read `/vehicles`, `/feedbacks`, and PII-free `/availability` slots (`vehicleId`, `start`, `end`, `status` only) to browse vehicles and avoid double-booking dates.
4. **Relational Integrity & Atomicity**:
   - Reservations must reference an existing vehicle (`/vehicles/{vehicleDocId}`).
   - `/availability/{resId}` creation and status updates must occur atomically alongside `/reservations/{resId}` (`existsAfter` / `getAfter`).
   - Payments and feedback must reference an existing reservation owned by `request.auth.uid`.
5. **Terminal State Locking**: Once a reservation reaches `Completed`, `Rejected`, or `Cancelled`, or a payment reaches `Verified`, non-admin users cannot alter it.
6. **Temporal Integrity & String/Array Bounds**: All `serverCreatedAt` and `updatedAt` timestamps must match `request.time`. All strings and arrays have explicit upper size bounds matching `firebase-blueprint.json`.

## 2. Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Self-Admin Escalation**: Customer sends `{ uid: callerUid, role: 'admin', ... }` to `/users/{callerUid}`.
2. **Self-License Verification**: Customer sends update `{ licenseStatus: 'Verified', verified: true }` to `/users/{callerUid}`.
3. **Cross-User Profile Read**: Customer A executes `get` or `list` on `/users/{customerB}` or `/users`.
4. **Unverified Admin Email Spoof**: Request with `email == 'jhonrouvickatienza@gmail.com'` and `email_verified == false` attempts to create a vehicle in `/vehicles/{id}`.
5. **Orphaned Reservation**: Customer creates reservation referencing non-existent `vehicleDocId: 'missing-999'`.
6. **Shadow Field Injection on Reservation**: Customer includes `{ adminNote: 'Approved free', status: 'Approved' }` when creating `/reservations/{id}`.
7. **Terminal Reservation Tampering**: Customer updates a `Completed` reservation back to `Pending`.
8. **Payment Auto-Verification**: Customer submits `/payments/{id}` with `status: 'Verified'`.
9. **Other Customer Payment Hijack**: Customer A submits payment proof pointing `reservationDocId` to Customer B's reservation.
10. **Ghost Field on Vehicle Update**: Payload on `/vehicles/{id}` includes undocumented field `{ internalMargin: 999 }`.
11. **Oversized Document / ID Poisoning**: Request uses 200-char ID or 1MB `description` string on `/vehicles/{id}` or `/feedbacks/{id}`.
12. **Client-Spoofed Timestamp**: Create/update payload sends backdated `serverCreatedAt` or `updatedAt` instead of `request.time`.
