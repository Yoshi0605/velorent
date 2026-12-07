import { VeloRentDB } from '../types';

/**
 * TiDB Cloud Integration Boundary
 * -------------------------------
 * Currently VeloRent persists data in browser localStorage (`src/store/velorentStore.ts`)
 * so it runs out of the box on Vercel static hosting with zero backend setup.
 *
 * To connect to TiDB Cloud (MySQL-compatible):
 * 1. Create a Serverless cluster in TiDB Cloud and run your SQL schema (`schema_c093f40a.sql`).
 * 2. Add `TIDB_HOST`, `TIDB_PORT`, `TIDB_USER`, `TIDB_PASSWORD`, and `TIDB_DATABASE`
 *    to your Vercel Project Settings -> Environment Variables (and `.env` locally).
 * 3. Create Vercel Serverless API routes under `/api/*` (using `mysql2/promise` with SSL)
 *    and set `VITE_USE_TIDB_API=true` in Vercel to switch calls from localStorage to `/api/velorent`.
 */

export const USE_TIDB_API = import.meta.env.VITE_USE_TIDB_API === 'true';

export async function fetchRemoteDB(): Promise<VeloRentDB | null> {
  if (!USE_TIDB_API) return null;
  const res = await fetch('/api/velorent', { method: 'GET' });
  if (!res.ok) {
    throw new Error(`TiDB API request failed (${res.status})`);
  }
  return (await res.json()) as VeloRentDB;
}

export async function syncRemoteDB(db: VeloRentDB): Promise<void> {
  if (!USE_TIDB_API) return;
  await fetch('/api/velorent', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(db),
  });
}
