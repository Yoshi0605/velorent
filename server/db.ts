import mysql from 'mysql2/promise';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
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

const PLACEHOLDER_VALUES = new Set([
  '',
  'your_tidb_user',
  'your_tidb_password',
  'MY_TIDB_USER',
  'MY_TIDB_PASSWORD',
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
let sqliteDb: DatabaseSync | null = null;
let schemaInitPromise: Promise<void> | null = null;

function getMysqlPool(): mysql.Pool {
  if (mysqlPool) return mysqlPool;

  const connUrl = process.env.TIDB_URL?.trim() || process.env.DATABASE_URL?.trim();
  if (connUrl && isValidEnvVal(connUrl)) {
    mysqlPool = mysql.createPool({
      uri: connUrl,
      waitForConnections: true,
      connectionLimit: 5,
      queueLimit: 0,
      enableKeepAlive: true,
      ssl:
        process.env.TIDB_SSL === 'false'
          ? undefined
          : { minVersion: 'TLSv1.2', rejectUnauthorized: true },
    });
    return mysqlPool;
  }

  mysqlPool = mysql.createPool({
    host: process.env.TIDB_HOST!.trim(),
    port: Number(process.env.TIDB_PORT || 4000),
    user: process.env.TIDB_USER!.trim(),
    password: process.env.TIDB_PASSWORD!.trim(),
    database: (process.env.TIDB_DATABASE || 'Velorent').trim(),
    waitForConnections: true,
    connectionLimit: 5,
    queueLimit: 0,
    enableKeepAlive: true,
    ssl:
      process.env.TIDB_SSL === 'false'
        ? undefined
        : { minVersion: 'TLSv1.2', rejectUnauthorized: true },
  });
  return mysqlPool;
}

function getSqliteDb(): DatabaseSync {
  if (sqliteDb) return sqliteDb;
  const dbPath =
    process.env.VELORENT_SQLITE_PATH?.trim() ||
    path.resolve('/tmp', 'velorent-central-v1.sqlite');
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  sqliteDb = new DatabaseSync(dbPath);
  sqliteDb.exec('PRAGMA foreign_keys = ON;');
  sqliteDb.exec('PRAGMA journal_mode = WAL;');
  sqliteDb.exec('PRAGMA busy_timeout = 5000;');
  return sqliteDb;
}

function toSqliteParams(params: unknown[]): SQLInputValue[] {
  return params.map((p) => {
    if (p === undefined || p === null) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    if (typeof p === 'number' || typeof p === 'string' || p instanceof Uint8Array) {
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
    first VARCHAR(80) NOT NULL,
    last VARCHAR(80) NOT NULL,
    email VARCHAR(200) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    phone VARCHAR(40) NOT NULL DEFAULT '',
    license VARCHAR(60) NOT NULL DEFAULT '',
    license_expiry VARCHAR(20) NULL,
    license_file_name VARCHAR(200) NULL,
    license_data_url MEDIUMTEXT NULL,
    license_status VARCHAR(24) NOT NULL DEFAULT 'Not uploaded',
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
  `CREATE TABLE IF NOT EXISTS vehicles (
    id INT AUTO_INCREMENT PRIMARY KEY,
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
    submitted_at VARCHAR(20) NOT NULL,
    INDEX idx_pay_user (user_id),
    CONSTRAINT fk_pay_res FOREIGN KEY (res_id) REFERENCES reservations(id) ON DELETE CASCADE,
    CONSTRAINT fk_pay_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS feedbacks (
    id INT AUTO_INCREMENT PRIMARY KEY,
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
  `CREATE TABLE IF NOT EXISTS vehicles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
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
    submitted_at TEXT NOT NULL,
    FOREIGN KEY (res_id) REFERENCES reservations(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS feedbacks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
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

async function initSchema(): Promise<void> {
  if (isTiDBConfigured()) {
    const pool = getMysqlPool();
    for (const stmt of MYSQL_SCHEMA_STATEMENTS) {
      await pool.execute(stmt);
    }
  } else {
    const db = getSqliteDb();
    for (const stmt of SQLITE_SCHEMA_STATEMENTS) {
      db.exec(stmt);
    }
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

function makeSqliteTx(db: DatabaseSync): TxClient {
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

  const db = getSqliteDb();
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
