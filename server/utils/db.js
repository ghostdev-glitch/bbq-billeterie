const { DatabaseSync } = require('node:sqlite');
const fs = require('fs');
const path = require('path');

const dbDir = path.resolve(__dirname, '..', 'db');
if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });

const dbPath = path.join(dbDir, 'billeterie.db');
const db = new DatabaseSync(dbPath);

// Add better-sqlite3-compatible transaction helper
db.transaction = (fn) => {
  return (...args) => {
    db.exec('BEGIN');
    try {
      const result = fn(...args);
      db.exec('COMMIT');
      return result;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  };
};

// Auto-initialize schema on startup
const schemaPath = path.join(dbDir, 'schema.sql');
if (fs.existsSync(schemaPath)) {
  db.exec(fs.readFileSync(schemaPath, 'utf8'));
}

// Lightweight column migration for existing databases
const orderCols = db.prepare('PRAGMA table_info(orders)').all().map(c => c.name);
if (!orderCols.includes('payment_session_id')) {
  db.exec('ALTER TABLE orders ADD COLUMN payment_session_id TEXT');
}

// Auto-seed ticket tiers if empty
const tierCount = db.prepare('SELECT COUNT(*) AS count FROM ticket_tiers').get().count;
if (tierCount === 0) {
  const seedPath = path.join(dbDir, 'seed.sql');
  if (fs.existsSync(seedPath)) {
    db.exec(fs.readFileSync(seedPath, 'utf8'));
  }
}

module.exports = db;
