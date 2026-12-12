import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { createClient } from '@libsql/client';
import { SQLITE_SCHEMA_SQL } from './sqliteSchema.js';
import { seedDatabase } from './seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../data');

let dbInstance = null;

export function getDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  return DATA_DIR;
}

export function getDbPath() {
  return process.env.DB_PATH || path.join(getDataDir(), 'medical_store.sqlite');
}

function toPlainRows(result) {
  const cols = result.columns || [];
  return (result.rows || []).map((row) => {
    const obj = {};
    for (let i = 0; i < cols.length; i++) {
      obj[cols[i]] = row[i];
    }
    return obj;
  });
}

function createTursoAdapter(url, authToken) {
  const client = createClient({ url, authToken });
  const wrapExec = (executor) => ({
    async get(sql, ...args) {
      const res = await executor.execute({ sql, args });
      return toPlainRows(res)[0];
    },
    async all(sql, ...args) {
      const res = await executor.execute({ sql, args });
      return toPlainRows(res);
    },
    async run(sql, ...args) {
      const res = await executor.execute({ sql, args });
      return {
        lastInsertRowid: res.lastInsertRowid != null ? Number(res.lastInsertRowid) : 0,
        changes: Number(res.rowsAffected || 0),
      };
    },
    async exec(sql) {
      if (typeof executor.executeMultiple === 'function') {
        await executor.executeMultiple(sql);
      } else {
        const stmts = sql
          .split(';')
          .map((s) => s.trim())
          .filter(Boolean);
        for (const s of stmts) {
          await executor.execute(s);
        }
      }
    },
  });

  return {
    kind: 'turso',
    ...wrapExec(client),
    async transaction(fn) {
      const tx = await client.transaction('write');
      try {
        const result = await fn(wrapExec(tx));
        await tx.commit();
        return result;
      } catch (err) {
        try {
          await tx.rollback();
        } catch {
          // ignore rollback failure
        }
        throw err;
      } finally {
        try {
          tx.close();
        } catch {
          // ignore
        }
      }
    },
    close() {
      client.close();
    },
  };
}

function createLocalSqliteAdapter(targetPath) {
  if (targetPath !== ':memory:') {
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }
  const raw = new DatabaseSync(targetPath);
  let txChain = Promise.resolve();

  const ops = {
    async get(sql, ...args) {
      return raw.prepare(sql).get(...args);
    },
    async all(sql, ...args) {
      return raw.prepare(sql).all(...args);
    },
    async run(sql, ...args) {
      const res = raw.prepare(sql).run(...args);
      return {
        lastInsertRowid: res.lastInsertRowid != null ? Number(res.lastInsertRowid) : 0,
        changes: Number(res.changes || 0),
      };
    },
    async exec(sql) {
      raw.exec(sql);
    },
  };

  return {
    kind: 'sqlite',
    raw,
    ...ops,
    transaction(fn) {
      const runTx = async () => {
        raw.exec('BEGIN IMMEDIATE');
        try {
          const result = await fn(ops);
          raw.exec('COMMIT');
          return result;
        } catch (err) {
          try {
            raw.exec('ROLLBACK');
          } catch {
            // ignore
          }
          throw err;
        }
      };
      const next = txChain.then(runTx, runTx);
      txChain = next.catch(() => {});
      return next;
    },
    close() {
      raw.close();
    },
  };
}

async function runMigrations(db) {
  const ensureCol = async (table, col, def) => {
    const cols = await db.all(`PRAGMA table_info(${table})`);
    if (!cols.some((c) => c.name === col)) {
      await db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
    }
  };
  await ensureCol('medicines', 'units_per_pack', 'INTEGER NOT NULL DEFAULT 10');
  await ensureCol('medicines', 'pack_purchase_price', 'REAL NOT NULL DEFAULT 0');
  await ensureCol('medicines', 'pack_retail_price', 'REAL NOT NULL DEFAULT 0');
  await ensureCol('medicines', 'pack_wholesale_price', 'REAL NOT NULL DEFAULT 0');
  await ensureCol('medicines', 'pack_mrp', 'REAL NOT NULL DEFAULT 0');
  await ensureCol('medicines', 'wholesale_price', 'REAL NOT NULL DEFAULT 0');
  await ensureCol('medicines', 'custom_price', 'REAL');

  await ensureCol('medicine_batches', 'units_per_pack', 'INTEGER NOT NULL DEFAULT 10');
  await ensureCol('medicine_batches', 'pack_purchase_rate', 'REAL NOT NULL DEFAULT 0');
  await ensureCol('medicine_batches', 'pack_retail_price', 'REAL NOT NULL DEFAULT 0');
  await ensureCol('medicine_batches', 'pack_wholesale_price', 'REAL NOT NULL DEFAULT 0');
  await ensureCol('medicine_batches', 'pack_mrp', 'REAL NOT NULL DEFAULT 0');
  await ensureCol('medicine_batches', 'wholesale_price', 'REAL NOT NULL DEFAULT 0');
  await ensureCol('medicine_batches', 'custom_price', 'REAL');

  await ensureCol('purchase_items', 'pack_quantity', 'REAL DEFAULT 0');
  await ensureCol('purchase_items', 'units_per_pack', 'INTEGER NOT NULL DEFAULT 1');
  await ensureCol('purchase_items', 'pack_rate', 'REAL DEFAULT 0');
  await ensureCol('purchase_items', 'pack_mrp', 'REAL DEFAULT 0');
  await ensureCol('purchase_items', 'pack_retail_price', 'REAL DEFAULT 0');
  await ensureCol('purchase_items', 'pack_wholesale_price', 'REAL DEFAULT 0');
  await ensureCol('purchase_items', 'wholesale_price', 'REAL NOT NULL DEFAULT 0');
  await ensureCol('purchase_items', 'custom_price', 'REAL');

  await ensureCol('sales', 'sale_type', "TEXT NOT NULL DEFAULT 'retail'");
  await ensureCol('sales', 'customer_tier', "TEXT NOT NULL DEFAULT 'normal'");
  await ensureCol('sale_items', 'price_mode', "TEXT NOT NULL DEFAULT 'retail'");
  await ensureCol('sales_return_items', 'price_mode', "TEXT NOT NULL DEFAULT 'retail'");

  await db.exec('UPDATE medicines SET wholesale_price = ROUND(selling_price * 0.85, 2) WHERE wholesale_price = 0 AND selling_price > 0');
  await db.exec('UPDATE medicines SET pack_purchase_price = ROUND(purchase_price * units_per_pack, 2), pack_retail_price = ROUND(selling_price * units_per_pack, 2), pack_wholesale_price = ROUND(wholesale_price * units_per_pack, 2), pack_mrp = ROUND(mrp * units_per_pack, 2) WHERE pack_retail_price = 0 AND selling_price > 0');
  await db.exec('UPDATE medicine_batches SET wholesale_price = ROUND(selling_price * 0.85, 2) WHERE wholesale_price = 0 AND selling_price > 0');
  await db.exec('UPDATE medicine_batches SET pack_purchase_rate = ROUND(purchase_rate * units_per_pack, 2), pack_retail_price = ROUND(selling_price * units_per_pack, 2), pack_wholesale_price = ROUND(wholesale_price * units_per_pack, 2), pack_mrp = ROUND(mrp * units_per_pack, 2) WHERE pack_retail_price = 0 AND selling_price > 0');
}

export async function initDb(customPath = null) {
  if (dbInstance && !customPath) return dbInstance;
  const tursoUrl = !customPath ? process.env.TURSO_DATABASE_URL : null;
  const db = tursoUrl
    ? createTursoAdapter(tursoUrl, process.env.TURSO_AUTH_TOKEN)
    : createLocalSqliteAdapter(customPath || getDbPath());

  await db.exec(SQLITE_SCHEMA_SQL);
  await runMigrations(db);
  await seedDatabase(db);
  if (!customPath) {
    dbInstance = db;
  }
  return db;
}

export function getDb() {
  if (!dbInstance) {
    throw new Error('Database not initialized. Call await initDb() first.');
  }
  return dbInstance;
}

export function withTransaction(db, fn) {
  return db.transaction(fn);
}

export function resetDbInstance(newDb = null) {
  if (dbInstance && dbInstance !== newDb) {
    try {
      dbInstance.close();
    } catch {
      // ignore
    }
  }
  dbInstance = newDb;
}
