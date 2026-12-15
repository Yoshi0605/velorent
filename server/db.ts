import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';
import pg from 'pg';
import { PILOT_TENANT_ID } from '../src/types.ts';

const { Pool: PgPool } = pg;

export type SqlDialect = 'postgres' | 'mysql' | 'sqlite';

export interface ExecuteResult {
  insertId: number;
  affectedRows: number;
}

export interface TxClient {
  dialect: SqlDialect;
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  queryOne<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null>;
  execute(sql: string, params?: unknown[]): Promise<ExecuteResult>;
}

export interface DbClient extends TxClient {
  transaction<T>(fn: (tx: TxClient) => Promise<T>): Promise<T>;
}

type SqlitePrimitive = string | number | bigint | Uint8Array | null;

interface SqliteStatementLike {
  all(...params: SqlitePrimitive[]): unknown[];
  get(...params: SqlitePrimitive[]): unknown;
  run(...params: SqlitePrimitive[]): { lastInsertRowid?: number | bigint; changes?: number | bigint };
}

interface SqliteDbLike {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatementLike;
}

const PLACEHOLDER_VALUES = new Set([
  '',
  'your_tidb_user',
  'your_tidb_password',
  'MY_TIDB_USER',
  'MY_TIDB_PASSWORD',
  'MY_APP_URL',
]);

function isValidEnvVal(val: string | undefined): val is string {
  if (!val) return false;
  const trimmed = val.trim();
  return Boolean(trimmed) && !PLACEHOLDER_VALUES.has(trimmed);
}

function isPostgresUrl(val: string | undefined): boolean {
  if (!isValidEnvVal(val)) return false;
  const lower = val.trim().toLowerCase();
  return lower.startsWith('postgres://') || lower.startsWith('postgresql://');
}

export function isPostgresConfigured(): boolean {
  if (
    isPostgresUrl(process.env.POSTGRES_URL) ||
    isPostgresUrl(process.env.SUPABASE_DB_URL) ||
    isPostgresUrl(process.env.DATABASE_URL)
  ) {
    return true;
  }
  return (
    (isValidEnvVal(process.env.PGHOST) &&
      isValidEnvVal(process.env.PGUSER) &&
      isValidEnvVal(process.env.PGPASSWORD)) ||
    (isValidEnvVal(process.env.POSTGRES_HOST) &&
      isValidEnvVal(process.env.POSTGRES_USER) &&
      isValidEnvVal(process.env.POSTGRES_PASSWORD))
  );
}

export function isTiDBConfigured(): boolean {
  if (isPostgresConfigured()) return false;
  if (isValidEnvVal(process.env.TIDB_URL) || isValidEnvVal(process.env.DATABASE_URL)) {
    return true;
  }
  return (
    isValidEnvVal(process.env.TIDB_HOST) &&
    isValidEnvVal(process.env.TIDB_USER) &&
    isValidEnvVal(process.env.TIDB_PASSWORD)
  );
}

export function getActiveDialect(): SqlDialect {
  if (isPostgresConfigured()) return 'postgres';
  if (isTiDBConfigured()) return 'mysql';
  return 'sqlite';
}

let pgPool: pg.Pool | null = null;
let mysqlPool: mysql.Pool | null = null;
let sqliteDb: SqliteDbLike | null = null;
let schemaInitPromise: Promise<void> | null = null;

const PG_SERIAL_TABLES = new Set([
  'users',
  'private_documents',
  'document_access_logs',
  'vehicles',
  'reservations',
  'payments',
  'rental_agreements',
  'vehicle_inspections',
  'feedbacks',
]);

function translatePlaceholdersToPg(sql: string): string {
  let out = '';
  let idx = 1;
  let inSingleQuote = false;
  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "'";
        i += 1;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }
    if (!inSingleQuote && ch === '?') {
      out += `$${idx}`;
      idx += 1;
      continue;
    }
    out += ch;
  }
  return out;
}

function preparePgExecuteSql(sql: string): string {
  let pgSql = translatePlaceholdersToPg(sql).trim();
  const insertMatch = /^\s*INSERT\s+INTO\s+["`]?([a-zA-Z0-9_]+)["`]?/i.exec(pgSql);
  if (insertMatch && PG_SERIAL_TABLES.has(insertMatch[1].toLowerCase()) && !/\bRETURNING\b/i.test(pgSql)) {
    pgSql = `${pgSql.replace(/;\s*$/, '')} RETURNING id`;
  }
  return pgSql;
}

function resolvePgPoolConfig(): pg.PoolConfig {
  const connStr =
    (isPostgresUrl(process.env.POSTGRES_URL) ? process.env.POSTGRES_URL?.trim() : undefined) ||
    (isPostgresUrl(process.env.SUPABASE_DB_URL) ? process.env.SUPABASE_DB_URL?.trim() : undefined) ||
    (isPostgresUrl(process.env.DATABASE_URL) ? process.env.DATABASE_URL?.trim() : undefined);

  const sslDisabled =
    process.env.PGSSL === 'false' ||
    process.env.POSTGRES_SSL === 'false' ||
    (connStr ? /sslmode=disable/i.test(connStr) : false);

  const rejectUnauthorized = process.env.PG_SSL_REJECT_UNAUTHORIZED === 'true';

  if (connStr) {
    const isLocal = /localhost|127\.0\.0\.1/i.test(connStr);
    return {
      connectionString: connStr,
      max: 5,
      ssl: sslDisabled || isLocal ? false : { rejectUnauthorized },
    };
  }

  const host = (process.env.PGHOST || process.env.POSTGRES_HOST)!.trim();
  const isLocal = host === 'localhost' || host === '127.0.0.1';
  return {
    host,
    port: Number(process.env.PGPORT || process.env.POSTGRES_PORT || 5432),
    user: (process.env.PGUSER || process.env.POSTGRES_USER)!.trim(),
    password: (process.env.PGPASSWORD || process.env.POSTGRES_PASSWORD)!.trim(),
    database: (process.env.PGDATABASE || process.env.POSTGRES_DATABASE || 'velorent').trim(),
    max: 5,
    ssl: sslDisabled || isLocal ? false : { rejectUnauthorized },
  };
}

function getPgPool(): pg.Pool {
  if (!pgPool) {
    pgPool = new PgPool(resolvePgPoolConfig());
  }
  return pgPool;
}

function sanitizeHost(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^mysql:\/\//i, '')
    .replace(/\/.*$/, '');
}

function resolveMysqlPoolOptions(): {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  ssl: { minVersion: 'TLSv1.2'; rejectUnauthorized: boolean } | undefined;
} {
  const ssl =
    process.env.TIDB_SSL === 'false'
      ? undefined
      : { minVersion: 'TLSv1.2' as const, rejectUnauthorized: true };

  const connUrl = process.env.TIDB_URL?.trim() || process.env.DATABASE_URL?.trim();
  if (connUrl && isValidEnvVal(connUrl)) {
    const parsed = new URL(connUrl);
    const dbName = decodeURIComponent(parsed.pathname.replace(/^\/+/, '')) || 'Velorent';
    return {
      host: parsed.hostname,
      port: Number(parsed.port || 4000),
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      database: dbName,
      ssl,
    };
  }

  return {
    host: sanitizeHost(process.env.TIDB_HOST!),
    port: Number(process.env.TIDB_PORT || 4000),
    user: process.env.TIDB_USER!.trim(),
    password: process.env.TIDB_PASSWORD!.trim(),
    database: (process.env.TIDB_DATABASE || 'Velorent').trim(),
    ssl,
  };
}

function getMysqlPool(): mysql.Pool {
  if (mysqlPool) return mysqlPool;
  const opts = resolveMysqlPoolOptions();
  mysqlPool = mysql.createPool({
    host: opts.host,
    port: opts.port,
    user: opts.user,
    password: opts.password,
    database: opts.database,
    waitForConnections: true,
    connectionLimit: 5,
    queueLimit: 0,
    enableKeepAlive: true,
    ssl: opts.ssl,
  });
  return mysqlPool;
}

async function resetMysqlPool(): Promise<void> {
  if (mysqlPool) {
    try {
      await mysqlPool.end();
    } catch {
      // ignore close errors
    }
    mysqlPool = null;
  }
}

async function getSqliteDb(): Promise<SqliteDbLike> {
  if (sqliteDb) return sqliteDb;

  let DatabaseSyncCtor: new (path: string) => SqliteDbLike;
  try {
    const mod = await import('node:sqlite');
    DatabaseSyncCtor = mod.DatabaseSync as unknown as new (path: string) => SqliteDbLike;
  } catch {
    const err = new Error(
      'Database is not configured on this server runtime. Set DATABASE_URL (PostgreSQL) or TIDB_* environment variables.',
    ) as Error & { code?: string };
    err.code = 'DB_NOT_CONFIGURED';
    throw err;
  }

  const dbPath =
    process.env.VELORENT_SQLITE_PATH?.trim() ||
    path.resolve('/tmp', 'velorent-central-v1.sqlite');
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const instance = new DatabaseSyncCtor(dbPath);
  instance.exec('PRAGMA foreign_keys = ON;');
  instance.exec('PRAGMA journal_mode = WAL;');
  instance.exec('PRAGMA busy_timeout = 5000;');
  sqliteDb = instance;
  return sqliteDb;
}

function toSqliteParams(params: unknown[]): SqlitePrimitive[] {
  return params.map((p) => {
    if (p === undefined || p === null) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    if (
      typeof p === 'number' ||
      typeof p === 'string' ||
      typeof p === 'bigint' ||
      p instanceof Uint8Array
    ) {
      return p;
    }
    return String(p);
  });
}

function stripForUpdate(sql: string): string {
  return sql.replace(/\s+FOR\s+UPDATE\s*;?\s*$/i, '');
}

const POSTGRES_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS schema_migrations (
    version VARCHAR(64) PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    applied_at VARCHAR(40) NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    first VARCHAR(80) NOT NULL,
    last VARCHAR(80) NOT NULL,
    email VARCHAR(200) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    phone VARCHAR(40) NOT NULL DEFAULT '',
    license VARCHAR(60) NOT NULL DEFAULT '',
    license_expiry VARCHAR(20) NULL,
    license_file_name VARCHAR(200) NULL,
    license_data_url TEXT NULL,
    license_status VARCHAR(32) NOT NULL DEFAULT 'Not uploaded',
    gov_id_type VARCHAR(60) NULL,
    gov_id_number VARCHAR(80) NULL,
    gov_id_file_name VARCHAR(200) NULL,
    verification_notes VARCHAR(500) NULL,
    verification_submitted_at VARCHAR(40) NULL,
    verified_at VARCHAR(40) NULL,
    email_verified SMALLINT NOT NULL DEFAULT 0,
    privacy_consent_at VARCHAR(40) NULL,
    dob VARCHAR(20) NULL,
    address VARCHAR(300) NULL,
    role VARCHAR(16) NOT NULL DEFAULT 'customer',
    banned SMALLINT NOT NULL DEFAULT 0,
    ban_reason VARCHAR(160) NULL,
    ban_remarks VARCHAR(500) NULL,
    verified SMALLINT NOT NULL DEFAULT 0,
    registered_at VARCHAR(20) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash VARCHAR(64) PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at BIGINT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS auth_tokens (
    token_hash VARCHAR(64) PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    purpose VARCHAR(32) NOT NULL,
    expires_at BIGINT NOT NULL,
    used_at VARCHAR(40) NULL,
    created_at VARCHAR(40) NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS rate_limits (
    rate_key VARCHAR(180) PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    attempts INTEGER NOT NULL DEFAULT 0,
    window_start BIGINT NOT NULL,
    blocked_until BIGINT NULL,
    updated_at VARCHAR(40) NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS private_documents (
    id SERIAL PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    doc_type VARCHAR(24) NOT NULL,
    file_name VARCHAR(200) NULL,
    encrypted_data TEXT NOT NULL,
    updated_at VARCHAR(40) NOT NULL,
    CONSTRAINT uq_private_doc_user_type UNIQUE (user_id, doc_type)
  )`,
  `CREATE TABLE IF NOT EXISTS document_access_logs (
    id SERIAL PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    target_user_id INTEGER NOT NULL,
    doc_type VARCHAR(24) NOT NULL,
    accessed_by_user_id INTEGER NOT NULL,
    accessed_by_email VARCHAR(200) NOT NULL,
    accessed_by_role VARCHAR(32) NOT NULL,
    action VARCHAR(64) NOT NULL,
    accessed_at VARCHAR(40) NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS vehicles (
    id SERIAL PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    brand VARCHAR(80) NOT NULL,
    model VARCHAR(80) NOT NULL,
    year INTEGER NOT NULL,
    type VARCHAR(24) NOT NULL,
    color VARCHAR(50) NOT NULL,
    plate_number VARCHAR(30) NOT NULL,
    seats INTEGER NOT NULL,
    trans VARCHAR(20) NOT NULL,
    fuel VARCHAR(20) NOT NULL,
    rate INTEGER NOT NULL,
    rating NUMERIC(3,1) NOT NULL DEFAULT 5.0,
    available VARCHAR(20) NOT NULL DEFAULT 'Available',
    hub VARCHAR(140) NOT NULL,
    description TEXT NOT NULL,
    with_driver_available SMALLINT NOT NULL DEFAULT 0,
    driver_rate INTEGER NOT NULL DEFAULT 0,
    blocked_dates_json TEXT NOT NULL,
    image_url TEXT NULL,
    gallery_side TEXT NULL,
    gallery_rear TEXT NULL,
    gallery_interior TEXT NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS reservations (
    id SERIAL PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    start_date VARCHAR(10) NOT NULL,
    end_date VARCHAR(10) NOT NULL,
    pickup_hub VARCHAR(140) NOT NULL,
    with_driver SMALLINT NOT NULL DEFAULT 0,
    driver_fee_total INTEGER NOT NULL DEFAULT 0,
    status VARCHAR(24) NOT NULL DEFAULT 'Pending',
    total INTEGER NOT NULL,
    note VARCHAR(800) NOT NULL DEFAULT '',
    admin_note VARCHAR(800) NULL,
    rejection_reason VARCHAR(500) NULL,
    created_at VARCHAR(20) NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS payments (
    id SERIAL PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    res_id INTEGER NOT NULL UNIQUE REFERENCES reservations(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    method VARCHAR(32) NOT NULL,
    account_name VARCHAR(120) NOT NULL DEFAULT '',
    account_number VARCHAR(60) NOT NULL DEFAULT '',
    ref_code VARCHAR(120) NOT NULL,
    amount INTEGER NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'Pending',
    proof_name VARCHAR(200) NULL,
    proof_data_url TEXT NULL,
    rejection_reason VARCHAR(500) NULL,
    refund_status VARCHAR(24) NOT NULL DEFAULT 'None',
    refund_amount INTEGER NULL,
    refund_ref VARCHAR(80) NULL,
    refunded_at VARCHAR(20) NULL,
    gateway_provider VARCHAR(32) NULL,
    gateway_checkout_id VARCHAR(120) NULL,
    gateway_status VARCHAR(32) NULL,
    webhook_verified SMALLINT NOT NULL DEFAULT 0,
    webhook_event_id VARCHAR(120) NULL,
    verified_at VARCHAR(40) NULL,
    submitted_at VARCHAR(20) NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS webhook_events (
    event_id VARCHAR(120) PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    provider VARCHAR(32) NOT NULL,
    event_type VARCHAR(64) NOT NULL,
    payload_json TEXT NOT NULL,
    received_at VARCHAR(40) NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS rental_agreements (
    id SERIAL PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    reservation_id INTEGER NOT NULL UNIQUE REFERENCES reservations(id) ON DELETE CASCADE,
    template_version VARCHAR(40) NOT NULL,
    agreement_text TEXT NOT NULL,
    signer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    signer_name VARCHAR(160) NOT NULL,
    signature_data VARCHAR(200) NOT NULL,
    signed_at VARCHAR(40) NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS vehicle_inspections (
    id SERIAL PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    reservation_id INTEGER NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
    phase VARCHAR(16) NOT NULL,
    inspector_user_id INTEGER NOT NULL,
    inspector_name VARCHAR(160) NOT NULL,
    fuel_level VARCHAR(16) NOT NULL,
    mileage_km INTEGER NOT NULL,
    damage_notes VARCHAR(1000) NOT NULL DEFAULT '',
    photos_json TEXT NOT NULL,
    late_fee_php INTEGER NOT NULL DEFAULT 0,
    damage_charge_php INTEGER NOT NULL DEFAULT 0,
    charge_notes VARCHAR(500) NULL,
    recorded_at VARCHAR(40) NOT NULL,
    CONSTRAINT uq_inspection_res_phase UNIQUE (reservation_id, phase)
  )`,
  `CREATE TABLE IF NOT EXISTS feedbacks (
    id SERIAL PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    reservation_id INTEGER NOT NULL UNIQUE REFERENCES reservations(id) ON DELETE CASCADE,
    vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user_name VARCHAR(120) NOT NULL,
    rating INTEGER NOT NULL,
    driver_rating INTEGER NULL,
    comment VARCHAR(1000) NOT NULL,
    review_date VARCHAR(20) NOT NULL,
    with_driver SMALLINT NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS notifications (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    recipient_role VARCHAR(16) NOT NULL,
    recipient_user_id INTEGER NULL REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(140) NOT NULL,
    message VARCHAR(600) NOT NULL,
    reason VARCHAR(500) NULL,
    refund_amount INTEGER NULL,
    kind VARCHAR(24) NOT NULL DEFAULT 'info',
    link VARCHAR(180) NOT NULL,
    is_read SMALLINT NOT NULL DEFAULT 0,
    created_at VARCHAR(40) NOT NULL
  )`,
];

const MYSQL_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS schema_migrations (
    version VARCHAR(64) PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    applied_at VARCHAR(40) NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    first VARCHAR(80) NOT NULL,
    last VARCHAR(80) NOT NULL,
    email VARCHAR(200) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    phone VARCHAR(40) NOT NULL DEFAULT '',
    license VARCHAR(60) NOT NULL DEFAULT '',
    license_expiry VARCHAR(20) NULL,
    license_file_name VARCHAR(200) NULL,
    license_data_url MEDIUMTEXT NULL,
    license_status VARCHAR(32) NOT NULL DEFAULT 'Not uploaded',
    gov_id_type VARCHAR(60) NULL,
    gov_id_number VARCHAR(80) NULL,
    gov_id_file_name VARCHAR(200) NULL,
    verification_notes VARCHAR(500) NULL,
    verification_submitted_at VARCHAR(40) NULL,
    verified_at VARCHAR(40) NULL,
    email_verified TINYINT(1) NOT NULL DEFAULT 0,
    privacy_consent_at VARCHAR(40) NULL,
    dob VARCHAR(20) NULL,
    address VARCHAR(300) NULL,
    role VARCHAR(16) NOT NULL DEFAULT 'customer',
    banned TINYINT(1) NOT NULL DEFAULT 0,
    ban_reason VARCHAR(160) NULL,
    ban_remarks VARCHAR(500) NULL,
    verified TINYINT(1) NOT NULL DEFAULT 0,
    registered_at VARCHAR(20) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash VARCHAR(64) PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    user_id INT NOT NULL,
    expires_at BIGINT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_sessions_user (user_id),
    CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS auth_tokens (
    token_hash VARCHAR(64) PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    user_id INT NOT NULL,
    purpose VARCHAR(32) NOT NULL,
    expires_at BIGINT NOT NULL,
    used_at VARCHAR(40) NULL,
    created_at VARCHAR(40) NOT NULL,
    INDEX idx_auth_tokens_user (user_id),
    CONSTRAINT fk_auth_tokens_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS rate_limits (
    rate_key VARCHAR(180) PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    attempts INT NOT NULL DEFAULT 0,
    window_start BIGINT NOT NULL,
    blocked_until BIGINT NULL,
    updated_at VARCHAR(40) NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS private_documents (
    id INT AUTO_INCREMENT PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    user_id INT NOT NULL,
    doc_type VARCHAR(24) NOT NULL,
    file_name VARCHAR(200) NULL,
    encrypted_data MEDIUMTEXT NOT NULL,
    updated_at VARCHAR(40) NOT NULL,
    UNIQUE KEY uq_private_doc_user_type (user_id, doc_type),
    CONSTRAINT fk_priv_doc_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS document_access_logs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    target_user_id INT NOT NULL,
    doc_type VARCHAR(24) NOT NULL,
    accessed_by_user_id INT NOT NULL,
    accessed_by_email VARCHAR(200) NOT NULL,
    accessed_by_role VARCHAR(32) NOT NULL,
    action VARCHAR(64) NOT NULL,
    accessed_at VARCHAR(40) NOT NULL,
    INDEX idx_doc_logs_target (target_user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS vehicles (
    id INT AUTO_INCREMENT PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    owner_id INT NOT NULL,
    brand VARCHAR(80) NOT NULL,
    model VARCHAR(80) NOT NULL,
    year INT NOT NULL,
    type VARCHAR(24) NOT NULL,
    color VARCHAR(50) NOT NULL,
    plate_number VARCHAR(30) NOT NULL,
    seats INT NOT NULL,
    trans VARCHAR(20) NOT NULL,
    fuel VARCHAR(20) NOT NULL,
    rate INT NOT NULL,
    rating DECIMAL(3,1) NOT NULL DEFAULT 5.0,
    available VARCHAR(20) NOT NULL DEFAULT 'Available',
    hub VARCHAR(140) NOT NULL,
    description TEXT NOT NULL,
    with_driver_available TINYINT(1) NOT NULL DEFAULT 0,
    driver_rate INT NOT NULL DEFAULT 0,
    blocked_dates_json MEDIUMTEXT NOT NULL,
    image_url MEDIUMTEXT NULL,
    gallery_side MEDIUMTEXT NULL,
    gallery_rear MEDIUMTEXT NULL,
    gallery_interior MEDIUMTEXT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_vehicles_owner (owner_id),
    CONSTRAINT fk_vehicles_owner FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS reservations (
    id INT AUTO_INCREMENT PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    user_id INT NOT NULL,
    vehicle_id INT NOT NULL,
    start_date VARCHAR(10) NOT NULL,
    end_date VARCHAR(10) NOT NULL,
    pickup_hub VARCHAR(140) NOT NULL,
    with_driver TINYINT(1) NOT NULL DEFAULT 0,
    driver_fee_total INT NOT NULL DEFAULT 0,
    status VARCHAR(24) NOT NULL DEFAULT 'Pending',
    total INT NOT NULL,
    note VARCHAR(800) NOT NULL DEFAULT '',
    admin_note VARCHAR(800) NULL,
    rejection_reason VARCHAR(500) NULL,
    created_at VARCHAR(20) NOT NULL,
    INDEX idx_res_user (user_id),
    INDEX idx_res_vehicle (vehicle_id, status),
    CONSTRAINT fk_res_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_res_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS payments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    res_id INT NOT NULL UNIQUE,
    user_id INT NOT NULL,
    method VARCHAR(32) NOT NULL,
    account_name VARCHAR(120) NOT NULL DEFAULT '',
    account_number VARCHAR(60) NOT NULL DEFAULT '',
    ref_code VARCHAR(120) NOT NULL,
    amount INT NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'Pending',
    proof_name VARCHAR(200) NULL,
    proof_data_url MEDIUMTEXT NULL,
    rejection_reason VARCHAR(500) NULL,
    refund_status VARCHAR(24) NOT NULL DEFAULT 'None',
    refund_amount INT NULL,
    refund_ref VARCHAR(80) NULL,
    refunded_at VARCHAR(20) NULL,
    gateway_provider VARCHAR(32) NULL,
    gateway_checkout_id VARCHAR(120) NULL,
    gateway_status VARCHAR(32) NULL,
    webhook_verified TINYINT(1) NOT NULL DEFAULT 0,
    webhook_event_id VARCHAR(120) NULL,
    verified_at VARCHAR(40) NULL,
    submitted_at VARCHAR(20) NOT NULL,
    INDEX idx_pay_user (user_id),
    CONSTRAINT fk_pay_res FOREIGN KEY (res_id) REFERENCES reservations(id) ON DELETE CASCADE,
    CONSTRAINT fk_pay_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS webhook_events (
    event_id VARCHAR(120) PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    provider VARCHAR(32) NOT NULL,
    event_type VARCHAR(64) NOT NULL,
    payload_json MEDIUMTEXT NOT NULL,
    received_at VARCHAR(40) NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS rental_agreements (
    id INT AUTO_INCREMENT PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    reservation_id INT NOT NULL UNIQUE,
    template_version VARCHAR(40) NOT NULL,
    agreement_text MEDIUMTEXT NOT NULL,
    signer_user_id INT NOT NULL,
    signer_name VARCHAR(160) NOT NULL,
    signature_data VARCHAR(200) NOT NULL,
    signed_at VARCHAR(40) NOT NULL,
    CONSTRAINT fk_agr_res FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE CASCADE,
    CONSTRAINT fk_agr_user FOREIGN KEY (signer_user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS vehicle_inspections (
    id INT AUTO_INCREMENT PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    reservation_id INT NOT NULL,
    phase VARCHAR(16) NOT NULL,
    inspector_user_id INT NOT NULL,
    inspector_name VARCHAR(160) NOT NULL,
    fuel_level VARCHAR(16) NOT NULL,
    mileage_km INT NOT NULL,
    damage_notes VARCHAR(1000) NOT NULL DEFAULT '',
    photos_json MEDIUMTEXT NOT NULL,
    late_fee_php INT NOT NULL DEFAULT 0,
    damage_charge_php INT NOT NULL DEFAULT 0,
    charge_notes VARCHAR(500) NULL,
    recorded_at VARCHAR(40) NOT NULL,
    UNIQUE KEY uq_inspection_res_phase (reservation_id, phase),
    CONSTRAINT fk_insp_res FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS feedbacks (
    id INT AUTO_INCREMENT PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    reservation_id INT NOT NULL UNIQUE,
    vehicle_id INT NOT NULL,
    user_id INT NOT NULL,
    user_name VARCHAR(120) NOT NULL,
    rating INT NOT NULL,
    driver_rating INT NULL,
    comment VARCHAR(1000) NOT NULL,
    review_date VARCHAR(20) NOT NULL,
    with_driver TINYINT(1) NOT NULL DEFAULT 0,
    INDEX idx_fb_vehicle (vehicle_id),
    CONSTRAINT fk_fb_res FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE CASCADE,
    CONSTRAINT fk_fb_veh FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE,
    CONSTRAINT fk_fb_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS notifications (
    id VARCHAR(64) PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    recipient_role VARCHAR(16) NOT NULL,
    recipient_user_id INT NULL,
    title VARCHAR(140) NOT NULL,
    message VARCHAR(600) NOT NULL,
    reason VARCHAR(500) NULL,
    refund_amount INT NULL,
    kind VARCHAR(24) NOT NULL DEFAULT 'info',
    link VARCHAR(180) NOT NULL,
    is_read TINYINT(1) NOT NULL DEFAULT 0,
    created_at VARCHAR(40) NOT NULL,
    INDEX idx_notif_role_user (recipient_role, recipient_user_id),
    CONSTRAINT fk_notif_user FOREIGN KEY (recipient_user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
];

const SQLITE_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS schema_migrations (
    version TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id TEXT NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    first TEXT NOT NULL,
    last TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    license TEXT NOT NULL DEFAULT '',
    license_expiry TEXT NULL,
    license_file_name TEXT NULL,
    license_data_url TEXT NULL,
    license_status TEXT NOT NULL DEFAULT 'Not uploaded',
    gov_id_type TEXT NULL,
    gov_id_number TEXT NULL,
    gov_id_file_name TEXT NULL,
    verification_notes TEXT NULL,
    verification_submitted_at TEXT NULL,
    verified_at TEXT NULL,
    email_verified INTEGER NOT NULL DEFAULT 0,
    privacy_consent_at TEXT NULL,
    dob TEXT NULL,
    address TEXT NULL,
    role TEXT NOT NULL DEFAULT 'customer',
    banned INTEGER NOT NULL DEFAULT 0,
    ban_reason TEXT NULL,
    ban_remarks TEXT NULL,
    verified INTEGER NOT NULL DEFAULT 0,
    registered_at TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    user_id INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS auth_tokens (
    token_hash TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    user_id INTEGER NOT NULL,
    purpose TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    used_at TEXT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS rate_limits (
    rate_key TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    attempts INTEGER NOT NULL DEFAULT 0,
    window_start INTEGER NOT NULL,
    blocked_until INTEGER NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS private_documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id TEXT NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    user_id INTEGER NOT NULL,
    doc_type TEXT NOT NULL,
    file_name TEXT NULL,
    encrypted_data TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (user_id, doc_type),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS document_access_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id TEXT NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    target_user_id INTEGER NOT NULL,
    doc_type TEXT NOT NULL,
    accessed_by_user_id INTEGER NOT NULL,
    accessed_by_email TEXT NOT NULL,
    accessed_by_role TEXT NOT NULL,
    action TEXT NOT NULL,
    accessed_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS vehicles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id TEXT NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    owner_id INTEGER NOT NULL,
    brand TEXT NOT NULL,
    model TEXT NOT NULL,
    year INTEGER NOT NULL,
    type TEXT NOT NULL,
    color TEXT NOT NULL,
    plate_number TEXT NOT NULL,
    seats INTEGER NOT NULL,
    trans TEXT NOT NULL,
    fuel TEXT NOT NULL,
    rate INTEGER NOT NULL,
    rating REAL NOT NULL DEFAULT 5.0,
    available TEXT NOT NULL DEFAULT 'Available',
    hub TEXT NOT NULL,
    description TEXT NOT NULL,
    with_driver_available INTEGER NOT NULL DEFAULT 0,
    driver_rate INTEGER NOT NULL DEFAULT 0,
    blocked_dates_json TEXT NOT NULL,
    image_url TEXT NULL,
    gallery_side TEXT NULL,
    gallery_rear TEXT NULL,
    gallery_interior TEXT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS reservations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id TEXT NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    user_id INTEGER NOT NULL,
    vehicle_id INTEGER NOT NULL,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    pickup_hub TEXT NOT NULL,
    with_driver INTEGER NOT NULL DEFAULT 0,
    driver_fee_total INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'Pending',
    total INTEGER NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    admin_note TEXT NULL,
    rejection_reason TEXT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id TEXT NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    res_id INTEGER NOT NULL UNIQUE,
    user_id INTEGER NOT NULL,
    method TEXT NOT NULL,
    account_name TEXT NOT NULL DEFAULT '',
    account_number TEXT NOT NULL DEFAULT '',
    ref_code TEXT NOT NULL,
    amount INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'Pending',
    proof_name TEXT NULL,
    proof_data_url TEXT NULL,
    rejection_reason TEXT NULL,
    refund_status TEXT NOT NULL DEFAULT 'None',
    refund_amount INTEGER NULL,
    refund_ref TEXT NULL,
    refunded_at TEXT NULL,
    gateway_provider TEXT NULL,
    gateway_checkout_id TEXT NULL,
    gateway_status TEXT NULL,
    webhook_verified INTEGER NOT NULL DEFAULT 0,
    webhook_event_id TEXT NULL,
    verified_at TEXT NULL,
    submitted_at TEXT NOT NULL,
    FOREIGN KEY (res_id) REFERENCES reservations(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS webhook_events (
    event_id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    provider TEXT NOT NULL,
    event_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    received_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS rental_agreements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id TEXT NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    reservation_id INTEGER NOT NULL UNIQUE,
    template_version TEXT NOT NULL,
    agreement_text TEXT NOT NULL,
    signer_user_id INTEGER NOT NULL,
    signer_name TEXT NOT NULL,
    signature_data TEXT NOT NULL,
    signed_at TEXT NOT NULL,
    FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE CASCADE,
    FOREIGN KEY (signer_user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS vehicle_inspections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id TEXT NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    reservation_id INTEGER NOT NULL,
    phase TEXT NOT NULL,
    inspector_user_id INTEGER NOT NULL,
    inspector_name TEXT NOT NULL,
    fuel_level TEXT NOT NULL,
    mileage_km INTEGER NOT NULL,
    damage_notes TEXT NOT NULL DEFAULT '',
    photos_json TEXT NOT NULL,
    late_fee_php INTEGER NOT NULL DEFAULT 0,
    damage_charge_php INTEGER NOT NULL DEFAULT 0,
    charge_notes TEXT NULL,
    recorded_at TEXT NOT NULL,
    UNIQUE (reservation_id, phase),
    FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS feedbacks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id TEXT NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    reservation_id INTEGER NOT NULL UNIQUE,
    vehicle_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    user_name TEXT NOT NULL,
    rating INTEGER NOT NULL,
    driver_rating INTEGER NULL,
    comment TEXT NOT NULL,
    review_date TEXT NOT NULL,
    with_driver INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE CASCADE,
    FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT '${PILOT_TENANT_ID}',
    recipient_role TEXT NOT NULL,
    recipient_user_id INTEGER NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    reason TEXT NULL,
    refund_amount INTEGER NULL,
    kind TEXT NOT NULL DEFAULT 'info',
    link TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (recipient_user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
];

const ADDITIVE_COLUMN_MIGRATIONS: Array<{
  table: string;
  column: string;
  pgDef: string;
  mysqlDef: string;
  sqliteDef: string;
}> = [
  { table: 'users', column: 'tenant_id', pgDef: `VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}'`, mysqlDef: `VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}'`, sqliteDef: `TEXT NOT NULL DEFAULT '${PILOT_TENANT_ID}'` },
  { table: 'users', column: 'gov_id_type', pgDef: 'VARCHAR(60) NULL', mysqlDef: 'VARCHAR(60) NULL', sqliteDef: 'TEXT NULL' },
  { table: 'users', column: 'gov_id_number', pgDef: 'VARCHAR(80) NULL', mysqlDef: 'VARCHAR(80) NULL', sqliteDef: 'TEXT NULL' },
  { table: 'users', column: 'gov_id_file_name', pgDef: 'VARCHAR(200) NULL', mysqlDef: 'VARCHAR(200) NULL', sqliteDef: 'TEXT NULL' },
  { table: 'users', column: 'verification_notes', pgDef: 'VARCHAR(500) NULL', mysqlDef: 'VARCHAR(500) NULL', sqliteDef: 'TEXT NULL' },
  { table: 'users', column: 'verification_submitted_at', pgDef: 'VARCHAR(40) NULL', mysqlDef: 'VARCHAR(40) NULL', sqliteDef: 'TEXT NULL' },
  { table: 'users', column: 'verified_at', pgDef: 'VARCHAR(40) NULL', mysqlDef: 'VARCHAR(40) NULL', sqliteDef: 'TEXT NULL' },
  { table: 'users', column: 'email_verified', pgDef: 'SMALLINT NOT NULL DEFAULT 0', mysqlDef: 'TINYINT(1) NOT NULL DEFAULT 0', sqliteDef: 'INTEGER NOT NULL DEFAULT 0' },
  { table: 'users', column: 'privacy_consent_at', pgDef: 'VARCHAR(40) NULL', mysqlDef: 'VARCHAR(40) NULL', sqliteDef: 'TEXT NULL' },
  { table: 'sessions', column: 'tenant_id', pgDef: `VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}'`, mysqlDef: `VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}'`, sqliteDef: `TEXT NOT NULL DEFAULT '${PILOT_TENANT_ID}'` },
  { table: 'auth_tokens', column: 'tenant_id', pgDef: `VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}'`, mysqlDef: `VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}'`, sqliteDef: `TEXT NOT NULL DEFAULT '${PILOT_TENANT_ID}'` },
  { table: 'rate_limits', column: 'tenant_id', pgDef: `VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}'`, mysqlDef: `VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}'`, sqliteDef: `TEXT NOT NULL DEFAULT '${PILOT_TENANT_ID}'` },
  { table: 'private_documents', column: 'tenant_id', pgDef: `VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}'`, mysqlDef: `VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}'`, sqliteDef: `TEXT NOT NULL DEFAULT '${PILOT_TENANT_ID}'` },
  { table: 'document_access_logs', column: 'tenant_id', pgDef: `VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}'`, mysqlDef: `VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}'`, sqliteDef: `TEXT NOT NULL DEFAULT '${PILOT_TENANT_ID}'` },
  { table: 'vehicles', column: 'tenant_id', pgDef: `VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}'`, mysqlDef: `VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}'`, sqliteDef: `TEXT NOT NULL DEFAULT '${PILOT_TENANT_ID}'` },
  { table: 'reservations', column: 'tenant_id', pgDef: `VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}'`, mysqlDef: `VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}'`, sqliteDef: `TEXT NOT NULL DEFAULT '${PILOT_TENANT_ID}'` },
  { table: 'payments', column: 'tenant_id', pgDef: `VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}'`, mysqlDef: `VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}'`, sqliteDef: `TEXT NOT NULL DEFAULT '${PILOT_TENANT_ID}'` },
  { table: 'payments', column: 'gateway_provider', pgDef: 'VARCHAR(32) NULL', mysqlDef: 'VARCHAR(32) NULL', sqliteDef: 'TEXT NULL' },
  { table: 'payments', column: 'gateway_checkout_id', pgDef: 'VARCHAR(120) NULL', mysqlDef: 'VARCHAR(120) NULL', sqliteDef: 'TEXT NULL' },
  { table: 'payments', column: 'gateway_status', pgDef: 'VARCHAR(32) NULL', mysqlDef: 'VARCHAR(32) NULL', sqliteDef: 'TEXT NULL' },
  { table: 'payments', column: 'webhook_verified', pgDef: 'SMALLINT NOT NULL DEFAULT 0', mysqlDef: 'TINYINT(1) NOT NULL DEFAULT 0', sqliteDef: 'INTEGER NOT NULL DEFAULT 0' },
  { table: 'payments', column: 'webhook_event_id', pgDef: 'VARCHAR(120) NULL', mysqlDef: 'VARCHAR(120) NULL', sqliteDef: 'TEXT NULL' },
  { table: 'payments', column: 'verified_at', pgDef: 'VARCHAR(40) NULL', mysqlDef: 'VARCHAR(40) NULL', sqliteDef: 'TEXT NULL' },
  { table: 'webhook_events', column: 'tenant_id', pgDef: `VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}'`, mysqlDef: `VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}'`, sqliteDef: `TEXT NOT NULL DEFAULT '${PILOT_TENANT_ID}'` },
  { table: 'rental_agreements', column: 'tenant_id', pgDef: `VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}'`, mysqlDef: `VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}'`, sqliteDef: `TEXT NOT NULL DEFAULT '${PILOT_TENANT_ID}'` },
  { table: 'vehicle_inspections', column: 'tenant_id', pgDef: `VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}'`, mysqlDef: `VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}'`, sqliteDef: `TEXT NOT NULL DEFAULT '${PILOT_TENANT_ID}'` },
  { table: 'feedbacks', column: 'tenant_id', pgDef: `VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}'`, mysqlDef: `VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}'`, sqliteDef: `TEXT NOT NULL DEFAULT '${PILOT_TENANT_ID}'` },
  { table: 'notifications', column: 'tenant_id', pgDef: `VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}'`, mysqlDef: `VARCHAR(64) NOT NULL DEFAULT '${PILOT_TENANT_ID}'`, sqliteDef: `TEXT NOT NULL DEFAULT '${PILOT_TENANT_ID}'` },
];

const ALL_TENANT_TABLES = [
  'users',
  'sessions',
  'auth_tokens',
  'rate_limits',
  'private_documents',
  'document_access_logs',
  'vehicles',
  'reservations',
  'payments',
  'webhook_events',
  'rental_agreements',
  'vehicle_inspections',
  'feedbacks',
  'notifications',
] as const;

async function getMysqlTableColumns(pool: mysql.Pool, tableName: string): Promise<Set<string> | null> {
  try {
    const [rows] = await pool.query(`SHOW COLUMNS FROM \`${tableName}\``);
    const cols = new Set<string>();
    for (const r of rows as Array<{ Field?: string }>) {
      if (r.Field) cols.add(r.Field.toLowerCase());
    }
    return cols;
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'ER_NO_SUCH_TABLE') return null;
    throw err;
  }
}

async function detectLegacyPreRebuildSchema(pool: mysql.Pool): Promise<boolean> {
  const checks: Array<{ table: string; requiredCols: string[] }> = [
    {
      table: 'users',
      requiredCols: ['id', 'first', 'last', 'email', 'password_hash', 'license_status', 'registered_at'],
    },
    {
      table: 'sessions',
      requiredCols: ['token_hash', 'user_id', 'expires_at'],
    },
    {
      table: 'vehicles',
      requiredCols: ['id', 'owner_id', 'blocked_dates_json', 'with_driver_available', 'driver_rate'],
    },
    {
      table: 'reservations',
      requiredCols: ['id', 'user_id', 'vehicle_id', 'start_date', 'end_date', 'pickup_hub'],
    },
    {
      table: 'payments',
      requiredCols: ['id', 'res_id', 'user_id', 'ref_code', 'refund_status'],
    },
    {
      table: 'feedbacks',
      requiredCols: ['id', 'reservation_id', 'vehicle_id', 'user_id', 'review_date'],
    },
    {
      table: 'notifications',
      requiredCols: ['id', 'recipient_role', 'recipient_user_id', 'is_read'],
    },
  ];

  for (const check of checks) {
    const cols = await getMysqlTableColumns(pool, check.table);
    if (!cols) continue;
    for (const reqCol of check.requiredCols) {
      if (!cols.has(reqCol)) {
        return true;
      }
    }
  }
  return false;
}

async function ensureDatabaseExistsIfMissing(): Promise<void> {
  const opts = resolveMysqlPoolOptions();
  let pool = getMysqlPool();
  try {
    await pool.query('SELECT 1');
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'ER_BAD_DB_ERROR') {
      await resetMysqlPool();
      const bootstrapConn = await mysql.createConnection({
        host: opts.host,
        port: opts.port,
        user: opts.user,
        password: opts.password,
        ssl: opts.ssl,
      });
      try {
        const safeDbName = opts.database.replace(/`/g, '');
        await bootstrapConn.query(`CREATE DATABASE IF NOT EXISTS \`${safeDbName}\``);
      } finally {
        await bootstrapConn.end();
      }
      pool = getMysqlPool();
      await pool.query('SELECT 1');
      return;
    }
    throw err;
  }
}

async function dropLegacyTables(pool: mysql.Pool): Promise<void> {
  const tables = [
    'notifications',
    'feedbacks',
    'payments',
    'reservations',
    'vehicles',
    'sessions',
    'users',
  ];
  await pool.query('SET FOREIGN_KEY_CHECKS = 0');
  try {
    for (const t of tables) {
      await pool.query(`DROP TABLE IF EXISTS \`${t}\``);
    }
  } finally {
    await pool.query('SET FOREIGN_KEY_CHECKS = 1');
  }
}

async function applyAdditivePgMigrations(pool: pg.Pool): Promise<void> {
  for (const m of ADDITIVE_COLUMN_MIGRATIONS) {
    await pool.query(`ALTER TABLE "${m.table}" ADD COLUMN IF NOT EXISTS "${m.column}" ${m.pgDef}`);
  }
}

async function applyAdditiveMysqlMigrations(pool: mysql.Pool): Promise<void> {
  const colCache = new Map<string, Set<string>>();
  for (const m of ADDITIVE_COLUMN_MIGRATIONS) {
    let cols = colCache.get(m.table) ?? null;
    if (!cols) {
      cols = await getMysqlTableColumns(pool, m.table);
      if (cols) colCache.set(m.table, cols);
    }
    if (cols && !cols.has(m.column.toLowerCase())) {
      await pool.query(`ALTER TABLE \`${m.table}\` ADD COLUMN \`${m.column}\` ${m.mysqlDef}`);
      cols.add(m.column.toLowerCase());
    }
  }
}

function applyAdditiveSqliteMigrations(db: SqliteDbLike): void {
  const colCache = new Map<string, Set<string>>();
  for (const m of ADDITIVE_COLUMN_MIGRATIONS) {
    let cols = colCache.get(m.table);
    if (!cols) {
      const info = db.prepare(`PRAGMA table_info(${m.table})`).all() as Array<{ name?: string }>;
      cols = new Set(info.map((r) => String(r.name || '').toLowerCase()));
      colCache.set(m.table, cols);
    }
    if (!cols.has(m.column.toLowerCase())) {
      db.exec(`ALTER TABLE ${m.table} ADD COLUMN ${m.column} ${m.sqliteDef}`);
      cols.add(m.column.toLowerCase());
    }
  }
}

const SQLITE_OVERLAP_TRIGGERS = [
  `CREATE TRIGGER IF NOT EXISTS trg_reservations_no_overlap_insert
   BEFORE INSERT ON reservations
   WHEN NEW.status IN ('Pending', 'Unconfirmed', 'Approved', 'Ongoing', 'Cancel Requested')
   BEGIN
     SELECT RAISE(ABORT, 'VEHICLE_DATE_CONFLICT')
     WHERE EXISTS (
       SELECT 1 FROM reservations r
       WHERE r.tenant_id = NEW.tenant_id
         AND r.vehicle_id = NEW.vehicle_id
         AND r.status IN ('Pending', 'Unconfirmed', 'Approved', 'Ongoing', 'Cancel Requested')
         AND r.start_date <= NEW.end_date
         AND r.end_date >= NEW.start_date
     );
   END`,
  `CREATE TRIGGER IF NOT EXISTS trg_reservations_no_overlap_update
   BEFORE UPDATE ON reservations
   WHEN NEW.status IN ('Pending', 'Unconfirmed', 'Approved', 'Ongoing', 'Cancel Requested')
   BEGIN
     SELECT RAISE(ABORT, 'VEHICLE_DATE_CONFLICT')
     WHERE EXISTS (
       SELECT 1 FROM reservations r
       WHERE r.tenant_id = NEW.tenant_id
         AND r.vehicle_id = NEW.vehicle_id
         AND r.id <> NEW.id
         AND r.status IN ('Pending', 'Unconfirmed', 'Approved', 'Ongoing', 'Cancel Requested')
         AND r.start_date <= NEW.end_date
         AND r.end_date >= NEW.start_date
     );
   END`,
];

async function installPgOverlapGuard(pool: pg.Pool): Promise<void> {
  let exclusionApplied = false;
  try {
    await pool.query('CREATE EXTENSION IF NOT EXISTS btree_gist');
    const existing = await pool.query(
      `SELECT 1 FROM pg_constraint WHERE conname = 'no_overlapping_active_bookings' LIMIT 1`,
    );
    if ((existing.rowCount ?? 0) === 0) {
      await pool.query(`
        ALTER TABLE reservations
        ADD CONSTRAINT no_overlapping_active_bookings
        EXCLUDE USING gist (
          tenant_id WITH =,
          vehicle_id WITH =,
          daterange(start_date::date, end_date::date, '[]') WITH &&
        )
        WHERE (status IN ('Pending', 'Unconfirmed', 'Approved', 'Ongoing', 'Cancel Requested'))
      `);
    }
    exclusionApplied = true;
  } catch {
    exclusionApplied = false;
  }

  if (!exclusionApplied) {
    await pool.query(`
      CREATE OR REPLACE FUNCTION prevent_overlapping_reservations()
      RETURNS TRIGGER AS $$
      BEGIN
        IF NEW.status IN ('Pending', 'Unconfirmed', 'Approved', 'Ongoing', 'Cancel Requested') THEN
          PERFORM 1 FROM vehicles WHERE id = NEW.vehicle_id FOR UPDATE;
          IF EXISTS (
            SELECT 1 FROM reservations r
            WHERE r.tenant_id = NEW.tenant_id
              AND r.vehicle_id = NEW.vehicle_id
              AND r.id IS DISTINCT FROM NEW.id
              AND r.status IN ('Pending', 'Unconfirmed', 'Approved', 'Ongoing', 'Cancel Requested')
              AND r.start_date <= NEW.end_date
              AND r.end_date >= NEW.start_date
          ) THEN
            RAISE EXCEPTION 'VEHICLE_DATE_CONFLICT' USING ERRCODE = '23P01';
          END IF;
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `);
    await pool.query(`
      DROP TRIGGER IF EXISTS trg_reservations_no_overlap ON reservations;
      CREATE TRIGGER trg_reservations_no_overlap
      BEFORE INSERT OR UPDATE ON reservations
      FOR EACH ROW EXECUTE FUNCTION prevent_overlapping_reservations();
    `);
  }
}

async function runTrackedMigrations(
  dialect: SqlDialect,
  runMigration: (version: string, name: string, fn: () => Promise<void>) => Promise<void>,
  helpers: {
    execPg?: (sql: string) => Promise<void>;
    execMysql?: (sql: string) => Promise<void>;
    execSqlite?: (sql: string) => void;
  },
): Promise<void> {
  await runMigration('001_initial_schema', 'Create initial VeloRent pilot tables', async () => {
    if (dialect === 'postgres' && helpers.execPg) {
      for (const stmt of POSTGRES_SCHEMA_STATEMENTS) {
        await helpers.execPg(stmt);
      }
    } else if (dialect === 'mysql' && helpers.execMysql) {
      for (const stmt of MYSQL_SCHEMA_STATEMENTS) {
        await helpers.execMysql(stmt);
      }
    } else if (dialect === 'sqlite' && helpers.execSqlite) {
      for (const stmt of SQLITE_SCHEMA_STATEMENTS) {
        helpers.execSqlite(stmt);
      }
    }
  });

  await runMigration('002_tenant_and_additive_columns', 'Ensure tenant_id and additive columns on every table', async () => {
    if (dialect === 'postgres' && pgPool) {
      await applyAdditivePgMigrations(pgPool);
      for (const t of ALL_TENANT_TABLES) {
        await pgPool.query(
          `UPDATE "${t}" SET tenant_id = $1 WHERE tenant_id IS NULL OR tenant_id = ''`,
          [PILOT_TENANT_ID],
        );
      }
    } else if (dialect === 'mysql' && mysqlPool) {
      await applyAdditiveMysqlMigrations(mysqlPool);
      for (const t of ALL_TENANT_TABLES) {
        await mysqlPool.query(
          `UPDATE \`${t}\` SET tenant_id = ? WHERE tenant_id IS NULL OR tenant_id = ''`,
          [PILOT_TENANT_ID],
        );
      }
    } else if (dialect === 'sqlite' && sqliteDb) {
      applyAdditiveSqliteMigrations(sqliteDb);
      for (const t of ALL_TENANT_TABLES) {
        sqliteDb
          .prepare(`UPDATE ${t} SET tenant_id = ? WHERE tenant_id IS NULL OR tenant_id = ''`)
          .run(PILOT_TENANT_ID);
      }
    }
  });

  await runMigration('003_booking_overlap_guard', 'Add database constraint/trigger preventing overlapping bookings', async () => {
    if (dialect === 'postgres' && pgPool) {
      await installPgOverlapGuard(pgPool);
    } else if (dialect === 'sqlite' && helpers.execSqlite) {
      for (const trig of SQLITE_OVERLAP_TRIGGERS) {
        helpers.execSqlite(trig);
      }
    } else if (dialect === 'mysql' && mysqlPool) {
      try {
        await mysqlPool.query(
          'CREATE INDEX idx_res_tenant_vehicle_dates ON reservations (tenant_id, vehicle_id, status, start_date, end_date)',
        );
      } catch (err) {
        const code = (err as { code?: string })?.code;
        if (code !== 'ER_DUP_KEYNAME') throw err;
      }
    }
  });

  await runMigration('004_tenant_indexes', 'Create tenant_id lookup indexes across core tables', async () => {
    const indexDefs = [
      { table: 'users', name: 'idx_users_tenant_email', cols: 'tenant_id, email' },
      { table: 'vehicles', name: 'idx_vehicles_tenant', cols: 'tenant_id, owner_id' },
      { table: 'reservations', name: 'idx_res_tenant_user', cols: 'tenant_id, user_id' },
      { table: 'payments', name: 'idx_pay_tenant_res', cols: 'tenant_id, res_id' },
      { table: 'notifications', name: 'idx_notif_tenant_user', cols: 'tenant_id, recipient_user_id' },
    ];
    for (const idx of indexDefs) {
      if (dialect === 'postgres' && pgPool) {
        await pgPool.query(
          `CREATE INDEX IF NOT EXISTS ${idx.name} ON ${idx.table} (${idx.cols})`,
        );
      } else if (dialect === 'sqlite' && sqliteDb) {
        sqliteDb.exec(`CREATE INDEX IF NOT EXISTS ${idx.name} ON ${idx.table} (${idx.cols})`);
      } else if (dialect === 'mysql' && mysqlPool) {
        try {
          await mysqlPool.query(`CREATE INDEX ${idx.name} ON ${idx.table} (${idx.cols})`);
        } catch (err) {
          const code = (err as { code?: string })?.code;
          if (code !== 'ER_DUP_KEYNAME') throw err;
        }
      }
    }
  });
}

async function initSchema(): Promise<void> {
  const dialect = getActiveDialect();

  if (dialect === 'postgres') {
    const pool = getPgPool();
    await pool.query(POSTGRES_SCHEMA_STATEMENTS[0]);

    const appliedRows = await pool.query<{ version: string }>(
      'SELECT version FROM schema_migrations',
    );
    const applied = new Set(appliedRows.rows.map((r) => r.version));

    await runTrackedMigrations(
      'postgres',
      async (version, name, fn) => {
        if (applied.has(version)) return;
        await fn();
        await pool.query(
          'INSERT INTO schema_migrations (version, name, applied_at) VALUES ($1, $2, $3) ON CONFLICT (version) DO NOTHING',
          [version, name, new Date().toISOString()],
        );
        applied.add(version);
      },
      {
        execPg: async (sql) => {
          await pool.query(sql);
        },
      },
    );
    return;
  }

  if (dialect === 'mysql') {
    await ensureDatabaseExistsIfMissing();
    const pool = getMysqlPool();

    const isLegacy = await detectLegacyPreRebuildSchema(pool);
    if (isLegacy) {
      await dropLegacyTables(pool);
    }

    try {
      await pool.query(MYSQL_SCHEMA_STATEMENTS[0]);
    } catch (err) {
      const errno = (err as { errno?: number })?.errno;
      if (errno === 1215 || errno === 3780 || errno === 1824) {
        await dropLegacyTables(pool);
        await pool.query(MYSQL_SCHEMA_STATEMENTS[0]);
      } else {
        throw err;
      }
    }

    const [appliedRows] = await pool.query('SELECT version FROM schema_migrations');
    const applied = new Set(
      (appliedRows as Array<{ version: string }>).map((r) => r.version),
    );

    await runTrackedMigrations(
      'mysql',
      async (version, name, fn) => {
        if (applied.has(version)) return;
        await fn();
        await pool.query(
          'INSERT IGNORE INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
          [version, name, new Date().toISOString()],
        );
        applied.add(version);
      },
      {
        execMysql: async (sql) => {
          await pool.query(sql);
        },
      },
    );
    return;
  }

  const db = await getSqliteDb();
  db.exec(SQLITE_SCHEMA_STATEMENTS[0]);
  const appliedRows = db.prepare('SELECT version FROM schema_migrations').all() as Array<{
    version: string;
  }>;
  const applied = new Set(appliedRows.map((r) => r.version));

  await runTrackedMigrations(
    'sqlite',
    async (version, name, fn) => {
      if (applied.has(version)) return;
      await fn();
      db.prepare(
        'INSERT OR IGNORE INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
      ).run(version, name, new Date().toISOString());
      applied.add(version);
    },
    {
      execSqlite: (sql) => {
        db.exec(sql);
      },
    },
  );
}

export async function ensureSchema(): Promise<void> {
  if (!schemaInitPromise) {
    schemaInitPromise = initSchema().catch((err) => {
      schemaInitPromise = null;
      throw err;
    });
  }
  await schemaInitPromise;
}

function makePgTx(client: pg.Pool | pg.PoolClient): TxClient {
  return {
    dialect: 'postgres',
    async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
      const result = await client.query(translatePlaceholdersToPg(sql), params);
      return result.rows as T[];
    },
    async queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
      const result = await client.query(translatePlaceholdersToPg(sql), params);
      return (result.rows[0] as T | undefined) ?? null;
    },
    async execute(sql: string, params: unknown[] = []): Promise<ExecuteResult> {
      const pgSql = preparePgExecuteSql(sql);
      const result = await client.query(pgSql, params);
      return {
        insertId: Number((result.rows?.[0] as { id?: number } | undefined)?.id || 0),
        affectedRows: Number(result.rowCount || 0),
      };
    },
  };
}

function makeMysqlTx(conn: mysql.PoolConnection): TxClient {
  return {
    dialect: 'mysql',
    async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
      const [rows] = await conn.query(sql, params);
      return rows as T[];
    },
    async queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
      const [rows] = await conn.query(sql, params);
      const list = rows as T[];
      return list[0] ?? null;
    },
    async execute(sql: string, params: unknown[] = []): Promise<ExecuteResult> {
      const [result] = await conn.query(sql, params);
      const header = result as mysql.ResultSetHeader;
      return {
        insertId: Number(header.insertId || 0),
        affectedRows: Number(header.affectedRows || 0),
      };
    },
  };
}

function makeSqliteTx(db: SqliteDbLike): TxClient {
  return {
    dialect: 'sqlite',
    async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
      const cleanSql = stripForUpdate(sql);
      const stmt = db.prepare(cleanSql);
      return stmt.all(...toSqliteParams(params)) as T[];
    },
    async queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
      const cleanSql = stripForUpdate(sql);
      const stmt = db.prepare(cleanSql);
      const row = stmt.get(...toSqliteParams(params)) as T | undefined;
      return row ?? null;
    },
    async execute(sql: string, params: unknown[] = []): Promise<ExecuteResult> {
      const stmt = db.prepare(sql);
      const res = stmt.run(...toSqliteParams(params));
      return {
        insertId: Number(res.lastInsertRowid || 0),
        affectedRows: Number(res.changes || 0),
      };
    },
  };
}

export async function getDb(): Promise<DbClient> {
  await ensureSchema();
  const dialect = getActiveDialect();

  if (dialect === 'postgres') {
    const pool = getPgPool();
    const baseTx = makePgTx(pool);
    return {
      ...baseTx,
      async transaction<T>(fn: (tx: TxClient) => Promise<T>): Promise<T> {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const result = await fn(makePgTx(client));
          await client.query('COMMIT');
          return result;
        } catch (err) {
          await client.query('ROLLBACK');
          throw err;
        } finally {
          client.release();
        }
      },
    };
  }

  if (dialect === 'mysql') {
    const pool = getMysqlPool();
    return {
      dialect: 'mysql',
      async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
        const [rows] = await pool.query(sql, params);
        return rows as T[];
      },
      async queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
        const [rows] = await pool.query(sql, params);
        const list = rows as T[];
        return list[0] ?? null;
      },
      async execute(sql: string, params: unknown[] = []): Promise<ExecuteResult> {
        const [result] = await pool.query(sql, params);
        const header = result as mysql.ResultSetHeader;
        return {
          insertId: Number(header.insertId || 0),
          affectedRows: Number(header.affectedRows || 0),
        };
      },
      async transaction<T>(fn: (tx: TxClient) => Promise<T>): Promise<T> {
        const conn = await pool.getConnection();
        try {
          await conn.beginTransaction();
          const result = await fn(makeMysqlTx(conn));
          await conn.commit();
          return result;
        } catch (err) {
          await conn.rollback();
          throw err;
        } finally {
          conn.release();
        }
      },
    };
  }

  const db = await getSqliteDb();
  const baseTx = makeSqliteTx(db);
  return {
    ...baseTx,
    async transaction<T>(fn: (tx: TxClient) => Promise<T>): Promise<T> {
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn(baseTx);
        db.exec('COMMIT');
        return result;
      } catch (err) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore rollback error if transaction already closed
        }
        throw err;
      }
    },
  };
}

export async function getAppliedMigrations(): Promise<Array<{ version: string; name: string; applied_at: string }>> {
  const db = await getDb();
  return db.query<{ version: string; name: string; applied_at: string }>(
    'SELECT version, name, applied_at FROM schema_migrations ORDER BY version ASC',
  );
}

export function hashRateLimitKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
}
