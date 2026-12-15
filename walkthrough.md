# Security Summary

**Reviewed Files**: 22
**Issues Resolved**: 7

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Weak Password Hashing | `server/auth.ts` | 55 | Account passwords used `scrypt` instead of `bcrypt`, and failed login attempts were not throttled. | Medium | Fixed | Switched `hashPassword` / `verifyPassword` to `bcryptjs` (cost 12) with transparent upgrade of legacy hashes on sign-in, and added database-backed rate limiting returning HTTP 429. |
| CSRF Origin Bypass | `server/auth.ts` | 184 | Requests carrying a custom header could bypass `Origin`/`Referer` host checks on cookie-authenticated mutations, and logout skipped the check. | Medium | Fixed | Enforced strict `Origin`/`Referer` host matching when those headers are present and applied the check to `/api/auth` logout as well. |
| Missing Route-Level Role Middleware | `server/httpAdapter.ts` | 65 | Protected endpoints verified session authentication in the route handler and relied solely on deeper service checks for roles and bans. | Medium | Fixed | Added `requireAuthorizedUser` with explicit `allowedRoles` (`renter`, `staff`, `super_admin`), tenant checks, and ban enforcement across all protected `api/*.ts` handlers. |
| Client Price Override in Admin Edit | `server/velorentService.ts` | 2061 | Super Admin reservation edits accepted an optional `total` override instead of deriving totals exclusively from vehicle rates. | Low | Fixed | Removed client-sent `total` overrides and unified all server and checkout pricing through `calculateRentalPrice` in `src/utils/rentalHelpers.ts`. |
| Unscoped SQL Queries & Missing DB Overlap Guard | `server/db.ts` | 1203 | Active-booking overlap prevention relied on application transaction queries without a database constraint/trigger, and several SQL queries lacked explicit `tenant_id` predicates. | High | Fixed | Added PostgreSQL `btree_gist` exclusion constraint / PL/pgSQL trigger and SQLite `BEFORE INSERT`/`UPDATE` overlap triggers (`VEHICLE_DATE_CONFLICT`), versioned `schema_migrations`, and `tenant_id` filters on every query. |
| Unthrottled Password Reset & VeloBot Endpoints | `api/velobot.ts` | 450 | `/api/velobot` and password reset handlers did not enforce request rate limiting against brute-force or API quota abuse. | Medium | Fixed | Added database-backed rate limiting per IP/email on password reset actions and per IP on `/api/velobot`, while keeping `GEMINI_API_KEY` server-side only. |
| Owner Document Access Scope | `server/velorentService.ts` | 3344 | Unverified car owners could inspect renter documents from long-closed reservations. | Medium | Fixed | Required owner LTO verification and restricted owner document access to active reservation statuses (`Pending`, `Unconfirmed`, `Approved`, `Ongoing`, `Cancel Requested`) within the tenant. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `api/velobot.ts`, `server/docVault.ts` | `GEMINI_API_KEY`, `PAYMONGO_SECRET_KEY`, `PAYMONGO_WEBHOOK_SECRET`, `DOCUMENT_ENCRYPTION_KEY`, and `DOCUMENT_SIGNING_SECRET` are read strictly from server environment variables (`process.env`) and never bundled into browser code. |
| Session Cookies & Expiry | `server/auth.ts` | Sessions are hashed with SHA-256 in the database, expire automatically, and are issued in `HttpOnly`, `SameSite` (`Secure; SameSite=None; Partitioned` over HTTPS) cookies with server-side invalidation on logout. |
| Encrypted Private Document Vault | `server/docVault.ts`, `api/documents.ts` | Uploaded LTO licenses and government IDs are encrypted at rest with AES-256-GCM, served only through 2-minute HMAC-signed URLs bound to the requester session, and logged in `document_access_logs`. |
| Booking Transaction & Conflict Guard | `server/velorentService.ts`, `server/db.ts` | Reservation creation wraps vehicle row locking (`FOR UPDATE` / `BEGIN IMMEDIATE`), availability validation, and insertion in a single database transaction backed by constraint/trigger enforcement. |

## PoC Verification

### Missing Route-Level Role Middleware
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Role Authorization at API Gateway Layer |
| Impact | Medium |
| Affected File | `api/vehicles.ts:16` |
| Test Scenario | A signed-in `customer` (`renter`) sends `POST /api/vehicles` with `{ "brand": "Honda" }` using a valid bearer/cookie session. |

#### How It Was Fixed
Added `requireAuthorizedUser(req, { allowedRoles: ['staff'] })` in `server/httpAdapter.ts` and wired explicit `allowedRoles` (`renter`, `staff`, `super_admin`) into every protected `api/*.ts` handler before executing service logic.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/vehicles` enters `handler` in `api/vehicles.ts:15` | Invokes `requireAuthorizedUser` |
| 2 | `requireAuthorizedUser` validates session & checks `matchesAllowedRole(user, ['staff'])` at `server/httpAdapter.ts:85` | Sees `user.role === 'customer'` |
| 3 | Throws `HttpError(403, 'You do not have permission to access this endpoint.')` caught by `sendErrorResponse` | **Rejected with HTTP 403** |

#### Conclusion
**Fix Verified** - Renters cannot invoke staff or admin API endpoints because route-level role middleware rejects unauthorized roles at entry.

### Unthrottled Login & Overlapping Booking Race
#### Summary
| Field | Value |
|---|---|
| Issue Type | Overlapping Reservation Race & Brute-Force Login Attempts |
| Impact | High |
| Affected File | `server/db.ts:1203`, `server/velorentService.ts:1049` |
| Test Scenario | Concurrent or raw conflicting active bookings for the same `vehicle_id` and overlapping dates; 6 consecutive login attempts from the same IP/email bucket. |

#### How It Was Fixed
Wrapped booking checks and inserts inside serialized transactions alongside database-level overlap triggers/constraints (`no_overlapping_active_bookings` / `trg_reservations_no_overlap_*`), and added database-backed `checkAndIncrementRateLimit` checks on login, password reset, and VeloBot requests.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Conflicting `INSERT` reaches `reservations` in `server/db.ts:1204` or `1243` | Trigger / constraint evaluates active overlap |
| 2 | Database raises `VEHICLE_DATE_CONFLICT` (`23P01`), mapped by `isOverlapConstraintError` at `server/velorentService.ts:1699` | **Rejected with HTTP 409** |
| 3 | 6th login request from the blocked bucket hits `checkAndIncrementRateLimit` at `server/velorentService.ts:1052` | **Rejected with HTTP 429** |

#### Conclusion
**Fix Verified** - Overlapping active reservations are blocked at both transaction and database constraint/trigger levels, and repeated login attempts are rate-limited with HTTP 429.
