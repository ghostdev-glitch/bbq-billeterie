const db = require('../utils/db');

class Ticket {
  static async create({ orderId, tierId, qrToken }, tx = db) {
    const id = await tx.insertAndGetId(
      'INSERT INTO tickets (order_id, tier_id, qr_token) VALUES (?,?,?)',
      [orderId, tierId, qrToken]
    );
    return this.findById(id, tx);
  }

  static async findById(id, tx = db) {
    return tx.get('SELECT * FROM tickets WHERE id = ?', [id]);
  }

  static async findByToken(token, tx = db) {
    const clean = String(token || '').replace(/\s+/g, '').trim();
    if (!clean) return null;
    const exact = await tx.get('SELECT * FROM tickets WHERE qr_token = ?', [clean]);
    if (exact) return exact;
    if (clean.length >= 10) {
      return tx.get('SELECT * FROM tickets WHERE LOWER(qr_token) LIKE ?', [`${clean.toLowerCase()}%`]);
    }
    return null;
  }

  static async markScannedIfUnused(id, tx = db) {
    const info = await tx.run(
      'UPDATE tickets SET is_scanned = 1, scanned_at = CURRENT_TIMESTAMP WHERE id = ? AND is_scanned = 0',
      [id]
    );
    return info.changes > 0;
  }

  static async allByOrder(orderId, tx = db) {
    return tx.all('SELECT * FROM tickets WHERE order_id = ? ORDER BY id ASC', [orderId]);
  }

  static async all(tx = db) {
    return tx.all('SELECT * FROM tickets');
  }

  static async allWithDetails(tx = db) {
    return tx.all(`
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
    `);
  }
}

module.exports = Ticket;
