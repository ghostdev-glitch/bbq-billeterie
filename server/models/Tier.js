// Tier model – simple data‑access wrapper
const db = require('../utils/db');

class Tier {
  static all() {
    return db.prepare('SELECT * FROM ticket_tiers').all();
  }
  static findById(id) {
    return db.prepare('SELECT * FROM ticket_tiers WHERE id = ?').get(id);
  }
  static decrementAvailable(id, qty) {
    const stmt = db.prepare(`UPDATE ticket_tiers
      SET sold_quantity = sold_quantity + ?,
          reserved_quantity = reserved_quantity - ?
      WHERE id = ? AND (total_quantity - sold_quantity - reserved_quantity) >= ?`);
    const info = stmt.run(qty, qty, id, qty);
    return info.changes === 1;
  }
  // reserve tickets for a pending order (10‑minute hold)
  static reserve(id, qty) {
    const stmt = db.prepare(`UPDATE ticket_tiers
      SET reserved_quantity = reserved_quantity + ?
      WHERE id = ? AND (total_quantity - sold_quantity - reserved_quantity) >= ?`);
    const info = stmt.run(qty, id, qty);
    return info.changes === 1;
  }
}

module.exports = Tier;
