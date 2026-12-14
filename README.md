# VeloRent — Metro Manila Vehicle Rental Platform

**VeloRent** is a full-stack peer-to-peer vehicle rental web application built for Metro Manila. It connects renters directly with verified local vehicle owners in one centralized platform—replacing fragmented social-media inquiries with transparent daily rates in Philippine Peso (PHP), live date availability, optional driver selection, verified payment proof tracking, and role-based management dashboards.

---

## Project Objectives

- Centralize vehicle discovery across Metro Manila pickup hubs (Makati CBD, BGC Taguig, Quezon City, Pasay NAIA, Ortigas, and nearby areas) with transparent daily and driver rates in `₱` (PHP).
- Eliminate double-bookings through a 1-year live availability calendar paired with transactional server-side overlap validation.
- Enforce trust and accountability using three distinct roles (`Customer`, `Car Owner`, and `Super Admin`), LTO driver's license verification, manual payment proof tracking, and automatic refund logging.
- Provide instant user support through **VeloBot**, an AI rental assistant grounded in live fleet rates and booking context.

---

## Key Features

### For Renters (Customers)
- **Fleet Search & Filtering:** Search and filter vehicles by brand, model, seating capacity, transmission, fuel type, pickup hub, price range, and travel dates.
- **Live Availability Calendar:** 1-year color-coded calendar displaying booked and owner-blocked dates before checkout.
- **Self-Drive or With Driver:** Choose self-drive or chauffeur-assisted booking with automatic server-side total recalculation.
- **LTO License & Profile Verification:** Upload LTO license details with client-side image compression and RA 10173 Data Privacy notice.
- **Manual Payment Proof & Receipts:** Submit GCash, Maya, Bank Transfer, or Card reference details with receipt upload, printable booking receipts, and cancellation/refund requests.
- **Verified Post-Trip Reviews:** Rate and review completed rentals to guide future renters.

### For Vehicle Owners (`admin`) & Super Admin (`super_admin`)
- **Owner Fleet & Booking Dashboard:** Add/edit vehicles with 4-angle media galleries, toggle availability, verify payment proofs, approve/decline bookings, and track auto-logged refunds (`RFND-...`).
- **Super Admin Governance:** Review and approve/reject customer and owner LTO driver's licenses, manage user roles and account bans, audit platform records, and view real-time notifications.

### AI & Real-Time Feedback
- **VeloBot Assistant:** Answers pricing, availability, booking, and policy questions using live fleet and reservation context via `@google/genai` (with deterministic fallback when offline or unconfigured).
- **In-App Notification Bell & Popups:** Tracks booking updates, payment verification outcomes, refund notices, and license approval status.

---

## Scope & Limitations

### Covered Scope
1. **Smart Booking & Availability Calendar:** Spec/hub filtering, 1-year live date blocking, server-side overlap checks, and Self-Drive / With Driver pricing.
2. **Verified Roles & Payment Proofs:** Role-based access control (`Customer`, `Car Owner`, `Super Admin`), LTO license verification, manual payment proof upload, and automated refund record logging.
3. **Records, Alerts & AI Assistance:** Printable receipts, post-trip ratings, in-app notifications, and VeloBot fleet Q&A.

### Current Limitations
1. **No Live Payment Gateway:** Renters submit payment reference numbers and receipt images for manual owner verification; no automated online fund transfers are executed.
2. **No GPS or IoT Tracking:** Does not monitor live vehicle location, odometer readings, or digital pre/post-rental physical damage inspections.
3. **Offline Insurance & Dispute Handling:** Insurance claims, security deposits, driver payroll, and disputes are handled outside the platform.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons, Motion
- **Backend:** Node.js 22+, Express, Zod validation, `scrypt` password hashing, `HttpOnly` cookie + Bearer token sessions
- **Database:** TiDB Cloud (MySQL via `mysql2`) with automatic local `node:sqlite` fallback for zero-config local execution
- **AI Integration:** `@google/genai` (`api/velobot.ts`)

---

## Project Structure

```text
velorent/
├── api/                    # HTTP route handlers (auth, vehicles, reservations, payments, velobot, etc.)
├── server/                 # Database adapter (TiDB/SQLite), auth utilities, and core rental service logic
├── src/
│   ├── components/         # Reusable UI components (Navbar, Footer, DatePicker, VeloBotWidget, etc.)
│   ├── context/            # React contexts (NotificationContext)
│   ├── hooks/              # Custom hooks (controller state & client router)
│   ├── pages/              # Page views (Home, VehicleDetails, Checkout, Bookings, Profile, Auth, Admin)
│   ├── services/           # Frontend API client
│   ├── utils/              # Image compression & rental calculation helpers
│   ├── App.tsx             # Root application & route composition
│   ├── index.css           # Global Tailwind CSS styles
│   └── types.ts            # Shared TypeScript interfaces and role helpers
├── index.html              # HTML entry point & typography setup
├── package.json            # Dependencies & npm scripts
├── server.ts               # Express + Vite development/production server entry point
├── tsconfig.json           # TypeScript configuration
└── vite.config.ts          # Vite bundler configuration
```

---

## Local Setup & Execution

### Prerequisites
- **Node.js `22.x`** (required for built-in `node:sqlite` local fallback and native TypeScript execution)
- **npm**

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables (Optional for Local Demo)
Copy `.env.example` to `.env` if you want to connect TiDB Cloud, enable Gemini-powered VeloBot responses, or customize the owner signup invite code:
```bash
cp .env.example .env
```

Available variables in `.env.example`:
- `GEMINI_API_KEY` — Enables AI responses in VeloBot (falls back to grounded local responses if unset)
- `ADMIN_INVITE_CODE` — Invite code required when signing up as a Car Owner (`admin`)
- `TIDB_HOST`, `TIDB_PORT`, `TIDB_USER`, `TIDB_PASSWORD`, `TIDB_DATABASE` — TiDB Cloud connection details (if omitted, the server automatically uses a local SQLite store)

### 3. Run Locally
```bash
npm run dev
```
Open `http://localhost:3000` in your browser.

### 4. Type-Check & Production Build
```bash
npm run lint
npm run build
npm start
```

---

## Project Team (COMP 016 – Web Development · BSIT 3-1N · Group 5)

- **Jhon Rouvick T. Atienza** — Lead Developer
- **Sean Carlo D. Democer** — UI/UX Designer
- **Virgilio F. Lumbo II** — Database Administrator
- **Cali Dominic R. Ranjo** — QA / Data Encoder / Documentation
- **Craig Jesse T. Silverio** — Documentation Editor / Researcher
