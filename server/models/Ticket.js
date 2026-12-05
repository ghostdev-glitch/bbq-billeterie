const db = require('../utils/db');

class Ticket {
  static create({orderId, tierId, qrToken}) {
    const stmt = db.prepare(`INSERT INTO tickets (order_id, tier_id, qr_token) VALUES (?,?,?)`);
    const info = stmt.run(orderId, tierId, qrToken);
    return this.findById(info.lastInsertRowid);
  }

  static findById(id) {
    return db.prepare('SELECT * FROM tickets WHERE id = ?').get(id);
  }

  static findByToken(token) {
    const clean = String(token || '').trim();
    const exact = db.prepare('SELECT * FROM tickets WHERE qr_token = ?').get(clean);
    if (exact) return exact;
    if (clean.length >= 10) {
      return db.prepare('SELECT * FROM tickets WHERE LOWER(qr_token) LIKE ?').get(`${clean.toLowerCase()}%`);
    }
    return null;
  }

  static markScannedIfUnused(id) {
    const stmt = db.prepare(
      `UPDATE tickets SET is_scanned = 1, scanned_at = CURRENT_TIMESTAMP WHERE id = ? AND is_scanned = 0`
    );
    const info = stmt.run(id);
    return info.changes > 0;
  }

  static allByOrder(orderId) {
    return db.prepare('SELECT * FROM tickets WHERE order_id = ?').all(orderId);
  }

  static all() {
    return db.prepare('SELECT * FROM tickets').all();
  }

  static allWithDetails() {
    return db.prepare(`
      SELECT
        t.id,
        t.order_id,
        t.tier_id,
        t.qr_token,
        t.is_scanned,
        t.scanned_at,
        t.created_at,
        o.order_number,
        o.customer_name,
        o.customer_phone,
        o.customer_email,
        o.total_amount,
        o.payment_provider,
        o.status AS order_status,
        tt.name AS tier_name,
        tt.price_fcfa
      FROM tickets t
      JOIN orders o ON o.id = t.order_id
      JOIN ticket_tiers tt ON tt.id = t.tier_id
      ORDER BY t.created_at DESC, t.id DESC
    `).all();
  }
}

module.exports = Ticket;
