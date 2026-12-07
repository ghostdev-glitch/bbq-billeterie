// Tier model – async data-access wrapper (SQLite + PostgreSQL)
const db = require('../utils/db');

class Tier {
  static async all(tx = db) {
    return tx.all('SELECT * FROM ticket_tiers ORDER BY id ASC');
  }

  static async findById(id, tx = db) {
    return tx.get('SELECT * FROM ticket_tiers WHERE id = ?', [id]);
  }

  static async decrementAvailable(id, qty, tx = db) {
    const info = await tx.run(
      `UPDATE ticket_tiers
       SET sold_quantity = sold_quantity + ?,
           reserved_quantity = CASE WHEN reserved_quantity >= ? THEN reserved_quantity - ? ELSE 0 END
       WHERE id = ? AND (total_quantity - sold_quantity - reserved_quantity) >= ?`,
      [qty, qty, qty, id, qty]
    );
    return info.changes === 1;
  }

  // Reserve tickets for a pending order
  static async reserve(id, qty, tx = db) {
    const info = await tx.run(
      `UPDATE ticket_tiers
       SET reserved_quantity = reserved_quantity + ?
       WHERE id = ? AND (total_quantity - sold_quantity - reserved_quantity) >= ?`,
      [qty, id, qty]
    );
    return info.changes === 1;
  }

  static async finalizeReserved(id, qty, tx = db) {
    await tx.run(
      `UPDATE ticket_tiers
       SET sold_quantity = sold_quantity + ?,
           reserved_quantity = CASE WHEN reserved_quantity >= ? THEN reserved_quantity - ? ELSE 0 END
       WHERE id = ?`,
      [qty, qty, qty, id]
    );
  }

  static async releaseReserved(id, qty, tx = db) {
    await tx.run(
      `UPDATE ticket_tiers
       SET reserved_quantity = CASE WHEN reserved_quantity >= ? THEN reserved_quantity - ? ELSE 0 END
       WHERE id = ?`,
      [qty, qty, id]
    );
  }
}

module.exports = Tier;
