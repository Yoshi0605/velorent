import mysql from 'mysql2/promise';
import fs from 'node:fs';
import path from 'node:path';

export type SqlDialect = 'mysql' | 'sqlite';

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

export function isTiDBConfigured(): boolean {
  if (isValidEnvVal(process.env.TIDB_URL) || isValidEnvVal(process.env.DATABASE_URL)) {
    return true;
  }
  return (
    isValidEnvVal(process.env.TIDB_HOST) &&
    isValidEnvVal(process.env.TIDB_USER) &&
    isValidEnvVal(process.env.TIDB_PASSWORD)
  );
}

let mysqlPool: mysql.Pool | null = null;
let sqliteDb: SqliteDbLike | null = null;
let schemaInitPromise: Promise<void> | null = null;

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
      'Database is not configured on this server runtime. Add TIDB_HOST, TIDB_PORT, TIDB_USER, TIDB_PASSWORD, and TIDB_DATABASE (or TIDB_URL) to your environment variables.',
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

const MYSQL_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT 'pilot-metro-manila',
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
    user_id INT NOT NULL,
    expires_at BIGINT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_sessions_user (user_id),
    CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS auth_tokens (
    token_hash VARCHAR(64) PRIMARY KEY,
    user_id INT NOT NULL,
    purpose VARCHAR(32) NOT NULL,
    expires_at BIGINT NOT NULL,
    used_at VARCHAR(40) NULL,
    created_at VARCHAR(40) NOT NULL,
    INDEX idx_auth_tokens_user (user_id),
    CONSTRAINT fk_auth_tokens_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS private_documents (
    id INT AUTO_INCREMENT PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT 'pilot-metro-manila',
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
    tenant_id VARCHAR(64) NOT NULL DEFAULT 'pilot-metro-manila',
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
    tenant_id VARCHAR(64) NOT NULL DEFAULT 'pilot-metro-manila',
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
    tenant_id VARCHAR(64) NOT NULL DEFAULT 'pilot-metro-manila',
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
    tenant_id VARCHAR(64) NOT NULL DEFAULT 'pilot-metro-manila',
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
    provider VARCHAR(32) NOT NULL,
    event_type VARCHAR(64) NOT NULL,
    payload_json MEDIUMTEXT NOT NULL,
    received_at VARCHAR(40) NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS rental_agreements (
    id INT AUTO_INCREMENT PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL DEFAULT 'pilot-metro-manila',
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
    tenant_id VARCHAR(64) NOT NULL DEFAULT 'pilot-metro-manila',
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
    tenant_id VARCHAR(64) NOT NULL DEFAULT 'pilot-metro-manila',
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
    tenant_id VARCHAR(64) NOT NULL DEFAULT 'pilot-metro-manila',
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
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id TEXT NOT NULL DEFAULT 'pilot-metro-manila',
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
    user_id INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS auth_tokens (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    purpose TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    used_at TEXT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS private_documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id TEXT NOT NULL DEFAULT 'pilot-metro-manila',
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
    tenant_id TEXT NOT NULL DEFAULT 'pilot-metro-manila',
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
    tenant_id TEXT NOT NULL DEFAULT 'pilot-metro-manila',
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
    tenant_id TEXT NOT NULL DEFAULT 'pilot-metro-manila',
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
    tenant_id TEXT NOT NULL DEFAULT 'pilot-metro-manila',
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
    provider TEXT NOT NULL,
    event_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    received_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS rental_agreements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id TEXT NOT NULL DEFAULT 'pilot-metro-manila',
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
    tenant_id TEXT NOT NULL DEFAULT 'pilot-metro-manila',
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
    tenant_id TEXT NOT NULL DEFAULT 'pilot-metro-manila',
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
    tenant_id TEXT NOT NULL DEFAULT 'pilot-metro-manila',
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

const ADDITIVE_COLUMN_MIGRATIONS: Array<{ table: string; column: string; mysqlDef: string; sqliteDef: string }> = [
  { table: 'users', column: 'tenant_id', mysqlDef: "VARCHAR(64) NOT NULL DEFAULT 'pilot-metro-manila'", sqliteDef: "TEXT NOT NULL DEFAULT 'pilot-metro-manila'" },
  { table: 'users', column: 'gov_id_type', mysqlDef: 'VARCHAR(60) NULL', sqliteDef: 'TEXT NULL' },
  { table: 'users', column: 'gov_id_number', mysqlDef: 'VARCHAR(80) NULL', sqliteDef: 'TEXT NULL' },
  { table: 'users', column: 'gov_id_file_name', mysqlDef: 'VARCHAR(200) NULL', sqliteDef: 'TEXT NULL' },
  { table: 'users', column: 'verification_notes', mysqlDef: 'VARCHAR(500) NULL', sqliteDef: 'TEXT NULL' },
  { table: 'users', column: 'verification_submitted_at', mysqlDef: 'VARCHAR(40) NULL', sqliteDef: 'TEXT NULL' },
  { table: 'users', column: 'verified_at', mysqlDef: 'VARCHAR(40) NULL', sqliteDef: 'TEXT NULL' },
  { table: 'users', column: 'email_verified', mysqlDef: 'TINYINT(1) NOT NULL DEFAULT 0', sqliteDef: 'INTEGER NOT NULL DEFAULT 0' },
  { table: 'users', column: 'privacy_consent_at', mysqlDef: 'VARCHAR(40) NULL', sqliteDef: 'TEXT NULL' },
  { table: 'vehicles', column: 'tenant_id', mysqlDef: "VARCHAR(64) NOT NULL DEFAULT 'pilot-metro-manila'", sqliteDef: "TEXT NOT NULL DEFAULT 'pilot-metro-manila'" },
  { table: 'reservations', column: 'tenant_id', mysqlDef: "VARCHAR(64) NOT NULL DEFAULT 'pilot-metro-manila'", sqliteDef: "TEXT NOT NULL DEFAULT 'pilot-metro-manila'" },
  { table: 'payments', column: 'tenant_id', mysqlDef: "VARCHAR(64) NOT NULL DEFAULT 'pilot-metro-manila'", sqliteDef: "TEXT NOT NULL DEFAULT 'pilot-metro-manila'" },
  { table: 'payments', column: 'gateway_provider', mysqlDef: 'VARCHAR(32) NULL', sqliteDef: 'TEXT NULL' },
  { table: 'payments', column: 'gateway_checkout_id', mysqlDef: 'VARCHAR(120) NULL', sqliteDef: 'TEXT NULL' },
  { table: 'payments', column: 'gateway_status', mysqlDef: 'VARCHAR(32) NULL', sqliteDef: 'TEXT NULL' },
  { table: 'payments', column: 'webhook_verified', mysqlDef: 'TINYINT(1) NOT NULL DEFAULT 0', sqliteDef: 'INTEGER NOT NULL DEFAULT 0' },
  { table: 'payments', column: 'webhook_event_id', mysqlDef: 'VARCHAR(120) NULL', sqliteDef: 'TEXT NULL' },
  { table: 'payments', column: 'verified_at', mysqlDef: 'VARCHAR(40) NULL', sqliteDef: 'TEXT NULL' },
  { table: 'feedbacks', column: 'tenant_id', mysqlDef: "VARCHAR(64) NOT NULL DEFAULT 'pilot-metro-manila'", sqliteDef: "TEXT NOT NULL DEFAULT 'pilot-metro-manila'" },
  { table: 'notifications', column: 'tenant_id', mysqlDef: "VARCHAR(64) NOT NULL DEFAULT 'pilot-metro-manila'", sqliteDef: "TEXT NOT NULL DEFAULT 'pilot-metro-manila'" },
];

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

async function initSchema(): Promise<void> {
  if (isTiDBConfigured()) {
    await ensureDatabaseExistsIfMissing();
    const pool = getMysqlPool();

    const isLegacy = await detectLegacyPreRebuildSchema(pool);
    if (isLegacy) {
      await dropLegacyTables(pool);
    }

    try {
      for (const stmt of MYSQL_SCHEMA_STATEMENTS) {
        await pool.query(stmt);
      }
      await applyAdditiveMysqlMigrations(pool);
    } catch (err) {
      const errno = (err as { errno?: number; code?: string })?.errno;
      if (errno === 1215 || errno === 3780 || errno === 1824) {
        await dropLegacyTables(pool);
        for (const stmt of MYSQL_SCHEMA_STATEMENTS) {
          await pool.query(stmt);
        }
        await applyAdditiveMysqlMigrations(pool);
      } else {
        throw err;
      }
    }
  } else {
    const db = await getSqliteDb();
    for (const stmt of SQLITE_SCHEMA_STATEMENTS) {
      db.exec(stmt);
    }
    applyAdditiveSqliteMigrations(db);
  }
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

  if (isTiDBConfigured()) {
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
