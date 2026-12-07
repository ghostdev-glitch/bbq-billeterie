const fs = require('fs');
const path = require('path');
require('dotenv').config();

const DATABASE_URL = (process.env.DATABASE_URL || '').trim();
const isPostgres = Boolean(DATABASE_URL);

function toPgSql(sql) {
  let idx = 0;
  return sql.replace(/\?/g, () => `$${++idx}`);
}

let initPromise = null;

function createSqliteAdapter() {
  const { DatabaseSync } = require('node:sqlite');
  const dbDir = path.resolve(__dirname, '..', 'db');
  if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });

  const dbPath = path.join(dbDir, 'billeterie.db');
  const sqlite = new DatabaseSync(dbPath);
  sqlite.exec('PRAGMA busy_timeout = 5000;');
  sqlite.exec('PRAGMA journal_mode = WAL;');
  sqlite.exec('PRAGMA foreign_keys = ON;');

  let txQueue = Promise.resolve();

  function initSync() {
    const schemaPath = path.join(dbDir, 'schema.sql');
    if (fs.existsSync(schemaPath)) {
      sqlite.exec(fs.readFileSync(schemaPath, 'utf8'));
    }

    const orderCols = sqlite.prepare('PRAGMA table_info(orders)').all().map(c => c.name);
    if (!orderCols.includes('payment_session_id')) {
      sqlite.exec('ALTER TABLE orders ADD COLUMN payment_session_id TEXT');
    }
    if (!orderCols.includes('items_json')) {
      sqlite.exec('ALTER TABLE orders ADD COLUMN items_json TEXT');
    }

    const tierCount = Number(sqlite.prepare('SELECT COUNT(*) AS count FROM ticket_tiers').get()?.count || 0);
    if (tierCount === 0) {
      const seedPath = path.join(dbDir, 'seed.sql');
      if (fs.existsSync(seedPath)) {
        sqlite.exec(fs.readFileSync(seedPath, 'utf8'));
      }
    }
  }

  async function ensureInit() {
    if (!initPromise) {
      initPromise = Promise.resolve().then(() => initSync());
    }
    return initPromise;
  }

  const executor = {
    async get(sql, params = []) {
      return sqlite.prepare(sql).get(...params);
    },
    async all(sql, params = []) {
      return sqlite.prepare(sql).all(...params);
    },
    async run(sql, params = []) {
      const info = sqlite.prepare(sql).run(...params);
      return {
        changes: Number(info.changes || 0),
        lastInsertRowid: info.lastInsertRowid !== undefined ? Number(info.lastInsertRowid) : null,
      };
    },
    async insertAndGetId(sql, params = []) {
      const info = sqlite.prepare(sql).run(...params);
      return Number(info.lastInsertRowid);
    },
  };

  return {
    isPostgres: false,
    init: ensureInit,
    async get(sql, params = []) {
      await ensureInit();
      return executor.get(sql, params);
    },
    async all(sql, params = []) {
      await ensureInit();
      return executor.all(sql, params);
    },
    async run(sql, params = []) {
      await ensureInit();
      return executor.run(sql, params);
    },
    async insertAndGetId(sql, params = []) {
      await ensureInit();
      return executor.insertAndGetId(sql, params);
    },
    async transaction(fn) {
      await ensureInit();
      const runTx = async () => {
        sqlite.exec('BEGIN IMMEDIATE');
        try {
          const result = await fn(executor);
          sqlite.exec('COMMIT');
          return result;
        } catch (err) {
          try { sqlite.exec('ROLLBACK'); } catch (_) {}
          throw err;
        }
      };
      const next = txQueue.then(runTx, runTx);
      txQueue = next.catch(() => {});
      return next;
    },
    async close() {
      sqlite.close();
    },
  };
}

function createPostgresAdapter() {
  const { Pool } = require('pg');
  const isLocal = /localhost|127\.0\.0\.1/i.test(DATABASE_URL) || process.env.PGSSLMODE === 'disable';

  const pool = new Pool({
    connectionString: DATABASE_URL,
    ssl: isLocal ? false : { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 15000,
  });

  pool.on('error', (err) => {
    console.error('[db:postgres] Idle pool client error:', err.message);
  });

  function makeExecutor(queryable) {
    return {
      async get(sql, params = []) {
        const res = await queryable.query(toPgSql(sql), params);
        return res.rows[0];
      },
      async all(sql, params = []) {
        const res = await queryable.query(toPgSql(sql), params);
        return res.rows;
      },
      async run(sql, params = []) {
        const res = await queryable.query(toPgSql(sql), params);
        return {
          changes: Number(res.rowCount || 0),
          lastInsertRowid: res.rows[0]?.id !== undefined ? Number(res.rows[0].id) : null,
        };
      },
      async insertAndGetId(sql, params = []) {
        const finalSql = /\bRETURNING\b/i.test(sql) ? sql : `${sql.trim().replace(/;$/, '')} RETURNING id`;
        const res = await queryable.query(toPgSql(finalSql), params);
        return Number(res.rows[0]?.id);
      },
    };
  }

  const poolExecutor = makeExecutor(pool);

  async function initPg() {
    const schemaPgPath = path.resolve(__dirname, '..', 'db', 'schema.pg.sql');
    const schemaSql = fs.readFileSync(schemaPgPath, 'utf8');
    await pool.query(schemaSql);

    // Ensure new columns exist on already-provisioned tables
    await pool.query('ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_session_id TEXT');
    await pool.query('ALTER TABLE orders ADD COLUMN IF NOT EXISTS items_json TEXT');

    const countRes = await pool.query('SELECT COUNT(*)::int AS count FROM ticket_tiers');
    const tierCount = Number(countRes.rows[0]?.count || 0);
    if (tierCount === 0) {
      await pool.query(`
        INSERT INTO ticket_tiers (id, name, description, price_fcfa, total_quantity, sold_quantity, reserved_quantity)
        VALUES
          (1, 'Pass Simple (PV)', 'Prévente · Accès général à la soirée BBQ – Grillades + DJ Set', 3500, 200, 0, 0),
          (2, 'Pass Jour J (JJ)', 'Même formule que le PV — tarif appliqué le jour de l’événement', 4000, 100, 0, 0)
        ON CONFLICT (id) DO NOTHING
      `);
      await pool.query(`
        SELECT setval(pg_get_serial_sequence('ticket_tiers', 'id'), COALESCE((SELECT MAX(id) FROM ticket_tiers), 1), true)
      `);
    }
  }

  async function ensureInit() {
    if (!initPromise) {
      initPromise = initPg().catch((err) => {
        initPromise = null;
        throw err;
      });
    }
    return initPromise;
  }

  return {
    isPostgres: true,
    init: ensureInit,
    async get(sql, params = []) {
      await ensureInit();
      return poolExecutor.get(sql, params);
    },
    async all(sql, params = []) {
      await ensureInit();
      return poolExecutor.all(sql, params);
    },
    async run(sql, params = []) {
      await ensureInit();
      return poolExecutor.run(sql, params);
    },
    async insertAndGetId(sql, params = []) {
      await ensureInit();
      return poolExecutor.insertAndGetId(sql, params);
    },
    async transaction(fn) {
      await ensureInit();
      const client = await pool.connect();
      const txExecutor = makeExecutor(client);
      try {
        await client.query('BEGIN');
        const result = await fn(txExecutor);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        try { await client.query('ROLLBACK'); } catch (_) {}
        throw err;
      } finally {
        client.release();
      }
    },
    async close() {
      await pool.end();
    },
  };
}

module.exports = isPostgres ? createPostgresAdapter() : createSqliteAdapter();
