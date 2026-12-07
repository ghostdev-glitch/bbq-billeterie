const db = require('../utils/db');

class Order {
  static async create(
    { orderNumber, customerName, customerPhone, customerEmail, totalAmount, paymentProvider, items = null },
    tx = db
  ) {
    const itemsJson = Array.isArray(items) ? JSON.stringify(items) : null;
    const id = await tx.insertAndGetId(
      `INSERT INTO orders
        (order_number, customer_name, customer_phone, customer_email, total_amount, payment_provider, items_json, status)
       VALUES (?,?,?,?,?,?,?,'PENDING')`,
      [orderNumber, customerName, customerPhone, customerEmail, totalAmount, paymentProvider, itemsJson]
    );
    return this.findById(id, tx);
  }

  static async findById(id, tx = db) {
    return tx.get('SELECT * FROM orders WHERE id = ?', [id]);
  }

  static async findByOrderNumber(orderNumber, tx = db) {
    return tx.get('SELECT * FROM orders WHERE order_number = ?', [orderNumber]);
  }

  static async setStatus(orderId, status, tx = db) {
    await tx.run('UPDATE orders SET status = ? WHERE id = ?', [status, orderId]);
  }

  static async claimPendingStatus(orderId, newStatus, tx = db) {
    const info = await tx.run(
      "UPDATE orders SET status = ? WHERE id = ? AND status = 'PENDING'",
      [newStatus, orderId]
    );
    return info.changes === 1;
  }

  static async setPaymentSessionId(orderId, sessionId, tx = db) {
    await tx.run('UPDATE orders SET payment_session_id = ? WHERE id = ?', [sessionId, orderId]);
  }

  static async all(tx = db) {
    return tx.all('SELECT * FROM orders ORDER BY created_at DESC, id DESC');
  }
}

module.exports = Order;
